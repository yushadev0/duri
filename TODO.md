# Duri TODO

## To fix in 2.2.2

No 2.2.2 release: all of this goes out in 2.3.0 with the new Deck widgets, once Google Play approves (decided 1 January 2027).

From the code audit of 20 December 2026, most important first. All written on 24 December 2026, not released yet.

- [x] **Notes: a cleared and retyped note is lost.** Emptying a note deletes it after 0.4 s, but the editor keeps the old id, so later saves update nothing (`src/apps/notes/store.ts`, `persist`). When `note_update` returns null, set `editing.id` to null so the next save creates a note. Test.
- [x] **Video: cleaning up can delete the person's own files.** `is_leftover` takes `Interview.fr.srt` and `Interview.final.mp4` for parts of `Interview.mp4` (`apps/video/ytdlp.rs`). Skip files last changed before the download started. Test.
- [x] **Lyrics: "İ" in a name cuts it wrong, or crashes Duri.** `clean_artist` and `clean_title` find the cut in `to_lowercase()`, which is longer than the original (`apps/lyrics.rs`). Use `to_ascii_lowercase()`. Test with "İrem Derici, Mustafa Ceceli" and "İBRAHİM ERKAL & İZEL, ÇELİK" (panics now).
- [x] **Sessions: a second permission prompt in a session hides the first**, and any other event of that session clears it (`apps/sessions.rs`, `request_permission`, `apply_claude`). Keep a list per session; remove a prompt only when its own tool finishes or the turn ends. Tried with two subagents.
- [x] **Sessions: Disconnect can leave hooks behind** when every Duri hook shares a group with the person's own (`uninstall_hooks` returns false, so nothing is written). Count a shortened list as a change too. Test.
- [x] **Sessions: the local endpoint doesn't check who asks.** Answer 403 when there is an `Origin` header or `Host` isn't `127.0.0.1:47321` (`spawn_server`).
- [x] **Video: QuickJS is downloaded without a checksum**, from "latest" (`apps/video/tools.rs`). Pin a version and its SHA-256, like adb.
- [x] **CI: cover mobile, web and the real link.** Add `pnpm --dir mobile typecheck`, `pnpm --dir web typecheck` and `cargo test --lib real_phone -- --ignored`.
- [x] Small: one `now_ms` (`time.rs`) instead of four, one `downloads_dir` instead of two, remove the unused `clearSent` (`mobile/src/files/files.ts`).
- [x] **Gemini CLI in Sessions; Codex's permission prompts answered in Duri; both on Duri Mobile** (24 December 2026). Gemini CLI takes no answer from outside, so its prompts are only shown.
- [x] Codex 0.180 and Gemini CLI 0.74 tried for real, against a made-up model server (24 December 2026): hooks, allow, deny, terminal, Esc
- [x] The phone's card for all three, tried on the Redmi with made-up prompts (24 December 2026)
- [ ] The same card on the iPhone
- [ ] At the release, on the PC and for Duri Mobile (2.2.2 too): name Gemini CLI and Codex's prompts in README, GUIDE, the site and docs/STORES.md

## Next

- [ ] Duri Mobile, new Deck widgets for 2.3 (the user's own use and the beta testers' feedback, 1 January 2027). Written, not tried on a phone yet:
  - [x] Stopwatch and Timer: the island's own (`timers` topic, `deck/timers.tsx`); the Timer's length on wheels (2×2 up and down, 2×1 sideways, 1×1 the last one), icons on both (asked 1 January 2027, after a first try on the phone)
  - [x] Coding Agents, like the island's Sessions (`agent.sessions`, `deck/agents.tsx`)
  - [x] GPU temperature on Graphics and System (D3DKMT, tried on this PC: 53 °C)
  - [x] CPU temperature, package and cores, from LibreHardwareMonitor's web server (0.9.6 has no WMI); a Temperature widget, and Show Temperatures on System's back (1 January 2027, tried on this PC: 98 °C)
  - [ ] Temperature: say that the CPU needs LibreHardwareMonitor in the `+` sheet's text, and at 1×1 (now only "–"); in README, GUIDE, the site and STORES.md at the 2.3.0 release (user, 1 January 2027: later)
  - [ ] LibreHardwareMonitor's web server listens on every network (`::`), so others on the Wi-Fi can read the sensors: say so in the hint, or find whether it can listen on 127.0.0.1 only
  - [x] FPS for the app in front or a chosen one: an elevated helper started by the scheduled task "Duri FPS", made behind one UAC prompt (the user chose this 1 January 2027; tried here: no prompt after the first, counts real presents)
  - [x] FPS: Settings › Duri Mobile › FPS › Remove takes the "Duri FPS" task away (1 January 2027; not tried, as it would remove the one in use)
  - [x] FPS: uninstalling Duri removes the "Duri FPS" task too, not updates (`src-tauri/windows/hooks.nsh`; tried on a test task, the UAC path not tried)
  - [ ] FPS: the MSI and the Store package have no such hook; Settings › Remove is the way there
  - [ ] FPS in the Store build: a task that runs an exe in WindowsApps isn't tried; hide the widget there if it fails
  - [ ] FPS: try a real game, and a Vulkan one
  - Alarm: dropped by the user (1 January 2027)

