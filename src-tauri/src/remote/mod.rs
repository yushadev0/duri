//! Duri Mobile, the PC's side (docs/MOBILE.md › Connection): a WebSocket
//! server on the LAN that phones paired by QR code talk to over an
//! encrypted link (`crypto`). Off until Settings › Duri Mobile turns it on.
//!
//! Phase 0 carries the link itself: pairing, the handshake, hello and ping.
//! Later phases bridge the apps' events and an allowlist of calls.

mod accent;
pub mod adb;
mod bridge;
pub mod crypto;
pub mod deck;
mod files;
mod net;
mod pc_power;
mod server;
mod stats;
mod store;
mod usb;

use crate::db::Db;
use crypto::KeyPair;
use serde::Serialize;
use std::net::TcpListener;
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};

/// Also in packages/protocol/src/frames.ts.
pub const PORT: u16 = 47322;
pub const PROTOCOL: u32 = 1;
/// How long a pairing QR works.
const PAIR_FOR: Duration = Duration::from_secs(120);

struct Offer {
    code: [u8; 16],
    expires: Instant,
    /// Unix ms, for the countdown in Settings.
    expires_at: u64,
    url: String,
    svg: String,
}

/// What a connection's thread is told to do by the rest of Duri.
pub enum Out {
    /// A frame to seal and send.
    Frame(String),
    /// Say goodbye with this reason (or none) and close.
    Close(Option<&'static str>),
}

struct Conn {
    id: u64,
    device: String,
    /// Over a USB cable, not the network.
    cable: bool,
    tx: Sender<Out>,
    /// What it subscribed to (`bridge::TOPICS`).
    topics: Vec<String>,
}

struct Inner {
    enabled: bool,
    /// Bumped to stop the listener that is running.
    generation: u64,
    listening: bool,
    error: Option<String>,
    offer: Option<Offer>,
    /// Name of the device the open QR just paired, for Settings.
    just_paired: Option<String>,
    conns: Vec<Conn>,
    next_conn: u64,
}

pub struct Remote {
    db: Arc<Db>,
    identity: KeyPair,
    pc_name: String,
    inner: Mutex<Inner>,
    /// Tells the UI something changed (`remote://changed`); a no-op in tests.
    changed: Box<dyn Fn() + Send + Sync>,
    bridge: Box<dyn bridge::Bridge>,
    files: files::Files,
    adb: adb::Adb,
    /// iPhones and iPads on the cable; None without Apple's service.
    apple: Mutex<Option<usize>>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DeviceView {
    #[serde(flatten)]
    device: store::Device,
    connected: bool,
    cable: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Pairing {
    url: String,
    svg: String,
    expires_at: u64,
    hosts: Vec<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    enabled: bool,
    listening: bool,
    error: Option<String>,
    port: u16,
    pc_name: String,
    devices: Vec<DeviceView>,
    pairing: Option<Pairing>,
    just_paired: Option<String>,
    usb: Usb,
}

/// Settings › Duri Mobile › USB Cable.
#[derive(Serialize, Clone)]
pub struct Usb {
    apple: Option<usize>,
    android: adb::View,
}

/// A phone on the link now that can take files (Duri Mobile 2.2 and later).
#[derive(Serialize, Clone)]
pub struct Phone {
    id: String,
    name: String,
}

#[derive(Serialize, Clone)]
pub struct FilesView {
    phones: Vec<Phone>,
    transfers: Vec<files::Transfer>,
}

pub fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

impl Remote {
    fn new(
        db: Arc<Db>,
        pc_name: String,
        changed: Box<dyn Fn() + Send + Sync>,
        bridge: Box<dyn bridge::Bridge>,
        files: files::Files,
        adb_dir: std::path::PathBuf,
    ) -> Result<Self, String> {
        Ok(Remote {
            identity: store::identity(&db)?,
            db,
            pc_name,
            inner: Mutex::new(Inner {
                enabled: false,
                generation: 0,
                listening: false,
                error: None,
                offer: None,
                just_paired: None,
                conns: Vec::new(),
                next_conn: 1,
            }),
            changed,
            bridge,
            files,
            adb: adb::Adb::new(adb_dir),
            apple: Mutex::new(None),
        })
    }

    fn device_name(&self, id: &str) -> String {
        self.db.with_conn(|c| store::get(c, id)).ok().flatten().map(|d| d.name).unwrap_or_default()
    }

    /// Everything the island shows about files.
    fn files_view(&self) -> FilesView {
        let phones: Vec<String> = {
            let s = self.inner.lock().unwrap();
            s.conns.iter().filter(|c| c.topics.iter().any(|t| t == bridge::FILES)).map(|c| c.device.clone()).collect()
        };
        FilesView { phones: phones.into_iter().map(|id| Phone { name: self.device_name(&id), id }).collect(), transfers: self.files.list() }
    }

    fn snapshot(&self) -> Snapshot {
        let devices = self.db.with_conn(store::list).unwrap_or_default();
        let mut s = self.inner.lock().unwrap();
        if s.offer.as_ref().is_some_and(|o| o.expires <= Instant::now()) {
            s.offer = None;
        }
        Snapshot {
            enabled: s.enabled,
            listening: s.listening,
            error: s.error.clone(),
            port: PORT,
            pc_name: self.pc_name.clone(),
            devices: devices
                .into_iter()
                .map(|d| {
                    let conn = s.conns.iter().find(|c| c.device == d.id);
                    DeviceView { connected: conn.is_some(), cable: conn.is_some_and(|c| c.cable), device: d }
                })
                .collect(),
            pairing: s.offer.as_ref().map(|o| Pairing {
                url: o.url.clone(),
                svg: o.svg.clone(),
                expires_at: o.expires_at,
                hosts: hosts_of(&o.url),
            }),
            just_paired: s.just_paired.clone(),
            usb: Usb { apple: *self.apple.lock().unwrap(), android: self.adb.view() },
        }
    }

    /// Replaces connection `id`'s topics and queues each one's current value.
    /// Under the same lock as `publish`, so no event can overtake its snapshot.
    fn subscribe(&self, id: u64, topics: Vec<String>) {
        let mut s = self.inner.lock().unwrap();
        let Some(c) = s.conns.iter_mut().find(|c| c.id == id) else { return };
        c.topics = topics.into_iter().filter(|t| bridge::is_topic(t)).collect();
        for topic in &c.topics {
            if let Some(data) = self.bridge.snapshot(topic) {
                let _ = c.tx.send(Out::Frame(serde_json::json!({ "t": "event", "topic": topic, "data": data }).to_string()));
            }
        }
        drop(s);
        self.refresh_interest();
        // Which phones take files is part of what the island shows.
        (self.changed)();
    }

    /// Starts or stops what feeds the on-demand topics, to match the subscriptions.
    fn refresh_interest(&self) {
        let wanted: Vec<bool> = {
            let s = self.inner.lock().unwrap();
            bridge::ON_DEMAND.iter().map(|t| s.conns.iter().any(|c| c.topics.iter().any(|x| x == t))).collect()
        };
        for (topic, on) in bridge::ON_DEMAND.iter().zip(wanted) {
            self.bridge.interest(topic, on);
        }
    }

    /// Queues a frame for one connection, if it's still there.
    fn send_to(&self, conn: u64, frame: String) {
        let s = self.inner.lock().unwrap();
        if let Some(c) = s.conns.iter().find(|c| c.id == conn) {
            let _ = c.tx.send(Out::Frame(frame));
        }
    }

    /// Forwards an event to the connections subscribed to `topic`.
    fn publish(&self, topic: &str, payload: &str) {
        let s = self.inner.lock().unwrap();
        let mut frame = None;
        for c in s.conns.iter().filter(|c| c.topics.iter().any(|t| t == topic)) {
            let Some(f) = frame.get_or_insert_with(|| bridge::event_frame(topic, payload)) else { return };
            let _ = c.tx.send(Out::Frame(f.clone()));
        }
    }

    /// Sends `out` to every connection of `device` (all of them when None).
    fn tell(&self, device: Option<&str>, out: impl Fn() -> Out) {
        let s = self.inner.lock().unwrap();
        for c in s.conns.iter().filter(|c| device.is_none_or(|d| c.device == d)) {
            let _ = c.tx.send(out());
        }
    }
}

fn hosts_of(url: &str) -> Vec<String> {
    url.split("&h=").nth(1).and_then(|r| r.split('&').next()).map(|h| h.split(',').map(String::from).collect()).unwrap_or_default()
}

/// The output meter's level, for phones subscribed to `audio.level` (see apps/meter.rs).
pub fn audio_level(app: &AppHandle, level: f32) {
    publish(app, "audio.level", &format!("{:.3}", level.clamp(0.0, 1.0)));
}

/// An on-demand topic's new value (JSON), for the phones that asked for it.
pub(crate) fn publish(app: &AppHandle, topic: &str, json: &str) {
    if let Some(state) = app.try_state::<Arc<Remote>>() {
        state.publish(topic, json);
    }
}

pub fn emit(app: &AppHandle) {
    if let Some(state) = app.try_state::<Arc<Remote>>() {
        let _ = app.emit("remote://changed", state.snapshot());
        let _ = app.emit("files://changed", state.files_view());
    }
}

pub fn init(app: &AppHandle, db: Arc<Db>) {
    let pc_name = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "PC".into());
    let settings = crate::settings::load(&db);
    let adb_dir = app.path().local_data_dir().unwrap_or_else(|_| std::env::temp_dir()).join("Duri").join("adb");
    let handle = app.clone();
    let bridge = Box::new(bridge::AppBridge(app.clone()));
    let teller = app.clone();
    let downloads = app
        .path()
        .download_dir()
        .or_else(|_| app.path().home_dir().map(|h| h.join("Downloads")))
        .unwrap_or_else(|_| std::env::temp_dir());
    let files = files::Files::new(
        downloads.join("Duri"),
        Box::new(move |change| {
            if let Some(state) = teller.try_state::<Arc<Remote>>() {
                let _ = teller.emit("files://changed", state.files_view());
            }
            if change == files::Change::List {
                let _ = teller.emit(bridge::FILES_EVENT, now_ms());
            }
        }),
    );
    files.sweep();
    match Remote::new(db, pc_name, Box::new(move || emit(&handle)), bridge, files, adb_dir) {
        Ok(remote) => {
            let remote = Arc::new(remote);
            app.manage(remote.clone());
            let weak = Arc::downgrade(&remote);
            bridge::forward(app, move |topic, payload| {
                if let Some(r) = weak.upgrade() {
                    r.publish(topic, payload);
                }
            });
            apply(app, settings.mobile_remote, settings.mobile_usb_android);
        }
        Err(e) => log::error!("Duri Mobile: no PC key ({e}); the feature stays off"),
    }
}

/// Starts or stops the server, and the cable for Android, to match the settings.
pub fn apply(app: &AppHandle, enabled: bool, android: bool) {
    let Some(state) = app.try_state::<Arc<Remote>>().map(|s| s.inner().clone()) else { return };
    state.adb.set_on(android);
    let generation = {
        let mut s = state.inner.lock().unwrap();
        if s.enabled == enabled {
            return;
        }
        s.enabled = enabled;
        s.generation += 1;
        s.error = None;
        if !enabled {
            s.offer = None;
            s.just_paired = None;
        }
        s.generation
    };
    if enabled {
        let usb = state.clone();
        std::thread::Builder::new()
            .name("duri-cables".into())
            .spawn(move || usb::watch(usb, generation))
            .expect("failed to spawn the cable watcher");
        let android = state.clone();
        std::thread::Builder::new()
            .name("duri-adb".into())
            .spawn(move || adb::watch(android, generation))
            .expect("failed to spawn the adb watcher");
        std::thread::Builder::new()
            .name("duri-remote".into())
            .spawn(move || listen(state, generation, PORT))
            .expect("failed to spawn the Duri Mobile listener");
    } else {
        state.tell(None, || Out::Close(Some("disabled")));
        state.files.cancel_all(None);
        emit(app);
    }
}

fn listen(state: Arc<Remote>, generation: u64, port: u16) {
    let listener = match TcpListener::bind(("0.0.0.0", port)).and_then(|l| l.set_nonblocking(true).map(|_| l)) {
        Ok(l) => l,
        Err(e) => {
            log::warn!("Duri Mobile: can't listen on {port}: {e}");
            state.inner.lock().unwrap().error = Some(if e.kind() == std::io::ErrorKind::AddrInUse { "portInUse".into() } else { e.to_string() });
            (state.changed)();
            return;
        }
    };
    state.inner.lock().unwrap().listening = true;
    (state.changed)();
    loop {
        if state.inner.lock().unwrap().generation != generation {
            break;
        }
        match listener.accept() {
            Ok((stream, _)) => {
                let state = state.clone();
                let _ = std::thread::Builder::new().name("duri-remote-conn".into()).spawn(move || {
                    if stream.set_nonblocking(false).is_ok() {
                        server::serve(&state, stream);
                    }
                });
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(200)),
            Err(_) => std::thread::sleep(Duration::from_millis(500)),
        }
    }
    let mut s = state.inner.lock().unwrap();
    if !s.enabled {
        s.listening = false;
    }
    drop(s);
    (state.changed)();
}

/// Duri is closing.
pub fn exit(app: &AppHandle) {
    if let Some(state) = app.try_state::<Arc<Remote>>() {
        state.adb.stop();
    }
}

/// The QR's link (packages/protocol/src/pair.ts › pairUrl).
pub fn pair_url(hosts: &[String], pc_key: &[u8; 32], code: &[u8; 16], name: &str) -> String {
    format!(
        "duri://pair?v={PROTOCOL}&h={}&p={PORT}&k={}&c={}&n={}",
        hosts.join(","),
        crypto::to_base64url(pc_key),
        crypto::to_base64url(code),
        crate::http::percent_encode(name)
    )
}

fn qr_svg(text: &str) -> Result<String, String> {
    use qrcode::render::svg;
    let code = qrcode::QrCode::with_error_correction_level(text, qrcode::EcLevel::M).map_err(|e| e.to_string())?;
    Ok(code.render::<svg::Color>().min_dimensions(232, 232).quiet_zone(true).build())
}

// ---- commands ----

#[tauri::command]
pub fn remote_get(state: State<'_, Arc<Remote>>) -> Snapshot {
    state.snapshot()
}

/// Shows a new pairing QR (replacing any open one).
#[tauri::command]
pub fn remote_pair_start(app: AppHandle, state: State<'_, Arc<Remote>>) -> Result<Snapshot, String> {
    if !state.inner.lock().unwrap().enabled {
        return Err("disabled".into());
    }
    let hosts = net::hosts();
    if hosts.is_empty() {
        return Err("noNetwork".into());
    }
    let code: [u8; 16] = crypto::random_bytes();
    let url = pair_url(&hosts, &state.identity.public, &code, &state.pc_name);
    let svg = qr_svg(&url)?;
    {
        let mut s = state.inner.lock().unwrap();
        s.offer = Some(Offer { code, expires: Instant::now() + PAIR_FOR, expires_at: now_ms() + PAIR_FOR.as_millis() as u64, url, svg });
        s.just_paired = None;
    }
    emit(&app);
    Ok(state.snapshot())
}

#[tauri::command]
pub fn remote_pair_cancel(app: AppHandle, state: State<'_, Arc<Remote>>) {
    {
        let mut s = state.inner.lock().unwrap();
        s.offer = None;
        s.just_paired = None;
    }
    emit(&app);
}

/// Forgets a device and drops its connection at once.
#[tauri::command]
pub fn remote_remove(app: AppHandle, state: State<'_, Arc<Remote>>, id: String) -> Result<(), String> {
    state.db.with_conn(|c| store::remove(c, &id))?;
    state.tell(Some(&id), || Out::Close(Some("removed")));
    state.files.cancel_all(Some(&id));
    emit(&app);
    Ok(())
}

#[tauri::command]
pub fn files_get(state: State<'_, Arc<Remote>>) -> FilesView {
    state.files_view()
}

/// How many of `paths` are on their way to the phone (not folders).
#[tauri::command]
pub fn files_send(state: State<'_, Arc<Remote>>, phone: String, paths: Vec<String>) -> usize {
    state.files.send(&phone, &state.device_name(&phone), &paths)
}

#[tauri::command]
pub fn files_cancel(state: State<'_, Arc<Remote>>, id: String) {
    state.files.cancel(&id);
}

#[tauri::command]
pub fn files_clear(state: State<'_, Arc<Remote>>) {
    state.files.clear();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pair_url_reads_back_in_the_app() {
        let url = pair_url(&["192.168.1.20".into(), "10.0.0.5".into()], &[1; 32], &[2; 16], "Masaüstü PC");
        assert!(url.starts_with("duri://pair?v=1&h=192.168.1.20,10.0.0.5&p=47322&k=AQEB"), "{url}");
        assert!(url.ends_with("&n=Masa%C3%BCst%C3%BC%20PC"), "{url}");
        assert_eq!(hosts_of(&url), ["192.168.1.20", "10.0.0.5"]);
        assert!(qr_svg(&url).unwrap().starts_with("<?xml"));
    }

    /// The real server against the phone's real client (packages/protocol,
    /// run by vitest under Node): `cargo test --lib real_phone -- --ignored`.
    #[test]
    #[ignore]
    fn real_phone_pairs_and_resumes() {
        /// The volume at 0.5, and one method that works.
        struct FakeBridge;
        /// The meter as the fake sees it: (ever on, on now).
        static METER: Mutex<(bool, bool)> = Mutex::new((false, false));
        impl bridge::Bridge for FakeBridge {
            fn interest(&self, topic: &str, on: bool) {
                if topic == "audio.level" {
                    let mut m = METER.lock().unwrap();
                    *m = (m.0 || on, on);
                }
            }
            fn snapshot(&self, topic: &str) -> Option<serde_json::Value> {
                (topic == "volume").then(|| serde_json::json!({ "available": true, "level": 0.5, "muted": false }))
            }
            fn call(&self, method: &str, args: &serde_json::Value) -> Option<Result<serde_json::Value, String>> {
                match method {
                    "volume.set" if args["level"].is_number() => Some(Ok(serde_json::Value::Null)),
                    "volume.set" => Some(Err("badArgs".into())),
                    _ => None,
                }
            }
        }

        // Any free port: a fixed one may be taken.
        let test_port = TcpListener::bind(("0.0.0.0", 0)).unwrap().local_addr().unwrap().port();
        let db = Arc::new(Db::open_in_memory().unwrap());
        let files = files::Files::new(std::env::temp_dir().join("duri-e2e"), Box::new(|_| {}));
        let remote = Arc::new(Remote::new(db.clone(), "E2E PC".into(), Box::new(|| {}), Box::new(FakeBridge), files, std::env::temp_dir().join("duri-no-adb")).unwrap());
        {
            let mut s = remote.inner.lock().unwrap();
            s.enabled = true;
            s.generation = 1;
        }
        let listener = remote.clone();
        std::thread::spawn(move || listen(listener, 1, test_port));
        // Duri's volume moving: an event every 100 ms, for whoever subscribed.
        let ticker = remote.clone();
        std::thread::spawn(move || {
            while ticker.inner.lock().unwrap().generation == 1 {
                ticker.publish("volume", r#"{"available":true,"level":0.7,"muted":false}"#);
                ticker.publish("audio.level", "0.420");
                std::thread::sleep(Duration::from_millis(100));
            }
        });
        let code: [u8; 16] = crypto::random_bytes();
        let url = pair_url(&["127.0.0.1".into()], &remote.identity.public, &code, "E2E PC").replace("p=47322", &format!("p={test_port}"));
        remote.inner.lock().unwrap().offer =
            Some(Offer { code, expires: Instant::now() + PAIR_FOR, expires_at: 0, url: url.clone(), svg: String::new() });

        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
        let out = std::process::Command::new("cmd")
            .args(["/C", "pnpm", "vitest", "run", "packages/protocol/src/e2e.test.ts"])
            .current_dir(root)
            .env("DURI_E2E_URL", &url)
            .output()
            .unwrap();
        let text = String::from_utf8_lossy(&out.stdout);
        assert!(out.status.success() && text.contains("1 passed"), "{text}\n{}", String::from_utf8_lossy(&out.stderr));

        let devices = db.with_conn(store::list).unwrap();
        assert_eq!(devices.len(), 1);
        assert_eq!((devices[0].name.as_str(), devices[0].platform.as_str()), ("Test Phone", "test"));
        assert!(remote.inner.lock().unwrap().offer.is_none(), "the code is used up");
        // The meter ran while the phone listened, and stopped when it left.
        std::thread::sleep(Duration::from_millis(300));
        assert_eq!(*METER.lock().unwrap(), (true, false));
        remote.inner.lock().unwrap().generation = 2;
    }
}
