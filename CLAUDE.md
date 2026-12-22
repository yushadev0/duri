# Duri — project notes for Claude

Windows 11 dynamic-island app. Tauri 2 (Rust) + React/TS + Motion. Long-running open-source project (MIT, github.com/yushadev0/duri). The user speaks Turkish; code, comments, and docs are English.

## Rules

- **Commits/PRs: never mention Claude.** No `Co-Authored-By: Claude`, no "Generated with Claude Code", no Claude author. Commit as the user's git identity.
- UI design follows the `apple-design` skill (Apple HIG adapted to Windows). Load it before designing or reviewing UI.
- Every user-facing string goes in both `src/i18n/en.json` and `src/i18n/tr.json`.
- DB schema changes are appended to `MIGRATIONS` in `src-tauri/src/db.rs`, never edited.
- Keep `WINDOW_WIDTH/HEIGHT` in `src/island/geometry.ts` in sync with `src-tauri/src/island_window.rs`.

## Commands

```
pnpm tauri dev                       # run (Rust may need: $env:Path += ";$HOME\.cargo\bin")
pnpm typecheck; pnpm lint; pnpm test
cd src-tauri; cargo test; cargo clippy
cd mobile; pnpm typecheck; pnpm dlx expo-doctor@latest   # Duri Mobile (see mobile/README.md)
cd web; pnpm dev; pnpm build                          # the website, yusa.app/duri (dist/ is what gets published)
```

## Architecture

Read `docs/ARCHITECTURE.md` and `docs/ADDING_AN_APP.md`. In short:
- `src/island/` is the shell: a pure reducer (`state.ts`), the morphing `Island.tsx`, and hit rects that the Rust hit-test thread uses for click-through. Hover comes from the `island://pointer` event.
- `src/apps/<id>/` exports a `DuriApp` (Minimal/Pill/Compact/Expanded + `useActivity`), listed in `src/apps/registry.ts`.
- `src-tauri/src/apps/<id>.rs` is the backend half: commands + `<id>://<event>` events.
- Taskbar clock (ARCHITECTURE › Taskbar clock): `src-clock/clock.cpp` is a C++/WinRT DLL that runs inside explorer.exe, built by `src-tauri/build.rs`; `src-tauri/src/taskbar_clock/` loads it and sends the text. Never copy code from Windhawk mods (GPL; Duri is MIT). Restarting explorer in a test closes the user's folder windows: note and reopen them.
- windows-rs 0.62: wait on WinRT async with `.join()`, not `.get()`.
- Focus model (see ARCHITECTURE › Focus): the island hands focus back to `last_external` unless an app calls `useIsland().setTyping(true)`. Never show the island with plain activation.
- Debug: `curl http://127.0.0.1:47321/duri/sessions` lists the sessions Duri sees.
- Vite's watcher sometimes misses edits made by scripts; if the UI looks stale, restart `pnpm tauri dev`.
- When testing typing/paste with SendKeys, first put a scratch window in front so stray keys land there, never in the user's apps.

## Roadmap

Done: shell, settings, tray, Music (+ cover gradient), Timer, Stopwatch, Sessions (Claude hooks verified with simulated payloads; Codex parser written from the rollout format but untested on a real install).
Ideas queue lives in TODO.md (do after the planned items).
Done too: Clipboard (search, pin, paste back; verified end to end).
Done too: Notes (autosave, focus verified with a scratch window).
Done too: TODO ideas (island style, pill size, bottom dock, volume HUD + flyout replacement, music volume slider).
Done too (1.1.0): Battery, Brightness, Camera and microphone apps (`apps/power.rs`, `apps/privacy.rs`).
Done too (1.2.0): Taskbar clock customization (opt-in, own Settings pane).
Done too (1.3.0): Lyrics (LRCLIB, word sync) in Music's expanded view and optionally the pill, and fullscreen Idle Mode (Network / Lyrics / Cover).
Done too (1.3.1): update prompt in the island (`src/apps/update/`, a `system` app) replaces the Windows notification.
Done too (1.3.2): Idle Mode Reactive look and circle when no lyrics, vinyl flip with tonearm on the Cover look, seekable progress; clicking the cover in Music's expanded view opens the player (`apps/music_player.rs`).
Done too (1.4.0): Converter (`apps/convert/`, drop files on the pill; FFmpeg is downloaded on first use from the `ffmpeg-9.0` release; drops arrive through `drop_catcher.rs`, see ARCHITECTURE › Drag and drop).
Done too (1.4.3): Video (`apps/video/`): yt-dlp downloads from YouTube, Instagram, X…, Ferry's system; links pasted or dragged from a browser onto the pill (`drop_catcher.rs` takes links too). ffmpeg shared with the Converter.
Done too (2.0.0): Duri Mobile, the companion app (Expo, `mobile/`); plan and phases in `docs/MOBILE.md`.
Done too (2.1.0): the phone can put the PC to sleep or shut it down (`remote/pc_power.rs`); on the phone, themes (`mobile/src/themes.ts`), the Lyrics widget and a tour.
Done too (2.2.0): a pinned player in Music; files both ways between the phone and the PC (`apps/files/`, `remote/files.rs`, `mobile/src/files/`, native code in `mobile/modules/duri-native`) and a USB cable (`remote/usb.rs`, `remote/adb.rs`), see MOBILE.md › Files and USB cable.
Done too (2.2.1, Microsoft Store only): the taskbar clock in the Store build (`package::local_state`), see store/README.md.
Other ideas in TODO.md; TODO.md › Suggestions are Claude's ideas: ask before doing them.
