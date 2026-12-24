//! One phone's connection, on its own thread: the handshake in the clear,
//! then sealed frames until either side goes away.

use super::crypto::{self, Channel, KeyPair};
use crate::time::now_ms;
use super::{store, Conn, Out, Remote, PROTOCOL};
use serde::Deserialize;
use serde_json::{json, Value};
use std::net::TcpStream;
use std::sync::{Arc, mpsc};
use std::time::{Duration, Instant};
use tungstenite::protocol::WebSocketConfig;
use tungstenite::{Message, WebSocket};

/// Time for each handshake step.
const HANDSHAKE: Duration = Duration::from_secs(10);
/// How often the loop looks at the outbox when nothing arrives.
/// How long a read waits before the loop sends what Duri queued (events).
const TICK: Duration = Duration::from_millis(40);
/// The phone pings every 15 s; silence this long means it's gone.
const SILENCE: Duration = Duration::from_secs(45);
/// Phase 0 frames are tiny; this leaves room for later ones and no more.
const MAX_MESSAGE: usize = 1 << 20;

#[derive(Deserialize)]
struct Init {
    t: String,
    v: u32,
    mode: String,
    device: String,
    e: String,
    s: String,
}

#[derive(Deserialize)]
struct Hello {
    t: String,
    name: String,
    #[serde(default)]
    platform: String,
}

type Ws = WebSocket<TcpStream>;

fn read(ws: &mut Ws) -> Option<Message> {
    loop {
        match ws.read() {
            Ok(Message::Ping(_) | Message::Pong(_)) => continue,
            Ok(m) => return Some(m),
            Err(_) => return None,
        }
    }
}

fn refuse(ws: &mut Ws, code: &str) {
    let _ = ws.send(Message::text(json!({ "t": "error", "code": code }).to_string()));
    let _ = ws.close(None);
    let _ = ws.flush();
}

