//! The Deck's buttons: made in Settings › Duri Mobile, pressed on the phone.
//!
//! The phone only ever learns a button's id, name and looks, and sends the
//! id back. What it does (a path, a link, keys) stays on the PC, so a lost
//! phone can run nothing that isn't on this list.

use crate::db::Db;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};

/// Duri's event behind the `deck.buttons` topic.
pub const EVENT: &str = "deck://buttons";
const NS: &str = "remote";
const KEY: &str = "deckButtons";
const MAX_BUTTONS: usize = 200;
const MAX_TEXT: usize = 2000;
const MAX_STEPS: usize = 30;
/// A wait between a macro's steps, in ms.
const WAIT: std::ops::RangeInclusive<u32> = 100..=60_000;

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum MouseInput {
    Left,
    Right,
    Middle,
    Double,
    Back,
    Forward,
    ScrollUp,
    ScrollDown,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum MediaKey {
    PlayPause,
    Next,
    Previous,
    Stop,
    Mute,
    VolumeDown,
    VolumeUp,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Action {
    /// An installed app, by its id in Windows' Apps folder.
    App {
        id: String,
        /// For Settings to show.
        #[serde(default)]
        name: String,
    },
    /// A file, folder or program on this PC.
    File { path: String },
    /// A website, or any link Windows knows (`spotify:`, `steam://`…).
    Url { url: String },
    /// "Ctrl+Shift+KeyM": modifiers, then a `KeyboardEvent.code`.
    Keys { keys: String },
    Text { text: String },
    Mouse { input: MouseInput },
    Media { key: MediaKey },
    /// The master volume, in percent.
    Volume { level: u8 },
    /// Where the PC plays sound; the name is for Settings to show.
    Output { id: String, name: String },
    /// Only between a macro's steps.
    Wait { ms: u32 },
    /// The others in a row, until one fails.
    Macro { steps: Vec<Action> },
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Button {
    /// Empty for a new one.
    #[serde(default)]
    pub id: String,
    pub name: String,
    /// A name from packages/protocol/src/deck.ts, or "app" for `image`.
    pub icon: String,
    pub color: String,
    /// The app's or file's own icon, a PNG data URL.
    #[serde(default)]
    pub image: Option<String>,
    pub action: Action,
}

/// What the phone sees of a button.
#[derive(Serialize)]
pub struct Face<'a> {
    id: &'a str,
    name: &'a str,
    icon: &'a str,
    color: &'a str,
    image: Option<&'a str>,
    /// Takes a while, and a second press stops it.
    #[serde(rename = "macro")]
    steps: bool,
    /// How long its waits are together: the phone shows how far it is.
    #[serde(rename = "waitMs")]
    wait_ms: u32,
}

fn waits(action: &Action) -> u32 {
    match action {
        Action::Wait { ms } => *ms,
        Action::Macro { steps } => steps.iter().map(waits).sum(),
        _ => 0,
    }
}

fn faces(buttons: &[Button]) -> Vec<Face<'_>> {
    buttons
        .iter()
        .map(|b| Face {
            id: &b.id,
            name: &b.name,
            icon: &b.icon,
            color: &b.color,
            image: b.image.as_deref().filter(|_| b.icon == "app"),
            steps: matches!(b.action, Action::Macro { .. }),
            wait_ms: waits(&b.action),
        })
        .collect()
}

pub fn load(db: &Db) -> Vec<Button> {
    db.get_json(NS, KEY).unwrap_or_default()
}

pub fn snapshot(db: &Db) -> Option<serde_json::Value> {
    serde_json::to_value(faces(&load(db))).ok()
}

/// A link Windows can open: as typed when it has a scheme, else https.
fn link(text: &str) -> Option<String> {
    let text = text.trim();
    if text.is_empty() || text.chars().any(char::is_whitespace) {
        return None;
    }
    let scheme = text.split_once(':').filter(|(s, rest)| {
        let word = s.starts_with(|c: char| c.is_ascii_alphabetic()) && s.chars().all(|c| c.is_ascii_alphanumeric() || "+-".contains(c));
        // "localhost:3000" is a host and a port; "C:\" is a path.
        word && s.len() > 1 && !rest.starts_with(|c: char| c.is_ascii_digit())
    });
    Some(if scheme.is_some() { text.to_string() } else { format!("https://{text}") })
}

/// Tidies a button from Settings, or says what is missing.
fn check(mut b: Button) -> Result<Button, String> {
    b.name = b.name.trim().chars().take(60).collect();
    if b.name.is_empty() {
        return Err("name".into());
    }
    if check_action(&mut b.action, false) { Ok(b) } else { Err("action".into()) }
}

fn check_action(action: &mut Action, in_macro: bool) -> bool {
    match action {
        Action::App { id, .. } => !id.is_empty(),
        Action::File { path } => {
            *path = path.trim().trim_matches('"').to_string();
            !path.is_empty()
        }
        Action::Url { url } => match link(url) {
            Some(l) => {
                *url = l;
                true
            }
            None => false,
        },
        Action::Keys { keys } => parse_keys(keys).is_some(),
        Action::Text { text } => {
            *text = text.chars().take(MAX_TEXT).collect();
            !text.is_empty()
        }
        Action::Mouse { .. } | Action::Media { .. } => true,
        Action::Volume { level } => *level <= 100,
        Action::Output { id, .. } => !id.is_empty(),
        Action::Wait { ms } => in_macro && WAIT.contains(ms),
        Action::Macro { steps } => !in_macro && !steps.is_empty() && steps.len() <= MAX_STEPS && steps.iter_mut().all(|s| check_action(s, true)),
    }
}

/// Settings changes come one at a time; this keeps read-then-write whole.
static EDIT: Mutex<()> = Mutex::new(());

fn edit(app: &AppHandle, db: &Db, change: impl FnOnce(&mut Vec<Button>) -> Result<(), String>) -> Result<Vec<Button>, String> {
    let _one = EDIT.lock().unwrap_or_else(|e| e.into_inner());
    let mut buttons = load(db);
    change(&mut buttons)?;
    db.set_json(NS, KEY, &buttons)?;
    let _ = app.emit(EVENT, &faces(&buttons));
    Ok(buttons)
}

/// Runs a button. Blocks while it types, so never on a connection's thread.
pub fn press(db: &Db, id: &str) -> Result<(), String> {
    let button = load(db).into_iter().find(|b| b.id == id).ok_or("notFound")?;
    let Action::Macro { steps } = &button.action else { return run(&button.action) };
    let stop = {
        let mut running = RUNNING.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, stop)) = running.iter().find(|(i, _)| i == id) {
            stop.store(true, Ordering::SeqCst);
            return Ok(());
        }
        let stop = Arc::new(AtomicBool::new(false));
        running.push((id.to_string(), stop.clone()));
        stop
    };
    let result = play(steps, &stop, run);
    RUNNING.lock().unwrap_or_else(|e| e.into_inner()).retain(|(i, _)| i != id);
    result
}

