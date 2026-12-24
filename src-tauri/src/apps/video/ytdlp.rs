//! Talking to yt-dlp: what to ask it, and reading what it says back.
//!
//! Adapted from Ferry's `media` module (same author, MIT): the page is read
//! with `-J`, a download prints progress lines in a template of our own, and
//! the finished file's path comes from `--print after_move:`.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::SystemTime;

/// Where the helper programs are.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Programs {
    pub yt_dlp: PathBuf,
    /// The folder with ffmpeg.exe and ffprobe.exe (the Converter's).
    pub ffmpeg_dir: PathBuf,
    /// A JavaScript runtime yt-dlp needs for YouTube (QuickJS).
    pub qjs: PathBuf,
}

/// Video (with sound) or sound only.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    #[default]
    Video,
    Audio,
}

/// File type of an audio download.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum AudioFormat {
    /// Plays everywhere; converted, so a little lossy.
    #[default]
    Mp3,
    /// The site's own AAC audio where it has it (YouTube), without converting.
    M4a,
}

/// What to take from the page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Options {
    pub kind: Kind,
    /// Highest video height (1080 for 1080p); `None` takes the best there is.
    pub max_height: Option<u32>,
    pub audio_format: AudioFormat,
}

impl Options {
    /// Extension of the finished file.
    pub fn ext(&self) -> &'static str {
        match (self.kind, self.audio_format) {
            (Kind::Video, _) => "mp4",
            (Kind::Audio, AudioFormat::Mp3) => "mp3",
            (Kind::Audio, AudioFormat::M4a) => "m4a",
        }
    }
}

/// One video height on offer and roughly how big the download is.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Quality {
    pub height: u32,
    /// Video plus the best audio, in bytes, when the site tells.
    pub size: Option<u64>,
}

/// One video of a playlist.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Entry {
    pub url: String,
    pub title: Option<String>,
    /// Seconds.
    pub duration: Option<f64>,
}

/// What a page holds.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    /// The page's own address (canonical).
    pub url: String,
    pub title: Option<String>,
    pub uploader: Option<String>,
    /// Seconds.
    pub duration: Option<f64>,
    pub thumbnail: Option<String>,
    /// Name of the site ("Youtube", "Instagram"...).
    pub site: Option<String>,
    /// Video heights, highest first; empty for audio-only pages.
    pub qualities: Vec<Quality>,
    /// Size of the best audio stream, in bytes.
    pub audio_size: Option<u64>,
    /// Set for a playlist: its videos, in order.
    pub entries: Option<Vec<Entry>>,
    /// For a playlist reached through one of its videos: that video's entry.
    pub focus: Option<String>,
}

/// A yt-dlp command with the arguments every call gets. Without `js`,
/// yt-dlp doesn't solve YouTube's JavaScript challenges: it reads a page in a
/// quarter of the time and still lists every quality and size, but some
/// stream links wouldn't download, so downloads always get `js`.
pub fn command(p: &Programs, js: bool) -> Command {
    let mut cmd = Command::new(&p.yt_dlp);
    cmd.args(["--no-colors", "--ignore-config", "--no-playlist"]);
    cmd.arg("--ffmpeg-location").arg(&p.ffmpeg_dir);
    if js {
        cmd.arg("--js-runtimes").arg(format!("quickjs:{}", p.qjs.display()));
    } else {
        cmd.arg("--no-js-runtimes");
    }
    // yt-dlp is Python: without this, titles outside the console's code page
    // come out as '?' on Windows.
    cmd.env("PYTHONUTF8", "1").env("PYTHONIOENCODING", "utf-8");
    cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    crate::apps::convert::tools::hidden(&mut cmd);
    cmd
}

/// The useful part of yt-dlp's error output: its `ERROR:` lines, or the last line.
pub fn error_text(stderr: &str) -> String {
    let errors: Vec<&str> = stderr.lines().filter_map(|l| l.trim().strip_prefix("ERROR:")).map(str::trim).collect();
    let text = if errors.is_empty() {
        stderr.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("").trim().to_string()
    } else {
        errors.join(" ")
    };
    // "[youtube] abc: Video unavailable" → "Video unavailable".
    let text = match text.strip_prefix('[').and_then(|r| r.split_once("] ")) {
        Some((_, rest)) => rest.split_once(": ").map_or(rest, |(_, msg)| msg).to_string(),
        None => text,
    };
    if text.is_empty() { "yt-dlp stopped without saying why".into() } else { text.chars().take(300).collect() }
}

