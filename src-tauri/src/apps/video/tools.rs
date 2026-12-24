//! yt-dlp and QuickJS, downloaded on first use (after the person agrees)
//! into %LOCALAPPDATA%\Duri\video. ffmpeg is the Converter's (`convert::tools`).
//!
//! yt-dlp has to keep up with the sites, so it can't be pinned like ffmpeg:
//! Duri asks GitHub for the latest release, downloads `yt-dlp_win.zip` of
//! that tag and checks it against the release's SHA2-256SUMS before
//! unpacking. A new version is looked for once a day and swapped in when
//! nothing is downloading.

use super::ytdlp::{self, Programs};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const LATEST_API: &str = "https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest";
const ASSET: &str = "yt-dlp_win.zip";
/// QuickJS is pinned; scripts/store-package.ps1 reads both lines too.
const QJS_URL: &str = "https://github.com/quickjs-ng/quickjs/releases/download/v0.19.0/qjs-windows-x86_64.exe";
const QJS_SHA256: &str = "b1315b129faab4fd7fa466946289f33446917476e86cbb5ad523124318e6628c";

/// Shown before downloading: yt-dlp (~24 MB) and QuickJS (~2 MB).
pub const PACKAGE_BYTES: u64 = 25_800_000;
/// Rough share of yt-dlp in [`PACKAGE_BYTES`], for one progress bar.
const YT_DLP_SHARE: f64 = 0.93;

/// How often to look for a new yt-dlp.
pub const UPDATE_EVERY_SECS: u64 = 24 * 60 * 60;

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Versions {
    pub yt_dlp: Option<String>,
    /// Unix seconds of the last look for a new yt-dlp.
    pub checked_at: u64,
}

pub fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

pub struct Paths {
    pub dir: PathBuf,
    pub ffmpeg_dir: PathBuf,
}

impl Paths {
    fn yt_dlp_dir(&self) -> PathBuf {
        self.dir.join("yt-dlp")
    }

    fn qjs(&self) -> PathBuf {
        self.dir.join("qjs.exe")
    }

    fn versions_file(&self) -> PathBuf {
        self.dir.join("versions.json")
    }

    pub fn versions(&self) -> Versions {
        std::fs::read(self.versions_file()).ok().and_then(|raw| serde_json::from_slice(&raw).ok()).unwrap_or_default()
    }

    pub fn save_versions(&self, v: &Versions) {
        if let Ok(raw) = serde_json::to_vec_pretty(v) {
            let _ = std::fs::write(self.versions_file(), raw);
        }
    }

    /// yt-dlp and QuickJS are here (ffmpeg is checked on its own).
    pub fn has_own(&self) -> bool {
        self.yt_dlp_dir().join("yt-dlp.exe").is_file() && self.qjs().is_file()
    }

    pub fn programs(&self) -> Programs {
        Programs { yt_dlp: self.yt_dlp_dir().join("yt-dlp.exe"), ffmpeg_dir: self.ffmpeg_dir.clone(), qjs: self.qjs() }
    }

    /// Downloads whatever of yt-dlp and QuickJS is missing. `progress` gets
    /// 0…1 and returns false to cancel.
    pub fn install(&self, mut progress: impl FnMut(f64) -> bool) -> Result<(), String> {
        std::fs::create_dir_all(&self.dir).map_err(|e| e.to_string())?;
        if !self.yt_dlp_dir().join("yt-dlp.exe").is_file() {
            let tag = latest_tag()?;
            self.fetch_yt_dlp(&tag, |p| progress(p * YT_DLP_SHARE))?;
        }
        if !self.qjs().is_file() {
            let part = self.dir.join("qjs.download");
            let result = crate::http::download(QJS_URL, &part, |done, total| {
                let total = total.unwrap_or(1_900_000).max(1);
                progress(YT_DLP_SHARE + (1.0 - YT_DLP_SHARE) * (done as f64 / total as f64).min(1.0))
            })
            .and_then(|()| {
                if crate::apps::convert::tools::sha256_hex(&part)?.eq_ignore_ascii_case(QJS_SHA256) {
                    Ok(())
                } else {
                    Err("the download is damaged (checksum mismatch)".to_string())
                }
            })
            .and_then(|()| std::fs::rename(&part, self.qjs()).map_err(|e| e.to_string()));
            if result.is_err() {
                let _ = std::fs::remove_file(&part);
            }
            result?;
        }
        let mut v = self.versions();
        v.yt_dlp = ytdlp::version(&self.programs());
        v.checked_at = now();
        self.save_versions(&v);
        Ok(())
    }

