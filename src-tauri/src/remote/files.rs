//! Files between a paired phone and this PC (docs/MOBILE.md › Files).
//!
//! The phone asks over its sealed link (`files.*` calls) and gets a ticket:
//! a random name and two fresh keys that work for one connection. Its native
//! code then opens a plain TCP connection to the same port, says the ticket's
//! name and streams the file, so music and the Deck never wait for a large
//! file. Nothing is kept whole in memory.
//!
//! On that connection: "DURIFILE", the ticket (16 bytes), then frames of a
//! big-endian u32 length and that many bytes sealed with AES-256-GCM, one key
//! per direction, a counter for the nonce. The sender's frames are the file
//! from the agreed offset, then the SHA-256 of all of it; the receiver
//! answers one frame with one byte, 1 when it has the file and 0 when the sum
//! is wrong. After a drop the phone asks for a new ticket and goes on.

use super::crypto;
use crate::time::now_ms;
use aes_gcm::Aes256Gcm;
use aes_gcm::aead::{Aead, KeyInit};
use serde::Serialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime};

pub const MAGIC: &[u8; 8] = b"DURIFILE";
const PIECE: usize = 256 * 1024;
const TAG: usize = 16;
const TICKET_FOR: Duration = Duration::from_secs(30);
/// Nothing for this long and the connection counts as gone.
const STALL: Duration = Duration::from_secs(20);
/// The receiver may still have to sum what it had before the drop.
const VERDICT: Duration = Duration::from_secs(120);
const TELL_EVERY: Duration = Duration::from_millis(200);
/// Left free on the disk.
const SPARE: u64 = 200 << 20;
const MAX_OFFER: usize = 200;
/// Finished ones kept for the list.
const KEEP: usize = 30;
const STALE_PART: Duration = Duration::from_secs(7 * 24 * 3600);

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    /// Agreed, not begun.
    Waiting,
    Running,
    /// The connection dropped; the phone may come back for the rest.
    Paused,
    Done,
    Failed,
    Cancelled,
}

impl Status {
    fn over(self) -> bool {
        matches!(self, Status::Done | Status::Failed | Status::Cancelled)
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Transfer {
    id: String,
    device: String,
    /// The phone's name.
    phone: String,
    /// From the phone to this PC.
    incoming: bool,
    name: String,
    size: u64,
    done: u64,
    /// Bytes a second, while running.
    speed: u64,
    status: Status,
    /// A code: "noSpace", "corrupt", "missing", "changed", "disk".
    error: Option<&'static str>,
    /// The file here: the one being sent, or the one received (once done).
    path: Option<String>,
    added: i64,
    /// The connection it is on; an older one notices and leaves.
    #[serde(skip)]
    run: u64,
    /// When the file to send was last changed.
    #[serde(skip)]
    modified: Option<SystemTime>,
}

struct Ticket {
    transfer: String,
    run: u64,
    up: [u8; 32],
    down: [u8; 32],
    offset: u64,
    expires: Instant,
}

#[derive(Default)]
struct Inner {
    transfers: Vec<Transfer>,
    tickets: HashMap<[u8; 16], Ticket>,
    runs: u64,
    told: Option<Instant>,
}

/// What changed: something on the island, or the list itself (for the phones too).
#[derive(Clone, Copy, PartialEq)]
pub enum Change {
    Progress,
    List,
}

pub struct Files {
    dir: PathBuf,
    inner: Mutex<Inner>,
    changed: Box<dyn Fn(Change) + Send + Sync>,
}

/// One direction of a connection.
struct Sealer {
    cipher: Aes256Gcm,
    count: u64,
}

impl Sealer {
    fn new(key: &[u8; 32]) -> Self {
        Sealer { cipher: Aes256Gcm::new(&(*key).into()), count: 0 }
    }

    fn nonce(&mut self) -> [u8; 12] {
        let mut n = [0u8; 12];
        n[..8].copy_from_slice(&self.count.to_le_bytes());
        self.count += 1;
        n
    }

    fn write(&mut self, to: &mut impl Write, plain: &[u8]) -> io::Result<()> {
        let n = self.nonce();
        let sealed = self.cipher.encrypt(&n.into(), plain).map_err(|_| io::Error::other("seal"))?;
        to.write_all(&(sealed.len() as u32).to_be_bytes())?;
        to.write_all(&sealed)
    }

    fn read(&mut self, from: &mut impl Read) -> io::Result<Vec<u8>> {
        let mut head = [0u8; 4];
        from.read_exact(&mut head)?;
        let size = u32::from_be_bytes(head) as usize;
        if !(TAG..=PIECE + TAG).contains(&size) {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "length"));
        }
        let mut sealed = vec![0u8; size];
        from.read_exact(&mut sealed)?;
        let n = self.nonce();
        self.cipher.decrypt(&n.into(), sealed.as_slice()).map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "seal"))
    }
}

