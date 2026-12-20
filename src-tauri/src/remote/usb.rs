//! An iPhone or iPad on the cable. Apple's service for USB devices (it comes
//! with iTunes or Apple Devices) listens on this PC and opens connections to
//! a port on the phone; its protocol is a plist behind a 16-byte header. Duri
//! keeps one such tunnel waiting per device. When the app uses it (through
//! mobile/modules/duri-native/ios/CableRelay.swift), it is served like any
//! connection from the network: same handshake, same sealing.

use super::{server, Remote};
use plist::{Dictionary, Value};
use std::collections::HashSet;
use std::io::{self, Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;

/// Apple's service.
const MUX: SocketAddr = SocketAddr::new(std::net::IpAddr::V4(Ipv4Addr::LOCALHOST), 27015);
/// CableRelay.swift › pcPort.
const PHONE_PORT: u16 = 47323;
const LOOK_EVERY: Duration = Duration::from_secs(3);
const ANSWER: Duration = Duration::from_secs(5);
/// Its answers are small; anything larger isn't one.
const MAX_ANSWER: usize = 1 << 20;

fn bad(what: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, what)
}

/// Sends one request and reads its answer.
fn ask(stream: &mut TcpStream, kind: &str, more: &[(&str, u64)]) -> io::Result<Dictionary> {
    let mut request = Dictionary::new();
    request.insert("MessageType".into(), kind.into());
    request.insert("ClientVersionString".into(), "duri".into());
    request.insert("ProgName".into(), "duri".into());
    request.insert("kLibUSBMuxVersion".into(), Value::Integer(3u64.into()));
    for (key, value) in more {
        request.insert((*key).into(), Value::Integer((*value).into()));
    }
    let mut body = Vec::new();
    Value::Dictionary(request).to_writer_xml(&mut body).map_err(|_| bad("request"))?;
    let mut message = Vec::with_capacity(16 + body.len());
    // Length with the header, version 1, message type 8 (plist), a tag.
    for n in [16 + body.len() as u32, 1, 8, 1] {
        message.extend_from_slice(&n.to_le_bytes());
    }
    message.extend_from_slice(&body);
    stream.write_all(&message)?;

    let mut head = [0u8; 16];
    stream.read_exact(&mut head)?;
    let size = u32::from_le_bytes([head[0], head[1], head[2], head[3]]) as usize;
    if !(16..=MAX_ANSWER).contains(&size) {
        return Err(bad("length"));
    }
    let mut body = vec![0u8; size - 16];
    stream.read_exact(&mut body)?;
    Value::from_reader_xml(body.as_slice()).ok().and_then(Value::into_dictionary).ok_or_else(|| bad("answer"))
}

fn open(mux: SocketAddr) -> io::Result<TcpStream> {
    let stream = TcpStream::connect_timeout(&mux, Duration::from_millis(400))?;
    stream.set_read_timeout(Some(ANSWER))?;
    stream.set_nodelay(true)?;
    Ok(stream)
}

/// The devices on a cable (Apple's service also lists those on Wi-Fi).
fn devices(mux: SocketAddr) -> io::Result<Vec<u64>> {
    let answer = ask(&mut open(mux)?, "ListDevices", &[])?;
    let list = answer.get("DeviceList").and_then(Value::as_array).ok_or_else(|| bad("devices"))?;
    Ok(list
        .iter()
        .filter_map(Value::as_dictionary)
        .filter(|d| d.get("Properties").and_then(Value::as_dictionary).and_then(|p| p.get("ConnectionType")).and_then(Value::as_string) == Some("USB"))
        .filter_map(|d| d.get("DeviceID").and_then(Value::as_unsigned_integer))
        .collect())
}

/// A connection to the app on that device; an error while the app isn't open.
fn tunnel(mux: SocketAddr, device: u64) -> io::Result<TcpStream> {
    let mut stream = open(mux)?;
    // The port goes in network order, as a number.
    let answer = ask(&mut stream, "Connect", &[("DeviceID", device), ("PortNumber", u64::from(PHONE_PORT.to_be()))])?;
    match answer.get("Number").and_then(Value::as_unsigned_integer) {
        Some(0) => Ok(stream),
        n => Err(io::Error::new(io::ErrorKind::ConnectionRefused, format!("answer {n:?}"))),
    }
}