    /// Looks for a new yt-dlp and installs it. Returns the new version, or
    /// `None` when it was current. Don't call while yt-dlp runs.
    pub fn update(&self) -> Result<Option<String>, String> {
        let mut v = self.versions();
        let tag = latest_tag()?;
        v.checked_at = now();
        self.save_versions(&v);
        if v.yt_dlp.as_deref() == Some(tag.as_str()) {
            return Ok(None);
        }
        self.fetch_yt_dlp(&tag, |_| true)?;
        v.yt_dlp = ytdlp::version(&self.programs()).or(Some(tag));
        self.save_versions(&v);
        Ok(v.yt_dlp)
    }

    /// Downloads, checks and unpacks yt-dlp `tag`, replacing the old one.
    fn fetch_yt_dlp(&self, tag: &str, mut progress: impl FnMut(f64) -> bool) -> Result<(), String> {
        let base = format!("https://github.com/yt-dlp/yt-dlp/releases/download/{tag}");
        let sums = crate::http::get(&format!("{base}/SHA2-256SUMS"))?;
        let expected = checksum_for(&sums, ASSET).ok_or("the release has no checksum for yt-dlp")?;
        let zip = self.dir.join("yt-dlp-download.zip");
        let result = (|| {
            crate::http::download(&format!("{base}/{ASSET}"), &zip, |done, total| {
                let total = total.unwrap_or(24_000_000).max(1);
                progress((done as f64 / total as f64).min(1.0))
            })?;
            let hash = crate::apps::convert::tools::sha256_hex(&zip)?;
            if !hash.eq_ignore_ascii_case(&expected) {
                return Err("the download is damaged (checksum mismatch)".to_string());
            }
            unpack(&zip, &self.yt_dlp_dir())
        })();
        let _ = std::fs::remove_file(&zip);
        result
    }

    pub fn remove(&self) -> Result<(), String> {
        match std::fs::remove_dir_all(&self.dir) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        }
    }
}

