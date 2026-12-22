//! The Microsoft Store build: the same duri.exe, run from an MSIX package
//! (`store/` holds its manifest; `scripts/store-package.ps1` builds it).
//! Packaged, Duri leaves updates to the Store, starts at login through the
//! manifest's StartupTask (a Run key written inside a package is never seen
//! by Windows) and uses the ffmpeg and yt-dlp that ship in the package.

use std::path::PathBuf;
use std::sync::OnceLock;
use tauri::AppHandle;

/// `TaskId` of the `windows.startupTask` extension in store/Package.appxmanifest.
#[cfg(windows)]
const STARTUP_TASK: &str = "DuriStartup";

/// Running from an MSIX package (the Store build).
pub fn packaged() -> bool {
    static PACKAGED: OnceLock<bool> = OnceLock::new();
    *PACKAGED.get_or_init(|| {
        #[cfg(windows)]
        {
            windows::ApplicationModel::Package::Current().is_ok()
        }
        #[cfg(not(windows))]
        {
            false
        }
    })
}

/// Where the package keeps ffmpeg and yt-dlp (`tools\ffmpeg`, `tools\video`),
/// or None outside a package, where they are downloaded on first use.
pub fn bundled_tools() -> Option<PathBuf> {
    if !packaged() {
        return None;
    }
    std::env::current_exe().ok()?.parent().map(|d| d.join("tools"))
}

/// The package's `LocalState` under its real path. Other AppData writes are
/// redirected inside a package, where explorer can't see them.
#[cfg(windows)]
pub fn local_state() -> windows::core::Result<PathBuf> {
    let folder = windows::Storage::ApplicationData::Current()?.LocalFolder()?;
    Ok(PathBuf::from(folder.Path()?.to_os_string()))
}

#[tauri::command]
pub fn app_packaged() -> bool {
    packaged()
}

#[cfg(windows)]
fn startup_task() -> Result<windows::ApplicationModel::StartupTask, String> {
    windows::ApplicationModel::StartupTask::GetAsync(&windows::core::HSTRING::from(STARTUP_TASK))
        .and_then(|op| op.join())
        .map_err(|e| e.to_string())
}

#[cfg(windows)]
fn task_on(state: windows::ApplicationModel::StartupTaskState) -> bool {
    use windows::ApplicationModel::StartupTaskState as S;
    state == S::Enabled || state == S::EnabledByPolicy
}

/// Settings › Launch at Login.
#[tauri::command]
pub async fn launch_at_login_get(app: AppHandle) -> Result<bool, String> {
    #[cfg(windows)]
    if packaged() {
        return startup_task()?.State().map(task_on).map_err(|e| e.to_string());
    }
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

/// Returns whether it is on now: turned off in Windows' Startup settings, a
/// packaged Duri can't turn itself back on, and stays off.
#[tauri::command]
pub async fn launch_at_login_set(app: AppHandle, on: bool) -> Result<bool, String> {
    #[cfg(windows)]
    if packaged() {
        let task = startup_task()?;
        if on {
            return task.RequestEnableAsync().and_then(|op| op.join()).map(task_on).map_err(|e| e.to_string());
        }
        task.Disable().map_err(|e| e.to_string())?;
        return Ok(false);
    }
    use tauri_plugin_autostart::ManagerExt;
    let launcher = app.autolaunch();
    if on { launcher.enable() } else { launcher.disable() }.map_err(|e| e.to_string())?;
    Ok(on)
}
