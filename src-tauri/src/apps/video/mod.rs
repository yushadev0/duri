//! Video: downloads videos, or just their sound, from YouTube, Instagram, X
//! and the other sites yt-dlp knows, into the Downloads folder.
//!
//! The same system as Ferry's video downloads: yt-dlp runs as a separate
//! process; the page is first read without JavaScript (quick, lists every
//! quality and size) while a full read, with stream links that download, runs
//! on in the background and is handed to the download with
//! `--load-info-json`. ffmpeg (merging video and audio, making MP3s) is the
//! Converter's. One download runs at a time; the UI mirrors
//! `video://changed` snapshots.

pub mod tools;
pub mod ytdlp;

use crate::apps::convert::{self, Convert};
use crate::time::now_ms;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::Child;
use std::sync::{mpsc, Arc, Condvar, Mutex};
use std::time::{Duration, Instant, SystemTime};
use tauri::{AppHandle, Emitter, Manager, State};
use ytdlp::{Info, Options};

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum Tools {
    Missing,
    Downloading { progress: f64 },
    Ready,
    Failed { error: String },
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    Queued,
    Running,
    Done,
    Failed,
    Cancelled,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub id: u64,
    pub url: String,
    pub title: String,
    pub thumbnail: Option<String>,
    pub options: Options,
    pub status: Status,
    /// 0…1, None while unknown.
    pub progress: Option<f64>,
    pub downloaded: u64,
    pub total: Option<u64>,
    /// Bytes per second.
    pub speed: u64,
    /// The streams are in; ffmpeg is joining them or making the MP3.
    pub finishing: bool,
    pub output: Option<String>,
    pub error: Option<String>,
    /// Unix ms, for the time left.
    pub started_at: Option<i64>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub tools: Tools,
    /// The Converter's ffmpeg is there too.
    pub ffmpeg: bool,
    pub yt_dlp_version: Option<String>,
    pub jobs: Vec<Job>,
    /// Download sizes, for the consent prompt.
    pub package_bytes: u64,
    pub ffmpeg_bytes: u64,
}

/// yt-dlp's full answer about a page: `None` while it is being read, then
/// `Some(answer)`, which is `Some(None)` when the read failed.
type Answer = Option<Option<Arc<Vec<u8>>>>;

#[derive(Default)]
struct Slot {
    answer: Mutex<Answer>,
    ready: Condvar,
}

struct Inner {
    tools: Tools,
    version: Option<String>,
    jobs: Vec<Job>,
    next_id: u64,
    cancel_install: bool,
    /// A new yt-dlp is being swapped in; downloads wait.
    updating: bool,
}

pub struct Video {
    inner: Mutex<Inner>,
    wake: Condvar,
    /// The yt-dlp process that is running, so Cancel can stop it.
    child: Mutex<Option<Child>>,
    paths: tools::Paths,
    /// Full reads of pages by address, from `video_inspect`.
    infos: Mutex<HashMap<String, (Instant, Arc<Slot>)>>,
}

/// Finished jobs kept for the list.
const KEEP_FINISHED: usize = 20;
const EMIT_EVERY: Duration = Duration::from_millis(250);
/// How long a full read is used instead of reading the page again. Stream
/// links last longer (YouTube: about 6 hours), and a refused link falls back
/// to reading the page.
const INFO_REUSE: Duration = Duration::from_secs(60 * 60);
/// Parallel fragment downloads for HLS/DASH streams.
const FRAGMENTS: &str = "4";

impl Video {
    fn snapshot(&self, ffmpeg: bool) -> Snapshot {
        let s = self.inner.lock().unwrap();
        Snapshot {
            tools: s.tools.clone(),
            ffmpeg,
            yt_dlp_version: s.version.clone(),
            jobs: s.jobs.clone(),
            package_bytes: tools::PACKAGE_BYTES,
            ffmpeg_bytes: convert::tools::PACKAGE_BYTES,
        }
    }

    fn update(&self, f: impl FnOnce(&mut Inner)) {
        if let Ok(mut s) = self.inner.lock() {
            f(&mut s);
        }
    }

    fn job(&self, id: u64, f: impl FnOnce(&mut Job)) {
        self.update(|s| {
            if let Some(j) = s.jobs.iter_mut().find(|j| j.id == id) {
                f(j);
            }
        });
    }

