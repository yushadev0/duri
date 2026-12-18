# Duri TODO

## Next

- [ ] Converter, not yet tried live (1.4.0):
  - [ ] No drop target while the island is tucked away or auto-hidden
  - [ ] Not Now on the FFmpeg prompt lets the files go and converts nothing
  - [ ] Typing a trim (Start / End) in Advanced: focus, invalid times, the result's length
  - [ ] The prompt after a failed FFmpeg download (offline, damaged file) and Try Again
- [ ] Converter PDFs, not yet tried live in the island (both directions verified by `real_pdf_round_trip`):
  - [ ] Dropping a PDF without FFmpeg installed: no download prompt, PNG/JPG chips, page count in the summary
  - [ ] A many-page PDF: the folder, Open / Show in Folder on it, Cancel halfway removes the folder
  - [ ] Several phone photos → one PDF (turned the right way), a password-protected PDF
- [ ] Later: Word, PowerPoint and Excel files → PDF through an installed Office or LibreOffice, else LibreOffice downloaded on first use (measure a trimmed package first)


- [ ] Video, not yet tried live in the island (yt-dlp itself verified by `real_ytdlp_reads_and_downloads`):
  - [ ] Paste, typing a link + Enter, the chooser (thumbnail, quality stepper, Audio/MP3/M4A), a playlist
  - [ ] Dragging a link from Chrome/Edge onto the pill (and that files still go to the Converter)
  - [ ] Cancel mid-download leaves no `.part` files; the daily yt-dlp update; Remove / Check for Update
  - [ ] First-run prompt when ffmpeg is missing too (downloads both, the Converter shows ffmpeg as ready)


- [ ] Lyrics, not yet tried live: songs Spotify reports 5 to 6 s short (Çilekeş - Akrep, Pilli Bebek - Berrak, Şebnem Ferah - Utangaç) now match a longer LRCLIB record, on the phone and the island; check that the lines stay in time
- [ ] Duri Mobile: routers that block mDNS between devices, and Android before 12, can't find a PC that changed address (pair again); if that comes up, look through the last known subnet
- [ ] Duri Mobile: leave Idle running for a night on the iPad (still on, still connected, no burn-in)
- [ ] Duri 2.1 (phone and desktop): themes, Lyrics widget, Sleep and Shut Down, tour and the rest of the early feedback are built and were seen on the Android emulator (18 December 2026) with a stand-in PC. 2.0.1 was withdrawn from App Review, so its changes ship here too. Left:
  - [ ] Sleep and Shut Down against a real PC (never run so far), on one with Modern Standby too
  - [ ] On an iPhone, an iPad and an Android phone: themes, a photo, the joined Lyrics and Music, the tour. Needs new native builds (photo picker)
  - [ ] The phone's 2.1.0 to the stores (the desktop's is out since 18 December 2026)
  - [ ] Maybe: dim the Deck after a long time without a touch, now that it keeps the screen on (OLED)
- [ ] Duri Mobile, before the stores: the rest of docs/STORES.md for Google Play (the App Store version is out since 17 December 2026); a French encryption declaration if the App Store listing should include France
- [ ] Duri Mobile, before the stores: go through Android in detail (spacing and layout on every screen, slow first start in development builds). First try on a Redmi Note 12 (Android 15) went well; so did a Galaxy S25 Ultra (Android 17) with the 2.0.0-beta.1 installer on another PC, where only SmartScreen got in the way

## Suggestions (from Claude, to discuss)

- [ ] **Multi-monitor:** choose a monitor or follow the one with the cursor
- [ ] **Verify Codex tracking** against a real Codex install (parser is written from the rollout format, untested)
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
