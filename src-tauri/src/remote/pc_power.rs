//! Sleep and shut down, from the phone's Deck. The phone asks before it sends
//! a shutdown; here it goes the way of the Start menu, so a program with
//! unsaved work can still hold it up.

use std::{os::windows::process::CommandExt, process::Command, thread, time::Duration};
use windows::Win32::{
    Foundation::{LPARAM, WPARAM},
    System::Power::{GetPwrCapabilities, SYSTEM_POWER_CAPABILITIES, SetSuspendState},
    UI::WindowsAndMessaging::{HWND_BROADCAST, PostMessageW, SC_MONITORPOWER, WM_SYSCOMMAND},
};

/// Time for the answer to reach the phone before the network goes.
const DELAY: Duration = Duration::from_millis(600);
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    Sleep,
    ShutDown,
}

impl Action {
    pub fn parse(name: &str) -> Option<Self> {
        match name {
            "sleep" => Some(Self::Sleep),
            "shutDown" => Some(Self::ShutDown),
            _ => None,
        }
    }
}

/// How this PC sleeps.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Sleep {
    Classic,
    /// Modern Standby: Windows goes there by itself once the display is off.
    Standby,
}

fn sleep_kind() -> Option<Sleep> {
    let mut caps = SYSTEM_POWER_CAPABILITIES::default();
    // SAFETY: fills the struct it is given.
    if !unsafe { GetPwrCapabilities(&mut caps) } {
        return None;
    }
    if caps.AoAc {
        Some(Sleep::Standby)
    } else if caps.SystemS1 || caps.SystemS2 || caps.SystemS3 {
        Some(Sleep::Classic)
    } else {
        None
    }
}

/// Starts it and returns; fails with "unsupported" on a PC that can't sleep.
pub fn run(action: Action) -> Result<(), String> {
    let sleep = match action {
        Action::Sleep => Some(sleep_kind().ok_or("unsupported")?),
        Action::ShutDown => None,
    };
    thread::spawn(move || {
        thread::sleep(DELAY);
        match sleep {
            // SAFETY: plain calls without pointers.
            Some(Sleep::Classic) => {
                if !unsafe { SetSuspendState(false, false, false) } {
                    log::warn!("sleep from the phone failed: {}", windows::core::Error::from_thread());
                }
            }
            Some(Sleep::Standby) => {
                if let Err(e) = unsafe { PostMessageW(Some(HWND_BROADCAST), WM_SYSCOMMAND, WPARAM(SC_MONITORPOWER as usize), LPARAM(2)) } {
                    log::warn!("sleep from the phone failed: {e}");
                }
            }
            None => shut_down(),
        }
    });
    Ok(())
}

/// `/hybrid` is the Start menu's way (Fast Startup where it is on). Any time
/// but 0 would force programs closed.
fn shut_down() {
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
    let exe = format!(r"{root}\System32\shutdown.exe");
    let run = |args: &[&str]| Command::new(&exe).args(args).creation_flags(CREATE_NO_WINDOW).status().is_ok_and(|s| s.success());
    // Refused where hibernation is off.
    if !run(&["/s", "/hybrid", "/t", "0"]) && !run(&["/s", "/t", "0"]) {
        log::warn!("shutdown from the phone failed");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_known_actions() {
        assert_eq!(Action::parse("sleep"), Some(Action::Sleep));
        assert_eq!(Action::parse("shutDown"), Some(Action::ShutDown));
        assert_eq!(Action::parse("restart"), None);
        assert_eq!(Action::parse(""), None);
    }
}
