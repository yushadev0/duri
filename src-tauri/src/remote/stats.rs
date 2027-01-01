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
    /// °C, the hottest GPU's, as Task Manager shows it; None when no driver tells.
    pub gpu_temp: Option<u8>,
    /// °C, the processor's package, and each core's (or CCD's) in order.
    /// Only while LibreHardwareMonitor runs its web server: Windows has no
    /// way of its own short of a kernel driver.
    pub cpu_temp: Option<u8>,
    pub cpu_cores: Vec<u8>,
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

/// LibreHardwareMonitor's web server (Options › Remote Web Server).
/// shortcut: its default port only; read it from LHM's config if people change it.
const LHM: &str = "127.0.0.1:8085";

/// "96,0 °C" or "96.0 °C": LHM writes numbers the way Windows' language does.
fn degrees(text: &str) -> Option<u8> {
    let n: String = text.trim().chars().take_while(|c| c.is_ascii_digit() || *c == ',' || *c == '.' || *c == '-').collect();
    let v: f64 = n.replace(',', ".").parse().ok()?;
    (v.is_finite() && v > 0.0).then(|| v.round().min(150.0) as u8)
}

/// The processor's temperatures in LHM's `data.json`: the package (Intel's
/// "CPU Package", AMD's "Tctl/Tdie"), else the hottest; then the cores,
/// or AMD's CCDs.
pub fn cpu_temps(json: &serde_json::Value) -> (Option<u8>, Vec<u8>) {
    use serde_json::Value;
    fn sensors<'a>(n: &'a Value, cpu: bool, out: &mut Vec<(&'a str, u8)>) {
        let cpu = cpu || n["HardwareId"].as_str().is_some_and(|h| h.starts_with("/intelcpu") || h.starts_with("/amdcpu"));
        if cpu
            && n["Type"] == "Temperature"
            && let (Some(name), Some(c)) = (n["Text"].as_str(), n["RawValue"].as_str().or(n["Value"].as_str()).and_then(degrees))
            && !name.contains("Distance")
        {
            out.push((name, c));
        }
        for c in n["Children"].as_array().into_iter().flatten() {
            sensors(c, cpu, out);
        }
    }
    let mut all = Vec::new();
    sensors(json, false, &mut all);
    let named = |names: &[&str]| all.iter().find(|(n, _)| names.contains(n)).map(|(_, c)| *c);
    let package = named(&["CPU Package", "Core (Tctl/Tdie)", "Core (Tdie)", "Core (Tctl)", "Package"]).or_else(|| all.iter().map(|(_, c)| *c).max());
    let cores = all
        .iter()
        .filter(|(n, _)| n.strip_prefix("CPU Core #").is_some_and(|k| k.parse::<u32>().is_ok()) || (n.starts_with("CCD") && !n.contains("Average")))
        .map(|(_, c)| *c)
        .collect();
    (package, cores)
}

