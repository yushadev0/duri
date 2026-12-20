# Duri guide

Everything Duri does, in detail. For a quick look, see the [README](../README.md) or [yusa.app/duri](https://yusa.app/duri/), where you can try the island in your browser.

[Apps](#apps) · [Lyrics and Idle Mode](#lyrics-and-idle-mode) · [How it behaves](#how-it-behaves) · [Taskbar clock](#taskbar-clock-optional) · [Updates](#updates) · [Performance](#performance) · [Settings](#settings)

## Apps

Duri's features are called **apps**. Each one can be switched off in Settings › Apps.

<table>
  <tr>
    <td width="50%"><img src="media/music.png" alt="Music app" /></td>
    <td width="50%"><img src="media/sessions.png" alt="Sessions app" /></td>
  </tr>
  <tr>
    <td><b>🎵 Music.</b> What's playing in Spotify, your browser or any media app, tinted with the cover's color. Play, pause, skip, seek, set the volume and switch players, and sing along: <a href="#lyrics-and-idle-mode">lyrics and a fullscreen Idle Mode</a>.</td>
    <td><b>🤖 Sessions.</b> Follows your Claude Code and Codex sessions: working, needs you, done. When Claude asks for permission, the island opens and tells you which project, and can answer it for you: Allow or Deny right from the island (opt-in, Settings › Apps).</td>
  </tr>
  <tr>
    <td><img src="media/clipboard.png" alt="Clipboard app" /></td>
    <td><img src="media/notes.png" alt="Notes app" /></td>
  </tr>
  <tr>
    <td><b>📋 Clipboard.</b> History of text, images and files. Search, pin, and click an item to paste it where you were typing. Skips what password managers mark as private.</td>
    <td><b>📝 Notes.</b> Quick plain-text notes, saved as you type. Search and pin them.</td>
  </tr>
  <tr>
    <td><img src="media/timer.png" alt="Timer app" /></td>
    <td><img src="media/stopwatch.png" alt="Stopwatch app" /></td>
  </tr>
  <tr>
    <td><b>⏳ Timer.</b> Several countdowns at once. When one ends, the island bounces open with a sound and a notification.</td>
    <td><b>⏱️ Stopwatch.</b> Laps with the fastest and slowest marked. Keeps running across restarts.</td>
  </tr>
</table>

**⬇️ Video.** Download videos, or just their sound, from YouTube, Instagram, X, TikTok, Vimeo, SoundCloud and [many more sites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md). Drag a link from the browser and drop it on the pill (the island turns into a drop target), or open Video and press **Paste**. The island shows the thumbnail, the title and what's on offer as tiles: a resolution for the **video** (up to 4K, MP4) or **MP3** / **M4A** for the sound, with the size before you start. Copy a video while you're in a YouTube playlist and Duri opens the whole playlist, with that video marked: tick the ones you want, or press **Only This Video**. Downloads go to your Downloads folder one after another, with the progress in the pill, and come straight from the site to your PC. Duri does this with [yt-dlp](https://github.com/yt-dlp/yt-dlp) and QuickJS (26 MB, plus the Converter's FFmpeg if it isn't there yet), which it downloads the first time, after asking, and it keeps yt-dlp up to date by itself. Private posts and videos that need you to sign in can't be downloaded. Please download only what you have the right to keep.

<p>
  <img src="media/video.png" width="420" alt="Video: a YouTube video with its thumbnail, the resolutions and audio formats as tiles, and the size" />
</p>
<p>
  <img src="media/video-drop.png" height="72" alt="The island as a drop target while a link is dragged from the browser" />
  <img src="media/video-done.png" height="72" alt="A finished download with Show in Folder" />
</p>

**🔄 Converter.** Drag files from Explorer onto the pill and the island turns into a drop target. Pick a format, a quality (High, Balanced, Small) and, under Advanced, the resolution, frame rate, bitrate or a trim, and the new file appears next to the original (nothing is overwritten). Videos (MP4, MKV, WebM, MOV, GIF, or just the sound), songs (MP3, M4A, WAV, FLAC, OGG, Opus, AIFF) and pictures (PNG, JPG, WebP, AVIF, GIF, BMP, TIFF, ICO). PDFs become PNG or JPG pictures, a page each, and pictures dropped together become one PDF; PDFs need no download, Windows reads them. It runs [FFmpeg](https://ffmpeg.org), which Duri downloads once (67 MB, LGPL build) the first time you convert something, after asking; if you'd rather not, the converter stays off. High quality copies the video and sound as they are when the new container can hold them, so it's lossless and instant. Several files at once are converted one after another, and the pill shows the progress.

<p>
  <img src="media/convert.png" width="420" alt="The Converter: a video and the formats it can become" />
</p>
<p>
  <img src="media/convert-drop.png" height="72" alt="The island as a drop target while a file is dragged over it" />
  <img src="media/convert-done.png" height="72" alt="A finished conversion with Show in Folder" />
</p>

**🔔 Notifications.** Windows notifications show up in the pill as they arrive, and the island keeps the recent ones (in memory only). Dismissing one there removes it from Action Center too. Copying something shows a short "Copied" confirmation.

**🔊 Volume.** The pill shows the level when the volume changes, and can replace the Windows volume popup. It shows even over fullscreen apps and while the island is hidden.

**⌨️ Lock keys.** Caps Lock, Insert and Scroll Lock show whether they're on or off when you press them, next to the volume indicator.

**🎧 Bluetooth.** The battery level of every connected Bluetooth device, as rings in the dock app, a notice when one runs low (20%), and a short notice when one connects or disconnects.

**🔋 Battery.** A short notice when you plug the charger in or out, and a warning when the laptop battery runs low (20%, and again at 10%, which keeps the island open).

**☀️ Brightness.** The pill shows the screen brightness when it changes, with a slider on hover. Built-in laptop screens only.

**🎥 Camera and microphone.** A green camera or orange microphone badge beside the island while an app uses them, and a short notice naming the app that started. Each one can be turned off in Settings.

<p>
  <img src="media/sessions-alert.png" height="72" alt="A Claude Code permission alert" />
  <img src="media/timer-done.png" height="72" alt="A finished timer" />
  <img src="media/volume.png" height="56" alt="The volume indicator" />
</p>

## Lyrics and Idle Mode

Music follows the lyrics of the song that's playing, in any player. They come from [LRCLIB](https://lrclib.net), an open lyrics library: word by word when LRCLIB has the timing for each word, line by line otherwise.

<p align="center">
  <img src="media/pill-lyrics.png" width="640" alt="The pill showing the line being sung and the time, with a working Claude Code session in the bubble beside it" />
</p>

<table>
  <tr>
    <td width="50%"><img src="media/music-lyrics.png" alt="The expanded Music app with three lines of lyrics between the song and the controls" /></td>
    <td>
      <ul>
        <li><b>In the Music app</b>, three lines sit between the song and the controls: the one before, the one being sung, and the next.</li>
        <li><b>In the pill</b> (Settings › Apps › Music), the line being sung, on one line, with the time beside it if you like. The pill widens for it, and music keeps the pill while a Claude Code session works, which moves to the bubble.</li>
        <li><b>Idle Mode</b>: the ⤢ button opens the song full screen, for when the music plays and you step away.</li>
      </ul>
    </td>
  </tr>
</table>

<img src="media/idle-network.png" alt="Idle Mode, Network: the words of a line landing one by one at random spots, joined by lines" />

<table>
  <tr>
    <td width="50%"><img src="media/idle-lyrics.png" alt="Idle Mode, Lyrics: the cover beside scrolling lyrics, the current line bright" /></td>
    <td width="50%"><img src="media/idle-circle.png" alt="Idle Mode: a circle breathing with the music where nothing is sung" /></td>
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

## Files and the USB cable (Duri Mobile)

Duri and Duri Mobile 2.2 send files both ways. They go straight between the phone and the PC, encrypted, at any size, and carry on where they stopped if the connection drops.

- **Phone to PC:** share a file to Duri from any app, or add the **Send File** widget to the Deck. It lands in Downloads › Duri. Nothing is overwritten, and nothing opens by itself.
- **PC to phone:** drag files onto the island while the phone is connected and drop them on its name. On the phone, save them to Photos or Files, or share them.

The phone can also use a USB cable instead of Wi-Fi, for everything Duri Mobile does. Pair it once with the code, then look in **Settings › Duri Mobile › USB Cable**:

- **iPhone and iPad** need Apple Devices (or iTunes) on the PC.
- **Android** needs USB debugging. Duri shows the steps, and asks before it downloads Google's `adb` (8 MB).

Duri moves to the cable when you plug it in and back to Wi-Fi when you unplug it.

## Taskbar clock (optional)

Duri can also replace the text of the Windows clock in the taskbar corner with up to three lines of your own, aligned left, center or right. Turn it on in Settings › Taskbar Clock, which lists every value below with a live example; click one to add it to a line.

<table>
  <tr>
    <td width="50%"><img src="media/taskbar-clock-windows.png" alt="The Windows clock as it comes" /><br />The Windows clock, as it comes</td>
    <td width="50%"><img src="media/taskbar-clock-system.png" alt="Time with seconds over CPU, RAM and GPU usage" /><br /><code>{time:HH:mm:ss}</code><br /><code>CPU {cpu}%  RAM {ram}%  GPU {gpu}%</code></td>
  </tr>
  <tr>
    <td><img src="media/taskbar-clock-weather.png" alt="The weather in Istanbul, centered" /><br /><code>{icon} {temp}  {weather}</code><br /><code>{city}  H {high}  L {low}</code>, centered</td>
    <td><img src="media/taskbar-clock-three-lines.png" alt="Three lines: time and date, network speed, disk speed" /><br /><code>{time}  {date:dd.MM.yyyy}</code><br /><code>Down {down}  Up {up}</code><br /><code>Read {disk_read}  Write {disk_write}</code>, left</td>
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
  <img src="media/settings-taskbar-clock.png" width="49%" alt="Settings › Taskbar Clock: three lines, alignment and a live preview" />
  <img src="media/settings-taskbar-clock-tokens.png" width="49%" alt="The list of values, each with what it shows right now" />
</p>

**Read this before turning it on.** Windows has no supported way to change that clock, so this is the one feature where Duri runs code inside another program:

- Duri loads a small helper (`duri_clock.dll`, source in [`src-clock`](../src-clock)) into Windows Explorer (`explorer.exe`). It is off until you turn it on, and Settings asks every time.
- It hooks no functions and patches nothing. It finds the clock's text in the taskbar's own UI tree, hides it, and puts its own text beside it. If a Windows update changes the taskbar so the clock can't be found, the normal clock simply stays.
- A bug in the helper could still crash Explorer. Windows restarts it by itself; if that happens twice right after Duri loaded the helper, Duri turns the feature off.
- Some antivirus tools flag any program that loads code into Explorer. Duri's installer is not code-signed, which makes that more likely.
- Turning it off, or quitting Duri, brings the Windows clock back within a couple of seconds. The helper itself stays loaded, doing nothing, until Explorer restarts (sign out, or restart Explorer from Task Manager).
- Windows 11 only, on the 64-bit taskbar Windows ships with. Taskbar replacements are not supported.

## Updates

Duri updates itself: shortly after it starts and twice a day it checks GitHub for a new version, and when there is one the island opens and asks, like a Claude Code permission prompt: **Download** installs it and restarts Duri, **Not Now** leaves it for later (it won't ask about that version again, and **Settings › About** still has it). Nothing installs without you.

## Performance

Duri is meant to sit there all day, so it stays out of the way. Measured on an Intel Core i5-11400H (12 threads) with Windows 11, 60 seconds per state, island resting:

| While… | CPU (one core) | CPU (whole PC) | Memory |
| --- | --- | --- | --- |
| nothing is playing | 0.4% | 0.03% | 134 MB |
| music is playing | 1.9% | 0.16% | 135 MB |
| a Claude Code session is working | 1.5% | 0.13% | 141 MB |

CPU is the time used by Duri and its WebView2 processes; memory is the private working set, as Task Manager shows it. Most of the memory is WebView2 itself. Up to 0.1.1 the animated pill kept the island repainting at the display's refresh rate and used up to 20% of a core while music played; it now changes a few times a second. Measure it yourself with `powershell -ExecutionPolicy Bypass -File scripts\bench.ps1`.

## Settings

<img src="media/settings.png" width="560" alt="Duri settings" />

Style (floating, or attached to the top edge like a notch), pill size, transparency, auto-hide, what the idle pill shows, 12/24-hour clock, hide in fullscreen, keyboard shortcuts, open at login, automatic update checks, and English or Turkish. Apps can be turned off one by one (with options such as replacing the Windows volume popup, lyrics in the pill, or a clock in Idle Mode), and the taskbar clock has a tab of its own.
