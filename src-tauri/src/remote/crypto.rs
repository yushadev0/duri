//! The PC's half of the encrypted link; packages/protocol/src/link.ts is the
//! phone's and explains the design. Both reproduce
//! packages/protocol/fixtures/link-v1.json.

use chacha20poly1305::aead::{Aead, KeyInit};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use hkdf::Hkdf;
use sha2::{Digest, Sha256};
use x25519_dalek::{PublicKey, StaticSecret};

const LABEL: &str = "duri-link-v1";

pub fn random_bytes<const N: usize>() -> [u8; N] {
    let mut out = [0u8; N];
    getrandom::fill(&mut out).expect("the system's random source failed");
    out
}

pub struct KeyPair {
    pub secret: StaticSecret,
    pub public: [u8; 32],
}

impl KeyPair {
    pub fn from_secret(secret: [u8; 32]) -> Self {
        let secret = StaticSecret::from(secret);
        let public = PublicKey::from(&secret).to_bytes();
        KeyPair { secret, public }
    }

    pub fn random() -> Self {
        Self::from_secret(random_bytes())
    }

    /// The shared secret with `their` key, or None when their key is one of
    /// the few that would make it predictable (as @noble/curves refuses too).
    fn dh(&self, their: &[u8; 32]) -> Option<[u8; 32]> {
        let shared = self.secret.diffie_hellman(&PublicKey::from(*their));
        shared.was_contributory().then(|| shared.to_bytes())
    }
}

/// The pairing code from the QR as the 32-byte pre-shared key.
pub fn pairing_key(code: &[u8]) -> [u8; 32] {
    let mut h = Sha256::new();
    h.update(format!("{LABEL} pairing").as_bytes());
    h.update(code);
    h.finalize().into()
}

pub struct SessionKeys {
    /// Phone → PC.
    pub up: [u8; 32],
    /// PC → phone.
    pub down: [u8; 32],
}

/// The PC's session keys. `psk` is `pairing_key(code)` when pairing.
pub fn pc_session(
    mode: &str,
    pc: &KeyPair,
    pc_ephemeral: &KeyPair,
    phone_static: &[u8; 32],
    phone_ephemeral: &[u8; 32],
    psk: Option<&[u8; 32]>,
) -> Option<SessionKeys> {
    let ee = pc_ephemeral.dh(phone_ephemeral)?;
    let es = pc.dh(phone_ephemeral)?;
    let se = pc_ephemeral.dh(phone_static)?;

    let mut salt = Sha256::new();
    for part in [LABEL.as_bytes(), mode.as_bytes(), phone_ephemeral, &pc_ephemeral.public, phone_static, &pc.public] {
        salt.update(part);
    }
    let salt: [u8; 32] = salt.finalize().into();
    let mut ikm = Vec::with_capacity(128);
    for part in [&ee, &es, &se, psk.unwrap_or(&[0u8; 32])] {
        ikm.extend_from_slice(part);
    }
    let mut okm = [0u8; 64];
    Hkdf::<Sha256>::new(Some(&salt), &ikm).expand(format!("{LABEL} keys").as_bytes(), &mut okm).ok()?;
    let mut keys = SessionKeys { up: [0; 32], down: [0; 32] };
    keys.up.copy_from_slice(&okm[..32]);
    keys.down.copy_from_slice(&okm[32..]);
    Some(keys)
}

fn nonce(n: u64) -> XNonce {
    let mut out = [0u8; 24];
    out[..8].copy_from_slice(&n.to_le_bytes());
    out.into()
}

/// Seals what the PC sends and opens what it receives, counting frames.
pub struct Channel {
    send: XChaCha20Poly1305,
    receive: XChaCha20Poly1305,
    sent: u64,
    received: u64,
}

impl Channel {
    pub fn pc(keys: &SessionKeys) -> Self {
        Channel {
            send: XChaCha20Poly1305::new(&keys.down.into()),
            receive: XChaCha20Poly1305::new(&keys.up.into()),
            sent: 0,
            received: 0,
        }
    }

