//! Backend halves of Duri's apps. Each app module owns its state, background
//! work and `#[tauri::command]`s, and talks to the UI through events named
//! `<app>://<event>`. Register new commands in `lib.rs`.

mod ask;
pub mod bluetooth;
pub mod clipboard;
pub mod convert;
pub mod keys;
pub mod lyrics;
pub mod lyricsfile;
pub mod meter;
pub mod mixer;
pub mod music;
pub mod music_player;
pub mod notes;
pub mod notifications;
pub mod power;
pub mod privacy;
pub mod sessions;
pub mod timers;
pub mod video;
pub mod volume;

use crate::db::Db;
use std::path::Path;
use std::sync::Arc;
use tauri::AppHandle;

pub fn init(app: &AppHandle, db: Arc<Db>, data_dir: &Path) {
    let settings = crate::settings::load(&db);
    clipboard::init(app, db.clone(), data_dir);
    notes::init(app, db.clone());
    timers::init(app, db.clone());
    music::init(app, db);
    notifications::init(app);
    sessions::init(app);
    volume::init(app, settings.takes_volume_keys());
    keys::init(app);
    bluetooth::init(app);
    power::init(app);
    privacy::init(app);
    convert::init(app);
    video::init(app);
}