/// Waits for the app to speak; false when the tunnel closed or `alive` says stop.
fn spoken_to(stream: &TcpStream, alive: impl Fn() -> bool) -> bool {
    if stream.set_read_timeout(Some(Duration::from_secs(1))).is_err() {
        return false;
    }
    while alive() {
        match stream.peek(&mut [0u8; 1]) {
            Ok(n) => return n > 0,
            Err(e) if matches!(e.kind(), io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut) => {}
            Err(_) => return false,
        }
    }
    false
}

/// Keeps a tunnel waiting on every device until Duri Mobile is turned off.
pub fn watch(state: Arc<Remote>, generation: u64) {
    let waiting: Arc<Mutex<HashSet<u64>>> = Arc::default();
    // A tunnel was taken: open the next one without waiting for the next look.
    let (taken, next) = mpsc::channel::<()>();
    while state.inner.lock().unwrap().generation == generation {
        let found = devices(MUX);
        let count = found.as_ref().ok().map(Vec::len);
        let before = std::mem::replace(&mut *state.apple.lock().unwrap(), count);
        if before != count {
            (state.changed)();
        }
        for device in found.unwrap_or_default() {
            if waiting.lock().unwrap().contains(&device) {
                continue;
            }
            let stream = match tunnel(MUX, device) {
                Ok(s) => s,
                Err(e) => {
                    log::debug!("cable: device {device}: {e}");
                    continue;
                }
            };
            log::info!("cable: tunnel to device {device}");
            waiting.lock().unwrap().insert(device);
            let (state, waiting, taken) = (state.clone(), waiting.clone(), taken.clone());
            let _ = std::thread::Builder::new().name("duri-cable".into()).spawn(move || {
                let used = spoken_to(&stream, || state.inner.lock().unwrap().generation == generation);
                waiting.lock().unwrap().remove(&device);
                if used {
                    let _ = taken.send(());
                    server::serve(&state, stream);
                }
            });
        }
        let _ = next.recv_timeout(LOOK_EVERY);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    /// Apple's service, as far as Duri talks to it: two devices, one on the cable.
    fn fake_mux() -> SocketAddr {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut s = stream.unwrap();
                let mut head = [0u8; 16];
                s.read_exact(&mut head).unwrap();
                let words: Vec<u32> = head.chunks(4).map(|c| u32::from_le_bytes(c.try_into().unwrap())).collect();
                assert_eq!(words[1..3], [1, 8]);
                let mut body = vec![0u8; words[0] as usize - 16];
                s.read_exact(&mut body).unwrap();
                let request = Value::from_reader_xml(body.as_slice()).unwrap().into_dictionary().unwrap();
                let reply = match request["MessageType"].as_string().unwrap() {
                    "ListDevices" => {
                        let device = |id: u32, how: &str| {
                            format!("<dict><key>DeviceID</key><integer>{id}</integer><key>Properties</key><dict><key>ConnectionType</key><string>{how}</string></dict></dict>")
                        };
                        format!("<key>DeviceList</key><array>{}{}</array>", device(3, "USB"), device(4, "Network"))
                    }
                    _ => {
                        // 47323 is 0xB8DB; in network order on this little-endian PC, 0xDBB8.
                        let ok = request["DeviceID"].as_unsigned_integer() == Some(3) && request["PortNumber"].as_unsigned_integer() == Some(0xDBB8);
                        format!("<key>Number</key><integer>{}</integer>", if ok { 0 } else { 3 })
                    }
                };
                let xml = format!("<?xml version=\"1.0\" encoding=\"UTF-8\"?><plist version=\"1.0\"><dict>{reply}</dict></plist>");
                for n in [16 + xml.len() as u32, 1, 8, 1] {
                    s.write_all(&n.to_le_bytes()).unwrap();
                }
                s.write_all(xml.as_bytes()).unwrap();
                // After "Connect" the same socket is the tunnel.
                if request.contains_key("PortNumber") {
                    let _ = s.write_all(b"hi");
                }
            }
        });
        addr
    }

    #[test]
    fn finds_the_cabled_device_and_tunnels_to_it() {
        let mux = fake_mux();
        assert_eq!(devices(mux).unwrap(), [3]);
        let mut stream = tunnel(mux, 3).unwrap();
        assert!(spoken_to(&stream, || true));
        let mut said = [0u8; 2];
        stream.read_exact(&mut said).unwrap();
        assert_eq!(&said, b"hi");
        assert!(!spoken_to(&stream, || true), "closed by the other end");
        assert_eq!(tunnel(mux, 9).unwrap_err().kind(), io::ErrorKind::ConnectionRefused);
    }
}