/// Macros under way, by their button, and how to stop each.
static RUNNING: Mutex<Vec<(String, Arc<AtomicBool>)>> = Mutex::new(Vec::new());

/// A macro's steps in order. It ends at the first that fails: what follows,
/// text or keys say, would land somewhere else. Fails with "stopped" when
/// pressed again meanwhile.
fn play(steps: &[Action], stop: &AtomicBool, mut run: impl FnMut(&Action) -> Result<(), String>) -> Result<(), String> {
    for step in steps {
        let wait = if let Action::Wait { ms } = step { *ms } else { 0 };
        let until = Instant::now() + Duration::from_millis(wait as u64);
        loop {
            if stop.load(Ordering::SeqCst) {
                return Err("stopped".into());
            }
            let left = until.saturating_duration_since(Instant::now());
            if left.is_zero() {
                break;
            }
            std::thread::sleep(left.min(Duration::from_millis(50)));
        }
        if wait == 0 {
            run(step)?;
        }
    }
    Ok(())
}

#[cfg(windows)]
fn run(action: &Action) -> Result<(), String> {
    match action {
        Action::App { id, .. } => shell::open(&format!("shell:AppsFolder\\{id}"), None),
        Action::File { path } => {
            let p = std::path::Path::new(path);
            if !p.exists() {
                return Err("missing".into());
            }
            shell::open(path, p.parent().and_then(|d| d.to_str()))
        }
        Action::Url { url } => shell::open(url, None),
        Action::Keys { keys } => input::chord(&parse_keys(keys).ok_or("badArgs")?),
        Action::Text { text } => input::text(text),
        Action::Mouse { input } => input::mouse(*input),
        Action::Media { key } => input::media(*key),
        Action::Volume { level } => crate::apps::volume::set_now(*level as f32 / 100.0).map_err(|e| {
            log::warn!("deck button couldn't set the volume: {e}");
            "failed".into()
        }),
        Action::Output { id, .. } => crate::apps::mixer::choose_now(id).map_err(|e| {
            log::warn!("deck button couldn't change the output: {e}");
            "noOutput".into()
        }),
        // Only `play` knows these.
        Action::Wait { .. } | Action::Macro { .. } => Err("badArgs".into()),
    }
}