/// Reads the page at `url` without downloading: what it holds, and yt-dlp's
/// raw answer for a single video (handed back later with `--load-info-json`).
pub fn inspect(p: &Programs, url: &str, js: bool) -> Result<(Info, Option<Vec<u8>>), String> {
    let mut cmd = command(p, js);
    cmd.args(["-J", "--flat-playlist", "--no-warnings", "--"]).arg(url);
    let out = cmd.output().map_err(|e| format!("could not start yt-dlp: {e}"))?;
    if !out.status.success() {
        return Err(error_text(&String::from_utf8_lossy(&out.stderr)));
    }
    let json: Value = serde_json::from_slice(&out.stdout).map_err(|e| format!("yt-dlp's answer can't be read: {e}"))?;
    let info = parse_info(&json);
    let raw = info.entries.is_none().then_some(out.stdout);
    Ok((info, raw))
}

/// The version yt-dlp reports, such as "2026.11.23".
pub fn version(p: &Programs) -> Option<String> {
    let mut cmd = command(p, false);
    cmd.arg("--version");
    let out = cmd.output().ok()?;
    let v = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (out.status.success() && !v.is_empty()).then_some(v)
}

fn str_of(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).filter(|s| !s.trim().is_empty()).map(str::to_string)
}

fn size_of(format: &Value) -> Option<u64> {
    ["filesize", "filesize_approx"]
        .iter()
        .find_map(|k| format.get(*k).and_then(Value::as_f64))
        .filter(|s| *s > 0.0)
        .map(|s| s as u64)
}

/// The page's thumbnail, else the last (largest) of its list.
fn thumbnail_of(v: &Value) -> Option<String> {
    str_of(v, "thumbnail")
        .or_else(|| v.get("thumbnails")?.as_array()?.iter().rev().find_map(|t| str_of(t, "url")))
}

fn has_codec(format: &Value, key: &str) -> bool {
    format.get(key).and_then(Value::as_str).is_some_and(|c| c != "none")
}

pub fn parse_info(json: &Value) -> Info {
    let is_playlist = json.get("_type").and_then(Value::as_str) == Some("playlist");
    let entries = is_playlist.then(|| {
        json.get("entries")
            .and_then(Value::as_array)
            .map(|list| {
                list.iter()
                    .filter_map(|e| {
                        let url = str_of(e, "webpage_url").or_else(|| str_of(e, "url")).or_else(|| str_of(e, "original_url"))?;
                        Some(Entry { url, title: str_of(e, "title"), duration: e.get("duration").and_then(Value::as_f64) })
                    })
                    .collect()
            })
            .unwrap_or_default()
    });

    let formats = json.get("formats").and_then(Value::as_array).cloned().unwrap_or_default();
    let audio_size = formats.iter().filter(|f| has_codec(f, "acodec") && !has_codec(f, "vcodec")).filter_map(size_of).max();
    let mut qualities: Vec<Quality> = Vec::new();
    for f in &formats {
        let Some(height) = f.get("height").and_then(Value::as_u64).map(|h| h as u32) else {
            continue;
        };
        if height == 0 || !has_codec(f, "vcodec") {
            continue;
        }
        let size = size_of(f).map(|s| if has_codec(f, "acodec") { s } else { s + audio_size.unwrap_or(0) });
        match qualities.iter_mut().find(|q| q.height == height) {
            // The biggest stream at that height, which is the one yt-dlp tends to pick.
            Some(q) => q.size = q.size.max(size),
            None => qualities.push(Quality { height, size }),
        }
    }
    qualities.sort_by_key(|q| std::cmp::Reverse(q.height));

    Info {
        url: str_of(json, "webpage_url").or_else(|| str_of(json, "original_url")).unwrap_or_default(),
        title: str_of(json, "title"),
        uploader: str_of(json, "uploader").or_else(|| str_of(json, "channel")),
        duration: json.get("duration").and_then(Value::as_f64),
        thumbnail: thumbnail_of(json),
        site: str_of(json, "extractor_key"),
        qualities,
        audio_size,
        entries,
        focus: None,
    }
}

