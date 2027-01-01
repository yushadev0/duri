//! What a paired phone may see and do, and nothing else.
//!
//! Events are the ones Duri's apps already emit for the island: the bridge
//! listens to them and forwards each to the connections subscribed to its
//! topic. Calls go through an allowlist to the same functions the island's
//! commands use. A method that isn't here doesn't exist for the phone.

use super::{fps, pc_power};
use crate::apps::{lyrics, mixer, music, sessions, timers, volume};
use crate::db::Db;
use std::sync::Arc;
use serde_json::{Value, json};
use tauri::{AppHandle, Listener, Manager};

/// Duri's event → the topic the phone subscribes to.
pub const TOPICS: &[(&str, &str)] = &[
    ("music://state", "music.state"),
    ("music://artwork", "music.artwork"),
    ("volume://changed", "volume"),
    (super::deck::EVENT, "deck.buttons"),
    (FILES_EVENT, FILES),
    (sessions::EVENT, sessions::SESSIONS),
    ("timers://changed", "timers"),
];

/// Says only that a phone should ask for its files again (`files.list`):
/// what they are is nobody else's business.
pub const FILES: &str = "files";
pub const FILES_EVENT: &str = "files://phones";

/// Topics with no Duri event behind them: produced only while a phone listens.
/// `audio.level` is the output meter, ~30 values a second; `system.stats`
/// is how busy the PC is, one a second; then the volume mixer's apps
/// and outputs, when they change, and the coding agents' permission prompts: that
/// a phone asks for them is how Duri knows one would show them.
pub const ON_DEMAND: &[&str] = &["audio.level", super::stats::TOPIC, fps::TOPIC, mixer::APPS, mixer::OUTPUTS, sessions::PROMPTS, sessions::CLAUDE_PROMPTS];

pub fn is_topic(topic: &str) -> bool {
    TOPICS.iter().any(|(_, t)| *t == topic) || ON_DEMAND.contains(&topic)
}

pub trait Bridge: Send + Sync {
    /// Whether any phone is subscribed to an on-demand topic now.
    fn interest(&self, _topic: &str, _on: bool) {}
    /// The current value of a topic, sent as soon as the phone subscribes.
    fn snapshot(&self, topic: &str) -> Option<Value>;
    /// `None` for a method that isn't on the list.
    fn call(&self, method: &str, args: &Value) -> Option<Result<Value, String>>;
    /// Calls that may take a while; the server runs them off the connection's thread.
    fn slow(&self, method: &str) -> bool {
        matches!(method, "music.lyrics" | "deck.press" | "audio.icon" | "claude.answer" | "fps.allow")
    }
}

pub struct AppBridge(pub AppHandle);

fn to_value<T: serde::Serialize>(r: Result<T, String>) -> Result<Value, String> {
    r.and_then(|v| serde_json::to_value(v).map_err(|e| e.to_string()))
}

fn done(r: Result<(), String>) -> Result<Value, String> {
    r.map(|_| Value::Null)
}

impl Bridge for AppBridge {
    fn interest(&self, topic: &str, on: bool) {
        match topic {
            "audio.level" => crate::apps::meter::set_remote(&self.0, on),
            super::stats::TOPIC => super::stats::set_remote(&self.0, on),
            fps::TOPIC => fps::set_remote(&self.0, on),
            mixer::APPS | mixer::OUTPUTS => mixer::set_remote(&self.0, topic, on),
            sessions::PROMPTS | sessions::CLAUDE_PROMPTS => sessions::set_remote(topic, on),
            _ => {}
        }
    }