#[cfg(not(windows))]
fn run(_: &Action) -> Result<(), String> {
    Err("unsupported".into())
}

/// A key by its place on the keyboard: a scan code (set 1) and whether it
/// has the E0 prefix. Places, not letters, because that is what a
/// `KeyboardEvent.code` is, and Windows then applies the person's layout.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct ScanKey(u16, bool);

/// The keys to hold, in order; None when there is an unknown one.
fn parse_keys(keys: &str) -> Option<Vec<ScanKey>> {
    let keys: Vec<ScanKey> = keys.split('+').map(scan_key).collect::<Option<_>>()?;
    (!keys.is_empty()).then_some(keys)
}

fn scan_key(name: &str) -> Option<ScanKey> {
    const LETTERS: [u16; 26] = [
        0x1e, 0x30, 0x2e, 0x20, 0x12, 0x21, 0x22, 0x23, 0x17, 0x24, 0x25, 0x26, 0x32, 0x31, 0x18, 0x19, 0x10, 0x13, 0x1f, 0x14, 0x16, 0x2f,
        0x11, 0x2d, 0x15, 0x2c,
    ];
    const NUMPAD: [u16; 10] = [0x52, 0x4f, 0x50, 0x51, 0x4b, 0x4c, 0x4d, 0x47, 0x48, 0x49];
    if let Some(l) = name.strip_prefix("Key") {
        let [c @ b'A'..=b'Z'] = l.as_bytes() else { return None };
        return Some(ScanKey(LETTERS[(c - b'A') as usize], false));
    }
    let digit = |s: &str| match s.as_bytes() {
        [d @ b'0'..=b'9'] => Some((d - b'0') as u16),
        _ => None,
    };
    if let Some(d) = name.strip_prefix("Digit") {
        return digit(d).map(|d| ScanKey(if d == 0 { 0x0b } else { d + 1 }, false));
    }
    if let Some(d) = name.strip_prefix("Numpad").and_then(digit) {
        return Some(ScanKey(NUMPAD[d as usize], false));
    }
    if let Some(n) = name.strip_prefix('F').and_then(|n| n.parse::<u16>().ok()) {
        let code = match n {
            1..=10 => 0x3a + n,
            11 | 12 => 0x57 + n - 11,
            13..=23 => 0x64 + n - 13,
            24 => 0x76,
            _ => return None,
        };
        return Some(ScanKey(code, false));
    }
    let (code, extended) = match name {
        "Ctrl" => (0x1d, false),
        "Alt" => (0x38, false),
        "Shift" => (0x2a, false),
        "Super" => (0x5b, true),
        "Escape" => (0x01, false),
        "Minus" => (0x0c, false),
        "Equal" => (0x0d, false),
        "Backspace" => (0x0e, false),
        "Tab" => (0x0f, false),
        "BracketLeft" => (0x1a, false),
        "BracketRight" => (0x1b, false),
        "Enter" => (0x1c, false),
        "Semicolon" => (0x27, false),
        "Quote" => (0x28, false),
        "Backquote" => (0x29, false),
        "Backslash" => (0x2b, false),
        "Comma" => (0x33, false),
        "Period" => (0x34, false),
        "Slash" => (0x35, false),
        "Space" => (0x39, false),
        "CapsLock" => (0x3a, false),
        "ScrollLock" => (0x46, false),
        "IntlBackslash" => (0x56, false),
        "NumpadMultiply" => (0x37, false),
        "NumpadSubtract" => (0x4a, false),
        "NumpadAdd" => (0x4e, false),
        "NumpadDecimal" => (0x53, false),
        "NumpadEnter" => (0x1c, true),
        "NumpadDivide" => (0x35, true),
        "PrintScreen" => (0x37, true),
        "Home" => (0x47, true),
        "ArrowUp" => (0x48, true),
        "PageUp" => (0x49, true),
        "ArrowLeft" => (0x4b, true),
        "ArrowRight" => (0x4d, true),
        "End" => (0x4f, true),
        "ArrowDown" => (0x50, true),
        "PageDown" => (0x51, true),
        "Insert" => (0x52, true),
        "Delete" => (0x53, true),
        "ContextMenu" => (0x5d, true),
        _ => return None,
    };
    Some(ScanKey(code, extended))
}