    fn cancelled(&self, id: u64) -> bool {
        self.inner.lock().is_ok_and(|s| s.jobs.iter().any(|j| j.id == id && j.status == Status::Cancelled))
    }

    fn busy(&self) -> bool {
        self.inner
            .lock()
            .is_ok_and(|s| matches!(s.tools, Tools::Downloading { .. }) || s.jobs.iter().any(|j| j.status == Status::Running))
    }

    fn saved_info(&self, url: &str) -> Option<Arc<Slot>> {
        let mut saved = self.infos.lock().unwrap();
        saved.retain(|_, (at, _)| at.elapsed() < INFO_REUSE);
        saved.get(url).map(|(_, slot)| slot.clone())
    }

    fn forget_info(&self, url: &str) {
        let mut saved = self.infos.lock().unwrap();
        if let Some((_, slot)) = saved.get(url).cloned() {
            saved.retain(|_, (_, s)| !Arc::ptr_eq(s, &slot));
        }
    }
}

fn ffmpeg_ready(app: &AppHandle) -> bool {
    app.try_state::<Arc<Convert>>().is_some_and(|c| c.ffmpeg_ready())
}

fn emit(app: &AppHandle) {
    let snap = app.state::<Arc<Video>>().snapshot(ffmpeg_ready(app));
    let _ = app.emit("video://changed", snap);
}

/// A video download is running or the tools are downloading (the
/// Converter mustn't remove ffmpeg then).
pub fn busy(app: &AppHandle) -> bool {
    app.try_state::<Arc<Video>>().is_some_and(|v| v.busy())
}

/// Call after `convert::init`: ffmpeg is the Converter's.
pub fn init(app: &AppHandle) {
    let local = app
        .path()
        .local_data_dir()
        .map(|d| d.join("Duri"))
        .unwrap_or_else(|_| std::env::temp_dir().join("Duri"));
    let ffmpeg_dir = app.state::<Arc<Convert>>().ffmpeg_dir().to_path_buf();
    let dir = crate::package::bundled_tools().map_or_else(|| local.join("video"), |t| t.join("video"));
    let paths = tools::Paths { dir, ffmpeg_dir };
    let has = paths.has_own();
    let state = Arc::new(Video {
        inner: Mutex::new(Inner {
            tools: if has { Tools::Ready } else { Tools::Missing },
            version: if has { paths.versions().yt_dlp } else { None },
            jobs: Vec::new(),
            next_id: 1,
            cancel_install: false,
            updating: false,
        }),
        wake: Condvar::new(),
        child: Mutex::new(None),
        paths,
        infos: Mutex::new(HashMap::new()),
    });
    app.manage(state.clone());
    {
        let (app, state) = (app.clone(), state.clone());
        std::thread::Builder::new()
            .name("duri-video".into())
            .spawn(move || worker(app, state))
            .expect("failed to spawn video thread");
    }
    // The Store updates the yt-dlp in its package (and that folder is read-only).
    if crate::package::packaged() {
        return;
    }
    let app = app.clone();
    std::thread::Builder::new()
        .name("duri-video-update".into())
        .spawn(move || keep_current(app, state))
        .expect("failed to spawn video update thread");
}

/// Looks for a new yt-dlp a minute after start and then every few hours
/// (asking GitHub at most once a day), while nothing is downloading.
fn keep_current(app: AppHandle, state: Arc<Video>) {
    std::thread::sleep(Duration::from_secs(60));
    loop {
        let due = tools::now().saturating_sub(state.paths.versions().checked_at) >= tools::UPDATE_EVERY_SECS;
        if due {
            let _ = update_now(&app, &state);
        }
        std::thread::sleep(Duration::from_secs(3 * 60 * 60));
    }
}

/// Installs a newer yt-dlp if there is one. Ok(None) when it was current.
fn update_now(app: &AppHandle, state: &Video) -> Result<Option<String>, String> {
    {
        let mut s = state.inner.lock().unwrap();
        let running = s.jobs.iter().any(|j| j.status == Status::Running);
        if s.tools != Tools::Ready || s.updating || running {
            return Err("busy".into());
        }
        s.updating = true;
    }
    emit(app);
    let result = state.paths.update();
    state.update(|s| {
        s.updating = false;
        if let Ok(Some(v)) = &result {
            s.version = Some(v.clone());
        }
        // A failed swap can leave no yt-dlp behind.
        if !state.paths.has_own() {
            s.tools = Tools::Missing;
        }
    });
    state.wake.notify_all();
    emit(app);
    result
}

