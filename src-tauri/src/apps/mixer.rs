//! Each app's own volume and the sound outputs, for Duri Mobile: what the
//! Windows volume mixer shows. On demand: one thread looks twice a second,
//! and only while a phone shows a widget that needs it.
//!
//! An app is a program file; its sessions (a browser has several, and one
//! app may play on two outputs) are shown and set as one. Phones know an app
//! by a hash of its path, never the path.

use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::mpsc::{self, Sender};
use std::time::Duration;
use tauri::AppHandle;

pub const APPS: &str = "audio.apps";
pub const OUTPUTS: &str = "audio.outputs";
/// Windows' own sounds: a session without a program. The phone names it.
pub const SYSTEM: &str = "system";

const EVERY: Duration = Duration::from_millis(500);
/// An app that went quiet keeps its place in front for this long.
const RECENT: Duration = Duration::from_secs(5 * 60);

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct MixerApp {
    pub id: String,
    pub name: String,
    /// 0.0 – 1.0, of the master volume.
    pub level: f32,
    pub muted: bool,
    /// Has a stream open now.
    pub playing: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Output {
    pub id: String,
    pub name: String,
    /// The one Windows plays on.
    pub current: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Cmd {
    Level(String, f32),
    Mute(String, bool),
    Output(String),
    /// Look now: another topic was asked for.
    Wake,
}

#[derive(Default)]
struct State {
    apps: bool,
    outputs: bool,
    tx: Option<Sender<Cmd>>,
    last_apps: Option<Vec<MixerApp>>,
    last_outputs: Option<Vec<Output>>,
}

static STATE: Mutex<State> = Mutex::new(State { apps: false, outputs: false, tx: None, last_apps: None, last_outputs: None });
/// An app's id → its program file, for its icon.
static PATHS: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);

/// What a topic last said, while a phone listens.
pub fn last(topic: &str) -> Option<serde_json::Value> {
    let s = STATE.lock().ok()?;
    match topic {
        APPS => s.last_apps.as_ref().and_then(|v| serde_json::to_value(v).ok()),
        OUTPUTS => s.last_outputs.as_ref().and_then(|v| serde_json::to_value(v).ok()),
        _ => None,
    }
}

/// Whether any phone needs `topic` now.
pub fn set_remote(app: &AppHandle, topic: &str, on: bool) {
    let Ok(mut s) = STATE.lock() else { return };
    let flag = if topic == APPS { &mut s.apps } else { &mut s.outputs };
    if *flag == on {
        return;
    }
    *flag = on;
    if !on {
        if topic == APPS { s.last_apps = None } else { s.last_outputs = None }
    }
    if !s.apps && !s.outputs {
        // Its channel closes and the thread ends.
        s.tx = None;
    } else if let Some(tx) = &s.tx {
        let _ = tx.send(Cmd::Wake);
    } else {
        let (tx, rx) = mpsc::channel();
        #[cfg(windows)]
        {
            let app = app.clone();
            if std::thread::Builder::new().name("duri-mixer".into()).spawn(move || win::work(app, rx)).is_ok() {
                s.tx = Some(tx);
            }
        }
        #[cfg(not(windows))]
        let _ = (app, tx, rx);
    }
}

/// Phones only send these from a widget that shows the mixer, so it runs.
pub fn send(cmd: Cmd) -> Result<(), String> {
    let s = STATE.lock().map_err(|e| e.to_string())?;
    s.tx.as_ref().and_then(|tx| tx.send(cmd).ok()).ok_or_else(|| "failed".into())
}

/// The outputs, for a one-time look. On a thread of its own: it starts COM.
#[cfg(windows)]
pub fn outputs_now() -> Vec<Output> {
    win::init_com();
    win::Mixer::new().map(|m| m.outputs()).unwrap_or_default()
}

/// Switches the output without the mixer running.
#[cfg(windows)]
pub fn choose_now(id: &str) -> Result<(), String> {
    win::init_com();
    win::Mixer::new().map_err(|e| e.to_string())?.choose(id)?;
    crate::apps::volume::device_changed();
    Ok(())
}

/// An app's icon as a PNG data URL, for an id the mixer has shown.
pub fn icon(id: &str) -> Option<String> {
    let path = PATHS.lock().ok()?.as_ref()?.get(id)?.clone();
    #[cfg(windows)]
    return crate::remote::deck::shell::icon(&path);
    #[cfg(not(windows))]
    {
        let _ = path;
        None
    }
}

/// The same on every run, so a widget can keep to one app.
fn id_of(path: &str) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(path.to_lowercase().as_bytes()).iter().take(8).map(|b| format!("{b:02x}")).collect()
}