#[cfg(windows)]
mod input {
    use super::{MediaKey, MouseInput, ScanKey};
    use std::sync::Mutex;
    use std::time::Duration;
    use windows::Win32::UI::Input::KeyboardAndMouse::*;

    /// Two buttons pressed at once take turns.
    static TURN: Mutex<()> = Mutex::new(());
    /// How long keys are held: some apps and games miss an instant press.
    const HOLD: Duration = Duration::from_millis(35);

    fn key(vk: VIRTUAL_KEY, scan: u16, flags: KEYBD_EVENT_FLAGS) -> INPUT {
        INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: 0 } } }
    }

    fn send(inputs: &[INPUT]) -> Result<(), String> {
        let sent = unsafe { SendInput(inputs, std::mem::size_of::<INPUT>() as i32) };
        if sent as usize == inputs.len() { Ok(()) } else { Err("blocked".into()) }
    }

    /// Presses the keys in order, holds them, and lets go in reverse.
    pub fn chord(keys: &[ScanKey]) -> Result<(), String> {
        let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
        let event = |k: &ScanKey, up: bool| {
            let mut flags = KEYEVENTF_SCANCODE;
            if k.1 {
                flags |= KEYEVENTF_EXTENDEDKEY;
            }
            if up {
                flags |= KEYEVENTF_KEYUP;
            }
            key(VIRTUAL_KEY(0), k.0, flags)
        };
        let down = send(&keys.iter().map(|k| event(k, false)).collect::<Vec<_>>());
        std::thread::sleep(HOLD);
        // Even after a failure: a key left down would be worse.
        let up = send(&keys.iter().rev().map(|k| event(k, true)).collect::<Vec<_>>());
        down.and(up)
    }

    pub fn media(media: MediaKey) -> Result<(), String> {
        let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
        let vk = match media {
            MediaKey::PlayPause => VK_MEDIA_PLAY_PAUSE,
            MediaKey::Next => VK_MEDIA_NEXT_TRACK,
            MediaKey::Previous => VK_MEDIA_PREV_TRACK,
            MediaKey::Stop => VK_MEDIA_STOP,
            MediaKey::Mute => VK_VOLUME_MUTE,
            MediaKey::VolumeDown => VK_VOLUME_DOWN,
            MediaKey::VolumeUp => VK_VOLUME_UP,
        };
        send(&[key(vk, 0, KEYEVENTF_EXTENDEDKEY), key(vk, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP)])
    }

    /// Types text whatever the keyboard layout; line breaks are Enter.
    pub fn text(text: &str) -> Result<(), String> {
        let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
        let mut inputs = Vec::new();
        for unit in text.replace("\r\n", "\n").encode_utf16() {
            let press = |flags| match unit {
                0x0a => key(VK_RETURN, 0x1c, flags),
                0x09 => key(VK_TAB, 0x0f, flags),
                _ => key(VIRTUAL_KEY(0), unit, KEYEVENTF_UNICODE | flags),
            };
            inputs.push(press(KEYBD_EVENT_FLAGS(0)));
            inputs.push(press(KEYEVENTF_KEYUP));
        }
        // In pieces, so a slow app's input queue keeps up.
        for piece in inputs.chunks(40) {
            send(piece)?;
            std::thread::sleep(Duration::from_millis(8));
        }
        Ok(())
    }

    /// Where the pointer is now.
    pub fn mouse(what: MouseInput) -> Result<(), String> {
        let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
        // Windows' own names for the side buttons and one notch of the wheel.
        const XBUTTON1: i32 = 1;
        const XBUTTON2: i32 = 2;
        const NOTCH: i32 = 120;
        let event = |flags: MOUSE_EVENT_FLAGS, data: i32| INPUT {
            r#type: INPUT_MOUSE,
            Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: 0, dy: 0, mouseData: data as u32, dwFlags: flags, time: 0, dwExtraInfo: 0 } },
        };
        let left = [event(MOUSEEVENTF_LEFTDOWN, 0), event(MOUSEEVENTF_LEFTUP, 0)];
        match what {
            MouseInput::Left => send(&left),
            MouseInput::Double => send(&[left, left].concat()),
            MouseInput::Right => send(&[event(MOUSEEVENTF_RIGHTDOWN, 0), event(MOUSEEVENTF_RIGHTUP, 0)]),
            MouseInput::Middle => send(&[event(MOUSEEVENTF_MIDDLEDOWN, 0), event(MOUSEEVENTF_MIDDLEUP, 0)]),
            MouseInput::Back => send(&[event(MOUSEEVENTF_XDOWN, XBUTTON1), event(MOUSEEVENTF_XUP, XBUTTON1)]),
            MouseInput::Forward => send(&[event(MOUSEEVENTF_XDOWN, XBUTTON2), event(MOUSEEVENTF_XUP, XBUTTON2)]),
            MouseInput::ScrollUp => send(&[event(MOUSEEVENTF_WHEEL, 3 * NOTCH)]),
            MouseInput::ScrollDown => send(&[event(MOUSEEVENTF_WHEEL, -3 * NOTCH)]),
        }
    }
}