    fn snapshot(&self, topic: &str) -> Option<Value> {
        let app = &self.0;
        match topic {
            FILES => Some(json!(crate::time::now_ms())),
            "music.state" | "music.artwork" => {
                let snap = music::music_get(app.try_state::<music::Music>()?).ok()?;
                let mut data = if topic == "music.state" {
                    serde_json::to_value(snap.state).ok()?
                } else {
                    serde_json::to_value(snap.artwork).ok()?
                };
                enrich(topic, &mut data);
                Some(data)
            }
            "volume" => serde_json::to_value(volume::volume_get(app.try_state::<volume::Volume>()?).ok()?).ok(),
            super::stats::TOPIC => super::stats::last(),
            fps::TOPIC => fps::last(),
            mixer::APPS | mixer::OUTPUTS => mixer::last(topic),
            "timers" => serde_json::to_value(timers::timers_get(app.try_state()?).ok()?).ok(),
            sessions::SESSIONS => serde_json::to_value(sessions::list(app)?).ok(),
            sessions::PROMPTS => serde_json::to_value(sessions::prompts(app)?).ok(),
            sessions::CLAUDE_PROMPTS => serde_json::to_value(sessions::claudes(sessions::prompts(app)?)).ok(),
            "deck.buttons" => super::deck::snapshot(app.try_state::<Arc<Db>>()?.inner()),
            _ => None,
        }
    }

    fn call(&self, method: &str, args: &Value) -> Option<Result<Value, String>> {
        let app = &self.0;
        let arg = |name: &str| args.get(name).cloned().unwrap_or(Value::Null);
        Some(match method {
            "music.get" => to_value(music::music_get(app.try_state()?)),
            "music.control" => match serde_json::from_value::<music::MusicCommand>(arg("command")) {
                Ok(command) => done(music::music_control(app.try_state()?, command)),
                Err(_) => Err("badArgs".into()),
            },
            "music.seek" => match arg("positionMs").as_i64() {
                Some(ms) => done(music::music_seek(app.try_state()?, ms)),
                None => Err("badArgs".into()),
            },
            "music.select" => match arg("sourceAppId") {
                Value::Null => done(music::music_select_source(app.try_state()?, None)),
                Value::String(id) => done(music::music_select_source(app.try_state()?, Some(id))),
                _ => Err("badArgs".into()),
            },
            // The island's lookup, cache included: a song the PC already showed costs nothing.
            "music.lyrics" => {
                let text = |name: &str| args.get(name).and_then(Value::as_str).unwrap_or_default().chars().take(300).collect::<String>();
                let title = text("title");
                if title.is_empty() {
                    return Some(Err("badArgs".into()));
                }
                let duration_ms = args.get("durationMs").and_then(Value::as_i64).unwrap_or(0);
                let q = lyrics::Query {
                    artist: text("artist"),
                    title,
                    album: text("album"),
                    duration_s: (duration_ms > 0).then_some(duration_ms as f64 / 1000.0),
                };
                let db = app.try_state::<Arc<Db>>()?.inner().clone();
                to_value(lyrics::lookup(&db, &q))
            }
            // An id from the list made in Settings; never a path, a link or keys.
            "deck.press" => match arg("id").as_str() {
                Some(id) => done(super::deck::press(app.try_state::<Arc<Db>>()?.inner(), id)),
                None => Err("badArgs".into()),
            },
            "volume.get" => to_value(volume::volume_get(app.try_state()?)),
            "volume.set" => match arg("level").as_f64() {
                Some(level) if level.is_finite() => done(volume::volume_set(app.try_state()?, level.clamp(0.0, 1.0) as f32)),
                _ => Err("badArgs".into()),
            },
            "audio.setLevel" => match (arg("id"), arg("level").as_f64()) {
                (Value::String(id), Some(level)) if level.is_finite() => done(mixer::send(mixer::Cmd::Level(id, level.clamp(0.0, 1.0) as f32))),
                _ => Err("badArgs".into()),
            },
            "audio.setMuted" => match (arg("id"), arg("muted")) {
                (Value::String(id), Value::Bool(muted)) => done(mixer::send(mixer::Cmd::Mute(id, muted))),
                _ => Err("badArgs".into()),
            },
            "audio.setOutput" => match arg("id") {
                Value::String(id) => done(mixer::send(mixer::Cmd::Output(id))),
                _ => Err("badArgs".into()),
            },
            "audio.icon" => match arg("id") {
                Value::String(id) => to_value(Ok(mixer::icon(&id))),
                _ => Err("badArgs".into()),
            },
            // By the prompt's own id: an answer can't land on the next one.
            "claude.answer" => match (arg("id").as_str(), arg("answer").as_str()) {
                (Some(id), Some(answer)) => done(sessions::answer_from_phone(app, id, answer)),
                _ => Err("badArgs".into()),
            },
            "pc.power" => match arg("action").as_str().and_then(pc_power::Action::parse) {
                Some(action) => done(pc_power::run(action)),
                None => Err("badArgs".into()),
            },
            // A UAC prompt on the PC: whoever is there says yes or no.
            #[cfg(windows)]
            "fps.allow" => done(fps::ask()),
            "volume.toggleMute" => done(volume::volume_toggle_mute(app.try_state()?)),
            // The island's Timer and Stopwatch: one list, whichever starts it.
            "timer.start" => match arg("durationMs").as_i64() {
                Some(ms) => {
                    let label = arg("label").as_str().map(|l| l.chars().take(60).collect());
                    to_value(timers::timer_start(app.clone(), app.try_state()?, ms, label))
                }
                None => Err("badArgs".into()),
            },
            "timer.pause" | "timer.resume" | "timer.restart" | "timer.remove" => match arg("id").as_str() {
                Some(id) => {
                    let (state, id) = (app.try_state()?, id.to_string());
                    done(match method {
                        "timer.pause" => timers::timer_pause(app.clone(), state, id),
                        "timer.resume" => timers::timer_resume(app.clone(), state, id),
                        "timer.restart" => timers::timer_restart(app.clone(), state, id),
                        _ => timers::timer_remove(app.clone(), state, id),
                    })
                }
                None => Err("badArgs".into()),
            },
            "stopwatch.start" => done(timers::stopwatch_start(app.clone(), app.try_state()?)),
            "stopwatch.pause" => done(timers::stopwatch_pause(app.clone(), app.try_state()?)),
            "stopwatch.lap" => done(timers::stopwatch_lap(app.clone(), app.try_state()?)),
            "stopwatch.reset" => done(timers::stopwatch_reset(app.clone(), app.try_state()?)),
            _ => return None,
        })
    }
}