/// A device id from the phone: a UUID or something like it.
pub(super) fn valid_id(id: &str) -> bool {
    (8..=64).contains(&id.len()) && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn clip(text: &str, max: usize) -> String {
    text.trim().chars().filter(|c| !c.is_control()).take(max).collect()
}

pub fn serve(state: &Arc<Remote>, stream: TcpStream) {
    let _ = stream.set_read_timeout(Some(HANDSHAKE));
    // Both kinds of cable come in from this PC itself (usb.rs, adb.rs).
    let cable = stream.peer_addr().is_ok_and(|a| a.ip().is_loopback());
    // A WebSocket begins with "GET", a file's connection with its own word.
    let mut first = [0u8; 1];
    match stream.peek(&mut first) {
        Ok(1) if first[0] == super::files::MAGIC[0] => return state.files.serve(stream),
        Ok(1) => {}
        _ => return,
    }
    let config = WebSocketConfig::default().max_message_size(Some(MAX_MESSAGE)).max_frame_size(Some(MAX_MESSAGE));
    let Ok(mut ws) = tungstenite::accept_with_config(stream, Some(config)) else { return };

    // 1. The phone says who it is.
    let Some(init) = read(&mut ws).and_then(|m| m.into_text().ok()).and_then(|t| serde_json::from_str::<Init>(&t).ok()) else {
        return;
    };
    if init.t != "init" {
        return;
    }
    if init.v != PROTOCOL {
        return refuse(&mut ws, "version");
    }
    let (Some(phone_e), Some(phone_s)) = (crypto::from_base64url::<32>(&init.e), crypto::from_base64url::<32>(&init.s)) else {
        return;
    };
    if !valid_id(&init.device) {
        return;
    }
    let pairing = init.mode == "pair";
    let code = if pairing {
        let s = state.inner.lock().unwrap();
        match &s.offer {
            Some(o) if o.expires > Instant::now() => Some(o.code),
            _ => None,
        }
    } else {
        None
    };
    match init.mode.as_str() {
        "pair" if code.is_none() => return refuse(&mut ws, "pairing"),
        "pair" => {}
        "resume" => {
            let known = state.db.with_conn(|c| store::get(c, &init.device)).ok().flatten();
            if known.is_none_or(|d| d.public_key != phone_s) {
                return refuse(&mut ws, "unpaired");
            }
        }
        _ => return,
    }

    // 2. The PC's key for this connection; both sides derive the session keys.
    let pc_e = KeyPair::random();
    if ws.send(Message::text(json!({ "t": "accept", "v": PROTOCOL, "e": crypto::to_base64url(&pc_e.public) }).to_string())).is_err() {
        return;
    }
    let psk = code.map(|c| crypto::pairing_key(&c));
    let Some(keys) = crypto::pc_session(&init.mode, &state.identity, &pc_e, &phone_s, &phone_e, psk.as_ref()) else {
        return;
    };
    let mut channel = Channel::pc(&keys);

    // 3. The phone's sealed hello proves it has the keys (and, pairing, the code).
    let hello = read(&mut ws)
        .filter(Message::is_binary)
        .and_then(|m| channel.open(&m.into_data()))
        .and_then(|t| serde_json::from_str::<Hello>(&t).ok())
        .filter(|h| h.t == "hello");
    let Some(hello) = hello else {
        return refuse(&mut ws, if pairing { "pairing" } else { "unpaired" });
    };
    let now = now_ms();
    if let Some(code) = code {
        // The code works once: take it, unless a new QR replaced it meanwhile.
        let mut s = state.inner.lock().unwrap();
        if s.offer.as_ref().is_none_or(|o| o.code != code) {
            drop(s);
            return refuse(&mut ws, "pairing");
        }
        s.offer = None;
        let name = clip(&hello.name, 64);
        s.just_paired = Some(if name.is_empty() { "?".into() } else { name.clone() });
        drop(s);
        let device = store::Device {
            id: init.device.clone(),
            name,
            platform: clip(&hello.platform, 16),
            public_key: phone_s,
            paired_at: now,
            last_seen: now,
        };
        if state.db.with_conn(|c| store::put(c, &device)).is_err() {
            return;
        }
    } else {
        let _ = state.db.with_conn(|c| store::touch(c, &init.device, now));
    }
    let reply = json!({ "t": "hello", "protocol": PROTOCOL, "app": concat!("Duri ", env!("CARGO_PKG_VERSION")), "name": state.pc_name, "hosts": super::net::hosts() });
    if ws.send(Message::binary(channel.seal(&reply.to_string()))).is_err() {
        return;
    }

    // 4. Registered: Settings shows it as connected. An older connection of
    // the same phone (it came back from sleep, the Wi-Fi changed) goes.
    let (tx, rx) = mpsc::channel();
    let id = {
        let mut s = state.inner.lock().unwrap();
        for c in s.conns.iter().filter(|c| c.device == init.device) {
            let _ = c.tx.send(Out::Close(None));
        }
        let id = s.next_conn;
        s.next_conn += 1;
        s.conns.push(Conn { id, device: init.device.clone(), cable, tx, topics: Vec::new() });
        id
    };
    (state.changed)();
    let _ = ws.get_mut().set_read_timeout(Some(TICK));
    run(&mut ws, &mut channel, &rx, state, id);

    state.inner.lock().unwrap().conns.retain(|c| c.id != id);
    state.refresh_interest();
    let _ = state.db.with_conn(|c| store::touch(c, &init.device, now_ms()));
    (state.changed)();
}

/// Frames until the phone leaves, goes quiet, breaks a seal, or Duri says go.
fn run(ws: &mut Ws, channel: &mut Channel, rx: &mpsc::Receiver<Out>, state: &Arc<Remote>, id: u64) {
    let mut heard = Instant::now();
    loop {
        match ws.read() {
            Ok(Message::Binary(data)) => {
                let Some(text) = channel.open(&data) else { break };
                heard = Instant::now();
                let Ok(frame) = serde_json::from_str::<Value>(&text) else { break };
                if let Some(reply) = answer(&frame, state, id)
                    && ws.send(Message::binary(channel.seal(&reply.to_string()))).is_err()
                {
                    break;
                }
            }
            Ok(Message::Ping(_) | Message::Pong(_) | Message::Frame(_)) => heard = Instant::now(),
            // Text after the handshake, or a close.
            Ok(_) => break,
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {}
            Err(_) => break,
        }
        while let Ok(out) = rx.try_recv() {
            match out {
                Out::Frame(text) => {
                    if ws.send(Message::binary(channel.seal(&text))).is_err() {
                        return;
                    }
                }
                Out::Close(reason) => {
                    if let Some(reason) = reason {
                        let _ = ws.send(Message::binary(channel.seal(&json!({ "t": "bye", "reason": reason }).to_string())));
                    }
                    let _ = ws.close(None);
                    let _ = ws.flush();
                    return;
                }
            }
        }
        if heard.elapsed() > SILENCE {
            break;
        }
    }
}

fn result(id: u64, r: Option<Result<Value, String>>) -> Value {
    match r {
        Some(Ok(data)) => json!({ "t": "result", "id": id, "ok": true, "data": data }),
        Some(Err(error)) => json!({ "t": "result", "id": id, "ok": false, "error": error }),
        None => json!({ "t": "result", "id": id, "ok": false, "error": "unknownMethod" }),
    }
}

/// The reply to a frame from the phone, if it needs one.
fn answer(frame: &Value, state: &Arc<Remote>, conn: u64) -> Option<Value> {
    match frame["t"].as_str()? {
        "ping" => Some(json!({ "t": "pong" })),
        "call" => {
            let id = frame["id"].as_u64()?;
            Some(match frame["method"].as_str()? {
                "pc.info" => json!({ "t": "result", "id": id, "ok": true, "data": {
                    "name": state.pc_name,
                    "app": concat!("Duri ", env!("CARGO_PKG_VERSION")),
                    "protocol": PROTOCOL,
                    // Unix ms: the phone works out the clock difference, so music
                    // positions (stamped with the PC's clock) extrapolate right.
                    "now": now_ms(),
                }}),
                method if method.starts_with("files.") => {
                    let device = state.inner.lock().unwrap().conns.iter().find(|c| c.id == conn)?.device.clone();
                    let name = state.device_name(&device);
                    result(id, state.files.call(&device, &name, method, &frame["args"]))
                }
                // Slow calls (they may go to the internet) answer from their own
                // thread, so events keep flowing to this phone meanwhile.
                method if state.bridge.slow(method) => {
                    let (state, method, args) = (state.clone(), method.to_string(), frame["args"].clone());
                    std::thread::spawn(move || {
                        let reply = result(id, state.bridge.call(&method, &args));
                        state.send_to(conn, reply.to_string());
                    });
                    return None;
                }
                method => result(id, state.bridge.call(method, &frame["args"])),
            })
        }
        "sub" => {
            let topics = frame["topics"].as_array()?.iter().filter_map(|t| t.as_str().map(String::from)).take(32).collect();
            state.subscribe(conn, topics);
            None
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_and_names_are_tidied() {
        assert!(valid_id("3f2a9c1e-7b4d-4e8a-9f00-123456789abc"));
        assert!(!valid_id("short"));
        assert!(!valid_id("has space in it"));
        assert_eq!(clip("  iPad\u{0007} Pro  ", 64), "iPad Pro");
        assert_eq!(clip("abcdef", 3), "abc");
    }
}