#[cfg(windows)]
pub(crate) mod shell {
    use super::InstalledApp;
    use base64::Engine;
    use windows::Win32::Foundation::{HWND, SIZE};
    use windows::Win32::Graphics::Gdi::{BITMAP, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS, DeleteObject, GetDC, GetDIBits, GetObjectW, HBITMAP, ReleaseDC};
    use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree};
    use windows::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
    use windows::Win32::UI::Shell::*;
    use windows::Win32::UI::WindowsAndMessaging::{ASFW_ANY, AllowSetForegroundWindow, GetForegroundWindow, GetWindowThreadProcessId, SW_SHOWNORMAL};
    use windows::core::{HSTRING, Interface, PCWSTR, w};

    /// The shell wants a single-threaded apartment; each call here has its own thread.
    fn init_com() {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        }
    }

    /// Opens a program, file, folder, link or `shell:` place, in front.
    pub fn open(target: &str, dir: Option<&str>) -> Result<(), String> {
        init_com();
        let (target, dir) = (HSTRING::from(target), dir.map(HSTRING::from));
        let mut info = SHELLEXECUTEINFOW {
            cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
            // Wait until it has started, as this thread ends right after; and no error boxes on a PC nobody may be at.
            fMask: SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI,
            lpFile: PCWSTR(target.as_ptr()),
            lpDirectory: dir.as_ref().map_or(PCWSTR::null(), |d| PCWSTR(d.as_ptr())),
            nShow: SW_SHOWNORMAL.0,
            ..Default::default()
        };
        unsafe {
            // Windows lets only the app in front put another one there. Sharing
            // its thread's input for a moment lets us pass that on.
            let front = GetWindowThreadProcessId(GetForegroundWindow(), None);
            let me = GetCurrentThreadId();
            let attached = front != 0 && front != me && AttachThreadInput(me, front, true).as_bool();
            let _ = AllowSetForegroundWindow(ASFW_ANY);
            if attached {
                let _ = AttachThreadInput(me, front, false);
            }
            ShellExecuteExW(&mut info).map_err(|e| {
                log::warn!("deck button couldn't open its target: {e}");
                "failed".to_string()
            })
        }
    }

    fn name(item: &IShellItem, form: SIGDN) -> Option<String> {
        unsafe {
            let raw = item.GetDisplayName(form).ok()?;
            let text = raw.to_string().ok();
            CoTaskMemFree(Some(raw.0 as *const _));
            text
        }
    }

    /// What the Start menu lists, by name.
    pub fn apps() -> Result<Vec<InstalledApp>, String> {
        init_com();
        let mut apps = Vec::new();
        unsafe {
            let folder: IShellItem = SHCreateItemFromParsingName(w!("shell:AppsFolder"), None).map_err(|e| e.to_string())?;
            let items: IEnumShellItems = folder.BindToHandler(None, &BHID_EnumItems).map_err(|e| e.to_string())?;
            loop {
                let mut next = [None];
                let mut got = 0;
                if items.Next(&mut next, Some(&mut got)).is_err() || got == 0 {
                    break;
                }
                let Some(item) = next[0].take() else { break };
                if let (Some(name), Some(id)) = (name(&item, SIGDN_NORMALDISPLAY), name(&item, SIGDN_PARENTRELATIVEPARSING)) {
                    apps.push(InstalledApp { id, name });
                }
            }
        }
        apps.sort_by_key(|a| a.name.to_lowercase());
        Ok(apps)
    }

    /// The icon Windows shows for an app or a file, as a PNG data URL.
    pub fn icon(target: &str) -> Option<String> {
        const SIDE: i32 = 96;
        init_com();
        let bitmap = unsafe {
            let factory: IShellItemImageFactory = SHCreateItemFromParsingName(&HSTRING::from(target), None).ok()?;
            factory.GetImage(SIZE { cx: SIDE, cy: SIDE }, SIIGBF_ICONONLY).ok()?
        };
        let image = pixels(bitmap);
        unsafe {
            let _ = DeleteObject(bitmap.into());
        }
        let mut png = std::io::Cursor::new(Vec::new());
        image?.write_to(&mut png, image::ImageFormat::Png).ok()?;
        Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png.into_inner())))
    }

    fn pixels(bitmap: HBITMAP) -> Option<image::RgbaImage> {
        unsafe {
            let mut info = BITMAP::default();
            if GetObjectW(bitmap.into(), std::mem::size_of::<BITMAP>() as i32, Some(&mut info as *mut _ as *mut _)) == 0 {
                return None;
            }
            let (w, h) = (info.bmWidth, info.bmHeight.abs());
            let mut header = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: w,
                    // Top row first.
                    biHeight: -h,
                    biPlanes: 1,
                    biBitCount: 32,
                    ..Default::default()
                },
                ..Default::default()
            };
            let mut data = vec![0u8; (w * h * 4) as usize];
            let dc = GetDC(None);
            let rows = GetDIBits(dc, bitmap, 0, h as u32, Some(data.as_mut_ptr() as *mut _), &mut header, DIB_RGB_COLORS);
            ReleaseDC(None, dc);
            if rows != h {
                return None;
            }
            // BGRA with colour already multiplied by alpha.
            for [b, g, r, a] in data.as_chunks_mut::<4>().0 {
                std::mem::swap(b, r);
                for c in [b, g, r] {
                    *c = (*c as u32 * 255).checked_div(*a as u32).unwrap_or(0).min(255) as u8;
                }
            }
            image::RgbaImage::from_raw(w as u32, h as u32, data)
        }
    }

    /// Windows' own file or folder picker; None when cancelled.
    pub fn pick(owner: isize, folder: bool) -> Option<String> {
        init_com();
        unsafe {
            let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER).ok()?;
            let mut options = dialog.GetOptions().ok()? | FOS_FORCEFILESYSTEM;
            if folder {
                options |= FOS_PICKFOLDERS;
            }
            dialog.SetOptions(options).ok()?;
            dialog.Show(Some(HWND(owner as _))).ok()?;
            name(&dialog.GetResult().ok()?.cast().ok()?, SIGDN_FILESYSPATH)
        }
    }
}

