# Duri Mobile

A companion app for iPhone, iPad and Android phones and tablets. Stood on a desk next to the PC it is
a **clock of widgets**; touched, it is a **deck of buttons** that controls the PC. It talks only to
Duri on the same network, after pairing with a QR code. iOS comes first; nothing in the design is
iOS-only.

Status: phases 0 to 3 are done; on the App Store since 17 December 2026, next is Google Play ([STORES.md](STORES.md), [privacy policy](PRIVACY.md)).
This document is the plan and the architecture notes.

## Decisions so far

| Question | Decision |
| --- | --- |
| Framework | Expo (React Native). Code is written on Windows; iOS builds come from EAS Build, development builds run on the user's own devices (Apple Developer account in place) |
| Repository | This one, as a pnpm workspace: `mobile/` and `packages/` next to the desktop app |
| Pairing | QR code shown by Duri, scanned by the phone. No accounts, no cloud |
| Second display | Out of scope (needs a signed virtual display driver; a different product) |
| Deck editing | The layout on the phone; what buttons do on the PC |
| Idle screen | Widgets the person arranges: clock, date, weather, system info, music |
| What buttons can do | Chosen on the PC (Settings › Duri Mobile › Deck Buttons); the phone only refers to them by id |

## Repository layout

```
duri/
├─ src/, src-tauri/           desktop Duri
│  └─ src-tauri/src/remote/   LAN server: pairing, sessions, the bridge to apps
├─ mobile/                    Expo app (expo-router)
├─ packages/
│  ├─ protocol/               message types and version, used by both sides
│  └─ idle/                   Idle Mode looks (Network, Reactive, Lyrics, Cover), DOM React
└─ pnpm-workspace.yaml
```

- `packages/protocol` is plain TypeScript. Rust mirrors it by hand in `remote/protocol.rs`, with a
  test that round-trips JSON fixtures kept in `packages/protocol/fixtures/` so the two can't drift.
- `packages/idle` is the desktop Idle Mode moved out of `src/apps/music/`, reading its data from a
  `Source` interface instead of Tauri: desktop passes Tauri events, mobile passes the connection.
  Mobile renders it as an Expo DOM component (`'use dom'`), so both sides run the same code.
  **Spike first:** measure frame rate on a 120 Hz iPad and a mid-range Android before moving it.
- React Native and pnpm: if Metro trips over pnpm's links, `mobile/` gets `node-linker=hoisted`.

## Connection

### Desktop side (`src-tauri/src/remote/`)

- Off by default. Turned on in Settings › Duri Mobile, which also lists paired devices with
  **Remove** for each.
- A WebSocket server on its own port (47322) on the LAN interfaces. The hooks server on 47321 stays
  on 127.0.0.1. The first start triggers the Windows Firewall prompt; Settings explains it before.
- A **bridge**, not new features: events the phone subscribes to are forwarded from the apps that
  already emit them (`music://`, `volume://`, `sessions://`…), and calls from the phone go to an
  **allowlist** of handlers. Nothing outside the list can run.
- Pairing records go in the database (a new migration appended to `MIGRATIONS`): device id, name,
  platform, public key, paired at, last seen.

### Pairing

1. Settings › Duri Mobile › **Pair a Device** shows a QR code:
   `duri://pair?v=1&h=<LAN IPs>&p=47322&k=<PC public key>&c=<one-time code>&n=<PC name>`.
   The code expires after 2 minutes or one use.