/// yt-dlp arguments that pick and convert the streams for `opts`.
pub fn format_args(opts: &Options) -> Vec<String> {
    let args: Vec<String> = match opts.kind {
        Kind::Video => {
            // Best video and audio up to the chosen height, preferring MP4 and
            // M4A so the result plays everywhere without converting.
            let res = match opts.max_height {
                Some(h) => format!("res:{h}"),
                None => "res".into(),
            };
            vec![
                "-f".into(),
                "bv*+ba/b".into(),
                "-S".into(),
                format!("{res},ext:mp4:m4a"),
                "--merge-output-format".into(),
                "mp4".into(),
                "--remux-video".into(),
                "mp4".into(),
            ]
        }
        Kind::Audio => {
            let format = match opts.audio_format {
                AudioFormat::Mp3 => "ba/b",
                AudioFormat::M4a => "ba[ext=m4a]/ba/b",
            };
            ["-f", format, "-x", "--audio-format", opts.ext(), "--audio-quality", "0", "--embed-metadata"]
                .map(String::from)
                .to_vec()
        }
    };
    args
}

/// Prefix of the progress lines Duri asks yt-dlp for.
pub const PROGRESS: &str = "DURI-PROGRESS|";
/// Prefix of the line with the finished file's path.
pub const DONE: &str = "DURI-FILE|";

/// The arguments that make yt-dlp print [`PROGRESS`] and [`DONE`] lines.
pub fn progress_args() -> Vec<String> {
    vec![
        "--newline".into(),
        "--progress".into(),
        "--progress-delta".into(),
        "0.5".into(),
        "--progress-template".into(),
        format!(
            "download:{PROGRESS}%(progress.downloaded_bytes)s|%(progress.total_bytes)s|\
             %(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.filename)s"
        ),
        "--print".into(),
        format!("after_move:{DONE}%(filepath)s"),
    ]
}

/// One progress line: bytes so far and expected total of the current stream.
#[derive(Debug, Clone, PartialEq)]
pub struct ProgressLine {
    pub file: String,
    pub downloaded: u64,
    pub total: Option<u64>,
    pub speed: Option<u64>,
}

fn number(s: &str) -> Option<f64> {
    s.trim().parse::<f64>().ok().filter(|v| v.is_finite() && *v >= 0.0)
}

pub fn parse_progress(line: &str) -> Option<ProgressLine> {
    let rest = line.trim().strip_prefix(PROGRESS)?;
    let mut fields = rest.split('|');
    let downloaded = number(fields.next()?)? as u64;
    let total = number(fields.next()?).map(|v| v as u64);
    let estimate = number(fields.next()?).map(|v| v as u64);
    let speed = number(fields.next()?).map(|v| v as u64);
    let file = fields.collect::<Vec<_>>().join("|");
    Some(ProgressLine { file, downloaded, total: total.or(estimate).filter(|t| *t > 0), speed })
}

/// Adds up the progress of the streams of one download (a video and an audio
/// stream are downloaded one after the other, each counting from zero).
#[derive(Debug, Default)]
pub struct Tally {
    /// Finished streams: file name and bytes.
    done: Vec<(String, u64)>,
    current: Option<ProgressLine>,
}

impl Tally {
    pub fn update(&mut self, line: ProgressLine) {
        if let Some(cur) = self.current.take()
            && cur.file != line.file
            && !self.done.iter().any(|(f, _)| *f == cur.file)
        {
            let size = cur.total.unwrap_or(cur.downloaded).max(cur.downloaded);
            self.done.push((cur.file, size));
        }
        self.done.retain(|(f, _)| *f != line.file);
        self.current = Some(line);
    }

    pub fn downloaded(&self) -> u64 {
        self.done.iter().map(|(_, s)| s).sum::<u64>() + self.current.as_ref().map_or(0, |c| c.downloaded)
    }

    /// Known bytes of all streams seen so far.
    pub fn total(&self) -> Option<u64> {
        let cur = self.current.as_ref()?;
        Some(self.done.iter().map(|(_, s)| s).sum::<u64>() + cur.total?.max(cur.downloaded))
    }

    pub fn speed(&self) -> u64 {
        self.current.as_ref().and_then(|c| c.speed).unwrap_or(0)
    }
}

/// A title made safe as a Windows file name (without extension).
pub fn safe_name(title: &str) -> String {
    let cleaned: String = title
        .chars()
        .map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { ' ' } else { c })
        .collect();
    let mut name = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    // Keep paths well under MAX_PATH.
    if name.chars().count() > 120 {
        name = name.chars().take(120).collect::<String>().trim_end().to_string();
    }
    let name = name.trim_end_matches(['.', ' ']).to_string();
    let reserved = ["CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "LPT1", "LPT2", "LPT3"];
    if name.is_empty() || reserved.iter().any(|r| r.eq_ignore_ascii_case(&name)) { "video".into() } else { name }
}