/// Runs queued downloads one after another.
fn worker(app: AppHandle, state: Arc<Video>) {
    loop {
        let id = {
            let mut s = state.inner.lock().unwrap();
            loop {
                let next = (s.tools == Tools::Ready && !s.updating)
                    .then(|| s.jobs.iter().find(|j| j.status == Status::Queued).map(|j| j.id))
                    .flatten();
                if let Some(id) = next {
                    break id;
                }
                s = state.wake.wait(s).unwrap();
            }
        };
        state.job(id, |j| {
            j.status = Status::Running;
            j.started_at = Some(now_ms());
        });
        emit(&app);
        let since = SystemTime::now();
        let result = run(&app, &state, id, since);
        let cancelled = state.cancelled(id);
        let output = state.inner.lock().ok().and_then(|s| s.jobs.iter().find(|j| j.id == id).and_then(|j| j.output.clone()));
        if (result.is_err() || cancelled)
            && let Some(out) = &output
        {
            // Half-downloaded streams are no use to anyone.
            ytdlp::remove_leftovers(Path::new(out), true, since);
        } else if let Ok(path) = &result {
            ytdlp::remove_leftovers(path, false, since);
        }
        state.job(id, |j| {
            j.speed = 0;
            j.finishing = false;
            match (&result, cancelled) {
                (_, true) => j.output = None,
                (Ok(path), false) => {
                    j.status = Status::Done;
                    j.progress = Some(1.0);
                    j.output = Some(path.to_string_lossy().into_owned());
                }
                (Err(e), false) => {
                    j.status = Status::Failed;
                    j.error = Some(e.clone());
                    j.output = None;
                }
            }
        });
        state.update(prune);
        emit(&app);
    }
}

/// Keeps the newest finished jobs only.
fn prune(s: &mut Inner) {
    let finished = |j: &Job| matches!(j.status, Status::Done | Status::Failed | Status::Cancelled);
    let mut extra = s.jobs.iter().filter(|j| finished(j)).count().saturating_sub(KEEP_FINISHED);
    s.jobs.retain(|j| {
        if extra > 0 && finished(j) {
            extra -= 1;
            false
        } else {
            true
        }
    });
}

pub fn downloads_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .download_dir()
        .or_else(|_| app.path().home_dir().map(|h| h.join("Downloads")))
        .unwrap_or_else(|_| std::env::temp_dir())
}

fn run(app: &AppHandle, state: &Video, id: u64, since: SystemTime) -> Result<PathBuf, String> {
    if !ffmpeg_ready(app) {
        return Err("ffmpeg is missing; open the Converter to download it again".into());
    }
    let (url, title, options) = {
        let s = state.inner.lock().unwrap();
        let j = s.jobs.iter().find(|j| j.id == id).ok_or("gone")?;
        (j.url.clone(), j.title.clone(), j.options.clone())
    };
    let dir = downloads_dir(app);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let target = {
        let s = state.inner.lock().unwrap();
        let others: Vec<&str> = s.jobs.iter().filter(|j| j.id != id).filter_map(|j| j.output.as_deref()).collect();
        ytdlp::unique_path(&dir, &ytdlp::safe_name(&title), options.ext(), |p| {
            p.exists() || others.iter().any(|o| Path::new(o) == p)
        })
    };
    state.job(id, |j| j.output = Some(target.to_string_lossy().into_owned()));

    // The full read started by video_inspect may still be running; wait for
    // it rather than reading the page a second time.
    let saved = match state.saved_info(&url) {
        None => None,
        Some(slot) => {
            let mut answer = slot.answer.lock().unwrap();
            while answer.is_none() {
                if state.cancelled(id) {
                    return Err("cancelled".into());
                }
                answer = slot.ready.wait_timeout(answer, Duration::from_millis(200)).unwrap().0;
            }
            answer.clone().flatten()
        }
    };
    let Some(json) = saved else {
        return attempt(app, state, id, &url, &target, &options, None);
    };
    let file = std::env::temp_dir().join(format!("duri-video-{}-{id}.info.json", std::process::id()));
    std::fs::write(&file, &*json).map_err(|e| e.to_string())?;
    let result = attempt(app, state, id, &url, &target, &options, Some(&file));
    let _ = std::fs::remove_file(&file);
    match result {
        // The stream links in the saved answer may have expired or been
        // refused; read the page afresh.
        Err(_) if !state.cancelled(id) => {
            state.forget_info(&url);
            ytdlp::remove_leftovers(&target, true, since);
            state.job(id, |j| {
                j.progress = None;
                j.downloaded = 0;
                j.total = None;
            });
            attempt(app, state, id, &url, &target, &options, None)
        }
        result => result,
    }
}