/// One stream of an app, as Windows has it.
#[derive(Clone, Debug)]
struct Session {
    id: String,
    name: String,
    level: f32,
    muted: bool,
    playing: bool,
}

/// Sessions added up to apps: those heard lately first, then by name. The
/// level is the loudest one's, and an app is muted when all of it is.
fn group(sessions: Vec<Session>, recent: impl Fn(&str) -> bool) -> Vec<MixerApp> {
    let mut apps: Vec<MixerApp> = Vec::new();
    for s in sessions {
        let level = (s.level.clamp(0.0, 1.0) * 100.0).round() / 100.0;
        match apps.iter_mut().find(|a| a.id == s.id) {
            Some(a) => {
                a.level = a.level.max(level);
                a.muted &= s.muted;
                a.playing |= s.playing;
            }
            None => apps.push(MixerApp { id: s.id, name: s.name, level, muted: s.muted, playing: s.playing }),
        }
    }
    apps.sort_by_cached_key(|a| (!(a.playing || recent(&a.id)), a.id == SYSTEM, a.name.to_lowercase(), a.id.clone()));
    apps
}

#[cfg(windows)]
mod win {
    use super::*;
    use std::sync::mpsc::{Receiver, RecvTimeoutError};
    use std::time::Instant;
    use windows::Win32::Foundation::{PROPERTYKEY, S_OK};
    use windows::Win32::Media::Audio::{
        AudioSessionStateActive, AudioSessionStateExpired, DEVICE_STATE_ACTIVE, ERole, IAudioSessionControl2, IAudioSessionManager2, IMMDevice, IMMDeviceEnumerator,
        ISimpleAudioVolume, MMDeviceEnumerator, eCommunications, eConsole, eMultimedia, eRender,
    };
    use windows::Win32::System::Com::{CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, STGM_READ};
    use windows::core::{GUID, HRESULT, HSTRING, IUnknown, IUnknown_Vtbl, Interface, PCWSTR, PWSTR, Result};