/// A file name from the phone, safe here: no folders, no characters or names Windows keeps for itself.
fn safe_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) || turns_text(c) { '_' } else { c })
        .collect();
    let (stem, ext) = split(cleaned.trim().trim_end_matches(['.', ' ']));
    let ext: String = ext.chars().take(16).collect();
    let mut stem: String = stem.chars().take(120).collect();
    let first = stem.split('.').next().unwrap_or_default().trim().to_ascii_uppercase();
    let port = |p: &str| first.strip_prefix(p).is_some_and(|r| r.chars().count() == 1 && r.chars().all(|c| c.is_ascii_digit() || "¹²³".contains(c)));
    if stem.trim().is_empty() {
        stem = "file".into();
    } else if ["CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$"].contains(&first.as_str()) || port("COM") || port("LPT") {
        stem.insert(0, '_');
    }
    if ext.is_empty() { stem.trim_end_matches(['.', ' ']).into() } else { format!("{stem}.{ext}") }
}

/// Characters that turn text around, to make "exe.jpg" of "gpj.exe".
fn turns_text(c: char) -> bool {
    matches!(c, '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
}

/// "a.tar.gz" → ("a.tar", "gz"); without an extension the second is empty.
fn split(name: &str) -> (&str, &str) {
    match name.rfind('.') {
        Some(i) if i > 0 && i + 1 < name.len() => (&name[..i], &name[i + 1..]),
        _ => (name, ""),
    }
}

#[cfg(windows)]
fn free_space(dir: &Path) -> Option<u64> {
    use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let mut free = 0u64;
    unsafe { GetDiskFreeSpaceExW(&windows::core::HSTRING::from(dir), Some(&mut free), None, None) }.ok()?;
    Some(free)
}

#[cfg(not(windows))]
fn free_space(_: &Path) -> Option<u64> {
    None
}

/// Adds the first `len` bytes of `file` to the sum, and leaves the file there.
fn sum_start(file: &mut File, len: u64, sum: &mut Sha256) -> io::Result<()> {
    file.seek(SeekFrom::Start(0))?;
    let mut left = len;
    let mut buf = vec![0u8; PIECE];
    while left > 0 {
        let n = left.min(PIECE as u64) as usize;
        file.read_exact(&mut buf[..n])?;
        sum.update(&buf[..n]);
        left -= n as u64;
    }
    Ok(())
}

/// Why a connection ended before its file did.
enum Stop {
    /// Dropped: it can go on later.
    Lost,
    /// Cancelled, or a newer connection took over.
    Left,
    Failed(&'static str),
}

/// The connection's errors; the disk's go through `disk`.
impl From<io::Error> for Stop {
    fn from(_: io::Error) -> Self {
        Stop::Lost
    }
}

fn disk(e: io::Error) -> Stop {
    log::warn!("files: {e}");
    Stop::Failed(if e.kind() == io::ErrorKind::StorageFull { "noSpace" } else { "disk" })
}

/// Speed over about the last second.
struct Meter {
    since: Instant,
    from: u64,
    speed: u64,
}

impl Meter {
    fn new(done: u64) -> Self {
        Meter { since: Instant::now(), from: done, speed: 0 }
    }

    fn at(&mut self, done: u64) -> u64 {
        let past = self.since.elapsed().as_secs_f64();
        if past >= 1.0 || (self.speed == 0 && past >= 0.3) {
            self.speed = ((done - self.from) as f64 / past) as u64;
            if past >= 1.0 {
                (self.since, self.from) = (Instant::now(), done);
            }
        }
        self.speed
    }
}

impl Files {
    pub fn new(dir: PathBuf, changed: Box<dyn Fn(Change) + Send + Sync>) -> Self {
        Files { dir, inner: Mutex::default(), changed }
    }

    /// Removes half files nobody came back for.
    pub fn sweep(&self) {
        for entry in std::fs::read_dir(&self.dir).into_iter().flatten().flatten() {
            let old = entry.metadata().and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().is_ok_and(|a| a > STALE_PART));
            if old && entry.file_name().to_string_lossy().ends_with(".duri.part") {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }

    pub fn list(&self) -> Vec<Transfer> {
        self.inner.lock().unwrap().transfers.clone()
    }

    /// Named after the transfer, so a Duri that was restarted finds it again.
    fn part(&self, t: &Transfer) -> PathBuf {
        let id: String = t.id.chars().filter(char::is_ascii_alphanumeric).take(12).collect();
        self.dir.join(format!("{}.{id}.duri.part", t.name))
    }

    /// Drops the oldest finished ones past `KEEP`.
    fn trim(inner: &mut Inner) {
        let mut extra = inner.transfers.iter().filter(|t| t.status.over()).count().saturating_sub(KEEP);
        inner.transfers.retain(|t| {
            let drop = extra > 0 && t.status.over();
            extra -= usize::from(drop);
            !drop
        });
    }

    // ---- from the phone, over its link ----

    /// A `files.*` call; None for a method that doesn't exist.
    pub fn call(&self, device: &str, phone: &str, method: &str, args: &Value) -> Option<Result<Value, String>> {
        let id = args["id"].as_str().unwrap_or_default();
        Some(match method {
            "files.offer" => self.offer(device, phone, args),
            "files.open" => self.open(device, id, args["offset"].as_u64().unwrap_or(0)),
            "files.cancel" => {
                let its_own = self.inner.lock().unwrap().transfers.iter().any(|t| t.id == id && t.device == device);
                if its_own {
                    self.cancel(id);
                }
                Ok(Value::Null)
            }
            "files.list" => {
                let s = self.inner.lock().unwrap();
                let mine = s.transfers.iter().filter(|t| t.device == device && !t.status.over());
                Ok(mine.map(|t| json!({ "id": t.id, "name": t.name, "size": t.size, "toPc": t.incoming })).collect())
            }
            _ => return None,
        })
    }

    /// The phone has files for this PC.
    fn offer(&self, device: &str, phone: &str, args: &Value) -> Result<Value, String> {
        let files = args["files"].as_array().filter(|f| !f.is_empty() && f.len() <= MAX_OFFER).ok_or("badArgs")?;
        let mut new = Vec::new();
        let mut needed = 0u64;
        for f in files {
            let (Some(id), Some(name), Some(size)) = (f["id"].as_str(), f["name"].as_str(), f["size"].as_u64()) else {
                return Err("badArgs".into());
            };
            if !super::server::valid_id(id) {
                return Err("badArgs".into());
            }
            needed = needed.checked_add(size).ok_or("badArgs")?;
            new.push(Transfer {
                id: id.into(),
                device: device.into(),
                phone: phone.into(),
                incoming: true,
                name: safe_name(name),
                size,
                done: 0,
                speed: 0,
                status: Status::Waiting,
                error: None,
                path: None,
                added: now_ms(),
                run: 0,
                modified: None,
            });
        }
        std::fs::create_dir_all(&self.dir).map_err(|_| "disk")?;
        if free_space(&self.dir).is_some_and(|free| free < needed.saturating_add(SPARE)) {
            return Err("noSpace".into());
        }
        {
            let mut s = self.inner.lock().unwrap();
            // Offered again after a drop: what is known stays as it is.
            for t in new {
                if !s.transfers.iter().any(|o| o.id == t.id) {
                    s.transfers.push(t);
                }
            }
            Self::trim(&mut s);
        }
        (self.changed)(Change::Progress);
        Ok(Value::Null)
    }

    /// A ticket for one connection. `offset`: how much of it the phone has, when the phone is the receiver.
    fn open(&self, device: &str, id: &str, offset: u64) -> Result<Value, String> {
        let mut s = self.inner.lock().unwrap();
        let s = &mut *s;
        let t = s.transfers.iter_mut().find(|t| t.id == id && t.device == device).ok_or("gone")?;
        match t.status {
            Status::Cancelled => return Err("cancelled".into()),
            Status::Done => return Err("done".into()),
            Status::Failed => return Err(t.error.unwrap_or("failed").into()),
            _ => {}
        }
        let offset = if t.incoming {
            std::fs::metadata(self.part(t)).map(|m| m.len()).ok().filter(|len| *len <= t.size).unwrap_or(0)
        } else if offset <= t.size {
            offset
        } else {
            return Err("badArgs".into());
        };
        s.runs += 1;
        // An older connection for it gives way.
        t.run = s.runs;
        let ticket = Ticket {
            transfer: id.into(),
            run: t.run,
            up: crypto::random_bytes(),
            down: crypto::random_bytes(),
            offset,
            expires: Instant::now() + TICKET_FOR,
        };
        let name: [u8; 16] = crypto::random_bytes();
        let reply = json!({
            "ticket": crypto::to_base64url(&name),
            "up": crypto::to_base64url(&ticket.up),
            "down": crypto::to_base64url(&ticket.down),
            "offset": offset,
            "size": t.size,
        });
        s.tickets.retain(|_, t| t.expires > Instant::now() && t.transfer != id);
        s.tickets.insert(name, ticket);
        Ok(reply)
    }

    // ---- from the island ----

    /// Puts files in line for a phone and says how many. Folders, and what can't be read, are left out.
    pub fn send(&self, device: &str, phone: &str, paths: &[String]) -> usize {
        let mut new = Vec::new();
        for path in paths.iter().take(MAX_OFFER) {
            let Some(meta) = std::fs::metadata(path).ok().filter(|m| m.is_file()) else { continue };
            let Some(name) = Path::new(path).file_name() else { continue };
            new.push(Transfer {
                id: uuid::Uuid::new_v4().to_string(),
                device: device.into(),
                phone: phone.into(),
                incoming: false,
                name: name.to_string_lossy().into_owned(),
                size: meta.len(),
                done: 0,
                speed: 0,
                status: Status::Waiting,
                error: None,
                path: Some(path.clone()),
                added: now_ms(),
                run: 0,
                modified: meta.modified().ok(),
            });
        }
        let count = new.len();
        if count > 0 {
            {
                let mut s = self.inner.lock().unwrap();
                s.transfers.extend(new);
                Self::trim(&mut s);
            }
            (self.changed)(Change::List);
        }
        count
    }

    pub fn cancel(&self, id: &str) {
        let part = {
            let mut s = self.inner.lock().unwrap();
            s.tickets.retain(|_, t| t.transfer != id);
            let Some(t) = s.transfers.iter_mut().find(|t| t.id == id && !t.status.over()) else { return };
            // While it runs, its thread holds the file and removes it.
            let idle = t.status != Status::Running;
            t.status = Status::Cancelled;
            t.speed = 0;
            (t.incoming && idle).then(|| self.part(t))
        };
        if let Some(part) = part {
            let _ = std::fs::remove_file(part);
        }
        (self.changed)(Change::List);
    }

    /// A phone was removed, or Duri Mobile turned off (None).
    pub fn cancel_all(&self, device: Option<&str>) {
        let open: Vec<String> = {
            let s = self.inner.lock().unwrap();
            s.transfers.iter().filter(|t| !t.status.over() && device.is_none_or(|d| t.device == d)).map(|t| t.id.clone()).collect()
        };
        open.iter().for_each(|id| self.cancel(id));
    }

    pub fn clear(&self) {
        self.inner.lock().unwrap().transfers.retain(|t| !t.status.over());
        (self.changed)(Change::Progress);
    }

    // ---- the connection ----

    pub fn serve(&self, mut stream: TcpStream) {
        let mut head = [0u8; 24];
        if stream.read_exact(&mut head).is_err() || &head[..8] != MAGIC {
            return;
        }
        let name: [u8; 16] = head[8..].try_into().unwrap();
        let (ticket, transfer) = {
            let mut s = self.inner.lock().unwrap();
            let Some(ticket) = s.tickets.remove(&name).filter(|t| t.expires > Instant::now()) else { return };
            let Some(t) = s.transfers.iter_mut().find(|t| t.id == ticket.transfer && t.run == ticket.run && !t.status.over()) else { return };
            t.status = Status::Running;
            t.done = ticket.offset;
            (ticket, t.clone())
        };
        let _ = stream.set_read_timeout(Some(STALL));
        let _ = stream.set_write_timeout(Some(STALL));
        let _ = stream.set_nodelay(true);
        (self.changed)(Change::Progress);
        let result = if transfer.incoming { self.take(&mut stream, &ticket, &transfer) } else { self.give(&mut stream, &ticket, &transfer) };

        let part = {
            let mut s = self.inner.lock().unwrap();
            let Some(t) = s.transfers.iter_mut().find(|t| t.id == transfer.id) else { return };
            let mut remove = t.status == Status::Cancelled;
            if t.run == ticket.run && t.status == Status::Running {
                t.speed = 0;
                match result {
                    Ok(path) => {
                        t.status = Status::Done;
                        t.done = t.size;
                        if let Some(path) = path {
                            t.name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
                            t.path = Some(path.to_string_lossy().into_owned());
                        }
                    }
                    Err(Stop::Failed(code)) => {
                        t.status = Status::Failed;
                        t.error = Some(code);
                        remove = true;
                    }
                    Err(_) => t.status = Status::Paused,
                }
            }
            (remove && transfer.incoming).then(|| self.part(&transfer))
        };
        if let Some(part) = part {
            let _ = std::fs::remove_file(part);
        }
        (self.changed)(Change::List);
    }

    /// Counts a piece; an error when this connection should stop.
    fn moved(&self, ticket: &Ticket, meter: &mut Meter, done: u64) -> Result<(), Stop> {
        let tell = {
            let mut s = self.inner.lock().unwrap();
            let s = &mut *s;
            let t = s.transfers.iter_mut().find(|t| t.id == ticket.transfer && t.run == ticket.run && t.status == Status::Running).ok_or(Stop::Left)?;
            t.done = done;
            t.speed = meter.at(done);
            let tell = s.told.is_none_or(|at| at.elapsed() > TELL_EVERY);
            if tell {
                s.told = Some(Instant::now());
            }
            tell
        };
        if tell {
            (self.changed)(Change::Progress);
        }
        Ok(())
    }

    /// Phone → PC.
    fn take(&self, stream: &mut TcpStream, ticket: &Ticket, t: &Transfer) -> Result<Option<PathBuf>, Stop> {
        let part = self.part(t);
        let mut open = Sealer::new(&ticket.up);
        let mut seal = Sealer::new(&ticket.down);
        let mut file = OpenOptions::new().read(true).write(true).create(true).truncate(false).open(&part).map_err(disk)?;
        file.set_len(ticket.offset).map_err(disk)?;
        let mut sum = Sha256::new();
        sum_start(&mut file, ticket.offset, &mut sum).map_err(disk)?;
        let mut done = ticket.offset;
        let mut meter = Meter::new(done);
        while done < t.size {
            let piece = open.read(stream)?;
            if piece.is_empty() || piece.len() as u64 > t.size - done {
                return Err(Stop::Failed("corrupt"));
            }
            file.write_all(&piece).map_err(disk)?;
            sum.update(&piece);
            done += piece.len() as u64;
            self.moved(ticket, &mut meter, done)?;
        }
        let theirs = open.read(stream)?;
        let ours: [u8; 32] = sum.finalize().into();
        if theirs != ours {
            let _ = seal.write(stream, &[0]);
            return Err(Stop::Failed("corrupt"));
        }
        file.sync_all().map_err(disk)?;
        drop(file);
        let path = self.settle(&part, &t.name).map_err(disk)?;
        // It is here either way; a phone that misses this hears "done" when it asks.
        let _ = seal.write(stream, &[1]);
        Ok(Some(path))
    }

    /// Gives the finished file its name, or "name (1)" and so on; never over another file.
    fn settle(&self, part: &Path, name: &str) -> io::Result<PathBuf> {
        let (stem, ext) = split(name);
        for n in 0..10_000 {
            let mut to = if n == 0 { stem.to_string() } else { format!("{stem} ({n})") };
            if !ext.is_empty() {
                to = format!("{to}.{ext}");
            }
            let to = self.dir.join(to);
            // Holds the name first: a rename alone would replace what is there.
            match OpenOptions::new().write(true).create_new(true).open(&to) {
                Ok(_) => {
                    if let Err(e) = std::fs::rename(part, &to) {
                        let _ = std::fs::remove_file(&to);
                        return Err(e);
                    }
                    return Ok(to);
                }
                // A folder of that name answers "denied".
                Err(_) if to.exists() => {}
                Err(e) => return Err(e),
            }
        }
        Err(io::ErrorKind::AlreadyExists.into())
    }

    /// PC → phone.
    fn give(&self, stream: &mut TcpStream, ticket: &Ticket, t: &Transfer) -> Result<Option<PathBuf>, Stop> {
        let mut file = File::open(t.path.as_deref().unwrap_or_default()).map_err(|_| Stop::Failed("missing"))?;
        let meta = file.metadata().map_err(disk)?;
        if meta.len() != t.size || meta.modified().ok() != t.modified {
            return Err(Stop::Failed("changed"));
        }
        let mut seal = Sealer::new(&ticket.down);
        let mut open = Sealer::new(&ticket.up);
        let mut sum = Sha256::new();
        sum_start(&mut file, ticket.offset, &mut sum).map_err(disk)?;
        let mut done = ticket.offset;
        let mut meter = Meter::new(done);
        let mut buf = vec![0u8; PIECE];
        while done < t.size {
            let n = (t.size - done).min(PIECE as u64) as usize;
            file.read_exact(&mut buf[..n]).map_err(|_| Stop::Failed("changed"))?;
            sum.update(&buf[..n]);
            seal.write(stream, &buf[..n])?;
            done += n as u64;
            self.moved(ticket, &mut meter, done)?;
        }
        let ours: [u8; 32] = sum.finalize().into();
        seal.write(stream, &ours)?;
        let _ = stream.set_read_timeout(Some(VERDICT));
        match open.read(stream)?.as_slice() {
            [1] => Ok(None),
            _ => Err(Stop::Failed("corrupt")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::sync::Arc;

    const PHONE: &str = "phone-0001";
    const ID: &str = "3f2a9c1e-7b4d-4e8a-9f00-123456789abc";

    fn files(dir: &Path) -> Arc<Files> {
        Arc::new(Files::new(dir.join("Duri"), Box::new(|_| {})))
    }

    fn call(f: &Files, method: &str, args: Value) -> Result<Value, String> {
        f.call(PHONE, "Phone", method, &args).unwrap()
    }

    fn offer(f: &Files, name: &str, size: usize) {
        call(f, "files.offer", json!({ "files": [{ "id": ID, "name": name, "size": size }] })).unwrap();
    }

    fn ticket(f: &Files) -> Value {
        call(f, "files.open", json!({ "id": ID })).unwrap()
    }

    /// The phone's native side: connects with a ticket. Returns the socket, its sealer, its opener and the offset.
    fn connect(f: &Arc<Files>, ticket: &Value) -> (TcpStream, Sealer, Sealer, usize) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let mut s = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let (files, stream) = (f.clone(), listener.accept().unwrap().0);
        std::thread::spawn(move || files.serve(stream));
        let key = |k: &str| Sealer::new(&crypto::from_base64url::<32>(ticket[k].as_str().unwrap()).unwrap());
        s.write_all(MAGIC).unwrap();
        s.write_all(&crypto::from_base64url::<16>(ticket["ticket"].as_str().unwrap()).unwrap()).unwrap();
        (s, key("up"), key("down"), ticket["offset"].as_u64().unwrap() as usize)
    }

    fn until(f: &Files, status: Status) -> Transfer {
        for _ in 0..500 {
            let t = f.list().pop().unwrap();
            if t.status == status {
                return t;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        panic!("never {status:?}: {:?}", f.list().pop().unwrap().status);
    }

    /// Waits for the folder to hold this many files.
    fn holds(dir: &Path, count: usize) {
        for _ in 0..200 {
            if std::fs::read_dir(dir.join("Duri")).unwrap().count() == count {
                return;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        panic!("not {count} files");
    }

    fn data(len: usize) -> Vec<u8> {
        (0..len).map(|i| (i * 31 % 251) as u8).collect()
    }

    fn sha(bytes: &[u8]) -> [u8; 32] {
        Sha256::digest(bytes).into()
    }

    #[test]
    fn a_dropped_file_goes_on_and_overwrites_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let f = files(dir.path());
        let body = data(PIECE * 2 + 1000);
        offer(&f, "../photo.jpg", body.len());
        std::fs::write(dir.path().join("Duri/.._photo.jpg"), b"mine").unwrap();
        let (mut s, mut seal, _, at) = connect(&f, &ticket(&f));
        assert_eq!(at, 0);
        seal.write(&mut s, &body[..PIECE]).unwrap();
        drop(s);
        until(&f, Status::Paused);

        let (mut s, mut seal, mut open, at) = connect(&f, &ticket(&f));
        assert_eq!(at, PIECE);
        for piece in body[at..].chunks(PIECE) {
            seal.write(&mut s, piece).unwrap();
        }
        seal.write(&mut s, &sha(&body)).unwrap();
        assert_eq!(open.read(&mut s).unwrap(), [1]);
        let t = until(&f, Status::Done);
        assert_eq!(t.name, ".._photo (1).jpg");
        assert_eq!(std::fs::read(t.path.unwrap()).unwrap(), body);
        assert_eq!(std::fs::read(dir.path().join("Duri/.._photo.jpg")).unwrap(), b"mine");
        holds(dir.path(), 2);
        assert_eq!(call(&f, "files.open", json!({ "id": ID })).unwrap_err(), "done");
    }

    #[test]
    fn a_wrong_sum_or_a_broken_piece_is_never_kept() {
        let dir = tempfile::tempdir().unwrap();
        let f = files(dir.path());
        offer(&f, "a.bin", 4);
        // A changed piece: the connection ends, and nothing of it is written.
        let (mut s, mut seal, ..) = connect(&f, &ticket(&f));
        let mut wire = Vec::new();
        seal.write(&mut wire, b"abcd").unwrap();
        wire[6] ^= 1;
        s.write_all(&wire).unwrap();
        until(&f, Status::Paused);
        // The wrong sum.
        let (mut s, mut seal, mut open, at) = connect(&f, &ticket(&f));
        assert_eq!(at, 0);
        seal.write(&mut s, b"abcd").unwrap();
        seal.write(&mut s, &[7; 32]).unwrap();
        assert_eq!(open.read(&mut s).unwrap(), [0]);
        assert_eq!(until(&f, Status::Failed).error, Some("corrupt"));
        holds(dir.path(), 0);
    }

    #[test]
    fn sends_to_the_phone_from_where_it_was() {
        let dir = tempfile::tempdir().unwrap();
        let f = files(dir.path());
        let body = data(PIECE + 5000);
        let path = dir.path().join("out.bin");
        std::fs::write(&path, &body).unwrap();
        let paths = [path.to_string_lossy().into_owned(), dir.path().to_string_lossy().into_owned()];
        assert_eq!(f.send(PHONE, "Phone", &paths), 1, "not the folder");
        let list = call(&f, "files.list", Value::Null).unwrap();
        let id = list[0]["id"].as_str().unwrap();
        assert!(f.call("another-phone", "x", "files.open", &json!({ "id": id })).unwrap().is_err());
        assert_eq!(f.call("another-phone", "x", "files.list", &Value::Null).unwrap().unwrap(), json!([]));
        let (mut s, mut seal, mut open, at) = connect(&f, &call(&f, "files.open", json!({ "id": id, "offset": 3000 })).unwrap());
        assert_eq!(at, 3000);
        let mut got = body[..at].to_vec();
        while got.len() < body.len() {
            got.extend(open.read(&mut s).unwrap());
        }
        assert!(got == body);
        assert_eq!(open.read(&mut s).unwrap(), sha(&body));
        seal.write(&mut s, &[1]).unwrap();
        until(&f, Status::Done);
    }

    #[test]
    fn cancelling_ends_it_and_a_ticket_works_once() {
        let dir = tempfile::tempdir().unwrap();
        let f = files(dir.path());
        offer(&f, "a.bin", PIECE * 2);
        let ticket = ticket(&f);
        let (mut s, mut seal, ..) = connect(&f, &ticket);
        seal.write(&mut s, &data(PIECE)).unwrap();
        until(&f, Status::Running);
        let (mut again, _, mut open, _) = connect(&f, &ticket);
        assert!(open.read(&mut again).is_err());
        f.cancel(ID);
        let _ = seal.write(&mut s, &data(PIECE));
        assert_eq!(call(&f, "files.open", json!({ "id": ID })).unwrap_err(), "cancelled");
        holds(dir.path(), 0);
    }

    #[test]
    fn names_are_made_safe() {
        for (from, to) in [
            (r"..\..\Windows\evil.exe", ".._.._Windows_evil.exe"),
            ("con.txt", "_con.txt"),
            ("COM1", "_COM1"),
            ("  a?b*.jpg. ", "a_b_.jpg"),
            ("", "file"),
            ("...", "file"),
            ("photo\u{202e}gpj.exe", "photo_gpj.exe"),
            ("a:stream", "a_stream"),
            ("İstanbul günü.HEIC", "İstanbul günü.HEIC"),
        ] {
            assert_eq!(safe_name(from), to, "{from:?}");
        }
        assert!(safe_name(&"x".repeat(500)).len() <= 120);
    }
}