    pub fn seal(&mut self, text: &str) -> Vec<u8> {
        let n = nonce(self.sent);
        self.sent += 1;
        self.send.encrypt(&n, text.as_bytes()).expect("sealing can't fail")
    }

    /// None when the frame was tampered with, replayed or is out of order.
    pub fn open(&mut self, frame: &[u8]) -> Option<String> {
        let plain = self.receive.decrypt(&nonce(self.received), frame).ok()?;
        self.received += 1;
        String::from_utf8(plain).ok()
    }
}

/// base64url without padding, as the phone writes keys.
pub fn to_base64url(bytes: &[u8]) -> String {
    use base64::Engine;
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

pub fn from_base64url<const N: usize>(text: &str) -> Option<[u8; N]> {
    use base64::Engine;
    base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(text).ok()?.try_into().ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    fn fixture() -> Value {
        serde_json::from_str(include_str!("../../../packages/protocol/fixtures/link-v1.json")).unwrap()
    }

    fn bytes<const N: usize>(v: &Value) -> [u8; N] {
        let s = v.as_str().unwrap();
        let out: Vec<u8> = (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect();
        out.try_into().unwrap()
    }

    fn hex(b: &[u8]) -> String {
        b.iter().map(|x| format!("{x:02x}")).collect()
    }

    #[test]
    fn matches_the_phone() {
        let f = fixture();
        let pc = KeyPair::from_secret(bytes(&f["pcSecret"]));
        let pc_e = KeyPair::from_secret(bytes(&f["pcEphemeralSecret"]));
        let phone = KeyPair::from_secret(bytes(&f["phoneSecret"]));
        let phone_e = KeyPair::from_secret(bytes(&f["phoneEphemeralSecret"]));
        assert_eq!(hex(&pc.public), f["pcPublic"].as_str().unwrap());
        let code: [u8; 16] = bytes(&f["code"]);
        assert_eq!(to_base64url(&code), f["codeBase64Url"].as_str().unwrap());
        assert_eq!(from_base64url::<16>(f["codeBase64Url"].as_str().unwrap()), Some(code));
        let psk = pairing_key(&code);
        assert_eq!(hex(&psk), f["psk"].as_str().unwrap());
        for mode in ["pair", "resume"] {
            let keys = pc_session(mode, &pc, &pc_e, &phone.public, &phone_e.public, (mode == "pair").then_some(&psk)).unwrap();
            assert_eq!(hex(&keys.up), f[mode]["up"].as_str().unwrap(), "{mode}");
            assert_eq!(hex(&keys.down), f[mode]["down"].as_str().unwrap(), "{mode}");
            let mut ch = Channel::pc(&keys);
            assert_eq!(hex(&ch.seal(r#"{"t":"pong"}"#)), f[mode]["down0"].as_str().unwrap());
            assert_eq!(hex(&ch.seal(r#"{"t":"pong"}"#)), f[mode]["down1"].as_str().unwrap());
        }
    }

    #[test]
    fn refuses_replays_and_weak_keys() {
        let pc = KeyPair::random();
        let pc_e = KeyPair::random();
        let phone = KeyPair::random();
        let phone_e = KeyPair::random();
        let keys = pc_session("resume", &pc, &pc_e, &phone.public, &phone_e.public, None).unwrap();
        // The phone's sending side is the PC's receiving side, swapped.
        let mut phone_side = Channel::pc(&SessionKeys { up: keys.down, down: keys.up });
        let mut pc_side = Channel::pc(&keys);
        let a = phone_side.seal("a");
        let b = phone_side.seal("b");
        assert_eq!(pc_side.open(&b), None);
        assert_eq!(pc_side.open(&a).as_deref(), Some("a"));
        assert_eq!(pc_side.open(&a), None);
        assert_eq!(pc_side.open(&b).as_deref(), Some("b"));
        // An all-zero key would make every shared secret zero.
        assert!(pc_session("resume", &pc, &pc_e, &[0; 32], &phone_e.public, None).is_none());
    }
}
