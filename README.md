<div align="center">

<img src="src-tauri/icons/app-icon.svg" width="96" alt="" />

# Duri

**A dynamic island for Windows.**

Your music, Claude Code sessions, clipboard, notes and timers in a small pill at the top of the screen.
Point at it and it opens, click it and it grows.

### [Try it in your browser: yusa.app/duri](https://yusa.app/duri/)

[![Latest release](https://img.shields.io/github/v/release/yushadev0/duri?label=download&color=a4c639)](https://github.com/yushadev0/duri/releases/latest)
[![CI](https://github.com/yushadev0/duri/actions/workflows/ci.yml/badge.svg)](https://github.com/yushadev0/duri/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/yushadev0/duri)](LICENSE)
![Windows 10/11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078d4)

<img src="docs/media/demo.gif" width="800" alt="Duri on a Windows desktop: music, a Claude Code alert, clipboard, notes, timers and the volume indicator" />

</div>

## Install

<a href="https://apps.microsoft.com/detail/9NMWV7F7HJ7J"><img src="docs/media/microsoft-store-en-us.svg" height="48" alt="Download from the Microsoft Store" /></a>

Install Duri from the Microsoft Store, then open it from the Start menu. It sits at the top of your screen; right-click it or its tray icon for Settings. The Store keeps it up to date.

Or download **`Duri_x.y.z_x64-setup.exe`** from the [latest release](https://github.com/yushadev0/duri/releases/latest) and run it. Windows may warn about an unknown publisher, because this installer isn't code-signed: choose **More info › Run anyway**. When there's a new version, Duri tells you and installs it if you want.

The Store version doesn't have the taskbar clock yet; it comes with the next update.

## What it does

<table>
  <tr>
    <td width="50%"><img src="docs/media/music-lyrics.png" alt="The Music app with three lines of lyrics" /></td>
    <td width="50%"><img src="docs/media/sessions.png" alt="The Sessions app" /></td>
  </tr>
  <tr>
    <td><b>Music.</b> Spotify, your browser or any other player, with the lyrics.</td>
    <td><b>Sessions.</b> Tells you when Claude Code or Codex is done or needs you. Claude's permission prompts can be answered right there (opt-in).</td>
  </tr>
  <tr>
    <td><img src="docs/media/clipboard.png" alt="The Clipboard app" /></td>
    <td><img src="docs/media/video.png" alt="The Video app: a video, its resolutions and sound formats" /></td>
  </tr>
  <tr>
    <td><b>Clipboard.</b> The text, pictures and files you copied. Search, pin, click to paste.</td>
    <td><b>Video and Converter.</b> Drop a link on the pill to download the video, or a file to turn it into another format.</td>
  </tr>
</table>

There are also notes, timers, a stopwatch, notifications, volume and brightness, battery levels, a camera and microphone badge, and [your own text in the taskbar clock](docs/GUIDE.md#taskbar-clock-optional). Anything you don't use can be switched off.

While you listen, **Idle Mode** fills the screen with the song:

<img src="docs/media/idle-lyrics.png" alt="Idle Mode: the cover beside scrolling lyrics, the current line bright" />

The **[guide](docs/GUIDE.md)** covers everything in detail, including what each feature sends over the network and [how much CPU and memory Duri uses](docs/GUIDE.md#performance).

## Duri Mobile

Stand a phone or tablet next to your PC, and it becomes a desk clock and a deck of buttons for it: music and lyrics, volume, how busy the PC is, your own shortcuts and macros.

<p align="center">
  <img src="docs/media/mobile/iphone-1.png" width="32%" alt="Duri Mobile's Deck: clock, weather, volume, music, how busy the PC is, date and buttons" />
  <img src="docs/media/mobile/iphone-2.png" width="32%" alt="The Lyrics widget joined with Music: the song's lyrics line by line over its cover" />
  <img src="docs/media/mobile/iphone-5.png" width="32%" alt="One Deck in three themes: Nebula, Lavender and Durian" />
</p>

Scan a code in **Settings › Duri Mobile** once to pair it. The connection stays on your own network, or on a USB cable, and is encrypted, with no account and no server in between ([privacy policy](docs/PRIVACY.md)). Since 2.2 it sends photos and files both ways too. Free on iPhone and iPad; Android comes later, on Google Play.

<a href="https://apps.apple.com/app/id6847783982"><img src="docs/media/mobile/app-store-en-us.svg" height="48" alt="Download on the App Store" /></a>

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

Duri, Windows için bir dinamik ada. Ekranın tepesinde küçük bir hap olarak duruyor; çalan şarkıyı, seni bekleyen Claude'u, kopyaladıklarını, notlarını ve zamanlayıcını gösteriyor. Üzerine gelince açılıyor, tıklayınca büyüyor. Arayüzü Türkçe ve İngilizce.

**[yusa.app/duri](https://yusa.app/duri/?lang=tr)** adresinde kurmadan deneyebilirsin. Kurmak için Microsoft Store'dan indir ya da [son sürümden](https://github.com/yushadev0/duri/releases/latest) `Duri_x.y.z_x64-setup.exe` dosyasını indirip çalıştır. Bu dosyada Windows uyarırsa **Ek bilgi › Yine de çalıştır**'ı seç.

<a href="https://apps.microsoft.com/detail/9NMWV7F7HJ7J"><img src="docs/media/microsoft-store-tr-tr.svg" height="48" alt="Microsoft Store'dan indirin" /></a>

Duri Mobile da telefonunu ya da tabletini bilgisayarının yanında bir masa saatine ve düğmelerle dolu bir panele çeviriyor. iPhone ve iPad'de ücretsiz, Android'e de gelecek.

<a href="https://apps.apple.com/app/id6847783982"><img src="docs/media/mobile/app-store-tr-tr.svg" height="48" alt="App Store'dan İndirin" /></a>

## License

[MIT](LICENSE). The songs, lyrics, cover art, sessions, clips and notes in the pictures are made up for them. App Store and the App Store badge are trademarks of Apple Inc. Microsoft Store and its badge are trademarks of Microsoft.
