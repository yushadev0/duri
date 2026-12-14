//! What Duri Mobile keeps on the PC: the PC's own key pair and the paired
//! devices (table `remote_devices`, migration 7).
//!
//! The PC's secret key is in the kv table, sealed with DPAPI for the current
//! Windows user, so a copy of duri.db on its own can't impersonate the PC.

use super::crypto::{from_base64url, to_base64url, KeyPair};
use crate::db::Db;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

const NS: &str = "remote";
const IDENTITY: &str = "identity";

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub id: String,
    pub name: String,
    /// "ios", "android"…
    pub platform: String,
    #[serde(skip)]
    pub public_key: [u8; 32],
    /// Unix ms.
    pub paired_at: i64,
    pub last_seen: i64,
}

/// The PC's key pair, made on first use.
pub fn identity(db: &Db) -> Result<KeyPair, String> {
    if let Some(sealed) = db.get_json::<String>(NS, IDENTITY) {
        let secret = base64_decode(&sealed)
            .and_then(|b| dpapi::unprotect(&b).ok())
            .and_then(|b| <[u8; 32]>::try_from(b).ok());
        if let Some(secret) = secret {
            return Ok(KeyPair::from_secret(secret));
        }
        // Unreadable (another Windows user, a restored backup): devices paired
        // with the old key can't connect anyway.
        log::warn!("Duri Mobile: the PC key can't be read; making a new one");
    }
    let pair = KeyPair::random();
    let sealed = dpapi::protect(&pair.secret.to_bytes())?;
    db.set_json(NS, IDENTITY, &to_base64url(&sealed))?;
    // Phones paired with a previous key would fail the handshake: forget them.
    db.with_conn(|c| c.execute("DELETE FROM remote_devices", []).map(|_| ()))?;
    Ok(pair)
}

fn base64_decode(text: &str) -> Option<Vec<u8>> {
    use base64::Engine;
    base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(text).ok()
}

fn row(r: &rusqlite::Row) -> rusqlite::Result<Device> {
    let key: String = r.get(3)?;
    Ok(Device {
        id: r.get(0)?,
        name: r.get(1)?,
        platform: r.get(2)?,
        public_key: from_base64url(&key).unwrap_or([0; 32]),
        paired_at: r.get(4)?,
        last_seen: r.get(5)?,
    })
}

const COLUMNS: &str = "id, name, platform, public_key, paired_at, last_seen";

pub fn list(c: &Connection) -> rusqlite::Result<Vec<Device>> {
    let mut stmt = c.prepare(&format!("SELECT {COLUMNS} FROM remote_devices ORDER BY paired_at"))?;
    stmt.query_map([], row)?.collect()
}

pub fn get(c: &Connection, id: &str) -> rusqlite::Result<Option<Device>> {
    c.query_row(&format!("SELECT {COLUMNS} FROM remote_devices WHERE id = ?1"), [id], row).optional()
}

/// Adds a device, or replaces it when the same phone pairs again.
pub fn put(c: &Connection, d: &Device) -> rusqlite::Result<()> {
    c.execute(
        "INSERT OR REPLACE INTO remote_devices (id, name, platform, public_key, paired_at, last_seen)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![d.id, d.name, d.platform, to_base64url(&d.public_key), d.paired_at, d.last_seen],
    )?;
    Ok(())
}

pub fn touch(c: &Connection, id: &str, now: i64) -> rusqlite::Result<()> {
    c.execute("UPDATE remote_devices SET last_seen = ?2 WHERE id = ?1", params![id, now])?;
    Ok(())
}

pub fn remove(c: &Connection, id: &str) -> rusqlite::Result<bool> {
    Ok(c.execute("DELETE FROM remote_devices WHERE id = ?1", [id])? > 0)
}

/// DPAPI: data only this Windows user, on this PC, can read back.
mod dpapi {
    use windows::Win32::Foundation::{HLOCAL, LocalFree};
    use windows::Win32::Security::Cryptography::{
        CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData,
    };

    fn take(blob: CRYPT_INTEGER_BLOB) -> Vec<u8> {
        // SAFETY: DPAPI returned `cbData` bytes at `pbData`, freed with LocalFree.
        unsafe {
            let out = std::slice::from_raw_parts(blob.pbData, blob.cbData as usize).to_vec();
            let _ = LocalFree(Some(HLOCAL(blob.pbData as _)));
            out
        }
    }

    pub fn protect(data: &[u8]) -> Result<Vec<u8>, String> {
        let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
        let mut output = CRYPT_INTEGER_BLOB::default();
        // SAFETY: input points at `data` for the call; output is filled by DPAPI.
        unsafe { CryptProtectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output) }
            .map_err(|e| e.message())?;
        Ok(take(output))
    }

    pub fn unprotect(data: &[u8]) -> Result<Vec<u8>, String> {
        let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
        let mut output = CRYPT_INTEGER_BLOB::default();
        // SAFETY: as above.
        unsafe { CryptUnprotectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output) }
            .map_err(|e| e.message())?;
        Ok(take(output))
    }

    #[cfg(test)]
    #[test]
    fn round_trips() {
        let sealed = protect(b"secret").unwrap();
        assert_ne!(sealed, b"secret");
        assert_eq!(unprotect(&sealed).unwrap(), b"secret");
        assert!(unprotect(b"not sealed").is_err());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn devices_and_identity() {
        let db = Db::open_in_memory().unwrap();
        let first = identity(&db).unwrap();
        assert_eq!(identity(&db).unwrap().public, first.public, "the key is kept");
        let d = Device { id: "a".into(), name: "iPad".into(), platform: "ios".into(), public_key: [7; 32], paired_at: 1, last_seen: 1 };
        db.with_conn(|c| put(c, &d)).unwrap();
        db.with_conn(|c| touch(c, "a", 5)).unwrap();
        let got = db.with_conn(|c| get(c, "a")).unwrap().unwrap();
        assert_eq!((got.public_key, got.last_seen), ([7; 32], 5));
        db.with_conn(|c| put(c, &Device { name: "iPad Pro".into(), ..d.clone() })).unwrap();
        assert_eq!(db.with_conn(list).unwrap().len(), 1);
        assert!(db.with_conn(|c| remove(c, "a")).unwrap());
        assert!(db.with_conn(|c| get(c, "a")).unwrap().is_none());
    }
}
