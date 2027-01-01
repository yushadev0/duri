//! `system.fps`: frames a second of each app that draws with Direct3D, for the
//! Deck's FPS widget. On demand, like `system.stats`: nothing is traced unless
//! a phone shows one.
//!
//! Counted from the Present calls that DXGI (Direct3D 10–12, and Vulkan or
//! OpenGL drawn through it, as NVIDIA's and AMD's drivers do by default) and
//! Direct3D 9 report through ETW, the way PresentMon counts them.
//! shortcut: no DxgKrnl events, so Vulkan or OpenGL presenting on its own isn't seen; add them if people miss a game.
//!
//! Windows lets only administrators start or read such a trace (per-user ETW
//! rights given with EventAccessControl were refused on 1 January 2027, both
//! for starting and for reading). So a helper does it: this same program run
//! with `--fps-helper` by a scheduled task with the highest rights, made once
//! behind a UAC prompt (`ask`). Duri itself stays unelevated: it starts the
//! task, which needs no prompt, and reads the helper's counts on a local
//! socket. The helper traces only while Duri is connected and exits when it
//! goes.

use serde::Serialize;
use std::sync::Mutex;
use tauri::AppHandle;

pub const TOPIC: &str = "system.fps";
/// The argument the scheduled task runs this program with.
pub const HELPER_ARG: &str = "--fps-helper";
/// The helper listens here, on this PC only.
const PORT: u16 = 47323;
const TASK: &str = "Duri FPS";

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct App {
    /// "Cyberpunk2077.exe"
    pub name: String,
    pub fps: u16,
    /// Its window is the one in front.
    pub foreground: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Fps {
    /// False until the helper's task is made: the phone offers to ask for it.
    pub allowed: bool,
    /// Those drawing now, the fastest first.
    pub apps: Vec<App>,
}

struct State {
    on: bool,
    generation: u64,
    last: Option<Fps>,
}

static STATE: Mutex<State> = Mutex::new(State { on: false, generation: 0, last: None });

pub fn last() -> Option<serde_json::Value> {
    STATE.lock().ok()?.last.as_ref().and_then(|s| serde_json::to_value(s).ok())
}

/// Whether any phone shows an FPS widget now.
pub fn set_remote(app: &AppHandle, on: bool) {
    let Ok(mut s) = STATE.lock() else { return };
    if s.on == on {
        return;
    }
    s.on = on;
    s.generation += 1;
    s.last = None;
    #[cfg(windows)]
    if on {
        let (app, generation) = (app.clone(), s.generation);
        if std::thread::Builder::new().name("duri-fps".into()).spawn(move || win::work(app, generation)).is_err() {
            s.on = false;
        }
    }
    #[cfg(not(windows))]
    let _ = app;
}

/// One app's number: the largest of its processes (a browser's GPU process
/// draws for all its tabs), and whether any of them is in front.
pub fn group(counts: impl IntoIterator<Item = (String, u32, bool)>) -> Vec<App> {
    let mut apps: Vec<App> = Vec::new();
    for (name, n, foreground) in counts {
        let fps = n.min(u16::MAX as u32) as u16;
        match apps.iter_mut().find(|a| a.name.eq_ignore_ascii_case(&name)) {
            Some(a) => {
                a.fps = a.fps.max(fps);
                a.foreground |= foreground;
            }
            None => apps.push(App { name, fps, foreground }),
        }
    }
    apps.retain(|a| a.fps > 0);
    apps.sort_by(|a, b| b.fps.cmp(&a.fps).then_with(|| a.name.cmp(&b.name)));
    apps
}

/// The helper's one line a second: `[[pid, "name.exe", presents], …]`.
pub fn parse_line(line: &str) -> Option<Vec<(u32, String, u32)>> {
    serde_json::from_str(line).ok()
}

#[cfg(windows)]
pub use win::{ask, helper};

/// Settings › Duri Mobile: whether the helper's task is there (any Duri's).
#[tauri::command]
pub async fn fps_task_get() -> bool {
    #[cfg(windows)]
    return tauri::async_runtime::spawn_blocking(win::task_exists).await.unwrap_or(false);
    #[cfg(not(windows))]
    false
}

/// Removes the helper's task, behind a UAC prompt when Windows wants one.
/// "declined" when the person says no. The next FPS widget asks again.
#[tauri::command]
pub async fn fps_task_remove() -> Result<(), String> {
    #[cfg(windows)]
    return tauri::async_runtime::spawn_blocking(win::remove_task).await.map_err(|e| e.to_string())?;
    #[cfg(not(windows))]
    Ok(())
}

#[cfg(windows)]
mod win {
    use super::{Fps, HELPER_ARG, PORT, STATE, TASK, TOPIC, group, parse_line};
    use std::collections::HashMap;
    use std::io::{BufRead, BufReader, Write};
    use std::net::{Ipv4Addr, TcpListener, TcpStream};
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    use std::sync::Mutex;
    use std::time::{Duration, Instant};
    use tauri::AppHandle;
    use windows::Win32::Foundation::{CloseHandle, ERROR_ALREADY_EXISTS, ERROR_SUCCESS, WAIT_OBJECT_0};
    use windows::Win32::System::Diagnostics::Etw::*;
    use windows::Win32::System::Threading::{GetExitCodeProcess, INFINITE, WaitForSingleObject};
    use windows::Win32::UI::Shell::{SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW, ShellExecuteExW};
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId, SW_HIDE};
    use windows::core::{GUID, HSTRING, PCWSTR, PWSTR, w};

    const SESSION: &str = "Duri FPS";
    const SESSION_GUID: GUID = GUID::from_u128(0x6f2d1c8a_4b7e_4d3a_9c51_0e8a7d2b5f14);
    const DXGI: GUID = GUID::from_u128(0xca11c036_0102_4a2d_a6ad_f03cfed5d3c9);
    const D3D9: GUID = GUID::from_u128(0x783aca0a_790e_4d7f_8451_aa850511c6b9);
    /// DXGI's Present_Start and PresentMultiplaneOverlay_Start; D3D9's Present_Start.
    const DXGI_PRESENTS: [u16; 2] = [42, 55];
    const D3D9_PRESENT: u16 = 1;
    const EVERY: Duration = Duration::from_secs(1);
    /// Until the task is there and the helper answers, try again this often.
    const RETRY: Duration = Duration::from_secs(3);
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    // -----------------------------------------------------------------------
    // Duri's side, unelevated

    fn schtasks(args: &[&str]) -> Option<std::process::Output> {
        Command::new("schtasks.exe").args(args).creation_flags(CREATE_NO_WINDOW).output().ok()
    }

    /// The task runs this very program: a task left by another install, or
    /// by a Duri since moved, counts as none.
    fn task_is_ours() -> bool {
        let Some(out) = schtasks(&["/query", "/tn", TASK, "/xml"]) else { return false };
        if !out.status.success() {
            return false;
        }
        // The XML comes as UTF-16 or the console's code page, depending.
        let xml = if out.stdout.starts_with(&[0xff, 0xfe]) {
            String::from_utf16_lossy(&out.stdout[2..].chunks(2).map(|c| u16::from_le_bytes([c[0], *c.get(1).unwrap_or(&0)])).collect::<Vec<_>>())
        } else {
            String::from_utf8_lossy(&out.stdout).into_owned()
        };
        let Ok(exe) = std::env::current_exe() else { return false };
        xml.to_lowercase().contains(&exe.to_string_lossy().to_lowercase())
    }

    fn connect() -> Option<TcpStream> {
        let tcp = TcpStream::connect_timeout(&(Ipv4Addr::LOCALHOST, PORT).into(), Duration::from_millis(300)).ok()?;
        tcp.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
        Some(tcp)
    }

    /// The helper, started by its task if it isn't running yet.
    fn reach_helper() -> Option<TcpStream> {
        if let Some(tcp) = connect() {
            return Some(tcp);
        }
        schtasks(&["/run", "/tn", TASK]).filter(|o| o.status.success())?;
        let until = Instant::now() + Duration::from_secs(8);
        while Instant::now() < until {
            std::thread::sleep(Duration::from_millis(250));
            if let Some(tcp) = connect() {
                return Some(tcp);
            }
        }
        None
    }

    fn foreground_pid() -> u32 {
        let mut pid = 0;
        unsafe { GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut pid)) };
        pid
    }

    fn publish(app: &AppHandle, generation: u64, fps: Fps) -> bool {
        let Ok(json) = serde_json::to_string(&fps) else { return true };
        match STATE.lock() {
            Ok(mut s) if s.generation == generation => s.last = Some(fps),
            _ => return false,
        }
        crate::remote::publish(app, TOPIC, &json);
        true
    }

    fn current(generation: u64) -> bool {
        STATE.lock().is_ok_and(|s| s.generation == generation)
    }

    fn wait(generation: u64, d: Duration) -> bool {
        let until = Instant::now() + d;
        while Instant::now() < until {
            std::thread::sleep(Duration::from_millis(200));
            if !current(generation) {
                return false;
            }
        }
        true
    }

    pub fn work(app: AppHandle, generation: u64) {
        while current(generation) {
            let allowed = task_is_ours();
            let helper = if allowed { reach_helper() } else { None };
            let Some(tcp) = helper else {
                if !publish(&app, generation, Fps { allowed, apps: vec![] }) || !wait(generation, RETRY) {
                    return;
                }
                continue;
            };
            // Each line is a second of presents; a gap ends the helper.
            for line in BufReader::new(tcp).lines() {
                let Some(counts) = line.ok().as_deref().and_then(parse_line) else { break };
                let front = foreground_pid();
                let apps = group(counts.into_iter().map(|(pid, name, n)| (name, n, pid == front)));
                if !publish(&app, generation, Fps { allowed: true, apps }) {
                    // Dropping the connection stops the helper.
                    return;
                }
            }
            if !wait(generation, RETRY) {
                return;
            }
        }
    }

    /// Makes the helper's task behind a UAC prompt, and waits for the answer.
    /// "declined" when the person says no.
    pub fn ask() -> Result<(), String> {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        // The task runs with the highest rights this user has, only while they are signed in.
        elevated_schtasks(&format!(r#"/create /f /tn "{TASK}" /sc onlogon /rl highest /it /tr "\"{}\" {HELPER_ARG}""#, exe.display()))
    }

    pub fn task_exists() -> bool {
        schtasks(&["/query", "/tn", TASK]).is_some_and(|o| o.status.success())
    }

    pub fn remove_task() -> Result<(), String> {
        if !task_exists() || schtasks(&["/delete", "/f", "/tn", TASK]).is_some_and(|o| o.status.success()) {
            return Ok(());
        }
        // A task with the highest rights may only be removed by an administrator.
        elevated_schtasks(&format!(r#"/delete /f /tn "{TASK}""#))
    }

    /// schtasks.exe behind a UAC prompt, waited for.
    fn elevated_schtasks(args: &str) -> Result<(), String> {
        let (file, args) = (HSTRING::from("schtasks.exe"), HSTRING::from(args));
        let mut info = SHELLEXECUTEINFOW {
            cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_NOCLOSEPROCESS,
            lpVerb: w!("runas"),
            lpFile: PCWSTR(file.as_ptr()),
            lpParameters: PCWSTR(args.as_ptr()),
            nShow: SW_HIDE.0,
            ..Default::default()
        };
        unsafe {
            ShellExecuteExW(&mut info).map_err(|_| "declined".to_string())?;
            let mut code = 1u32;
            let done = WaitForSingleObject(info.hProcess, INFINITE) == WAIT_OBJECT_0 && GetExitCodeProcess(info.hProcess, &mut code).is_ok();
            let _ = CloseHandle(info.hProcess);
            if done && code == 0 { Ok(()) } else { Err("failed".into()) }
        }
    }

    // -----------------------------------------------------------------------
    // The helper, elevated

    /// Presents per process since the last second, filled by the trace's thread.
    static COUNTS: Mutex<Option<HashMap<u32, u32>>> = Mutex::new(None);

    unsafe extern "system" fn on_event(record: *mut EVENT_RECORD) {
        let Some(r) = (unsafe { record.as_ref() }) else { return };
        let h = &r.EventHeader;
        let id = h.EventDescriptor.Id;
        let present = (h.ProviderId == DXGI && DXGI_PRESENTS.contains(&id)) || (h.ProviderId == D3D9 && id == D3D9_PRESENT);
        if present && let Ok(mut c) = COUNTS.lock() {
            *c.get_or_insert_with(HashMap::new).entry(h.ProcessId).or_default() += 1;
        }
    }

    /// EVENT_TRACE_PROPERTIES with room after it for the session's name.
    fn properties() -> Vec<u64> {
        let size = size_of::<EVENT_TRACE_PROPERTIES>() + 2 * (SESSION.len() + 1);
        let mut buf = vec![0u64; size.div_ceil(8)];
        let p = buf.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES;
        unsafe {
            (*p).Wnode.BufferSize = size as u32;
            (*p).Wnode.Flags = WNODE_FLAG_TRACED_GUID;
            (*p).Wnode.Guid = SESSION_GUID;
            (*p).Wnode.ClientContext = 1;
            (*p).LogFileMode = EVENT_TRACE_REAL_TIME_MODE;
            (*p).BufferSize = 64;
            (*p).FlushTimer = 1;
            (*p).LoggerNameOffset = size_of::<EVENT_TRACE_PROPERTIES>() as u32;
        }
        buf
    }

    fn stop_session() {
        let mut p = properties();
        unsafe {
            let _ = ControlTraceW(CONTROLTRACE_HANDLE::default(), &HSTRING::from(SESSION), p.as_mut_ptr().cast(), EVENT_TRACE_CONTROL_STOP);
        }
    }

    /// The session, with both providers on (stopped by its name).
    fn start_session() -> Result<(), String> {
        let mut handle = CONTROLTRACE_HANDLE::default();
        let name = HSTRING::from(SESSION);
        let mut p = properties();
        let mut e = unsafe { StartTraceW(&mut handle, &name, p.as_mut_ptr().cast()) };
        if e == ERROR_ALREADY_EXISTS {
            // Left behind by a helper that didn't end well.
            stop_session();
            p = properties();
            e = unsafe { StartTraceW(&mut handle, &name, p.as_mut_ptr().cast()) };
        }
        if e != ERROR_SUCCESS {
            return Err(format!("StartTrace {e:?}"));
        }
        for provider in [DXGI, D3D9] {
            let e = unsafe { EnableTraceEx2(handle, &provider, EVENT_CONTROL_CODE_ENABLE_PROVIDER.0, 4, u64::MAX, 0, 0, None) };
            if e != ERROR_SUCCESS {
                stop_session();
                return Err(format!("EnableTrace {e:?}"));
            }
        }
        Ok(())
    }

    /// Reads the session on its own thread until it is stopped.
    fn consume() -> Option<std::thread::JoinHandle<()>> {
        let mut name: Vec<u16> = SESSION.encode_utf16().chain([0]).collect();
        let mut log = EVENT_TRACE_LOGFILEW { LoggerName: PWSTR(name.as_mut_ptr()), ..Default::default() };
        log.Anonymous1.ProcessTraceMode = PROCESS_TRACE_MODE_REAL_TIME | PROCESS_TRACE_MODE_EVENT_RECORD;
        log.Anonymous2.EventRecordCallback = Some(on_event);
        let trace = unsafe { OpenTraceW(&mut log) };
        if trace.Value == u64::MAX {
            return None;
        }
        std::thread::Builder::new()
            .name("duri-fps-trace".into())
            .spawn(move || unsafe {
                let _ = ProcessTrace(&[trace], None, None);
                let _ = CloseTrace(trace);
            })
            .ok()
    }

    fn file_name(path: &str) -> String {
        path.rsplit(['\\', '/']).next().unwrap_or(path).to_string()
    }

    /// `duri.exe --fps-helper`, run by the task: traces while one Duri is
    /// connected, sending a line a second, and exits when it goes or when
    /// nobody comes. Another helper already listening makes this one leave.
    pub fn helper() -> i32 {
        // A debug build is a console program: let its window go. Release builds have none.
        #[cfg(debug_assertions)]
        unsafe {
            let _ = windows::Win32::System::Console::FreeConsole();
        }
        let Ok(listener) = TcpListener::bind((Ipv4Addr::LOCALHOST, PORT)) else { return 0 };
        let _ = listener.set_nonblocking(true);
        let until = Instant::now() + Duration::from_secs(15);
        let mut tcp = loop {
            match listener.accept() {
                Ok((tcp, _)) => break tcp,
                Err(_) if Instant::now() < until => std::thread::sleep(Duration::from_millis(100)),
                Err(_) => return 0,
            }
        };
        drop(listener);
        let _ = tcp.set_nonblocking(false);
        if start_session().is_err() {
            return 1;
        }
        if let Ok(mut c) = COUNTS.lock() {
            *c = Some(HashMap::new());
        }
        let reader = consume();
        let mut names: HashMap<u32, String> = HashMap::new();
        let mut last = Instant::now();
        while reader.as_ref().is_some_and(|r| !r.is_finished()) {
            std::thread::sleep(EVERY);
            let counts = COUNTS.lock().ok().and_then(|mut c| c.replace(HashMap::new())).unwrap_or_default();
            let seconds = last.elapsed().as_secs_f64().max(0.001);
            last = Instant::now();
            if names.len() > 256 {
                names.clear();
            }
            let line: Vec<(u32, String, u32)> = counts
                .into_iter()
                .filter_map(|(pid, n)| {
                    let name = names.entry(pid).or_insert_with(|| crate::apps::music_player::win::exe_of(pid).map(|p| file_name(&p)).unwrap_or_default());
                    (!name.is_empty()).then(|| (pid, name.clone(), (n as f64 / seconds).round() as u32))
                })
                .collect();
            let Ok(mut text) = serde_json::to_string(&line) else { break };
            text.push('\n');
            if tcp.write_all(text.as_bytes()).is_err() {
                break;
            }
        }
        stop_session();
        if let Some(r) = reader {
            let _ = r.join();
        }
        0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_number_per_app() {
        let apps = group([("chrome.exe".into(), 60, false), ("Chrome.exe".into(), 144, true), ("game.exe".into(), 90, false), ("idle.exe".into(), 0, false)]);
        assert_eq!(
            apps,
            vec![App { name: "chrome.exe".into(), fps: 144, foreground: true }, App { name: "game.exe".into(), fps: 90, foreground: false }]
        );
        let json = serde_json::to_string(&Fps { allowed: true, apps }).unwrap();
        assert!(json.contains(r#""allowed":true"#) && json.contains(r#""foreground":true"#), "{json}");
    }

    #[test]
    fn reads_the_helpers_lines() {
        assert_eq!(parse_line(r#"[[12,"game.exe",144],[7,"chrome.exe",60]]"#), Some(vec![(12, "game.exe".into(), 144), (7, "chrome.exe".into(), 60)]));
        assert_eq!(parse_line("[]"), Some(vec![]));
        assert_eq!(parse_line("nonsense"), None);
    }

    /// Needs the task (`fps.allow`) and something drawing: three seconds of it.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn the_helper_counts_here() {
        use std::io::BufRead;
        let tcp = std::net::TcpStream::connect(("127.0.0.1", PORT)).or_else(|_| {
            std::process::Command::new("schtasks.exe").args(["/run", "/tn", TASK]).output().unwrap();
            std::thread::sleep(std::time::Duration::from_secs(3));
            std::net::TcpStream::connect(("127.0.0.1", PORT))
        });
        let tcp = tcp.expect("the helper didn't answer");
        for line in std::io::BufReader::new(tcp).lines().take(3) {
            println!("{}", line.unwrap());
        }
    }
}