- [ ] Later: Word, PowerPoint and Excel files → PDF through an installed Office or LibreOffice, else LibreOffice downloaded on first use (measure a trimmed package first)

- [ ] Duri Mobile: routers that block mDNS between devices, and Android before 12, can't find a PC that changed address (pair again); if that comes up, look through the last known subnet
- [ ] Maybe: dim the Deck after a long time without a touch, now that it keeps the screen on (OLED)
- [ ] Duri Mobile, before the stores: the rest of docs/STORES.md for Google Play (the App Store version is out since 17 December 2026); a French encryption declaration if the App Store listing should include France
- [ ] Duri Mobile, before the stores: go through Android in detail (spacing and layout on every screen, slow first start in development builds). First try on a Redmi Note 12 (Android 15) went well; so did a Galaxy S25 Ultra (Android 17) with the 2.0.0-beta.1 installer on another PC, where only SmartScreen got in the way

- [ ] Duri Mobile 2.2.0 to the stores (the desktop's is out since 20 December 2026): files between the phone and the PC, and the USB cable, work on an iPhone and an Android phone (tried 20 December 2026, also without Wi-Fi) (docs/STORES.md › What's New in 2.2)

## Suggestions (from Claude, to discuss)

- [ ] **Multi-monitor:** choose a monitor or follow the one with the cursor
- [ ] **Code-sign the installer** so SmartScreen doesn't warn on first run
- [ ] **Keyboard navigation** inside the expanded island (Tab between controls, arrows in lists)

## Done

- [x] Sessions app (Claude Code hooks + Codex watcher), Clipboard app, Notes app
- [x] Island style (floating / attached), pill size, app dock at the bottom
- [x] Volume HUD, replacing the Windows volume popup, volume slider in Music
- [x] Music background gradient from the cover color
- [x] Idle info (clock / CPU & RAM), also shown in the middle of activity pills
- [x] Right-click menu, focus that stays on the island after a click
- [x] 12/24-hour clock (follows Windows by default), island transparency, hide in fullscreen
- [x] Releases: tag-triggered GitHub Actions build, in-app updater (v0.1.0 published)
- [x] Idle CPU: stepped pill animations, aligned clocks, cheaper hit test (20% of a core with music down to 2%), benchmark in README
- [x] Tuck away (drag up / hover to peek / drag down or right-click), answer Claude Code permission prompts from the island (opt-in)
- [x] Notifications app (Windows toasts + Copied confirmation), two players from the same app (Chrome 2)
- [x] Global shortcuts (open island, new note, search clipboard), recorded in Settings
- [x] One expanded size for every app, auto-hide like a taskbar (v0.2.1)
- [x] Bluetooth connect/disconnect notices, Caps Lock / Insert / Scroll Lock indicator, indicators over fullscreen and while hidden, auto-hide opens straight to the panel
- [x] Bluetooth battery levels (rings in the dock app) and a low battery notice; Settings no longer closes at once after a WebView2 update
- [x] GitHub page: README with demo GIF and screenshots (demo content only), repo description and topics
- [x] Island stays centered after display changes, tuck drag no longer gets stuck (v1.1.0)
- [x] Battery (charger notices, low battery), Brightness (indicator + slider), Camera and microphone in use (v1.1.0)
- [x] Taskbar clock: up to 3 lines, alignment, time/date formats, CPU/RAM/GPU/battery, network and disk speed, weather and forecast (Open-Meteo), song in the Windows tray clock; own Settings pane (opt-in, helper DLL inside explorer; v1.2.0)
- [x] Lyrics from LRCLIB (word-synced when available) in Music's expanded view and optionally the pill; fullscreen Idle Mode with a word constellation, scrolling lyrics or cover, a sound-reactive circle in instrumental parts and an optional clock (v1.3.0)
- [x] Update prompt in the island (Download / Not Now) instead of a Windows notification; Idle Mode clock no longer overlaps the lyrics (v1.3.1)
- [x] Converter: drop files on the pill, convert video, audio and pictures with FFmpeg (downloaded on first use, after asking), 3 quality presets + Advanced
- [x] Tried live by 20 December 2026: Converter, Video, Lyrics, a night of Idle, Sleep and Shut Down from the phone; Duri Mobile 2.1.0 on the App Store
- [x] Pin a player in Music, so a video in the browser doesn't take Spotify's place: one pin for the island, the Deck, Idle and the Music screen, kept on the PC (for 2.2; tried live on the PC and a phone)