/// One run of yt-dlp, from the page or from a saved answer (`info_file`).
fn attempt(
    app: &AppHandle,
    state: &Video,
    id: u64,
    url: &str,
    target: &Path,
    options: &Options,
    info_file: Option<&Path>,
) -> Result<PathBuf, String> {
    let dir = target.parent().ok_or("no folder")?;
    let stem = target.file_stem().map(|s| s.to_string_lossy().into_owned()).ok_or("no name")?;
    // `%` starts a field in yt-dlp's output template.
    let template = dir.join(format!("{}.%(ext)s", stem.replace('%', "%%")));

    let mut cmd = ytdlp::command(&state.paths.programs(), true);
    cmd.args(ytdlp::progress_args())
        .args(["--no-simulate", "--continue", "--no-mtime", "--concurrent-fragments", FRAGMENTS])
        .args(["--retries", "10", "--fragment-retries", "10"])
        .args(ytdlp::format_args(options))
        .arg("-o")
        .arg(&template);
    match info_file {
        Some(file) => cmd.arg("--load-info-json").arg(file),
        None => cmd.arg("--").arg(url),
    };

    // Holding the slot while checking means a Cancel either sees the child
    // or is seen here.
    let mut slot = state.child.lock().unwrap();
    if state.cancelled(id) {
        return Err("cancelled".into());
    }
    let mut child = cmd.spawn().map_err(|e| format!("could not start yt-dlp: {e}"))?;
    let (tx, rx) = mpsc::channel::<(bool, String)>();
    for (stream, is_err) in [
        (child.stdout.take().map(|s| Box::new(s) as Box<dyn std::io::Read + Send>), false),
        (child.stderr.take().map(|s| Box::new(s) as Box<dyn std::io::Read + Send>), true),
    ] {
        let Some(stream) = stream else { continue };
        let tx = tx.clone();
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stream);
            let mut buf = Vec::new();
            while reader.read_until(b'\n', &mut buf).is_ok_and(|n| n > 0) {
                let line = String::from_utf8_lossy(&buf).trim_end().to_string();
                buf.clear();
                if tx.send((is_err, line)).is_err() {
                    break;
                }
            }
        });
    }
    drop(tx);
    *slot = Some(child);
    drop(slot);

    let mut tally = ytdlp::Tally::default();
    let mut stderr_tail: Vec<String> = Vec::new();
    let mut final_path: Option<PathBuf> = None;
    let mut last_emit = Instant::now() - EMIT_EVERY;
    for (is_err, line) in rx {
        if let Some(p) = ytdlp::parse_progress(&line) {
            tally.update(p);
            let (downloaded, total, speed) = (tally.downloaded(), tally.total(), tally.speed());
            state.job(id, |j| {
                j.downloaded = downloaded;
                j.total = total;
                j.speed = speed;
                j.progress = total.filter(|t| *t > 0).map(|t| (downloaded as f64 / t as f64).clamp(0.0, 0.999));
            });
        } else if let Some(path) = line.trim().strip_prefix(ytdlp::DONE) {
            final_path = Some(PathBuf::from(path.trim()));
        } else if ["[Merger]", "[ExtractAudio]", "[VideoRemuxer]", "[FixupM3u8]", "[Metadata]"].iter().any(|p| line.starts_with(p)) {
            state.job(id, |j| {
                j.finishing = true;
                j.speed = 0;
            });
        } else if is_err {
            stderr_tail.push(line);
            if stderr_tail.len() > 40 {
                stderr_tail.remove(0);
            }
        }
        if last_emit.elapsed() >= EMIT_EVERY {
            last_emit = Instant::now();
            emit(app);
        }
    }

    let status = state.child.lock().unwrap().take().map(|mut c| c.wait());
    if state.cancelled(id) {
        return Err("cancelled".into());
    }
    match status {
        Some(Ok(s)) if s.success() => {}
        Some(Ok(_)) | None => return Err(ytdlp::error_text(&stderr_tail.join("\n"))),
        Some(Err(e)) => return Err(e.to_string()),
    }
    // yt-dlp names the file itself (the extension may differ).
    let path = match final_path {
        Some(p) if p.is_file() => p,
        _ => target.to_path_buf(),
    };
    if !path.is_file() {
        return Err("yt-dlp finished, but the file is missing".into());
    }
    Ok(path)
}