// ---- commands ----

#[derive(Serialize, Clone, Debug)]
pub struct InstalledApp {
    pub id: String,
    pub name: String,
}

/// The shell needs a thread of its own (see `shell::init_com`).
#[cfg(windows)]
async fn off_thread<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || std::thread::spawn(work).join().map_err(|_| "failed".to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn deck_buttons(db: State<'_, Arc<Db>>) -> Vec<Button> {
    load(&db)
}

/// Adds a button, or replaces the one with its id.
#[tauri::command]
pub fn deck_button_save(app: AppHandle, db: State<'_, Arc<Db>>, button: Button) -> Result<Vec<Button>, String> {
    let mut button = check(button)?;
    edit(&app, &db, |buttons| {
        if let Some(b) = buttons.iter_mut().find(|b| b.id == button.id) {
            *b = button;
            return Ok(());
        }
        if buttons.len() >= MAX_BUTTONS {
            return Err("full".into());
        }
        button.id = uuid::Uuid::new_v4().to_string();
        buttons.push(button);
        Ok(())
    })
}

#[tauri::command]
pub fn deck_button_delete(app: AppHandle, db: State<'_, Arc<Db>>, id: String) -> Result<Vec<Button>, String> {
    edit(&app, &db, |buttons| {
        buttons.retain(|b| b.id != id);
        Ok(())
    })
}

#[tauri::command]
pub async fn deck_apps() -> Result<Vec<InstalledApp>, String> {
    #[cfg(windows)]
    return off_thread(shell::apps).await?;
    #[cfg(not(windows))]
    Ok(Vec::new())
}

/// The sound outputs connected now.
#[tauri::command]
pub async fn deck_outputs() -> Result<Vec<crate::apps::mixer::Output>, String> {
    #[cfg(windows)]
    return off_thread(crate::apps::mixer::outputs_now).await;
    #[cfg(not(windows))]
    Ok(Vec::new())
}

/// The icon for an app's id or a file's path.
#[tauri::command]
pub async fn deck_icon(app_id: Option<String>, path: Option<String>) -> Result<Option<String>, String> {
    let Some(target) = app_id.map(|id| format!("shell:AppsFolder\\{id}")).or(path) else { return Ok(None) };
    #[cfg(windows)]
    return off_thread(move || shell::icon(&target)).await;
    #[cfg(not(windows))]
    {
        let _ = target;
        Ok(None)
    }
}

#[tauri::command]
pub async fn deck_pick(window: tauri::WebviewWindow, folder: bool) -> Result<Option<String>, String> {
    #[cfg(windows)]
    {
        let owner = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
        off_thread(move || shell::pick(owner, folder)).await
    }
    #[cfg(not(windows))]
    {
        let _ = (window, folder);
        Ok(None)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn button(action: Action) -> Button {
        Button { id: "x".into(), name: " Test ".into(), icon: "app".into(), color: "go".into(), image: Some("data:".into()), action }
    }

    #[test]
    fn the_phone_never_sees_what_a_button_does() {
        let b = button(Action::File { path: r"C:\secret\run.bat".into() });
        let json = serde_json::to_string(&faces(&[b])).unwrap();
        assert!(!json.contains("secret") && !json.contains("action"), "{json}");
        assert!(json.contains(r#""image":"data:""#));
    }

    #[test]
    fn only_listed_ids_run() {
        let db = Db::open_in_memory().unwrap();
        assert_eq!(press(&db, "x"), Err("notFound".into()));
        // Nor a path or a link in place of an id.
        db.set_json(NS, KEY, &vec![button(Action::Url { url: "https://example.com".into() })]).unwrap();
        assert_eq!(press(&db, "https://example.com"), Err("notFound".into()));
        assert_eq!(press(&db, r"C:\Windows\notepad.exe"), Err("notFound".into()));
    }

    #[test]
    fn macros_run_in_order_and_end_at_a_failure() {
        let text = |t: &str| Action::Text { text: t.into() };
        let steps = [text("a"), Action::Wait { ms: 100 }, text("b"), text("bad"), text("c")];
        let mut ran: Vec<String> = Vec::new();
        let began = Instant::now();
        let result = play(&steps, &AtomicBool::new(false), |a| {
            let Action::Text { text } = a else { panic!("{a:?}") };
            ran.push(text.clone());
            if text == "bad" { Err("failed".into()) } else { Ok(()) }
        });
        assert_eq!(ran, ["a", "b", "bad"]);
        assert_eq!(result, Err("failed".into()));
        assert!(began.elapsed() >= Duration::from_millis(100));
    }

    #[test]
    fn a_second_press_stops_a_macro() {
        let db = Arc::new(Db::open_in_memory().unwrap());
        let long = Button { id: "long".into(), ..button(Action::Macro { steps: vec![Action::Wait { ms: 60_000 }] }) };
        db.set_json(NS, KEY, &vec![long]).unwrap();
        let first = std::thread::spawn({
            let db = db.clone();
            move || press(&db, "long")
        });
        let running = || RUNNING.lock().unwrap().iter().any(|(id, _)| id == "long");
        while !running() {
            assert!(!first.is_finished());
            std::thread::sleep(Duration::from_millis(1));
        }
        assert_eq!(press(&db, "long"), Ok(()));
        assert_eq!(first.join().unwrap(), Err("stopped".into()));
        assert!(!running());
    }

    #[test]
    fn macros_are_checked() {
        let made = |steps| check(button(Action::Macro { steps }));
        let wait = |ms| Action::Wait { ms };
        let ok = made(vec![Action::Url { url: "a.b".into() }, wait(100), Action::Volume { level: 40 }]).unwrap();
        assert!(matches!(&ok.action, Action::Macro { steps } if steps[0] == Action::Url { url: "https://a.b".into() }));
        assert!(serde_json::to_string(&faces(&[ok])).unwrap().contains(r#""macro":true,"waitMs":100"#));
        for bad in [vec![], vec![wait(5)], vec![Action::Macro { steps: vec![wait(100)] }], vec![Action::Keys { keys: "".into() }], vec![wait(100); MAX_STEPS + 1]] {
            assert!(made(bad).is_err());
        }
        assert!(check(button(wait(100))).is_err());
        // Buttons from before an app kept its name.
        assert_eq!(serde_json::from_str::<Action>(r#"{"kind":"app","id":"x"}"#).unwrap(), Action::App { id: "x".into(), name: "".into() });
    }

    #[test]
    fn links() {
        assert_eq!(link("github.com/yushadev0").unwrap(), "https://github.com/yushadev0");
        assert_eq!(link(" http://a.b ").unwrap(), "http://a.b");
        assert_eq!(link("spotify:playlist:1x").unwrap(), "spotify:playlist:1x");
        assert_eq!(link("steam://rungameid/570").unwrap(), "steam://rungameid/570");
        assert_eq!(link("localhost:3000").unwrap(), "https://localhost:3000");
        assert_eq!(link(""), None);
        assert_eq!(link("two words"), None);
    }

    #[test]
    fn keys() {
        assert_eq!(parse_keys("Ctrl+Shift+KeyM").unwrap(), [ScanKey(0x1d, false), ScanKey(0x2a, false), ScanKey(0x32, false)]);
        assert_eq!(parse_keys("Super").unwrap(), [ScanKey(0x5b, true)]);
        assert_eq!(parse_keys("Digit0").unwrap(), [ScanKey(0x0b, false)]);
        assert_eq!(parse_keys("Digit1").unwrap(), [ScanKey(0x02, false)]);
        assert_eq!(parse_keys("F1").unwrap(), [ScanKey(0x3b, false)]);
        assert_eq!(parse_keys("F10").unwrap(), [ScanKey(0x44, false)]);
        assert_eq!(parse_keys("F12").unwrap(), [ScanKey(0x58, false)]);
        assert_eq!(parse_keys("F24").unwrap(), [ScanKey(0x76, false)]);
        for bad in ["", "Ctrl+", "Ctrl+Nope", "F25", "KeyÇ", "Digit12"] {
            assert_eq!(parse_keys(bad), None, "{bad}");
        }
    }

    #[test]
    fn settings_input_is_checked() {
        assert_eq!(check(button(Action::Text { text: "a".into() })).unwrap().name, "Test");
        assert_eq!(check(Button { name: "  ".into(), ..button(Action::Media { key: MediaKey::Mute }) }), Err("name".into()));
        assert_eq!(check(button(Action::Url { url: " ".into() })), Err("action".into()));
        assert_eq!(check(button(Action::Keys { keys: "".into() })), Err("action".into()));
        let pasted = check(button(Action::File { path: r#""C:\a b.txt""#.into() })).unwrap();
        assert_eq!(pasted.action, Action::File { path: r"C:\a b.txt".into() });
    }

    #[test]
    fn actions_read_as_settings_writes_them() {
        let a: Action = serde_json::from_str(r#"{"kind":"mouse","input":"scrollUp"}"#).unwrap();
        assert_eq!(a, Action::Mouse { input: MouseInput::ScrollUp });
        let a: Action = serde_json::from_str(r#"{"kind":"media","key":"playPause"}"#).unwrap();
        assert_eq!(a, Action::Media { key: MediaKey::PlayPause });
    }

    /// Holds F24, a key no keyboard has, and sees Windows take it as down.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn real_key_press() {
        use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_F24};
        let pressing = std::thread::spawn(|| input::chord(&parse_keys("F24").unwrap()));
        let mut seen = false;
        while !pressing.is_finished() {
            seen |= unsafe { GetAsyncKeyState(VK_F24.0 as i32) } < 0;
            std::thread::sleep(std::time::Duration::from_millis(1));
        }
        pressing.join().unwrap().unwrap();
        assert!(seen);
        assert!(unsafe { GetAsyncKeyState(VK_F24.0 as i32) } >= 0, "still down");
    }

    /// Reads this PC's app list and one icon; opens nothing.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn real_apps_and_icons() {
        let apps = std::thread::spawn(shell::apps).join().unwrap().unwrap();
        assert!(apps.len() > 10, "{}", apps.len());
        let explorer = std::thread::spawn(|| shell::icon(r"C:\Windows\explorer.exe")).join().unwrap().unwrap();
        assert!(explorer.starts_with("data:image/png;base64,") && explorer.len() > 1000);
        let id = format!("shell:AppsFolder\\{}", apps[0].id);
        assert!(std::thread::spawn(move || shell::icon(&id)).join().unwrap().is_some());
    }
}