    /// PKEY_Device_FriendlyName: "Speakers (Realtek(R) Audio)".
    const FRIENDLY_NAME: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0xa45c254e_df1c_4efd_8020_67d146a850e0), pid: 14 };

    /// Windows has no documented way to choose the output. This is the
    /// interface its own sound settings use, the same since Windows 7; only
    /// the last method here is called, the others keep its place.
    #[windows::core::interface("f8679f50-850a-41cf-9c72-430f290290c8")]
    unsafe trait IPolicyConfig: IUnknown {
        unsafe fn get_mix_format(&self) -> HRESULT;
        unsafe fn get_device_format(&self) -> HRESULT;
        unsafe fn reset_device_format(&self) -> HRESULT;
        unsafe fn set_device_format(&self) -> HRESULT;
        unsafe fn get_processing_period(&self) -> HRESULT;
        unsafe fn set_processing_period(&self) -> HRESULT;
        unsafe fn get_share_mode(&self) -> HRESULT;
        unsafe fn set_share_mode(&self) -> HRESULT;
        unsafe fn get_property_value(&self) -> HRESULT;
        unsafe fn set_property_value(&self) -> HRESULT;
        unsafe fn set_default_endpoint(&self, device: PCWSTR, role: ERole) -> HRESULT;
    }
    const POLICY_CONFIG: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);

    fn taken(text: PWSTR) -> String {
        unsafe {
            let out = text.to_string().unwrap_or_default();
            CoTaskMemFree(Some(text.0 as *const _));
            out
        }
    }

    pub struct Mixer {
        devices: IMMDeviceEnumerator,
        /// A process's program, and a program's name: neither changes.
        programs: HashMap<u32, Option<String>>,
        names: HashMap<String, String>,
        heard: HashMap<String, Instant>,
    }

    impl Mixer {
        pub fn new() -> Result<Self> {
            let devices = unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)? };
            Ok(Mixer { devices, programs: HashMap::new(), names: HashMap::new(), heard: HashMap::new() })
        }

        fn active(&self) -> Vec<(String, IMMDevice)> {
            let list = || -> Result<Vec<(String, IMMDevice)>> {
                unsafe {
                    let found = self.devices.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
                    (0..found.GetCount()?)
                        .map(|i| {
                            let device = found.Item(i)?;
                            Ok((taken(device.GetId()?), device))
                        })
                        .collect()
                }
            };
            list().unwrap_or_default()
        }

        fn current(&self, role: ERole) -> Option<String> {
            unsafe { self.devices.GetDefaultAudioEndpoint(eRender, role).and_then(|d| d.GetId()).ok().map(taken) }
        }

        pub fn outputs(&self) -> Vec<Output> {
            let current = self.current(eMultimedia);
            self.active()
                .into_iter()
                .map(|(id, device)| {
                    let name = unsafe { device.OpenPropertyStore(STGM_READ).and_then(|p| p.GetValue(&FRIENDLY_NAME)) }.map(|v| v.to_string()).unwrap_or_default();
                    Output { current: current.as_ref() == Some(&id), id, name }
                })
                .collect()
        }

        pub fn choose(&self, id: &str) -> std::result::Result<(), String> {
            if !self.active().iter().any(|(d, _)| d == id) {
                return Err("no such output".into());
            }
            // Calls follow only if they were on the same one; a headset chosen for them stays.
            let together = self.current(eCommunications) == self.current(eMultimedia);
            let id = HSTRING::from(id);
            unsafe {
                let policy: IPolicyConfig = CoCreateInstance(&POLICY_CONFIG, None, CLSCTX_ALL).map_err(|e| e.to_string())?;
                for role in [eConsole, eMultimedia].into_iter().chain(together.then_some(eCommunications)) {
                    policy.set_default_endpoint(PCWSTR(id.as_ptr()), role).ok().map_err(|e| e.to_string())?;
                }
            }
            Ok(())
        }

        /// Every session that isn't over, with the handle that sets it.
        fn sessions(&mut self) -> Vec<(Session, ISimpleAudioVolume)> {
            let mut out = Vec::new();
            for (_, device) in self.active() {
                let _ = self.sessions_on(&device, &mut out);
            }
            out
        }

        fn sessions_on(&mut self, device: &IMMDevice, out: &mut Vec<(Session, ISimpleAudioVolume)>) -> Result<()> {
            unsafe {
                let found = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None)?.GetSessionEnumerator()?;
                for i in 0..found.GetCount()? {
                    let Ok(control) = found.GetSession(i).and_then(|s| s.cast::<IAudioSessionControl2>()) else { continue };
                    let state = control.GetState().unwrap_or(AudioSessionStateExpired);
                    if state == AudioSessionStateExpired {
                        continue;
                    }
                    let (id, name) = if control.IsSystemSoundsSession() == S_OK {
                        (SYSTEM.to_string(), String::new())
                    } else {
                        let Some(found) = control.GetProcessId().ok().and_then(|pid| self.program(pid)) else { continue };
                        found
                    };
                    let Ok(volume) = control.cast::<ISimpleAudioVolume>() else { continue };
                    let (Ok(level), Ok(muted)) = (volume.GetMasterVolume(), volume.GetMute()) else { continue };
                    out.push((Session { id, name, level, muted: muted.as_bool(), playing: state == AudioSessionStateActive }, volume));
                }
            }
            Ok(())
        }

        /// The app behind a process: its id and name. Not Duri itself.
        fn program(&mut self, pid: u32) -> Option<(String, String)> {
            if pid == 0 || pid == std::process::id() {
                return None;
            }
            let path = self.programs.entry(pid).or_insert_with(|| crate::apps::music_player::win::exe_of(pid)).clone()?;
            let id = id_of(&path);
            let name = self.names.entry(id.clone()).or_insert_with(|| {
                if let Ok(mut paths) = PATHS.lock() {
                    paths.get_or_insert_default().insert(id.clone(), path.clone());
                }
                crate::apps::privacy::app_name(&path)
            });
            Some((id, name.clone()))
        }

        pub fn apps(&mut self) -> Vec<MixerApp> {
            let sessions: Vec<Session> = self.sessions().into_iter().map(|(s, _)| s).collect();
            // Process ids are used again: don't keep those that are gone.
            if self.programs.len() > 200 {
                self.programs.clear();
            }
            for s in sessions.iter().filter(|s| s.playing) {
                self.heard.insert(s.id.clone(), Instant::now());
            }
            group(sessions, |id| self.heard.get(id).is_some_and(|at| at.elapsed() < RECENT))
        }

        pub fn set(&mut self, id: &str, set: impl Fn(&ISimpleAudioVolume) -> Result<()>) {
            for (session, volume) in self.sessions() {
                if session.id == id && let Err(e) = set(&volume) {
                    log::warn!("mixer: couldn't set an app's volume: {e}");
                }
            }
        }
    }

    /// Only the last of a drag's many levels for an app matters.
    pub fn settle(cmds: Vec<Cmd>) -> Vec<Cmd> {
        let mut out: Vec<Cmd> = Vec::new();
        for cmd in cmds {
            if let Cmd::Level(id, _) = &cmd {
                out.retain(|c| !matches!(c, Cmd::Level(other, _) if other == id));
            }
            out.push(cmd);
        }
        out
    }

    fn run(mixer: &mut Mixer, cmd: Cmd) {
        match cmd {
            Cmd::Level(id, level) => mixer.set(&id, |v| unsafe {
                v.SetMasterVolume(level.clamp(0.0, 1.0), std::ptr::null())?;
                // Turning it up should be heard.
                if level > 0.0 { v.SetMute(false, std::ptr::null()) } else { Ok(()) }
            }),
            Cmd::Mute(id, muted) => mixer.set(&id, |v| unsafe { v.SetMute(muted, std::ptr::null()) }),
            Cmd::Output(id) => match mixer.choose(&id) {
                Ok(()) => crate::apps::volume::device_changed(),
                Err(e) => log::warn!("mixer: couldn't change the output: {e}"),
            },
            Cmd::Wake => {}
        }
    }

    /// The topic's new value, when it is wanted and changed.
    fn news<T: PartialEq + Serialize>(now: T, last: &mut Option<T>) -> Option<String> {
        if last.as_ref() == Some(&now) {
            return None;
        }
        let json = serde_json::to_string(&now).ok();
        *last = Some(now);
        json
    }

    pub fn init_com() {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
    }

    pub fn work(app: AppHandle, rx: Receiver<Cmd>) {
        init_com();
        match Mixer::new() {
            Ok(mut mixer) => watch(&app, &rx, &mut mixer),
            Err(e) => {
                log::warn!("mixer: {e}");
                // Until nobody asks any more, so the next one tries again.
                while rx.recv().is_ok() {}
            }
        }
        unsafe { CoUninitialize() };
    }

    fn watch(app: &AppHandle, rx: &Receiver<Cmd>, mixer: &mut Mixer) {
        let mut wait = Duration::ZERO;
        loop {
            match rx.recv_timeout(wait) {
                Ok(cmd) => {
                    for cmd in settle(std::iter::once(cmd).chain(rx.try_iter()).collect()) {
                        run(mixer, cmd);
                    }
                }
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => return,
            }
            wait = EVERY;
            let Ok((apps, outputs)) = STATE.lock().map(|s| (s.apps, s.outputs)) else { return };
            let apps = apps.then(|| mixer.apps());
            let outputs = outputs.then(|| mixer.outputs());
            let (apps, outputs) = {
                let Ok(mut s) = STATE.lock() else { return };
                // Stopped meanwhile: nothing may stay behind as the last value.
                let apps = apps.filter(|_| s.apps).and_then(|v| news(v, &mut s.last_apps));
                let outputs = outputs.filter(|_| s.outputs).and_then(|v| news(v, &mut s.last_outputs));
                (apps, outputs)
            };
            // Not under our lock: publishing takes the connections' lock, and they take ours.
            for (topic, json) in [(APPS, apps), (OUTPUTS, outputs)] {
                if let Some(json) = json {
                    crate::remote::publish(app, topic, &json);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn session(id: &str, level: f32, muted: bool, playing: bool) -> Session {
        Session { id: id.into(), name: id.to_uppercase(), level, muted, playing }
    }

    #[test]
    fn sessions_of_one_app_are_one() {
        let apps = group(vec![session("b", 0.3, true, false), session("b", 0.801, false, true)], |_| false);
        assert_eq!(apps, vec![MixerApp { id: "b".into(), name: "B".into(), level: 0.8, muted: false, playing: true }]);
    }

    #[test]
    fn heard_lately_comes_first_and_system_last_of_its_kind() {
        let all = vec![session("a", 1.0, false, false), session(SYSTEM, 1.0, false, true), session("z", 1.0, false, true), session("m", 1.0, false, false)];
        let ids: Vec<String> = group(all, |id| id == "m").into_iter().map(|a| a.id).collect();
        assert_eq!(ids, ["m", "z", SYSTEM, "a"]);
    }

    #[test]
    fn ids_hide_the_path_and_stay() {
        let id = id_of(r"C:\Program Files\App\app.exe");
        assert_eq!(id.len(), 16);
        assert_eq!(id, id_of(r"c:\program files\app\APP.EXE"));
        assert_ne!(id, id_of(r"C:\Program Files\App\other.exe"));
    }

    #[cfg(windows)]
    #[test]
    fn a_drag_is_its_last_level() {
        let level = |id: &str, l: f32| Cmd::Level(id.into(), l);
        let cmds = vec![level("a", 0.1), level("b", 0.5), Cmd::Mute("a".into(), true), level("a", 0.4)];
        assert_eq!(win::settle(cmds), vec![level("b", 0.5), Cmd::Mute("a".into(), true), level("a", 0.4)]);
    }

    /// Lists this PC's apps and outputs, and chooses the output it is on already.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn real_mixer() {
        unsafe {
            let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
        }
        let mut mixer = win::Mixer::new().unwrap();
        let apps = mixer.apps();
        let before = mixer.outputs();
        println!("{apps:#?}\n{before:#?}");
        for a in apps.iter().filter(|a| a.id != SYSTEM) {
            println!("{}: icon of {:?} characters", a.name, icon(&a.id).map(|i| i.len()));
            // The level it has: nothing to hear.
            mixer.set(&a.id, |v| unsafe { v.SetMasterVolume(v.GetMasterVolume()?, std::ptr::null()) });
        }
        let current = before.iter().find(|o| o.current).expect("an output");
        assert!(!current.name.is_empty());
        mixer.choose(&current.id).unwrap();
        assert_eq!(mixer.outputs(), before);
        assert!(mixer.choose("{nothing}").is_err());
    }
}