/// LHM's sensors, or nothing when it doesn't answer at once.
fn lhm() -> Option<serde_json::Value> {
    use std::io::{Read, Write};
    use std::time::Duration;
    let addr = LHM.parse().ok()?;
    let mut tcp = std::net::TcpStream::connect_timeout(&addr, Duration::from_millis(150)).ok()?;
    tcp.set_read_timeout(Some(Duration::from_millis(600))).ok()?;
    tcp.write_all(b"GET /data.json HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n").ok()?;
    let mut body = Vec::new();
    tcp.take(4 << 20).read_to_end(&mut body).ok()?;
    let start = body.windows(4).position(|w| w == b"\r\n\r\n")? + 4;
    if !body.starts_with(b"HTTP/1.1 200") && !body.starts_with(b"HTTP/1.0 200") {
        return None;
    }
    serde_json::from_slice(&body[start..]).ok()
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

    /// The hottest adapter's temperature in °C, from the numbers Task Manager
    /// shows (WDDM 2.5 and later). Adapters that don't say are left out.
    pub fn gpu_temp() -> Option<u8> {
        use windows::Wdk::Graphics::Direct3D::*;
        let mut list = D3DKMT_ENUMADAPTERS2::default();
        // First how many, then the adapters themselves.
        unsafe { D3DKMTEnumAdapters2(&mut list) }.ok().ok()?;
        let mut adapters = vec![D3DKMT_ADAPTERINFO::default(); list.NumAdapters as usize];
        list.pAdapters = adapters.as_mut_ptr();
        unsafe { D3DKMTEnumAdapters2(&mut list) }.ok().ok()?;
        adapters.truncate(list.NumAdapters as usize);
        let mut hottest = None;
        for a in &adapters {
            let mut perf = D3DKMT_ADAPTER_PERFDATA::default();
            let mut q = D3DKMT_QUERYADAPTERINFO {
                hAdapter: a.hAdapter,
                Type: KMTQAITYPE_ADAPTERPERFDATA,
                pPrivateDriverData: (&raw mut perf).cast(),
                PrivateDriverDataSize: size_of::<D3DKMT_ADAPTER_PERFDATA>() as u32,
            };
            // In tenths of a degree; 0 from a driver that doesn't measure it.
            if unsafe { D3DKMTQueryAdapterInfo(&mut q) }.is_ok() && perf.Temperature > 0 {
                let c = (perf.Temperature / 10).min(150) as u8;
                hottest = hottest.max(Some(c));
            }
            unsafe {
                let _ = D3DKMTCloseAdapter(&D3DKMT_CLOSEADAPTER { hAdapter: a.hAdapter });
            }
        }
        hottest
    }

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
            let (cpu_temp, cpu_cores) = super::lhm().map(|j| super::cpu_temps(&j)).unwrap_or_default();
            Stats {
                cpu,
                ram: sample::memory().unwrap_or(0),
                gpu: (!engines.is_empty()).then(|| perf::busiest_engine(engines.iter().map(|(name, value)| (name.as_str(), *value)))),
                gpu_temp: gpu_temp(),
                cpu_temp,
                cpu_cores,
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
        for name in ["cpu", "ram", "gpu", "gpuTemp", "cpuTemp", "cpuCores", "ramUsed", "ramTotal", "down", "up", "diskRead", "diskWrite", "drives", "free", "read", "write"] {
            assert!(json.contains(&format!("\"{name}\":")), "{name} in {json}");
        }
        assert!(json.contains(r#""gpu":null"#));
    }

    #[test]
    fn finds_the_cpu_in_lhm() {
        let json: serde_json::Value = serde_json::from_str(
            r#"{"Children":[{"HardwareId":"/intelcpu/0","Children":[{"Text":"Temperatures","Children":[
                {"Text":"Core Max","Type":"Temperature","RawValue":"98,0 °C","Children":[]},
                {"Text":"CPU Core #1","Type":"Temperature","RawValue":"88,4 °C","Children":[]},
                {"Text":"CPU Core #2","Type":"Temperature","RawValue":"91.6 °C","Children":[]},
                {"Text":"CPU Package","Type":"Temperature","RawValue":"96,0 °C","Children":[]},
                {"Text":"CPU Core #1 Distance to TjMax","Type":"Temperature","RawValue":"2,0 °C","Children":[]}]}]},
              {"HardwareId":"/gpu-nvidia/0","Children":[{"Text":"GPU Core","Type":"Temperature","RawValue":"80,0 °C","Children":[]}]}]}"#,
        )
        .unwrap();
        assert_eq!(cpu_temps(&json), (Some(96), vec![88, 92]));
        let amd: serde_json::Value = serde_json::from_str(
            r#"{"HardwareId":"/amdcpu/0","Children":[{"Text":"Core (Tctl/Tdie)","Type":"Temperature","Value":"61.2 °C","Children":[]},
               {"Text":"CCD1 (Tdie)","Type":"Temperature","Value":"58.0 °C","Children":[]},{"Text":"CCDs Average (Tdie)","Type":"Temperature","Value":"58.0 °C","Children":[]}]}"#,
        )
        .unwrap();
        assert_eq!(cpu_temps(&amd), (Some(61), vec![58]));
        assert_eq!(cpu_temps(&serde_json::json!({})), (None, vec![]));
        assert_eq!(degrees("—"), None);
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
        assert!(s.gpu_temp.is_none_or(|c| (10..=120).contains(&c)), "{:?}", s.gpu_temp);
        println!("{s:?}");
    }
}