/// `dir\stem.ext`, or `stem (1).ext` and so on when that is taken.
pub fn unique_path(dir: &Path, stem: &str, ext: &str, taken: impl Fn(&Path) -> bool) -> PathBuf {
    let mut candidate = dir.join(format!("{stem}.{ext}"));
    let mut n = 1;
    while taken(&candidate) {
        candidate = dir.join(format!("{stem} ({n}).{ext}"));
        n += 1;
    }
    candidate
}

/// Unfinished files yt-dlp leaves next to the result: `name.f137.mp4.part`,
/// `name.mp4.part`, `name.temp.mp4`, `name.f251.webm`, `*.ytdl`...
pub fn is_leftover(stem: &str, final_name: &str, candidate: &str) -> bool {
    if candidate == final_name {
        return false;
    }
    let Some(rest) = candidate.strip_prefix(stem).and_then(|r| r.strip_prefix('.')) else {
        return false;
    };
    let format_part = rest
        .strip_prefix('f')
        .map(|r| {
            let n = r.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '-').count();
            n > 0 && r[n..].starts_with('.')
        })
        .unwrap_or(false);
    rest.ends_with(".part")
        || rest.ends_with(".ytdl")
        || rest.contains(".part-Frag")
        || rest.starts_with("temp.")
        || format_part
}

