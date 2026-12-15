//! `system.stats`: how busy the PC is, once a second, for the Deck's system
//! widgets. On demand: nothing is measured unless a phone shows one. Same
//! sources as the taskbar clock's tokens (Windows' performance counters).

use serde::Serialize;
use std::sync::Mutex;
use tauri::AppHandle;

pub const TOPIC: &str = "system.stats";

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Drive {
    /// "C:"
    pub name: String,
    /// Bytes.
    pub free: u64,
    pub total: u64,
    /// Bytes per second.
    pub read: u64,
    pub write: u64,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    /// 0 – 100
    pub cpu: u8,
    pub ram: u8,
    /// None when Windows reports no GPU.
    pub gpu: Option<u8>,
    /// Bytes.
    pub ram_used: u64,
    pub ram_total: u64,
    /// Bytes per second.
    pub down: u64,
    pub up: u64,
    /// All drives together.
    pub disk_read: u64,
    pub disk_write: u64,
    pub drives: Vec<Drive>,
}

struct State {
    on: bool,
    /// Bumped on every start and stop: a worker from before one ends itself.
    generation: u64,
    last: Option<Stats>,
}

static STATE: Mutex<State> = Mutex::new(State { on: false, generation: 0, last: None });

/// The latest measurement, while they run.
pub fn last() -> Option<serde_json::Value> {
    STATE.lock().ok()?.last.as_ref().and_then(|s| serde_json::to_value(s).ok())
}

/// Whether any phone shows a system widget now.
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
        let spawned = std::thread::Builder::new().name("duri-stats".into()).spawn(move || win::work(app, generation));
        if spawned.is_err() {
            s.on = false;
        }
    }
    #[cfg(not(windows))]
    let _ = app;
}

#[cfg(windows)]
mod win {
    use super::{Drive, STATE, Stats, TOPIC};
    use crate::system::{cpu_percent, sample};
    use crate::taskbar_clock::perf::{self, Counter};
    use std::time::Duration;
    use tauri::AppHandle;
    use windows::Win32::Storage::FileSystem::{GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives};
    use windows::core::HSTRING;

    /// Each drive by its letter, and `_Total`.
    const DRIVE_READ: &str = "\\LogicalDisk(*)\\Disk Read Bytes/sec";
    const DRIVE_WRITE: &str = "\\LogicalDisk(*)\\Disk Write Bytes/sec";

    const EVERY: Duration = Duration::from_secs(1);
    /// Free space changes slowly: look this many ticks apart.
    const DRIVES_EVERY: u32 = 30;
    /// GetDriveTypeW's answer for a built-in disk (not USB, network or DVD).
    const DRIVE_FIXED: u32 = 3;

    pub fn drives() -> Vec<Drive> {
        let mask = unsafe { GetLogicalDrives() };
        (0..26u8)
            .filter(|i| mask & (1 << i) != 0)
            .filter_map(|i| {
                let name = format!("{}:", (b'A' + i) as char);
                let root = HSTRING::from(format!("{name}\\"));
                let (mut free, mut total) = (0u64, 0u64);
                unsafe {
                    if GetDriveTypeW(&root) != DRIVE_FIXED {
                        return None;
                    }
                    GetDiskFreeSpaceExW(&root, Some(&mut free), Some(&mut total), None).ok()?;
                }
                (total > 0).then_some(Drive { name, free, total, read: 0, write: 0 })
            })
            .collect()
    }

    /// Everything that needs two readings to give a rate.
    pub struct Sampler {
        cpu: Option<(u64, u64, u64)>,
        gpu: Option<Counter>,
        down: Option<Counter>,
        up: Option<Counter>,
        read: Option<Counter>,
        write: Option<Counter>,
        drives: Vec<Drive>,
        tick: u32,
    }

    impl Sampler {
        pub fn new() -> Self {
            Sampler {
                cpu: sample::times(),
                gpu: Counter::open(perf::GPU),
                down: Counter::open(perf::NETWORK_DOWN),
                up: Counter::open(perf::NETWORK_UP),
                read: Counter::open(DRIVE_READ),
                write: Counter::open(DRIVE_WRITE),
                drives: Vec::new(),
                tick: 0,
            }
        }

        pub fn sample(&mut self) -> Stats {
            if self.tick.is_multiple_of(DRIVES_EVERY) {
                self.drives = drives();
            }
            self.tick = self.tick.wrapping_add(1);
            let times = sample::times();
            let cpu = self.cpu.zip(times).map_or(0, |(before, now)| cpu_percent(before, now));
            self.cpu = times;
            let total = |c: &mut Option<Counter>| c.as_mut().map_or(0, |c| c.total() as u64);
            let rates = |c: &mut Option<Counter>| c.as_mut().map(Counter::read).unwrap_or_default();
            let of = |rates: &[(String, f64)], name: &str| rates.iter().find(|(n, _)| n == name).map_or(0, |(_, v)| v.max(0.0) as u64);
            let (read, write) = (rates(&mut self.read), rates(&mut self.write));
            for d in &mut self.drives {
                d.read = of(&read, &d.name);
                d.write = of(&write, &d.name);
            }
            let engines = self.gpu.as_mut().map(Counter::read).unwrap_or_default();
            let (ram_used, ram_total) = sample::memory_bytes().unwrap_or_default();
            Stats {
                cpu,
                ram: sample::memory().unwrap_or(0),
                gpu: (!engines.is_empty()).then(|| perf::busiest_engine(engines.iter().map(|(name, value)| (name.as_str(), *value)))),
                ram_used,
                ram_total,
                down: total(&mut self.down),
                up: total(&mut self.up),
                disk_read: of(&read, "_Total"),
                disk_write: of(&write, "_Total"),
                drives: self.drives.clone(),
            }
        }
    }

    pub fn work(app: AppHandle, generation: u64) {
        let mut sampler = Sampler::new();
        loop {
            std::thread::sleep(EVERY);
            if STATE.lock().map_or(true, |s| s.generation != generation) {
                return;
            }
            let stats = sampler.sample();
            let Ok(json) = serde_json::to_string(&stats) else { continue };
            match STATE.lock() {
                Ok(mut s) if s.generation == generation => s.last = Some(stats),
                _ => return,
            }
            // Not under our lock: publishing takes the connections' lock, and they take ours.
            crate::remote::publish(&app, TOPIC, &json);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_match_the_phone() {
        let stats = Stats { gpu: None, drives: vec![Drive { name: "C:".into(), free: 1, total: 2, read: 3, write: 4 }], ..Default::default() };
        let json = serde_json::to_string(&stats).unwrap();
        for name in ["cpu", "ram", "gpu", "ramUsed", "ramTotal", "down", "up", "diskRead", "diskWrite", "drives", "free", "read", "write"] {
            assert!(json.contains(&format!("\"{name}\":")), "{name} in {json}");
        }
        assert!(json.contains(r#""gpu":null"#));
    }

    #[cfg(windows)]
    #[test]
    fn measures_this_pc() {
        let mut sampler = win::Sampler::new();
        std::thread::sleep(std::time::Duration::from_millis(300));
        let s = sampler.sample();
        assert!(s.cpu <= 100 && s.ram > 0 && s.ram <= 100);
        assert!(s.ram_used > 0 && s.ram_used < s.ram_total);
        assert!(s.drives.iter().all(|d| d.free <= d.total), "{:?}", s.drives);
        assert!(s.drives.iter().any(|d| d.name == "C:"), "{:?}", s.drives);
        println!("{s:?}");
    }
}