2. The phone connects, proves it has the code (it is mixed into the handshake's keys), and sends
   its own public key and name.
3. Both keep the other's public key. Settings on the PC shows "Paired with iPad Pro" in place of
   the QR, and the phone shows the same with the PC's name.

Scanning the QR is the proof of presence; there is no second confirmation step.

### Encryption

Every connection starts with a handshake of fresh X25519 keys, authenticated by both stored keys,
and derives session keys with HKDF. Messages are sealed with XChaCha20-Poly1305 and a counter, so
replays and reordering fail. Plain `ws://` carries only sealed frames.

Handshake, version 1 (`packages/protocol/src/link.ts`, `src-tauri/src/remote/crypto.rs`):

1. Phone → PC, clear JSON: `{t:"init", v:1, mode:"pair"|"resume", device, e, s}`: its device id,
   a fresh ephemeral public key `e` and its long-term key `s`.
2. The PC refuses in the clear with `{t:"error", code}`: `version`, `pairing` (no valid code
   offered) or `unpaired` (unknown device, or a key that doesn't match the stored one). Otherwise
   `{t:"accept", v:1, e}` with its own ephemeral key.
3. Both compute `ee`, `es` (phone ephemeral × PC static) and `se` (phone static × PC ephemeral),
   plus `psk = sha256("duri-link-v1 pairing" ‖ code)` when pairing (32 zero bytes otherwise).
   `salt = sha256("duri-link-v1" ‖ mode ‖ e_phone ‖ e_pc ‖ s_phone ‖ s_pc)`; HKDF-SHA256 over
   `ee ‖ es ‖ se ‖ psk` with info `"duri-link-v1 keys"` gives 64 bytes: phone→PC key, then
   PC→phone key. A wrong code or a wrong key just fails to open the first sealed frame.
4. From here every frame is binary and sealed; the nonce is a per-direction u64 counter. The phone
   sends `hello` (name, platform, app), the PC answers with its own `hello`. The PC stores a new
   device only after the pairing `hello` opens, and the code is spent then.

`packages/protocol/fixtures/link-v1.json` fixes keys and expected outputs; the Rust and JS tests
both read it, so the two sides can't drift. `cargo test --lib real_phone -- --ignored` runs the Node
client against the real server (pair, resume, and the refusals).

- Mobile: `@noble/curves`, `@noble/ciphers`, `@noble/hashes` (pure JS, audited, run in Hermes and
  Expo Go), random bytes from `expo-crypto`. Keys in `expo-secure-store` (Keychain / Keystore).
- Desktop: `x25519-dalek`, `chacha20poly1305`, `hkdf`. Keys in the database, the private key
  protected with DPAPI.
- Why not TLS: React Native can't easily trust a self-signed certificate on iOS, and a pinned key
  in the QR gives the same guarantee with less to go wrong.

### Finding the PC

The QR and every `hello` from the PC carry where it can be reached: its LAN addresses and its name on
the network (`DESKTOP-1.local`). The phone tries the address that last worked, then the name, then
the rest. Windows answers for the name by itself (mDNS), and the phone's system looks it up (iOS;
Android from about version 12), so no native module is needed. A phone learns the new address on
connecting. A name with letters outside a–z, 0–9 and "-" has no such address: only the IPs then.
Another PC with Duri at the old address answers "unpaired"; the phone goes on to the next host and
gives up only when none is its PC.

### Messages (`packages/protocol`)

```ts
type Frame =
  | { t: "hello"; protocol: 1; app: string; name: string }   // both ways, first sealed frame
  | { t: "ping" } | { t: "pong" }                            // every 15 s; 45 s of silence closes
  | { t: "sub"; topics: Topic[] }                            // phone → PC
  | { t: "event"; topic: Topic; data: unknown }              // PC → phone
  | { t: "call"; id: number; method: Method; args: unknown } // phone → PC
  | { t: "result"; id: number; ok: boolean; data?: unknown; error?: string }
  | { t: "bye"; reason: "removed" | "disabled" | "quit" };   // PC → phone, before closing
```

Topics and methods live in `packages/protocol/src/topics.ts` (types) and
`src-tauri/src/remote/bridge.rs` (the allowlist):

| Topic | From | Notes |
| --- | --- | --- |
| `music.state` | `music://state` | Positions are stamped by the PC's clock; `pc.info` returns `now` so the phone measures the difference |
| `music.artwork` | `music://artwork` | Plus `accent` (#rrggbb), worked out on the PC with the island's rule (`remote/accent.rs`) |
| `volume` | `volume://changed` | |
| `deck.buttons` | `deck://buttons` | Id, name, icon and colour of each button; never what it does |
| `audio.apps`, `audio.outputs` | `apps/mixer.rs` | On demand, when they change: the volume mixer's apps (by a hash of the program's path, never the path) and the outputs |
| `agent.prompts`, `claude.prompts` | `apps/sessions.rs` | On demand, while the app is on screen: permission prompts waiting. Being subscribed also tells Duri a phone would show them when the island is hidden |
| `system.stats` | `remote/stats.rs` | On demand, once a second: CPU, GPU, RAM, network, disk, from the counters behind the taskbar clock's tokens |
| `audio.level` | the output meter (`apps/meter.rs`) | On demand: the meter runs only while a phone subscribes (or Idle Mode on the PC is open); ~30 values a second |

Methods: `pc.info`, `music.lyrics {artist, title, album, durationMs}` (the island's LRCLIB lookup
and cache; run off the connection's thread, since it may go to the internet), `music.control {command}`, `music.seek {positionMs}`, `music.select
{sourceAppId}`, `volume.set {level}`, `volume.toggleMute`, `audio.setLevel {id, level}`, `audio.setMuted {id, muted}`, `audio.setOutput {id}`, `audio.icon {id}`, `claude.answer {id, answer}`, `pc.power {action}` (`sleep` or `shutDown`, since 2.1; the phone shows "Update Duri on the PC" for `unknownMethod`), `deck.press {id}` (off the connection's thread). Anything else gets `unknownMethod`; bad
arguments get `badArgs`. On `sub` the PC sends each topic's current value first, under the same
lock as live events, so a snapshot never lands after a newer event. `bye` tells the phone
whether to keep trying (`disabled`, `quit`) or to stop and ask for a new pairing (`removed`).

A protocol version mismatch is shown on the phone as "Update Duri on your PC" (or the app), never
as a silent failure.

### Files (since 2.2)

Measured on real phones (Dec 2026), sealing in JavaScript gave 1 to 2 MB/s and React Native's WebSocket 3 to 5, so
the file itself never passes through JavaScript. The app agrees on it over the link, and native code
(`mobile/modules/duri-native`) moves it on a TCP connection of its own to the same port:

1. `files.offer` tells the PC what is coming (`files` + `files.list` tell the phone what the PC has for it).
2. `files.open` gives a ticket for one connection: a random name, a fresh key per direction, and the offset to go on
   from. Since the keys come over the link, only the paired phone has them.
3. The connection says `DURIFILE` and the ticket, then frames of a u32 length and AES-256-GCM data, 256 KB a piece, then
   the SHA-256 of the whole file. The receiver answers with one byte.

After a drop the app asks for a new ticket; the half file waits as `.duri.part` (a week on the PC). Received files go to
`Downloads\Duri` under a cleaned name, never over another file and never opened by themselves. The queue is
`mobile/src/files/queue.ts`, the PC's side `src-tauri/src/remote/files.rs`.

### USB cable (since 2.2)

Over the cable the PC is at `127.0.0.1:47322` on the phone, and everything else stays the same: handshake, sealing,
files. On Android `remote/adb.rs` has adb forward the port (`adb reverse`): it talks to the adb server that is running, or
downloads Google's adb (pinned, checked, after asking) and starts its own. On iOS only the PC can open connections, so `CableRelay.swift` listens
on the phone and joins the app's connection to a tunnel `remote/usb.rs` keeps open through Apple's USB service (iTunes or
Apple Devices). On Wi-Fi, the app looks for a cable every 3 seconds and goes over to it.

### When the PC is off

The phone still works as a clock: clock, date and weather widgets need no PC. PC widgets show their
last value dimmed with "PC offline", and the app reconnects by itself (backoff up to 30 s, at once
when the app comes to the foreground or the network changes).

### iOS background limits

iOS suspends the app soon after it leaves the screen, and the socket goes with it. Duri Mobile
works while it is open, which is what a desk clock is. Notifications while the phone is locked
(say, a Claude permission prompt, which shows only while the app is open) would need Apple's push service and a server: not planned.
`expo-keep-awake` keeps the screen on while Idle shows, and while the Deck does with the PC connected
(Settings › Deck › Keep the Screen On). Both fill the screen: the time and battery at the top
and the system's bar at the bottom are hidden (`statusBarHidden`, `navigationBarHidden`).

## Features

### Idle

**Done.** What the phone shows standing on the desk, kept plain: a clock page (clock, date, weather,
now playing, each on or off in Settings › Idle) and a Music page with the island's Idle Mode looks.
It has no editing of its own; arranging things is the Deck's job. Starts from the moon on the Deck,
or by itself after a chosen time without touches. A tap shows Done and the controls, on the Lyrics
and Cover looks with the PC's volume; the Cover look has a progress bar to seek with; a tap on a timed line of lyrics plays the song from there.

- **Night:** Settings › Idle turns the whole screen monochrome red, always or between two times of day, as StandBy does in
  low light (`mobile/src/idle/NightTint.tsx`, blend modes over everything; Android 10 and later).
  Later, maybe: in a dark room.
- **Burn-in:** content moves one physical pixel every 30 seconds, up to 10 points each way
  (`packages/idle/src/drift.ts`), so the clock never sits still for hours on OLED.
  The Music page also dims to 35% after 2 minutes paused, or after 15 with the same cover (only what
  stays put then, not the lyrics), until a touch or another cover (`mobile/src/idle/rest.ts`).

### Deck

The app's one home screen: a grid of **widgets and buttons**, side by side, on pages that are swiped.
Everything the app does is a tile here. Settings is the gear beside the moon, outside the grid, so it
can't be removed and works while the PC is off.

Columns follow the window: 3 on a phone and 4 on a tablet in portrait, twice as many in landscape.
Each device keeps its own layout, one for portrait and one for landscape. Until one is edited it
follows the other, turned: the lower rows go beside the upper ones, so groups stay together. A tile
stays where it is put, gaps included; only tiles in its way move.

Widgets come in small (1×1), medium (2×1) and large (2×2). A size shows more, not just bigger: a 1×1
date is the day and month, a 2×2 date can hold the whole month.

| Widget | What it shows |
| --- | --- |
| Clock | Digital or analog, 12/24 h following the device, seconds optional, the date under the 2×2 digital one |
| Date | Weekday and date; later, optionally the next calendar event (`expo-calendar`) |
| Weather | Through Open-Meteo, from the phone's coarse location (asked on the widget) or for a chosen city. At 2×2 the next hours with 3 days, or 7 days |
| Music | Now playing with controls; a tap opens the Music screen. Its settings choose the player: Automatic or one pinned on the PC (`components/Players.tsx`, also on the Music screen and Idle's Music page) |
| Lyrics | The line being sung with those around it, over the blurred cover (`deck/LyricsWidget.tsx`). With a Music widget of the same width right under it the two are drawn as one (`grid.ts › joins`); they stay two tiles in the layout, and the widget's settings can turn it off, put both on the theme's tile instead of the cover, or leave the cover's picture out |
| Volume | The PC's master volume, mute, and its output (tapped, the tile turns over to the list). At 1×1 the tile is the slider: slide up or down on it, tap to mute (`deck/LevelTile.tsx`) |
| App Volumes | The volume mixer: one app, or as many as fit at 2×2, each with its level and mute; at 1×1 a slider like Volume's |
| System | CPU, GPU and RAM in one tile; the last minute, network and disk too at 2×2 |
| Processor, Graphics, Memory, Network, Disk | One each, with the last minute as a graph from 2×1 on. Graphics, and the GPU ring of System, add the GPU's temperature where its driver gives one (`gpuTemp`, since 2.3: the D3DKMT figures Task Manager shows, no admin needed) |
| Temperature | The CPU's and GPU's, green to red; each core at 2×2 unless turned off on its back. The GPU's from D3DKMT; the CPU's only while LibreHardwareMonitor runs its web server (`remote/stats.rs › lhm`, `127.0.0.1:8085/data.json`), as Windows has no way of its own without a kernel driver. System's back can add both under its rings |
| FPS | Frames a second of the app in front, or one chosen on its back (`system.fps`, `remote/fps.rs`, `deck/fps.tsx`), from DXGI's and D3D9's Present events in ETW. Only an administrator may trace, so the first tile asks on the PC (`fps.allow`): behind one UAC prompt Windows gets a scheduled task, "Duri FPS", that runs `duri.exe --fps-helper` with the highest rights. Duri starts it without a prompt whenever a phone shows the widget and reads its counts on `127.0.0.1:47323`; it stops when Duri disconnects. Settings › Duri Mobile › FPS removes the task (behind UAC when Windows asks); the next widget asks again; uninstalling Duri removes it too (`src-tauri/windows/hooks.nsh`, not on updates). Per-user ETW rights (EventAccessControl) were tried first and refused |
| Sleep, Shut Down | `deck/PowerTile.tsx`, `remote/pc_power.rs`. Shut Down asks first and never forces programs closed |
| Coding Agents | The island's Sessions (`agent.sessions`, since 2.3; `deck/agents.tsx`): at 1×1 the first session's status in a word, at 2×1 with its project, time and step, at 2×2 every session or, chosen on its back, one agent's latest with its step, prompt and what it asked |
| Stopwatch, Timer | The island's own (`timers`, since 2.3; `deck/timers.tsx`), so either side starts, pauses and sees the same. Counted on the phone from the PC's timestamps. The Timer picks a length on wheels (`deck/Wheel.tsx`), as iOS's does: hours, minutes and seconds at 2×2, minutes sideways at 2×1; at 1×1 a tap starts the last length again (`Item.options.lastMs`) |
| Duri (later) | A conversion or download in progress |

**Permission prompts.** With Settings › Apps › Answer Permission Prompts in Duri on (one for Claude Code,
one for Codex), a prompt
drops in over whatever the phone shows, Idle included (`claude/PermissionLayer.tsx`; on iOS in a
`FullWindowOverlay`, above native modals), with Allow, Deny and Answer on the PC. It shows everything
the tool was given (`apps/ask.rs`), not the island's one line: text past 20,000 characters is cut and
says so, and characters that don't show are written out. The buttons wait 0.7 s, so a tap meant for
what was underneath doesn't answer. First answer wins, here or on the island. Gemini CLI's prompts come too once it is
connected, but only to read, with a Got It that takes the card away: it takes the answer in its terminal. All are the topic `agent.prompts`;
`claude.prompts` has Claude's alone, for apps before 2.2.2, which would call the others Claude's too.

**Settings on the back.** A widget with something to set has a badge in edit mode; tapped, the tile
turns over and grows into a card in the middle of the screen (`deck/FlipCard.tsx`). The clock has its
look and a city (a world clock), the weather a city, the disk a drive, the mixer an app; the volume's
back is the PC's output, also reached by tapping its name outside editing. Options are kept with the tile
(`Item.options`, `deck/options.ts`), so the same widget can be added once per city or drive. City
search sends only the typed name to Open-Meteo. A new kind needs a case in `hasSettings`,
`readOptions` and `WidgetSettings`.

The default layout has clock, date, weather, music and volume, and every widget can be added back
from `+`.

Button kinds:

| Kind | What it does |
| --- | --- |
| App | Opens an installed app, picked from Windows' own list, with its icon |
| Website | Any link Windows knows, `spotify:` and `steam://` included |
| File or folder | A document, a program, a script or a folder |
| Keys | A combination or a single key, recorded or picked (Win+D can only be picked) |
| Text | Types it into the window in front |
| Mouse | A click or the wheel, where the pointer is |
| Media | Play/pause, next, previous, stop, mute, volume |
| Duri (later) | Start a timer, open the island's Notes, paste a clipboard item… |
| Volume | Sets the PC's master volume |
| Sound output | Switches to one output |
| Macro | Up to 30 of the above in order, with waits; it ends at the first that fails, and a second press stops it. Meanwhile the tile fills from the bottom, by the length of its waits |

Buttons are made in Settings › Duri Mobile › Deck Buttons (`src/settings/DeckButtons.tsx`), kept in
the database and run by `src-tauri/src/remote/deck.rs`. Every paired device sees the same buttons and
places them in its own layout. Keys are sent as places on the keyboard (scan codes), so the person's
layout applies as if they pressed them.

A tile shows the PC's state where it has one (the mute tile is lit while muted, the music tile
shows the cover). Long press enters edit mode: the empty grid shows, tiles wiggle, can be dragged, resized from a corner and
removed, a `+` sheet adds new ones from a list grouped by kind, and Done leaves it.

### Sound and Music

Music shows the same now-playing as the island, with the cover's tint, seek, the player switcher
and the master volume under the transport. It opens from the Deck's Music widget. The output
and each app's volume are on the Deck's Volume and App Volumes widgets.

### Safety rules

- Shortcuts and macros inject input with `SendInput`. Windows doesn't let that reach apps running
  as administrator; Settings says so under the buttons.
- Buttons are created only on the PC. The phone sends a button's id, never a path, keys or a
  command line, so a stolen phone can't run anything that isn't already on the list.
- Shut Down asks for confirmation on the phone; Sleep doesn't, since nothing is lost.
- Removing a device on the PC drops its connection at once and forgets its key.

## Design

Following the `apple-design` skill. Citations are to the skill's HIG pages.

**Thesis.** The island, taken off the screen and put on the desk. Duri on Windows is a black
island with one bold colour per app; Duri Mobile keeps that: the idle screen is the island at full
size, and each deck tile is a small island.

**Signature element: tiles.** Deck tiles are rounded rectangles with the app's identity colour on the
icon and on the state (lit when active): near black in dark appearance, white or a light tint in light
(black ones there, as up to 2.0, looked heavy). This is the one bold thing; everything around it
(navigation, sheets, lists, settings) is standard and quiet (`branding.md`: identity lives in colour
and a few moments, controls stay familiar).

**Themes** (Settings › Appearance › Theme, `app/themes.tsx`). One for the whole app and, if wanted,
another for Idle.
- Plain and pastel ones follow the light and dark appearance, or the choice made there
  (`src/appearance.ts`). Moving ones and the person's own photo are always dark and have a picture
  behind the Deck (`components/Scenery.tsx`), moving slowly there and still on Idle and with Reduce Motion.
  Other screens take only the colours.
- A theme is a few seed colours and maybe a scene in `src/themes.ts`; everything else is worked out
  from them. **To add one:** an entry there and its name in both languages. `themes.test.ts` checks the
  contrast of every pair and the names.
- In components: `useColors()` for screens, `useTile()` and `tileStyles()` for what is on a tile. Any
  other colour (an app's accent, a button's, a cover's) goes through `tile.tint()` for text (4.5:1) or
  `tile.paint()` for icons and graphics (3:1), which darken or lighten it only as far as needed. A
  part that is always dark in a light theme gets `island` from `<TileColors>`.

**First launch.** `app/welcome.tsx`: the Deck, Idle, a theme to pick and what pairing needs, with Skip;
shown once to a device without a PC, and again from Settings › About. After pairing, the Deck says once
how it is arranged.

**Appearance.**
- **Idle is always dark**, like the island and StandBy: a screen meant to sit lit on a desk all
  day, often at night, is the rare case the same page allows ("In rare cases, consider using only a
  dark appearance").
- Colours are named by role and come from `src/design/tokens.css`: the identity accents
  (`--accent-music` #fa2d48, `--accent-timer` #ff9f0a…), the brand green (#4e7a0e light, #a8c93a
  dark) for primary actions, and system backgrounds on iOS via `PlatformColor('systemBackground')`
  and friends; Android gets its own palette with the same roles (`cross-platform.md › Tokens per
  framework`). Text contrast at least 4.5:1, aiming for 7:1 on small custom text
  (`dark-mode.md › Dark Mode colors`); computed for every pair before shipping.

**Type.** The system face (SF Pro on iOS, Roboto on Android), with font scaling left on
(`allowFontScaling`). Hierarchy by size and weight. The clock is the display moment: large,
tabular figures, a light-but-not-thin weight that still reads across a desk.

**Icons.** `lucide-react-native`, the same set as the desktop, at one stroke weight.

**Navigation.**
- No tab bar: with music and volume as widgets there is one top-level section, the **Deck**. The
  **Music** screen opens from its widget, **Settings** (connection, appearance, Idle, about) from the
  gear; both are pushed, with the system's back button and gesture.
- Idle is a full-screen mode over the Deck.
- Adding a widget or a button is a sheet; edit mode has Done in the toolbar.

**Layout.** Keyed to available width and height (`useWindowDimensions`), not to device or
orientation (`layout.md › Size classes`: "Determine layout based on size classes, not device type
or orientation"). Every function exists at every size; larger screens show more columns and
widgets. Safe areas respected; the iPhone's Dynamic Island never covers a widget.

**Accessibility.** 44 pt minimum targets (tiles are far larger); every tile and widget has a
screen-reader label stating what it does and its state ("Mute, on"); Reduce Motion stops the idle
looks' animation and the wiggle; nothing is shown by colour alone (a lit tile also changes its
icon or label).

**Motion and haptics.** A light haptic on every tile press, so the deck feels like keys. The idle
looks are the only continuous motion.

## Phases

| Phase | Contents | Done when |
| --- | --- | --- |
| **0. Foundation** (done; verified on iPhone, iPad and an Android phone) | Workspace, `packages/protocol`, Expo app shell with tabs and theme, `remote/` server, QR pairing, encrypted session, reconnect, Settings › Duri Mobile (pair, list, remove) | A paired iPhone and Android phone show "Connected" and survive the PC restarting |
| **1. Clock and music** (done: bridge, Music screen, volume, Idle with clock, date, weather, now playing and all four Idle Mode looks, night mode) | Idle with clock, date, weather and pages; Music screen; master volume; `packages/idle` moved and rendered on mobile (after the spike) | Idle runs a night on an iPad without burn-in risk or disconnect |
| **2. Deck** (built: one home screen without tabs, the widget grid, the PC's buttons, finding the PC by name) | Widget grid with pages, sizes and edit mode (clock, date, weather, music, volume); buttons made in desktop Settings (apps, links, files, keys, text, mouse, media), mDNS | A deck built on the iPhone works the same after an IP change |
| **3. Power tools** (done) | System widgets, macros, per-app volume and output device, Claude permission prompts on the phone | |
| **4. Later** | Live Activities in the iPhone's Dynamic Island, touchpad and keyboard, lock and restart | |

Each phase is tested on all four devices: iPhone, iPad, Android phone, Android tablet, in both
orientations and both appearances, with the largest text size.

## Open questions

- Weather units and source: Open-Meteo is the plan; WeatherKit would need a server-side key.
- Calendar on the Date widget: worth the permission prompt?