// ---- commands ----

#[tauri::command]
pub fn video_get(app: AppHandle, state: State<'_, Arc<Video>>) -> Snapshot {
    state.snapshot(ffmpeg_ready(&app))
}

/// Downloads what is missing: ffmpeg (shared with the Converter), yt-dlp and
/// QuickJS. The person agreed to it in the island.
#[tauri::command]
pub fn video_install(app: AppHandle, state: State<'_, Arc<Video>>) {
    let state = state.inner().clone();
    {
        let mut s = state.inner.lock().unwrap();
        if matches!(s.tools, Tools::Downloading { .. }) || (s.tools == Tools::Ready && ffmpeg_ready(&app)) {
            return;
        }
        s.tools = Tools::Downloading { progress: 0.0 };
        s.cancel_install = false;
    }
    emit(&app);
    std::thread::spawn(move || {
        let need_ffmpeg = !ffmpeg_ready(&app);
        let need_own = !state.paths.has_own();
        let (fb, ob) = (convert::tools::PACKAGE_BYTES as f64, tools::PACKAGE_BYTES as f64);
        // One bar for everything, weighted by size.
        let ffmpeg_share = match (need_ffmpeg, need_own) {
            (true, true) => fb / (fb + ob),
            (true, false) => 1.0,
            _ => 0.0,
        };
        let mut last_emit = Instant::now();
        let mut report = |p: f64| {
            let mut s = state.inner.lock().unwrap();
            if s.cancel_install {
                return false;
            }
            s.tools = Tools::Downloading { progress: p };
            drop(s);
            if last_emit.elapsed() >= EMIT_EVERY {
                last_emit = Instant::now();
                emit(&app);
            }
            true
        };
        let mut result = Ok(());
        if need_ffmpeg {
            let convert = app.state::<Arc<Convert>>().inner().clone();
            result = convert::install_ffmpeg(&app, &convert, |p| report(p * ffmpeg_share));
        }
        if result.is_ok() && need_own {
            result = state.paths.install(|p| report(ffmpeg_share + p * (1.0 - ffmpeg_share)));
        }
        let version = state.paths.versions().yt_dlp;
        state.update(|s| {
            s.tools = match result {
                _ if state.paths.has_own() && ffmpeg_ready(&app) => Tools::Ready,
                Ok(()) => Tools::Failed { error: "the tools were downloaded but are incomplete".into() },
                Err(_) if s.cancel_install => Tools::Missing,
                Err(error) => Tools::Failed { error },
            };
            s.version = version;
        });
        state.wake.notify_all();
        emit(&app);
    });
}

#[tauri::command]
pub fn video_cancel_install(state: State<'_, Arc<Video>>) {
    state.update(|s| s.cancel_install = true);
}

/// Looks for a newer yt-dlp now. Returns the new version, or null when it
/// was current.
#[tauri::command]
pub async fn video_update(app: AppHandle, state: State<'_, Arc<Video>>) -> Result<Option<String>, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || update_now(&app, &state)).await.map_err(|e| e.to_string())?
}

/// Removes yt-dlp and QuickJS again (ffmpeg stays; the Converter owns it).
#[tauri::command]
pub fn video_uninstall(app: AppHandle, state: State<'_, Arc<Video>>) -> Result<(), String> {
    if state.busy() || state.inner.lock().unwrap().updating {
        return Err("busy".into());
    }
    state.paths.remove()?;
    state.update(|s| {
        s.tools = Tools::Missing;
        s.version = None;
    });
    emit(&app);
    Ok(())
}

