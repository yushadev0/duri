//! Output level for Music › Idle Mode's sound-reactive circle: the peak of
//! whatever the default speakers are playing (`IAudioMeterInformation`, the
//! same meter the Windows volume mixer shows). No audio is captured; only one
//! number is read, ~30 times a second, and only while someone asks for it:
//! Idle Mode on the PC, or a paired phone showing a look that uses it.
//!
//! `audio://level` (0.0 – 1.0) goes to the idle window only; phones get it
//! through `remote::audio_level`, sealed, as the `audio.level` topic.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const TICK: Duration = Duration::from_millis(33);
/// The default device may change (headphones plugged in): look it up again this often.
const REOPEN: Duration = Duration::from_secs(3);

static RUNNING: AtomicBool = AtomicBool::new(false);
/// Who wants the level: Idle Mode on this PC, and phones.
static FOR_IDLE: AtomicBool = AtomicBool::new(false);
static FOR_REMOTE: AtomicBool = AtomicBool::new(false);

fn wanted() -> bool {
    FOR_IDLE.load(Ordering::SeqCst) || FOR_REMOTE.load(Ordering::SeqCst)
}

/// A paired phone started (or stopped) showing a look that follows the sound.
pub fn set_remote(app: &AppHandle, on: bool) {
    FOR_REMOTE.store(on, Ordering::SeqCst);
    if on { start(app) } else { stop() }
}

fn start(app: &AppHandle) {
    if RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    let spawned = std::thread::Builder::new().name("duri-meter".into()).spawn(move || worker(app));
    if spawned.is_err() {
        RUNNING.store(false, Ordering::SeqCst);
    }
}

/// Idle Mode's window closed.
pub fn stop_for_idle() {
    FOR_IDLE.store(false, Ordering::SeqCst);
    stop();
}

/// Stops the meter once nobody wants it any more.
fn stop() {
    if !wanted() {
        RUNNING.store(false, Ordering::SeqCst);
    }
}

#[cfg(windows)]
fn worker(app: AppHandle) {
    use windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation;
    use windows::Win32::Media::Audio::{eMultimedia, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED};

    let open = || -> windows::core::Result<IAudioMeterInformation> {
        unsafe {
            let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            devices.GetDefaultAudioEndpoint(eRender, eMultimedia)?.Activate(CLSCTX_ALL, None)
        }
    };

    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    let mut meter = None;
    let mut opened = Instant::now() - REOPEN;
    let mut last = -1.0f32;
    while RUNNING.load(Ordering::SeqCst) && wanted() {
        if opened.elapsed() >= REOPEN {
            meter = open().ok();
            opened = Instant::now();
        }
        let level = meter.as_ref().and_then(|m| unsafe { m.GetPeakValue().ok() }).unwrap_or(0.0);
        // Silence repeats; only send it once.
        if level > 0.0 || last != 0.0 {
            if FOR_IDLE.load(Ordering::SeqCst) {
                let _ = app.emit_to(crate::idle_window::LABEL, "audio://level", level);
            }
            if FOR_REMOTE.load(Ordering::SeqCst) {
                crate::remote::audio_level(&app, level);
            }
        }
        last = level;
        std::thread::sleep(TICK);
    }
    drop(meter);
    unsafe { CoUninitialize() };
    RUNNING.store(false, Ordering::SeqCst);
    // Someone asked again while this thread was winding down.
    if wanted() {
        start(&app);
    }
}

#[cfg(not(windows))]
fn worker(_app: AppHandle) {
    RUNNING.store(false, Ordering::SeqCst);
}

#[tauri::command]
pub fn audio_meter(app: AppHandle, on: bool) {
    FOR_IDLE.store(on, Ordering::SeqCst);
    if on { start(&app) } else { stop() }
}