/// Deletes what an unfinished download of `final_path` left behind, and the
/// file itself when `with_result`. Files last changed before `since` (when the
/// download started) are the person's own, whatever their name.
pub fn remove_leftovers(final_path: &Path, with_result: bool, since: SystemTime) {
    let (Some(dir), Some(name), Some(stem)) = (final_path.parent(), final_path.file_name(), final_path.file_stem()) else {
        return;
    };
    let (name, stem) = (name.to_string_lossy(), stem.to_string_lossy());
    if with_result {
        let _ = std::fs::remove_file(final_path);
    }
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let candidate = entry.file_name().to_string_lossy().into_owned();
        let ours = entry.metadata().and_then(|m| m.modified()).is_ok_and(|t| t >= since);
        if ours && is_leftover(&stem, &name, &candidate) {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

/// Ends yt-dlp and the ffmpeg it may have started.
pub fn kill_tree(child: &mut std::process::Child) {
    #[cfg(windows)]
    {
        let mut cmd = Command::new("taskkill");
        cmd.args(["/PID", &child.id().to_string(), "/T", "/F"]).stdout(Stdio::null()).stderr(Stdio::null());
        let _ = crate::apps::convert::tools::hidden(&mut cmd).status();
    }
    let _ = child.kill();
}

/// A YouTube video opened from a playlist (`watch?v=…&list=…`, what people
/// copy after clicking a playlist): the playlist's own address and the
/// video's. Mixes (`RD…`), Liked videos (`LL`) and Watch later (`WL`) stay a
/// single video: they are generated, endless or private.
pub fn youtube_playlist(url: &str) -> Option<(String, String)> {
    let rest = url.split_once("://")?.1;
    let (host_path, query) = rest.split_once('?')?;
    let (host, path) = host_path.split_once('/').unwrap_or((host_path, ""));
    let host = host.to_ascii_lowercase();
    let host = host.strip_prefix("www.").or_else(|| host.strip_prefix("m.")).or_else(|| host.strip_prefix("music.")).unwrap_or(&host);
    let query = query.split('#').next().unwrap_or("");
    let param = |name: &str| {
        query.split('&').find_map(|kv| kv.split_once('=').filter(|(k, _)| *k == name).map(|(_, v)| v.to_string()))
    };
    let id_ok = |s: &str| !s.is_empty() && s.len() <= 64 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    let video = match host {
        "youtube.com" if path == "watch" => param("v")?,
        "youtube.com" => path.strip_prefix("shorts/")?.to_string(),
        "youtu.be" => path.to_string(),
        _ => return None,
    };
    let list = param("list")?;
    if !id_ok(&video) || !id_ok(&list) || list.starts_with("RD") || list == "LL" || list == "WL" {
        return None;
    }
    Some((format!("https://www.youtube.com/playlist?list={list}"), format!("https://www.youtube.com/watch?v={video}")))
}

/// The YouTube video id in a watch address, to match playlist entries.
pub fn youtube_id(url: &str) -> Option<&str> {
    let (_, query) = url.split_once('?')?;
    query.split(['&', '#']).find_map(|kv| kv.strip_prefix("v="))
}

/// An address yt-dlp may understand: one http(s) link and nothing else.
pub fn as_link(text: &str) -> Option<String> {
    let t = text.trim();
    let lower = t.to_ascii_lowercase();
    let ok = (lower.starts_with("https://") || lower.starts_with("http://"))
        && t.len() > 10
        && t.len() < 4096
        && !t.chars().any(char::is_whitespace)
        && t.split_once("://").is_some_and(|(_, rest)| rest.contains('.'));
    ok.then(|| t.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_progress_lines() {
        let p = parse_progress("DURI-PROGRESS|1024|4096|NA|512.5|C:\\x\\a.f137.mp4.part").unwrap();
        assert_eq!((p.downloaded, p.total, p.speed), (1024, Some(4096), Some(512)));
        assert_eq!(p.file, "C:\\x\\a.f137.mp4.part");
        // HLS: only an estimate, speed not known yet.
        let p = parse_progress("DURI-PROGRESS|10|NA|2000.0|NA|b|c.mp4").unwrap();
        assert_eq!((p.total, p.speed), (Some(2000), None));
        assert_eq!(p.file, "b|c.mp4");
        assert!(parse_progress("[download] 5% of 10MiB").is_none());
    }

    #[test]
    fn adds_up_video_and_audio_streams() {
        let line = |file: &str, downloaded, total| ProgressLine { file: file.into(), downloaded, total: Some(total), speed: Some(1) };
        let mut t = Tally::default();
        t.update(line("v", 50, 100));
        t.update(line("v", 100, 100));
        assert_eq!((t.downloaded(), t.total()), (100, Some(100)));
        t.update(line("a", 5, 20));
        assert_eq!((t.downloaded(), t.total()), (105, Some(120)));
        t.update(line("a", 20, 20));
        assert_eq!((t.downloaded(), t.total()), (120, Some(120)));
    }

    #[test]
    fn finds_leftovers_but_not_the_result_or_other_files() {
        for f in ["Song.f137.mp4.part", "Song.f251.webm", "Song.f251-drc.webm", "Song.mp4.part", "Song.mp4.ytdl", "Song.temp.mp4", "Song.f137.mp4.part-Frag3"] {
            assert!(is_leftover("Song", "Song.mp4", f), "{f}");
        }
        for f in ["Song.mp4", "Song (1).mp4", "Song.txt", "Songs.f1.mp4", "Other.mp4.part"] {
            assert!(!is_leftover("Song", "Song.mp4", f), "{f}");
        }
    }

    #[test]
    fn keeps_files_older_than_the_download() {
        let tmp = tempfile::tempdir().unwrap();
        let since = SystemTime::now() - std::time::Duration::from_secs(60);
        let file = |name: &str, old: bool| {
            let f = std::fs::File::create(tmp.path().join(name)).unwrap();
            if old {
                f.set_modified(since - std::time::Duration::from_secs(60)).unwrap();
            }
        };
        file("Interview.fr.srt", true);
        file("Interview.final.mp4", true);
        file("Interview.f137.mp4.part", false);
        file("Interview.mp4", false);
        remove_leftovers(&tmp.path().join("Interview.mp4"), false, since);
        let has = |name: &str| tmp.path().join(name).exists();
        assert!(has("Interview.fr.srt") && has("Interview.final.mp4") && has("Interview.mp4"));
        assert!(!has("Interview.f137.mp4.part"));
    }

    #[test]
    fn picks_streams_for_the_options() {
        let video = format_args(&Options { kind: Kind::Video, max_height: Some(720), ..Default::default() });
        assert!(video.contains(&"res:720,ext:mp4:m4a".to_string()));
        let audio = format_args(&Options { kind: Kind::Audio, audio_format: AudioFormat::Mp3, ..Default::default() });
        assert!(audio.windows(2).any(|w| w == ["--audio-format", "mp3"]));
        assert_eq!(Options { kind: Kind::Audio, audio_format: AudioFormat::M4a, ..Default::default() }.ext(), "m4a");
    }

    #[test]
    fn reads_a_video_and_a_playlist() {
        let video = serde_json::json!({
            "title": "Me at the zoo", "uploader": "jawed", "duration": 19.0,
            "webpage_url": "https://www.youtube.com/watch?v=jNQXAC9IVRw",
            "thumbnail": "https://i.ytimg.com/vi/x/maxres.jpg", "extractor_key": "Youtube",
            "formats": [
                {"format_id": "140", "acodec": "mp4a", "vcodec": "none", "filesize": 300},
                {"format_id": "160", "height": 144, "acodec": "none", "vcodec": "avc1", "filesize": 100},
                {"format_id": "134", "height": 360, "acodec": "none", "vcodec": "avc1", "filesize_approx": 700},
                {"format_id": "18", "height": 360, "acodec": "mp4a", "vcodec": "avc1", "filesize": 900},
                {"format_id": "sb0", "height": 45, "acodec": "none", "vcodec": "none"}
            ]
        });
        let info = parse_info(&video);
        assert_eq!(info.title.as_deref(), Some("Me at the zoo"));
        assert_eq!(info.audio_size, Some(300));
        assert_eq!(info.qualities, vec![Quality { height: 360, size: Some(1000) }, Quality { height: 144, size: Some(400) }]);
        assert!(info.entries.is_none());

        let list = serde_json::json!({
            "_type": "playlist", "title": "Mix",
            "entries": [
                {"url": "https://www.youtube.com/watch?v=a", "title": "A", "duration": 60},
                {"title": "no url"}
            ]
        });
        let entries = parse_info(&list).entries.unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].title.as_deref(), Some("A"));
    }

    #[test]
    fn shortens_errors() {
        assert_eq!(error_text("WARNING: x\nERROR: [youtube] abc: Video unavailable\n"), "Video unavailable");
        assert_eq!(error_text(""), "yt-dlp stopped without saying why");
    }

    #[test]
    fn makes_safe_unique_names() {
        assert_eq!(safe_name("A/B: \"C\"?  "), "A B C");
        assert_eq!(safe_name("..."), "video");
        assert_eq!(safe_name("con"), "video");
        let dir = Path::new(r"C:\d");
        let taken = |p: &Path| p.ends_with("x.mp4");
        assert_eq!(unique_path(dir, "x", "mp4", taken), PathBuf::from(r"C:\d\x (1).mp4"));
    }

    #[test]
    fn finds_the_playlist_behind_a_video() {
        let pl = "https://www.youtube.com/playlist?list=PL10a3fqK2uxkU-jNmmPhVZEH_UtPUPwoe".to_string();
        let video = "https://www.youtube.com/watch?v=2hBQtie1Vho".to_string();
        let expected = Some((pl, video));
        assert_eq!(youtube_playlist("https://www.youtube.com/watch?v=2hBQtie1Vho&list=PL10a3fqK2uxkU-jNmmPhVZEH_UtPUPwoe"), expected);
        assert_eq!(youtube_playlist("https://youtube.com/watch?list=PL10a3fqK2uxkU-jNmmPhVZEH_UtPUPwoe&v=2hBQtie1Vho&index=3&t=10s"), expected);
        assert_eq!(youtube_playlist("https://youtu.be/2hBQtie1Vho?list=PL10a3fqK2uxkU-jNmmPhVZEH_UtPUPwoe&si=x"), expected);
        assert_eq!(youtube_playlist("https://music.youtube.com/watch?v=2hBQtie1Vho&list=PL10a3fqK2uxkU-jNmmPhVZEH_UtPUPwoe"), expected);
        // A plain video, a mix, liked videos, another site, the playlist page itself.
        assert!(youtube_playlist("https://www.youtube.com/watch?v=2hBQtie1Vho").is_none());
        assert!(youtube_playlist("https://www.youtube.com/watch?v=2hBQtie1Vho&list=RD2hBQtie1Vho&start_radio=1").is_none());
        assert!(youtube_playlist("https://www.youtube.com/watch?v=2hBQtie1Vho&list=LL").is_none());
        assert!(youtube_playlist("https://vimeo.com/watch?v=1&list=PLx").is_none());
        assert!(youtube_playlist("https://www.youtube.com/playlist?list=PLx").is_none());
        assert_eq!(youtube_id("https://www.youtube.com/watch?v=abc&list=x"), Some("abc"));
    }

    #[test]
    fn recognizes_links() {
        assert_eq!(as_link(" https://youtu.be/abc \n").as_deref(), Some("https://youtu.be/abc"));
        assert!(as_link("hello https://x.com/a").is_none());
        assert!(as_link("ftp://x.com/a").is_none());
        assert!(as_link("https://localhost").is_none());
    }
}