/// What a page holds: title, qualities, or a playlist's videos.
#[tauri::command]
pub async fn video_inspect(state: State<'_, Arc<Video>>, url: String) -> Result<Info, String> {
    let state = state.inner().clone();
    let url = ytdlp::as_link(&url).ok_or("not a link")?;
    if state.inner.lock().unwrap().tools != Tools::Ready {
        return Err("missing".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let programs = state.paths.programs();
        // A video opened from a playlist means the playlist, with that
        // video marked. If the list can't be read (private), the video.
        if let Some((list, video)) = ytdlp::youtube_playlist(&url)
            && let Ok((mut info, _)) = ytdlp::inspect(&programs, &list, false)
                .or_else(|_| ytdlp::inspect(&programs, &list, true))
            && let Some(entries) = info.entries.as_ref().filter(|e| !e.is_empty())
        {
            let id = ytdlp::youtube_id(&video);
            info.focus = entries.iter().find(|e| id.is_some() && ytdlp::youtube_id(&e.url) == id).map(|e| e.url.clone());
            return Ok(info);
        }
        // A quick read without JavaScript; if the page needs it even for
        // that, a full read.
        let (info, full) = match ytdlp::inspect(&programs, &url, false) {
            Ok((info, _)) => (info, None),
            Err(_) => {
                let (info, raw) = ytdlp::inspect(&programs, &url, true)?;
                (info, Some(raw))
            }
        };
        if info.entries.is_none() {
            let slot = Arc::new(Slot::default());
            match full {
                Some(raw) => *slot.answer.lock().unwrap() = Some(raw.map(Arc::new)),
                // The full read runs on while a quality is picked; the
                // download takes it from there.
                None => {
                    let (slot, page) = (slot.clone(), if info.url.is_empty() { url.clone() } else { info.url.clone() });
                    std::thread::spawn(move || {
                        let raw = ytdlp::inspect(&programs, &page, true).ok().and_then(|(_, raw)| raw).map(Arc::new);
                        *slot.answer.lock().unwrap() = Some(raw);
                        slot.ready.notify_all();
                    });
                }
            }
            let mut saved = state.infos.lock().unwrap();
            saved.retain(|_, (at, _)| at.elapsed() < INFO_REUSE);
            // The UI sends the page's own address back, which may differ
            // from what was pasted (youtu.be links, tracking parameters).
            for key in [url.as_str(), info.url.as_str()] {
                if !key.is_empty() {
                    saved.insert(key.to_string(), (Instant::now(), slot.clone()));
                }
            }
        }
        Ok(info)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Deserialize)]
pub struct StartItem {
    pub url: String,
    pub title: Option<String>,
    pub thumbnail: Option<String>,
    pub size: Option<u64>,
}

/// Queues one download per item, all with the same options.
#[tauri::command]
pub fn video_start(app: AppHandle, state: State<'_, Arc<Video>>, items: Vec<StartItem>, options: Options) -> Vec<u64> {
    let mut ids = Vec::new();
    state.update(|s| {
        for item in items {
            let Some(url) = ytdlp::as_link(&item.url) else { continue };
            let id = s.next_id;
            s.next_id += 1;
            ids.push(id);
            s.jobs.push(Job {
                id,
                title: item.title.filter(|t| !t.trim().is_empty()).unwrap_or_else(|| url.clone()),
                url,
                thumbnail: item.thumbnail,
                options: options.clone(),
                status: Status::Queued,
                progress: None,
                downloaded: 0,
                total: item.size,
                speed: 0,
                finishing: false,
                output: None,
                error: None,
                started_at: None,
            });
        }
    });
    state.wake.notify_all();
    emit(&app);
    ids
}

#[tauri::command]
pub fn video_cancel(app: AppHandle, state: State<'_, Arc<Video>>, id: u64) {
    let mut running = false;
    state.job(id, |j| {
        running = j.status == Status::Running;
        if matches!(j.status, Status::Queued | Status::Running) {
            j.status = Status::Cancelled;
            j.speed = 0;
        }
    });
    if running && let Some(child) = state.child.lock().unwrap().as_mut() {
        ytdlp::kill_tree(child);
    }
    emit(&app);
}

/// Forgets finished downloads.
#[tauri::command]
pub fn video_clear(app: AppHandle, state: State<'_, Arc<Video>>) {
    state.update(|s| s.jobs.retain(|j| matches!(j.status, Status::Queued | Status::Running)));
    emit(&app);
}

/// The link on the clipboard, if it holds one (for Paste in the island,
/// which reads it without taking focus).
#[tauri::command]
pub fn video_clipboard_link() -> Option<String> {
    #[cfg(windows)]
    {
        let text: String = clipboard_win::get_clipboard(clipboard_win::formats::Unicode).ok()?;
        ytdlp::as_link(&text)
    }
    #[cfg(not(windows))]
    None
}