/// Forwards Duri's events to the phones that asked for them.
pub fn forward(app: &AppHandle, send: impl Fn(&str, &str) + Send + Sync + Clone + 'static) {
    for &(event, topic) in TOPICS {
        let send = send.clone();
        app.listen_any(event, move |e| send(topic, e.payload()));
    }
}

/// What the phone needs on top of the island's payload: the cover's accent
/// colour (the island works it out in the webview; the phone can't).
pub fn enrich(topic: &str, data: &mut Value) {
    if topic == "music.artwork"
        && let Some(obj) = data.as_object_mut()
    {
        let accent = obj.get("dataUrl").and_then(Value::as_str).and_then(super::accent::of_data_url);
        obj.insert("accent".into(), Value::String(accent.unwrap_or_else(|| super::accent::NEUTRAL.into())));
    }
}

/// The event frame for a topic, from a payload that is already JSON.
pub fn event_frame(topic: &str, payload: &str) -> Option<String> {
    let mut data: Value = serde_json::from_str(payload).ok()?;
    enrich(topic, &mut data);
    Some(json!({ "t": "event", "topic": topic, "data": data }).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn events_carry_the_payload() {
        let f = event_frame("volume", r#"{"available":true,"level":0.5,"muted":false}"#).unwrap();
        let v: Value = serde_json::from_str(&f).unwrap();
        assert_eq!(v["t"], "event");
        assert_eq!(v["topic"], "volume");
        assert_eq!(v["data"]["level"], 0.5);
        assert!(event_frame("volume", "not json").is_none());
        let art = event_frame("music.artwork", r#"{"trackKey":"k","dataUrl":null}"#).unwrap();
        assert_eq!(serde_json::from_str::<Value>(&art).unwrap()["data"]["accent"], super::super::accent::NEUTRAL);
    }

    #[test]
    fn topics_are_unique() {
        let mut t: Vec<_> = TOPICS.iter().map(|(_, t)| *t).collect();
        t.sort();
        t.dedup();
        assert_eq!(t.len(), TOPICS.len());
    }
}
