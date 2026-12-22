# Microsoft Store build

The Store build is the same `duri.exe`, packed as an MSIX that Microsoft signs. The GitHub installer stays unsigned.

```
scripts/store-package.ps1             # src-tauri\target\store\Duri_x.y.z_x64.msix, for Partner Center
scripts/store-package.ps1 -Register   # install it on this PC instead (needs Developer Mode)
```

The script needs the winapp CLI: `winget install Microsoft.WinAppCli`. Its identity defaults are Partner Center's (the app › Product identity). Before `-Register`, quit the GitHub Duri: only one Duri runs at a time. Remove the test install from Settings › Apps afterwards.

## What changes when Duri runs packaged

`src-tauri/src/package.rs` decides at run time (`Package::Current()`); the frontend asks through `app_packaged` (`src/lib/packaged.ts`).

- **Updates** come from the Store: no update checks, no update prompt, Settings › About says so.
- **Launch at Login** uses the manifest's `StartupTask` (`DuriStartup`). A Run key written inside a package is redirected and never seen by Windows.
- **ffmpeg, yt-dlp and QuickJS** ship in the package (`tools\ffmpeg`, `tools\video`), because Store policy 10.2.2 is against downloading code. yt-dlp is the latest release at packing time and doesn't update itself: ship a Store update every few weeks so it keeps up with the sites. The Remove and Check for Updates buttons are hidden.
- **The taskbar clock** writes its DLL to the package's real `LocalState` (`package::local_state`): other AppData writes are redirected inside a package, and explorer couldn't see the file. The first Store version, 2.2.0, came without it.
- **Duri Mobile**: the manifest opens TCP 47322 on private networks, so there is no firewall prompt.

## Notes for certification

Paste this in Partner Center › Submission options › Notes for certification, and the runFullTrust justification below it.

> Duri is an open-source (MIT) desktop app written in Rust (Tauri), github.com/yushadev0/duri. It draws a "dynamic island" at the top of the screen with music, timers, clipboard history, notes, a file converter and a video downloader.
> - The volume keys are only taken over when the person chooses to replace the Windows volume flyout in Settings (off by default).
> - New in this version: the taskbar clock, off by default (Settings › Taskbar Clock). When the person turns it on, Duri loads its own helper DLL, which is part of the app, into explorer.exe to show their text in place of the tray clock's. Windows has no API for this. Turning it off, or quitting Duri, brings the Windows clock back.
> - ffmpeg, yt-dlp and QuickJS are bundled in the package; Duri downloads no code.
> - The video downloader saves only links the person pastes; the person is responsible for having the right to download them.

runFullTrust: *Duri is a Win32 desktop app. It needs full trust for its always-on-top overlay window, global keyboard shortcuts, media session and audio APIs, the optional taskbar clock (a helper DLL in explorer.exe), and to run the bundled ffmpeg and yt-dlp.*

## Listing

Don't name YouTube, Instagram or X (names or logos) in the listing or screenshots: say "videos from many sites".