/// The tag of yt-dlp's latest release, such as "2026.11.23".
fn latest_tag() -> Result<String, String> {
    let body = crate::http::get(LATEST_API)?;
    let json: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    json.get("tag_name")
        .and_then(|t| t.as_str())
        .filter(|t| !t.is_empty() && t.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-'))
        .map(str::to_string)
        .ok_or_else(|| "GitHub didn't say which yt-dlp is the latest".to_string())
}

/// The SHA-256 for `name` in a `sha256sum`-style list.
pub fn checksum_for(sums: &str, name: &str) -> Option<String> {
    sums.lines().find_map(|line| {
        let (hash, file) = line.split_once(char::is_whitespace)?;
        (file.trim().trim_start_matches('*') == name && hash.len() == 64).then(|| hash.to_ascii_lowercase())
    })
}

/// Unpacks `zip` (keeping its folders) into a fresh folder and swaps it in
/// for `target`.
fn unpack(zip: &Path, target: &Path) -> Result<(), String> {
    let fresh = target.with_extension("new");
    let _ = std::fs::remove_dir_all(&fresh);
    std::fs::create_dir_all(&fresh).map_err(|e| e.to_string())?;
    let result = (|| {
        let file = std::fs::File::open(zip).map_err(|e| e.to_string())?;
        let mut archive = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
            if entry.is_dir() {
                continue;
            }
            // `enclosed_name` refuses paths that would leave the folder.
            let Some(rel) = entry.enclosed_name() else { continue };
            let out = fresh.join(rel);
            if let Some(parent) = out.parent() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut dest = std::fs::File::create(&out).map_err(|e| e.to_string())?;
            std::io::copy(&mut entry, &mut dest).map_err(|e| e.to_string())?;
        }
        if !fresh.join("yt-dlp.exe").is_file() {
            return Err("the package has no yt-dlp.exe".to_string());
        }
        // The old folder may still be in use; move it aside first.
        let old = target.with_extension("old");
        let _ = std::fs::remove_dir_all(&old);
        if target.exists() {
            std::fs::rename(target, &old).map_err(|e| e.to_string())?;
        }
        std::fs::rename(&fresh, target).map_err(|e| e.to_string())?;
        let _ = std::fs::remove_dir_all(&old);
        Ok(())
    })();
    if result.is_err() {
        let _ = std::fs::remove_dir_all(&fresh);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    /// Downloads yt-dlp and QuickJS into %LOCALAPPDATA%\Duri\video (where
    /// Duri keeps them), reads a short public video with and without
    /// JavaScript and downloads its sound and its 360p video with the
    /// Converter's ffmpeg. Not part of the normal run:
    /// `cargo test --lib real_ytdlp -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn real_ytdlp_reads_and_downloads() {
        use super::super::ytdlp::{self, AudioFormat, Kind, Options};
        let local = PathBuf::from(std::env::var("LOCALAPPDATA").unwrap()).join("Duri");
        let paths = Paths { dir: local.join("video"), ffmpeg_dir: local.join("ffmpeg") };
        assert!(crate::apps::convert::tools::installed(&paths.ffmpeg_dir), "the Converter's ffmpeg isn't installed");
        let started = std::time::Instant::now();
        paths.install(|_| true).unwrap();
        println!("tools ready in {:?}, yt-dlp {:?}", started.elapsed(), paths.versions().yt_dlp);
        let p = paths.programs();
        let url = "https://www.youtube.com/watch?v=jNQXAC9IVRw";

        let started = std::time::Instant::now();
        let (quick, _) = ytdlp::inspect(&p, url, false).unwrap();
        println!("quick read {:?}: {:?}, {} qualities", started.elapsed(), quick.title, quick.qualities.len());
        let started = std::time::Instant::now();
        let (full, raw) = ytdlp::inspect(&p, url, true).unwrap();
        println!("full read {:?}", started.elapsed());
        assert!(full.title.is_some() && raw.is_some());

        // A video copied from inside a playlist: the list is read, quickly.
        let copied = "https://www.youtube.com/watch?v=2hBQtie1Vho&list=PL10a3fqK2uxkU-jNmmPhVZEH_UtPUPwoe";
        let (list, video) = ytdlp::youtube_playlist(copied).unwrap();
        let started = std::time::Instant::now();
        let (playlist, _) = ytdlp::inspect(&p, &list, false).unwrap();
        let entries = playlist.entries.expect("not read as a playlist");
        println!("playlist read {:?}: {:?}, {} videos", started.elapsed(), playlist.title, entries.len());
        assert!(entries.iter().any(|e| ytdlp::youtube_id(&e.url) == ytdlp::youtube_id(&video)), "the copied video isn't in the list");

        let tmp = tempfile::tempdir().unwrap();
        let info_file = tmp.path().join("info.json");
        std::fs::write(&info_file, raw.unwrap()).unwrap();
        for (opts, ext) in [
            (Options { kind: Kind::Audio, audio_format: AudioFormat::Mp3, max_height: None }, "mp3"),
            (Options { kind: Kind::Video, max_height: Some(360), ..Default::default() }, "mp4"),
        ] {
            let mut cmd = ytdlp::command(&p, true);
            cmd.args(ytdlp::progress_args())
                .args(["--no-simulate", "--no-mtime"])
                .args(ytdlp::format_args(&opts))
                .arg("-o")
                .arg(tmp.path().join("zoo.%(ext)s"))
                .arg("--load-info-json")
                .arg(&info_file);
            let out = cmd.output().unwrap();
            let stdout = String::from_utf8_lossy(&out.stdout);
            let stderr = String::from_utf8_lossy(&out.stderr);
            let progress = stdout.lines().chain(stderr.lines()).filter(|l| ytdlp::parse_progress(l).is_some()).count();
            let done = stdout.lines().find_map(|l| l.strip_prefix(ytdlp::DONE)).map(str::to_string);
            println!("{ext}: success {}, {progress} progress lines, file {done:?}", out.status.success());
            assert!(out.status.success(), "{}", ytdlp::error_text(&stderr));
            let file = PathBuf::from(done.expect("no file line").trim());
            assert!(file.extension().is_some_and(|e| e == ext), "{file:?}");
            assert!(std::fs::metadata(&file).unwrap().len() > 10_000);
        }
    }

    #[test]
    fn finds_the_checksum() {
        let sums = "aaaa  yt-dlp\n".to_string()
            + &"B".repeat(64)
            + "  yt-dlp_win.zip\n"
            + &"c".repeat(64)
            + "  yt-dlp_win_x86.zip\n";
        assert_eq!(checksum_for(&sums, "yt-dlp_win.zip"), Some("b".repeat(64)));
        assert_eq!(checksum_for(&sums, "yt-dlp.exe"), None);
    }

    #[test]
    fn unpacks_with_folders_and_swaps_in() {
        let tmp = tempfile::tempdir().unwrap();
        let zip_path = tmp.path().join("p.zip");
        {
            let mut w = zip::ZipWriter::new(std::fs::File::create(&zip_path).unwrap());
            let opts = zip::write::SimpleFileOptions::default();
            w.start_file("yt-dlp.exe", opts).unwrap();
            w.write_all(b"x").unwrap();
            w.start_file("_internal/python.dll", opts).unwrap();
            w.write_all(b"y").unwrap();
            w.start_file("../evil.txt", opts).unwrap();
            w.write_all(b"z").unwrap();
            w.finish().unwrap();
        }
        let target = tmp.path().join("yt-dlp");
        std::fs::create_dir_all(&target).unwrap();
        std::fs::write(target.join("stale.txt"), b"").unwrap();
        unpack(&zip_path, &target).unwrap();
        assert!(target.join("yt-dlp.exe").is_file());
        assert!(target.join("_internal").join("python.dll").is_file());
        assert!(!target.join("stale.txt").exists());
        assert!(!tmp.path().join("evil.txt").exists());
    }
}
