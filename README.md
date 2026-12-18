<div align="center">

<img src="src-tauri/icons/app-icon.svg" width="96" alt="" />

# Duri

**A dynamic island for Windows.**

Music, Claude Code sessions, your clipboard, notes and timers in a small pill at the top of the screen.
It shows what's going on, opens on hover and expands on click.

[![Latest release](https://img.shields.io/github/v/release/yushadev0/duri?label=download&color=a4c639)](https://github.com/yushadev0/duri/releases/latest)
[![CI](https://github.com/yushadev0/duri/actions/workflows/ci.yml/badge.svg)](https://github.com/yushadev0/duri/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/yushadev0/duri)](LICENSE)
![Windows 10/11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078d4)

New: [Duri Mobile](#duri-mobile), a desk clock and a deck of buttons for your PC, on iPhone and iPad

<a href="https://apps.apple.com/app/id6847783982"><img src="docs/media/mobile/app-store-en-us.svg" height="48" alt="Download Duri Mobile on the App Store" /></a>

<img src="docs/media/demo.gif" width="800" alt="Duri on a Windows desktop: music, a Claude Code alert, clipboard, notes, timers and the volume indicator" />

</div>

## Install

1. Download **`Duri_x.y.z_x64-setup.exe`** from the [latest release](https://github.com/yushadev0/duri/releases/latest).
2. Run it. Windows SmartScreen may warn that the publisher is unknown, because the installer isn't code-signed yet: choose **More info › Run anyway**.
3. Duri appears at the top of your screen. Right-click it or its tray icon for Settings.

Duri updates itself: shortly after it starts and twice a day it checks GitHub for a new version, and when there is one the island opens and asks, like a Claude Code permission prompt: **Download** installs it and restarts Duri, **Not Now** leaves it for later (it won't ask about that version again, and **Settings › About** still has it). Nothing installs without you.

## Apps

Duri's features are called **apps**. Each one can be switched off in Settings › Apps.

<table>
  <tr>
    <td width="50%"><img src="docs/media/music.png" alt="Music app" /></td>
    <td width="50%"><img src="docs/media/sessions.png" alt="Sessions app" /></td>
  </tr>
  <tr>
    <td><b>🎵 Music.</b> What's playing in Spotify, your browser or any media app, tinted with the cover's color. Play, pause, skip, seek, set the volume and switch players, and sing along: <a href="#lyrics-and-idle-mode">lyrics and a fullscreen Idle Mode</a>.</td>
    <td><b>🤖 Sessions.</b> Follows your Claude Code and Codex sessions: working, needs you, done. When Claude asks for permission, the island opens and tells you which project, and can answer it for you: Allow or Deny right from the island (opt-in, Settings › Apps).</td>
  </tr>
  <tr>
    <td><img src="docs/media/clipboard.png" alt="Clipboard app" /></td>
    <td><img src="docs/media/notes.png" alt="Notes app" /></td>
  </tr>
  <tr>
    <td><b>📋 Clipboard.</b> History of text, images and files. Search, pin, and click an item to paste it where you were typing. Skips what password managers mark as private.</td>
    <td><b>📝 Notes.</b> Quick plain-text notes, saved as you type. Search and pin them.</td>
  </tr>
  <tr>
    <td><img src="docs/media/timer.png" alt="Timer app" /></td>
    <td><img src="docs/media/stopwatch.png" alt="Stopwatch app" /></td>
  </tr>
  <tr>
    <td><b>⏳ Timer.</b> Several countdowns at once. When one ends, the island bounces open with a sound and a notification.</td>
    <td><b>⏱️ Stopwatch.</b> Laps with the fastest and slowest marked. Keeps running across restarts.</td>
  </tr>
</table>

**⬇️ Video.** Download videos, or just their sound, from YouTube, Instagram, X, TikTok, Vimeo, SoundCloud and [many more sites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md). Drag a link from the browser and drop it on the pill (the island turns into a drop target), or open Video and press **Paste**. The island shows the thumbnail, the title and what's on offer as tiles: a resolution for the **video** (up to 4K, MP4) or **MP3** / **M4A** for the sound, with the size before you start. Copy a video while you're in a YouTube playlist and Duri opens the whole playlist, with that video marked: tick the ones you want, or press **Only This Video**. Downloads go to your Downloads folder one after another, with the progress in the pill, and come straight from the site to your PC. Duri does this with [yt-dlp](https://github.com/yt-dlp/yt-dlp) and QuickJS (26 MB, plus the Converter's FFmpeg if it isn't there yet), which it downloads the first time, after asking, and it keeps yt-dlp up to date by itself. Private posts and videos that need you to sign in can't be downloaded. Please download only what you have the right to keep.

<p>
  <img src="docs/media/video.png" width="420" alt="Video: a YouTube video with its thumbnail, the resolutions and audio formats as tiles, and the size" />
</p>
<p>
  <img src="docs/media/video-drop.png" height="72" alt="The island as a drop target while a link is dragged from the browser" />
  <img src="docs/media/video-done.png" height="72" alt="A finished download with Show in Folder" />
</p>

**🔄 Converter.** Drag files from Explorer onto the pill and the island turns into a drop target. Pick a format, a quality (High, Balanced, Small) and, under Advanced, the resolution, frame rate, bitrate or a trim, and the new file appears next to the original (nothing is overwritten). Videos (MP4, MKV, WebM, MOV, GIF, or just the sound), songs (MP3, M4A, WAV, FLAC, OGG, Opus, AIFF) and pictures (PNG, JPG, WebP, AVIF, GIF, BMP, TIFF, ICO). PDFs become PNG or JPG pictures, a page each, and pictures dropped together become one PDF; PDFs need no download, Windows reads them. It runs [FFmpeg](https://ffmpeg.org), which Duri downloads once (67 MB, LGPL build) the first time you convert something, after asking; if you'd rather not, the converter stays off. High quality copies the video and sound as they are when the new container can hold them, so it's lossless and instant. Several files at once are converted one after another, and the pill shows the progress.

<p>
  <img src="docs/media/convert.png" width="420" alt="The Converter: a video and the formats it can become" />
</p>
<p>
  <img src="docs/media/convert-drop.png" height="72" alt="The island as a drop target while a file is dragged over it" />
  <img src="docs/media/convert-done.png" height="72" alt="A finished conversion with Show in Folder" />
</p>

**🔔 Notifications.** Windows notifications show up in the pill as they arrive, and the island keeps the recent ones (in memory only). Dismissing one there removes it from Action Center too. Copying something shows a short "Copied" confirmation.

**🔊 Volume.** The pill shows the level when the volume changes, and can replace the Windows volume popup. It shows even over fullscreen apps and while the island is hidden.

**⌨️ Lock keys.** Caps Lock, Insert and Scroll Lock show whether they're on or off when you press them, next to the volume indicator.

**🎧 Bluetooth.** The battery level of every connected Bluetooth device, as rings in the dock app, a notice when one runs low (20%), and a short notice when one connects or disconnects.

**🔋 Battery.** A short notice when you plug the charger in or out, and a warning when the laptop battery runs low (20%, and again at 10%, which keeps the island open).

**☀️ Brightness.** The pill shows the screen brightness when it changes, with a slider on hover. Built-in laptop screens only.

**🎥 Camera and microphone.** A green camera or orange microphone badge beside the island while an app uses them, and a short notice naming the app that started. Each one can be turned off in Settings.

<p>
  <img src="docs/media/sessions-alert.png" height="72" alt="A Claude Code permission alert" />
  <img src="docs/media/timer-done.png" height="72" alt="A finished timer" />
  <img src="docs/media/volume.png" height="56" alt="The volume indicator" />
</p>

## Duri Mobile

Stand a phone or tablet next to your PC, and it becomes a desk clock and a deck of buttons for it.

<p align="center">
  <img src="docs/media/mobile/iphone-1.png" width="32%" alt="Duri Mobile's Deck: clock, weather, volume, music, how busy the PC is, date and buttons" />
  <img src="docs/media/mobile/iphone-2.png" width="32%" alt="The Lyrics widget joined with Music: the song's lyrics line by line over its cover" />
  <img src="docs/media/mobile/iphone-3.png" width="32%" alt="Idle: a full-screen clock with the date, the weather and the song" />
  <img src="docs/media/mobile/iphone-4.png" width="32%" alt="Widgets for the processor, graphics, memory, network, weather and date" />
  <img src="docs/media/mobile/iphone-5.png" width="32%" alt="One Deck in three themes: Nebula, Lavender and Durian" />
  <img src="docs/media/mobile/iphone-6.png" width="32%" alt="Arranging the Deck: moving, resizing and removing widgets" />
</p>

- **The Deck.** A grid of widgets you arrange yourself: clock, world clocks, date, weather, music, volume, the volume of each app, and the PC's processor, graphics, memory, network and disks.
- **Buttons.** Made on the PC in Settings › Duri Mobile: open an app, a website or a file, press keys, type text, click, control media, or several in a row as a macro. What a button does stays on the PC; the phone only knows its name and its looks.
- **Music and Idle.** What's playing, with its controls and lyrics, and a full-screen clock for a device on its stand, with a red Night Mode.
- **Themes.** Plain colors, pastels, moving backgrounds or your own photo; Idle can have a different one.
- **Claude's permission prompts**, to allow or deny from the phone while the app is open (opt-in).

Pair it once in **Settings › Duri Mobile** by scanning a code; it needs Duri 2.0.0 or newer, and 2.1.0 to put the PC to sleep or shut it down from the phone. The connection stays on your own network and is encrypted from the PC to the phone, with no account and no server in between ([privacy policy](docs/PRIVACY.md)).

**iPhone and iPad:** free on the App Store. **Android:** later, on Google Play.

<a href="https://apps.apple.com/app/id6847783982"><img src="docs/media/mobile/app-store-en-us.svg" height="48" alt="Download on the App Store" /></a>

## Lyrics and Idle Mode

Music follows the lyrics of the song that's playing, in any player. They come from [LRCLIB](https://lrclib.net), an open lyrics library: word by word when LRCLIB has the timing for each word, line by line otherwise.

<p align="center">
  <img src="docs/media/pill-lyrics.png" width="640" alt="The pill showing the line being sung and the time, with a working Claude Code session in the bubble beside it" />
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/media/music-lyrics.png" alt="The expanded Music app with three lines of lyrics between the song and the controls" /></td>
    <td>
      <ul>
        <li><b>In the Music app</b>, three lines sit between the song and the controls: the one before, the one being sung, and the next.</li>
        <li><b>In the pill</b> (Settings › Apps › Music), the line being sung, on one line, with the time beside it if you like. The pill widens for it, and music keeps the pill while a Claude Code session works, which moves to the bubble.</li>
        <li><b>Idle Mode</b>: the ⤢ button opens the song full screen, for when the music plays and you step away.</li>
      </ul>
    </td>
  </tr>
</table>

<img src="docs/media/idle-network.png" alt="Idle Mode, Network: the words of a line landing one by one at random spots, joined by lines" />

<table>
  <tr>
    <td width="50%"><img src="docs/media/idle-lyrics.png" alt="Idle Mode, Lyrics: the cover beside scrolling lyrics, the current line bright" /></td>
    <td width="50%"><img src="docs/media/idle-circle.png" alt="Idle Mode: a circle breathing with the music where nothing is sung" /></td>
  </tr>
</table>

Idle Mode has four looks, switched at the top or with the 1–4 keys:

- **Network.** Every line becomes a small constellation: each word lands at a random spot as it's sung, a line reaches it from the word before, and when the line is over the figure fades and the next one starts on an empty sky. Where nothing is sung (the intro, a break, an instrumental, a song with no lyrics found) a circle breathes with the music instead.
- **Reactive.** Just that circle, larger, swaying with the sound the whole song, and the background swells with it.
- **Lyrics.** The cover beside the lyrics, the current line bright and centered. Click a line to jump there.
- **Cover.** Just the cover, the song and its progress.

Nothing flashes, and with Windows' "Animation effects" turned off, Idle Mode starts in Lyrics and drops the moving effects. An optional clock sits at the top. Esc closes it, Space plays or pauses.

To find the lyrics, the song's title, artist, album and length are sent to LRCLIB, only while lyrics are on screen (the Music app open, Idle Mode, or the pill with lyrics turned on). Answers are kept in Duri's database, so a song is looked up once. The circle reads only the loudness of what your speakers play, the number the Windows volume mixer shows; no sound is recorded.

## How it behaves

- **Idle:** a pill with the most important live activity, and a small bubble for the next one. With nothing going on it shows the time, CPU and RAM usage, or both.
- **Hover:** a compact view of that activity.
- **Click:** the full app, with a dock to switch apps.
- Clicks on the empty space around the island go to the windows underneath, and it never takes focus from what you're typing in.
- It hides while a fullscreen app, game or video is in front.
- Keyboard: Ctrl+Alt+Space opens the island and Esc closes it. Shortcuts for a new note and for searching the clipboard can be set in Settings › General.
- Drag it up to tuck it away into a small handle at the top edge. Hover the handle to peek; drag it down (or right-click) to bring it back.
- Or let it hide itself, like an auto-hiding taskbar: it stays out of sight until the pointer reaches the top of the screen (Settings › General).
- Every app opens at the same size, so the dock stays in place while you switch between them.

## Taskbar clock (optional)

Duri can also replace the text of the Windows clock in the taskbar corner with up to three lines of your own, aligned left, center or right. Turn it on in Settings › Taskbar Clock, which lists every value below with a live example; click one to add it to a line.

<table>
  <tr>
    <td width="50%"><img src="docs/media/taskbar-clock-windows.png" alt="The Windows clock as it comes" /><br />The Windows clock, as it comes</td>
    <td width="50%"><img src="docs/media/taskbar-clock-system.png" alt="Time with seconds over CPU, RAM and GPU usage" /><br /><code>{time:HH:mm:ss}</code><br /><code>CPU {cpu}%  RAM {ram}%  GPU {gpu}%</code></td>
  </tr>
  <tr>
    <td><img src="docs/media/taskbar-clock-weather.png" alt="The weather in Istanbul, centered" /><br /><code>{icon} {temp}  {weather}</code><br /><code>{city}  H {high}  L {low}</code>, centered</td>
    <td><img src="docs/media/taskbar-clock-three-lines.png" alt="Three lines: time and date, network speed, disk speed" /><br /><code>{time}  {date:dd.MM.yyyy}</code><br /><code>Down {down}  Up {up}</code><br /><code>Read {disk_read}  Write {disk_write}</code>, left</td>
  </tr>
</table>

| Write | Get |
| --- | --- |
| `{time}`, `{date}` | the time and date as Windows formats them |
| `{time:HH:mm:ss}`, `{date:ddd d MMM}` | your own format ([format pictures](https://learn.microsoft.com/windows/win32/intl/day--month--year--and-era-format-pictures)) |
| `{weekday}`, `{weekday:short}` | the day of the week |
| `{cpu}`, `{ram}`, `{gpu}`, `{battery}` | usage and battery in percent; `{ram_used}` in GB |
| `{down}`, `{up}`, `{disk_read}`, `{disk_write}` | network and disk speed |
| `{temp}`, `{feels}`, `{icon}`, `{weather}`, `{high}`, `{low}`, `{rain}`, `{humidity}`, `{wind}`, `{city}` | the weather in the city you pick |
| `{forecast}`, `{forecast:7}` | the next 3 (or 1 – 7) days |
| `{song}`, `{artist}` | what's playing |

Values update every second; only the ones your lines use are measured. Weather comes from [Open-Meteo](https://open-meteo.com) (no account), refreshed every 15 minutes; the only thing sent is the location of the city you picked, and nothing at all while your lines have no weather in them. The taskbar makes room for whatever you write, and clicking the clock still opens the notification center.

<p>
  <img src="docs/media/settings-taskbar-clock.png" width="49%" alt="Settings › Taskbar Clock: three lines, alignment and a live preview" />
  <img src="docs/media/settings-taskbar-clock-tokens.png" width="49%" alt="The list of values, each with what it shows right now" />
</p>

**Read this before turning it on.** Windows has no supported way to change that clock, so this is the one feature where Duri runs code inside another program:

- Duri loads a small helper (`duri_clock.dll`, source in [`src-clock`](src-clock)) into Windows Explorer (`explorer.exe`). It is off until you turn it on, and Settings asks every time.
- It hooks no functions and patches nothing. It finds the clock's text in the taskbar's own UI tree, hides it, and puts its own text beside it. If a Windows update changes the taskbar so the clock can't be found, the normal clock simply stays.
- A bug in the helper could still crash Explorer. Windows restarts it by itself; if that happens twice right after Duri loaded the helper, Duri turns the feature off.
- Some antivirus tools flag any program that loads code into Explorer. Duri's installer is not code-signed, which makes that more likely.
- Turning it off, or quitting Duri, brings the Windows clock back within a couple of seconds. The helper itself stays loaded, doing nothing, until Explorer restarts (sign out, or restart Explorer from Task Manager).
- Windows 11 only, on the 64-bit taskbar Windows ships with. Taskbar replacements are not supported.

## Performance

Duri is meant to sit there all day, so it stays out of the way. Measured on an Intel Core i5-11400H (12 threads) with Windows 11, 60 seconds per state, island resting:

| While… | CPU (one core) | CPU (whole PC) | Memory |
| --- | --- | --- | --- |
| nothing is playing | 0.4% | 0.03% | 134 MB |
| music is playing | 1.9% | 0.16% | 135 MB |
| a Claude Code session is working | 1.5% | 0.13% | 141 MB |

CPU is the time used by Duri and its WebView2 processes; memory is the private working set, as Task Manager shows it. Most of the memory is WebView2 itself. Up to 0.1.1 the animated pill kept the island repainting at the display's refresh rate and used up to 20% of a core while music played; it now changes a few times a second. Measure it yourself with `powershell -ExecutionPolicy Bypass -File scripts\bench.ps1`.

## Settings

<img src="docs/media/settings.png" width="560" alt="Duri settings" />

Style (floating, or attached to the top edge like a notch), pill size, transparency, auto-hide, what the idle pill shows, 12/24-hour clock, hide in fullscreen, keyboard shortcuts, open at login, automatic update checks, and English or Turkish. Apps can be turned off one by one (with options such as replacing the Windows volume popup, lyrics in the pill, or a clock in Idle Mode), and the taskbar clock has a tab of its own.

## Build from source

Requirements: Windows 10/11, [Node.js](https://nodejs.org) 20+, [pnpm](https://pnpm.io), [Rust](https://rustup.rs) (MSVC toolchain) and the Visual Studio C++ Build Tools with a Windows 10/11 SDK (the taskbar clock helper is C++/WinRT, built by `cargo` along with the rest).

```powershell
pnpm install
pnpm tauri dev      # run in development
pnpm tauri build    # build the installers into src-tauri/target/release/bundle
```

[Tauri 2](https://tauri.app) (Rust) with a React + TypeScript UI and [Motion](https://motion.dev) for the springs. Media control uses Windows' Global System Media Transport Controls; data lives in SQLite under `%APPDATA%\Duri`. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Contributing

Ideas and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/ADDING_AN_APP.md](docs/ADDING_AN_APP.md). The name comes from the durian: spiky outside, soft inside.

## Türkçe

Duri, Windows için bir dinamik ada. Ekranın üstünde küçük bir hap olarak durur: o an olanı gösterir, üzerine gelince açılır, tıklayınca büyür. İçinde Müzik (şarkı sözleriyle: çalan şarkının sözleri müzik uygulamasında, istersen hapta, ve şarkıyı tam ekranda gösteren Bekleme Modu'nda), Claude Code ve Codex oturum takibi, Pano geçmişi, Notlar, Zamanlayıcı, Kronometre, ses göstergesi, Video ve Dönüştürücü var. Video ile YouTube, Instagram, X ve daha birçok siteden video ya da yalnızca sesini indirirsin: linki tarayıcıdan hapın üstüne sürükleyip bırak ya da Yapıştır'a bas, sonra çözünürlüğü veya MP3 / M4A'yı seç. Bir YouTube oynatma listesinin içindeyken kopyaladığın video linki bütün listeyi açar. Dönüştürücü için dosyaları hapın üstüne sürükleyip bırakman yeterli: video, ses ve görselleri başka biçimlere çevirir, yeni dosyayı aslının yanına kaydeder. Bunun için ilk kullanımda, sana sorduktan sonra FFmpeg'i bir kez indirir (67 MB). İstersen görev çubuğundaki Windows saatinin yerine üç satıra kadar kendi yazını, istediğin biçimde saat ve tarihi, CPU, RAM, GPU, ağ ve disk kullanımını, hava durumunu ve çalan şarkıyı da gösterir; bu özellik Windows Gezgini'ne küçük bir yardımcı yüklediği için varsayılan olarak kapalıdır (ayrıntılar yukarıda, "Taskbar clock" başlığında). Tam ekran bir uygulama ya da video açıkken kendini gizler, yeni sürümleri kendisi bulur. Arayüz Türkçe ve İngilizce.

Duri Mobile, telefonunu ya da tabletini bilgisayarının yanında bir masa saatine ve düğmelerle dolu bir panele çevirir: saat, hava durumu, müzik, ses ve bilgisayarın ne kadar meşgul olduğu bir bakışta görünür; düğmelerle uygulama açar, kısayollara basar, makro çalıştırırsın. Ayarlar › Duri Mobile'dan kod okutarak bir kez eşleştirirsin, bağlantı kendi ağında ve şifreli kalır. iPhone ve iPad için [App Store'da](https://apps.apple.com/app/id6847783982), ücretsiz; Android için daha sonra Google Play'de.

<a href="https://apps.apple.com/app/id6847783982"><img src="docs/media/mobile/app-store-tr-tr.svg" height="48" alt="App Store'dan İndirin" /></a>

Kurmak için [son sürümden](https://github.com/yushadev0/duri/releases/latest) `Duri_x.y.z_x64-setup.exe` dosyasını indirip çalıştır. SmartScreen uyarırsa **Ek bilgi › Yine de çalıştır**'ı seç.

## License

[MIT](LICENSE). The demo video and the app screenshots use generated content (music, cover art, sessions, clips and notes). The lyrics and Video screenshots show "Lovesong" by Adele, from the album *21*, with lyrics from LRCLIB; the song, cover and lyrics belong to their owners. App Store and the App Store badge are trademarks of Apple Inc.
