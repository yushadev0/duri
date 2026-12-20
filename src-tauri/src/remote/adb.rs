//! An Android phone or tablet on the cable. With USB debugging on, Google's
//! `adb` can forward a port of the phone to this PC ("reverse"), so the app
//! finds Duri at 127.0.0.1. adb runs as a small server on 5037; Duri talks
//! to it directly, whichever version it is, and starts its own copy only
//! when none is running (Android Studio users have one).
//!
//! Duri's copy is downloaded from Google on first use, after the person
//! agrees, into %LOCALAPPDATA%\Duri\adb.

use super::{Remote, PORT};
use serde::Serialize;
use std::io::{self, Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

const SERVER: SocketAddr = SocketAddr::new(std::net::IpAddr::V4(Ipv4Addr::LOCALHOST), 5037);
const LOOK_EVERY: Duration = Duration::from_secs(2);
const ANSWER: Duration = Duration::from_secs(5);

/// Platform-Tools 37.0.3, the stable one on 20 December 2026.
const PACKAGE_URL: &str = "https://dl.google.com/android/repository/platform-tools_r37.0.3-win.zip";
const PACKAGE_SHA256: &str = "89d108360a3bf2924d3bea837239edaccc22fd6ff5befd3787c4348a9fe4f09d";
pub const PACKAGE_BYTES: u64 = 8_188_601;
/// What Duri needs of it, and its license notices.
const FILES: [&str; 4] = ["adb.exe", "AdbWinApi.dll", "AdbWinUsbApi.dll", "NOTICE.txt"];

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum Tools {
    /// Not looked yet.
    Looking,
    Missing,
    Downloading { progress: f64 },
    Ready,
    Failed { error: String },
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Phone {
    name: String,
    /// "ready", "unauthorized" (it asks the person), "offline" or "failed".
    state: &'static str,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct View {
    tools: Tools,
    package_bytes: u64,
    phones: Vec<Phone>,
}

pub struct Adb {
    dir: PathBuf,
    on: AtomicBool,
    cancel: AtomicBool,
    /// The server is Duri's own, to be stopped with it.
    ours: AtomicBool,
    view: Mutex<View>,
}

impl Adb {
    pub fn new(dir: PathBuf) -> Self {
        Adb {
            dir,
            on: AtomicBool::new(false),
            cancel: AtomicBool::new(false),
            ours: AtomicBool::new(false),
            view: Mutex::new(View { tools: Tools::Looking, package_bytes: PACKAGE_BYTES, phones: Vec::new() }),
        }
    }

    pub fn view(&self) -> View {
        self.view.lock().unwrap().clone()
    }

    pub fn set_on(&self, on: bool) {
        self.on.store(on, Ordering::SeqCst);
    }

    /// True when that changed something.
    fn show(&self, tools: Tools, phones: Vec<Phone>) -> bool {
        let mut v = self.view.lock().unwrap();
        let next = View { tools, phones, ..v.clone() };
        let news = *v != next;
        *v = next;
        news
    }

    fn look(&self, server: SocketAddr) -> (Tools, Vec<Phone>) {
        let list = devices(server).or_else(|e| {
            let exe = self.dir.join("adb.exe");
            if !exe.is_file() {
                return Err(e);
            }
            start(&exe)?;
            self.ours.store(true, Ordering::SeqCst);
            devices(server)
        });
        match list {
            Ok(list) => {
                let phones = list
                    .into_iter()
                    .map(|(serial, state, name)| {
                        let state = match state.as_str() {
                            "device" => match forward(server, &serial) {
                                Ok(()) => "ready",
                                Err(e) => {
                                    log::debug!("cable: {name}: {e}");
                                    "failed"
                                }
                            },
                            "unauthorized" | "authorizing" => "unauthorized",
                            _ => "offline",
                        };
                        Phone { name, state }
                    })
                    .collect();
                (Tools::Ready, phones)
            }
            Err(e) if self.dir.join("adb.exe").is_file() => (Tools::Failed { error: e.to_string() }, Vec::new()),
            Err(_) => (Tools::Missing, Vec::new()),
        }
    }

    /// Takes the forwards back, and stops the server if it is Duri's.
    pub fn stop(&self) {
        // Nothing was set up unless a phone was shown.
        if !self.view.lock().unwrap().phones.is_empty() {
            for (serial, ..) in devices(SERVER).unwrap_or_default().into_iter().filter(|d| d.1 == "device") {
                let _ = reverse(SERVER, &serial, &format!("killforward:tcp:{PORT}"));
            }
        }
        if self.ours.swap(false, Ordering::SeqCst) {
            let _ = open(SERVER).and_then(|mut s| request(&mut s, "host:kill"));
        }
        self.show(Tools::Looking, Vec::new());
    }

    /// Downloads, checks and unpacks adb. Leaves nothing half-installed behind.
    fn install(&self, mut progress: impl FnMut(f64)) -> Result<(), String> {
        let parent = self.dir.parent().ok_or("no folder")?;
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        let zip = parent.join("adb-download.zip");
        let staging = parent.join("adb-new");
        let result = (|| {
            crate::http::download(PACKAGE_URL, &zip, |done, total| {
                progress((done as f64 / total.unwrap_or(PACKAGE_BYTES).max(1) as f64).min(1.0));
                !self.cancel.load(Ordering::SeqCst)
            })?;
            if !crate::apps::convert::tools::sha256_hex(&zip)?.eq_ignore_ascii_case(PACKAGE_SHA256) {
                return Err("the download is damaged (checksum mismatch)".to_string());
            }
            unpack(&zip, &staging)?;
            let _ = std::fs::remove_dir_all(&self.dir);
            std::fs::rename(&staging, &self.dir).map_err(|e| e.to_string())
        })();
        let _ = std::fs::remove_file(&zip);
        let _ = std::fs::remove_dir_all(&staging);
        result
    }
}

/// Only [`FILES`], flat: the package has a dozen more programs.
fn unpack(zip: &Path, dir: &Path) -> Result<(), String> {
    let file = std::fs::File::open(zip).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
    let _ = std::fs::remove_dir_all(dir);
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    for name in FILES {
        let mut entry = archive.by_name(&format!("platform-tools/{name}")).map_err(|e| format!("{name}: {e}"))?;
        let mut out = std::fs::File::create(dir.join(name)).map_err(|e| e.to_string())?;
        io::copy(&mut entry, &mut out).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn start(exe: &Path) -> io::Result<()> {
    use std::process::{Command, Stdio};
    let mut cmd = Command::new(exe);
    // No looking for phones on the network: the cable is all Duri wants.
    cmd.arg("start-server").env("ADB_MDNS", "0").stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    if crate::apps::convert::tools::hidden(&mut cmd).status()?.success() {
        Ok(())
    } else {
        Err(io::Error::other("adb didn't start"))
    }
}

// ---- adb's protocol: a hex length and a text, answered OKAY or FAIL ----

fn open(server: SocketAddr) -> io::Result<TcpStream> {
    let s = TcpStream::connect_timeout(&server, Duration::from_millis(400))?;
    s.set_read_timeout(Some(ANSWER))?;
    s.set_write_timeout(Some(ANSWER))?;
    Ok(s)
}

fn text(s: &mut TcpStream) -> io::Result<String> {
    let mut len = [0u8; 4];
    s.read_exact(&mut len)?;
    let len = std::str::from_utf8(&len).ok().and_then(|l| usize::from_str_radix(l, 16).ok()).ok_or_else(|| io::Error::other("not adb"))?;
    let mut body = vec![0u8; len];
    s.read_exact(&mut body)?;
    Ok(String::from_utf8_lossy(&body).into_owned())
}

fn okay(s: &mut TcpStream) -> io::Result<()> {
    let mut word = [0u8; 4];
    s.read_exact(&mut word)?;
    match &word {
        b"OKAY" => Ok(()),
        b"FAIL" => Err(io::Error::other(text(s).unwrap_or_default())),
        _ => Err(io::Error::other("not adb")),
    }
}

fn request(s: &mut TcpStream, what: &str) -> io::Result<()> {
    s.write_all(format!("{:04x}{what}", what.len()).as_bytes())?;
    okay(s)
}

/// A request to the phone itself, through the server.
fn reverse(server: SocketAddr, serial: &str, what: &str) -> io::Result<TcpStream> {
    let mut s = open(server)?;
    request(&mut s, &format!("host:transport:{serial}"))?;
    request(&mut s, &format!("reverse:{what}"))?;
    Ok(s)
}

/// (serial, state, name) of what is on a cable: no emulators, none on Wi-Fi.
fn devices(server: SocketAddr) -> io::Result<Vec<(String, String, String)>> {
    let mut s = open(server)?;
    request(&mut s, "host:devices-l")?;
    Ok(text(&mut s)?
        .lines()
        .filter_map(|line| {
            let mut words = line.split_whitespace();
            let (serial, state) = (words.next()?, words.next()?);
            if serial.starts_with("emulator-") || serial.contains(':') || serial.contains("._tcp") {
                return None;
            }
            let model = words.find_map(|w| w.strip_prefix("model:")).map(|m| m.replace('_', " "));
            Some((serial.into(), state.into(), model.unwrap_or_else(|| "Android".into())))
        })
        .collect())
}

/// Makes the phone's 127.0.0.1:47322 this PC's, unless it already is.
fn forward(server: SocketAddr, serial: &str) -> io::Result<()> {
    let port = format!("tcp:{PORT}");
    let there = text(&mut reverse(server, serial, "list-forward")?)?;
    // "(what it came through) tcp:47322 tcp:47322"
    if there.lines().any(|l| l.split_whitespace().rev().nth(1) == Some(port.as_str())) {
        return Ok(());
    }
    // One answer from the phone for the request, one for how it went.
    okay(&mut reverse(server, serial, &format!("forward:{port};{port}"))?)?;
    log::info!("cable: forwarded on an Android device");
    Ok(())
}

/// Forwards the port on every phone on the cable, while this and Duri Mobile are on.
pub fn watch(state: Arc<Remote>, generation: u64) {
    let mut running = false;
    while state.inner.lock().unwrap().generation == generation {
        let on = state.adb.on.load(Ordering::SeqCst);
        let downloading = matches!(state.adb.view().tools, Tools::Downloading { .. });
        if on && !downloading {
            let (tools, phones) = state.adb.look(SERVER);
            // A failed download stays on screen until it is tried again.
            let failed = matches!((&tools, state.adb.view().tools), (Tools::Missing, Tools::Failed { .. }));
            if !failed && !matches!(state.adb.view().tools, Tools::Downloading { .. }) && state.adb.show(tools, phones) {
                (state.changed)();
            }
        } else if !on && running {
            state.adb.stop();
            (state.changed)();
        }
        running = on;
        std::thread::sleep(LOOK_EVERY);
    }
    // Turned off and on again: the next watch has it now.
    if running && !state.inner.lock().unwrap().enabled {
        state.adb.stop();
    }
}

#[tauri::command]
pub fn remote_adb_install(state: tauri::State<'_, Arc<Remote>>) {
    let state = state.inner().clone();
    if matches!(state.adb.view().tools, Tools::Downloading { .. }) {
        return;
    }
    state.adb.cancel.store(false, Ordering::SeqCst);
    state.adb.show(Tools::Downloading { progress: 0.0 }, Vec::new());
    (state.changed)();
    std::thread::spawn(move || {
        let mut shown = 0;
        let result = state.adb.install(|p| {
            let percent = (p * 100.0) as u32;
            if percent > shown {
                shown = percent;
                state.adb.show(Tools::Downloading { progress: p }, Vec::new());
                (state.changed)();
            }
        });
        let tools = match result {
            Ok(()) => Tools::Looking,
            Err(_) if state.adb.cancel.load(Ordering::SeqCst) => Tools::Missing,
            Err(error) => Tools::Failed { error },
        };
        state.adb.show(tools, Vec::new());
        (state.changed)();
    });
}

#[tauri::command]
pub fn remote_adb_cancel(state: tauri::State<'_, Arc<Remote>>) {
    state.adb.cancel.store(true, Ordering::SeqCst);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    /// adb's server with a phone ready, one that asks, an emulator and one on Wi-Fi.
    fn fake(forwards: Arc<Mutex<Vec<String>>>) -> SocketAddr {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            for s in listener.incoming() {
                let mut s = s.unwrap();
                while let Ok(what) = text(&mut s) {
                    let said = |t: &str| format!("OKAY{:04x}{t}", t.len());
                    let reply = match what.as_str() {
                        "host:devices-l" => said(
                            "R58 device product:x model:Redmi_Note_12 device:x transport_id:1\nZZ9 unauthorized transport_id:2\nemulator-5554 device model:sdk\n192.168.1.5:5555 device model:Wifi\n",
                        ),
                        "host:transport:R58" => "OKAY".into(),
                        "reverse:list-forward" => said(&forwards.lock().unwrap().iter().map(|f| format!("UsbFfs {f}\n")).collect::<String>()),
                        "reverse:forward:tcp:47322;tcp:47322" => {
                            forwards.lock().unwrap().push("tcp:47322 tcp:47322".into());
                            "OKAYOKAY".into()
                        }
                        _ => "FAIL0002no".into(),
                    };
                    s.write_all(reply.as_bytes()).unwrap();
                }
            }
        });
        addr
    }

    #[test]
    fn forwards_phones_on_the_cable_once() {
        let forwards = Arc::default();
        let server = fake(Arc::clone(&forwards));
        let adb = Adb::new(std::env::temp_dir().join("duri-no-adb"));
        for _ in 0..2 {
            let (tools, phones) = adb.look(server);
            assert_eq!(tools, Tools::Ready);
            assert_eq!(phones, [Phone { name: "Redmi Note 12".into(), state: "ready" }, Phone { name: "Android".into(), state: "unauthorized" }]);
        }
        assert_eq!(forwards.lock().unwrap().len(), 1);
        assert_eq!(reverse(server, "gone", "list-forward").unwrap_err().to_string(), "no");
    }

    #[test]
    fn says_when_there_is_no_adb() {
        let closed = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap();
        assert_eq!(Adb::new(std::env::temp_dir().join("duri-no-adb")).look(closed).0, Tools::Missing);
    }

    /// Downloads the real package: `cargo test --lib real_adb -- --ignored`.
    #[test]
    #[ignore]
    fn real_adb_installs_and_runs() {
        let dir = std::env::temp_dir().join("duri-adb-test").join("adb");
        let adb = Adb::new(dir.clone());
        adb.install(|_| {}).unwrap();
        assert!(FILES.iter().all(|f| dir.join(f).is_file()));
        // Only its version: a server of the person's own may be running.
        let out = std::process::Command::new(dir.join("adb.exe")).arg("version").output().unwrap();
        assert!(String::from_utf8_lossy(&out.stdout).contains("37.0.3"));
        let _ = std::fs::remove_dir_all(dir.parent().unwrap());
    }
}
