# Duri Mobile in the stores

What goes into App Store Connect and Play Console, kept here so both listings and the next release
start from the same text. Limits checked on 15 December 2026.

## App Store Connect: released

2.0.0 (build 5) was sent to App Review on 16 December 2026 and released on the 17th, after
the desktop 2.0.0 it needs: https://apps.apple.com/app/id6847783982. **2.0.1** was sent to
App Review on the 17th too and withdrawn on the 18th; its changes went out with
**2.1.0** (build 7), released on 18 December 2026. What was chosen for 2.0.0:

- **Release:** by hand.
- **Encryption:** standard algorithms, not in France (see [Encryption](#encryption-apple)).
- **Age rating:** 13+. Infrequent profanity, alcohol or drug references and suggestive themes, because of song lyrics; no to the rest.
- **App Privacy:** Coarse Location and Search History ([Privacy forms](#privacy-forms)).
- **Content Rights:** yes. **Digital Services Act:** not a trader.
- **Availability:** free, every country but France and China mainland; not on Apple silicon Macs or Vision Pro (never tried there).
- **Screenshots:** `docs/store/app-store/iphone/final` and `docs/store/app-store/ipad/final`, six in each language (not in git; 2.0.0's are in `docs/store/app-store/archive/2.0.0`; the README has smaller copies in `docs/media/mobile`).
- **Notes and video:** the [notes](#notes-for-the-reviewer) as edited in App Store Connect, with the demo video (YouTube, unlisted) at the top.

## Listing

| Field | Limit | English | Türkçe |
| --- | --- | --- | --- |
| Name (Apple) | 30 | Duri | Duri |
| Subtitle (Apple) | 30 | Desk Clock & PC Deck | Masa Saati ve PC Deck |
| Name (Play) | 30 | Duri: Desk Clock & PC Deck | Duri: Masa Saati ve PC Deck |
| Short description (Play) | 80 | A desk clock and a deck of buttons for your PC. Needs Duri on Windows. | Masa saati ve bilgisayarın için düğmeler. Windows'ta Duri gerekir. |
| Keywords (Apple, bytes) | 100 | stream,macro,remote,volume,mixer,music,lyrics,widget,shortcut,control,standby,monitor | makro,kumanda,ses,müzik,söz,bileşen,kısayol,kontrol,uzaktan,bilgisayar,masaüstü |

Category: Utilities (Apple), Tools (Play). Price: free, no in-app purchases, no ads.
Privacy policy: `https://yusa.app/duri/privacy/?lang=en` (Turkish: `?lang=tr`). Support:
`https://yusa.app/duri/support/?lang=en`. Website: `https://yusa.app/duri/?lang=en` (Turkish: `?lang=tr` on both).

### Description, English

```
Stand your phone or tablet next to your PC. Duri turns it into a desk clock and a deck of buttons.

Duri Mobile works with Duri, a free and open-source app for Windows. Install it on your PC first: github.com/yushadev0/duri. Without a PC you still have the clock, date and weather.

THE DECK
• Arrange widgets and buttons on a grid, in three sizes, with separate layouts for portrait and landscape.
• Clock, world clocks, date, weather, music, volume, and how busy the PC is: processor, graphics, memory, network and disks.
• Set the volume of each app, and switch the PC's sound output.

BUTTONS FOR YOUR PC
• Open an app, a website, a file or a folder.
• Press a keyboard shortcut, type a text, click, control media.
• Put several in a row as a macro, with waits between them.
• You make buttons on the PC. What they do stays there; the phone only knows their names and looks.

MUSIC AND LYRICS
• See what's playing on the PC, with its cover. Play, skip, seek.
• Follow the lyrics line by line, in a widget or on the full screen. Tap a line to play the song from there. Lyrics are shown when they are found for a song.

THEMES
• Plain colors, pastels and moving backgrounds, or your own photo. Idle can have a different one.

IDLE
• A full-screen clock with the date, weather and music for a device on its stand.
• Night Mode turns the screen red, and the picture moves a little to protect OLED screens.

FOR CLAUDE CODE USERS
• If you turn it on, permission prompts from Claude Code on your PC appear on the phone while the app is open. Read the whole command, then allow or deny.

FILES AND USB
• Send photos and files to your PC from any app's Share menu or from the Deck, and get files from it.
• No Wi-Fi? Use a USB cable. On the PC, iPhone and iPad need Apple Devices or iTunes.

PRIVATE
• Pair once by scanning a code. The connection stays between your phone and your PC and is end-to-end encrypted.
• No account, no ads, no tracking.

Your phone and PC must be on the same network or joined by a USB cable. Weather by Open-Meteo. Claude is a trademark of Anthropic; Duri is an independent project.
```

### Description, Türkçe

```
Telefonunu ya da tabletini bilgisayarının yanına koy. Duri onu bir masa saatine ve düğmelerle dolu bir panele çevirir.

Duri Mobile, Windows için ücretsiz ve açık kaynaklı Duri ile çalışır. Önce onu bilgisayarına kur: github.com/yushadev0/duri. Bilgisayar olmadan da saat, tarih ve hava durumu çalışır.

DECK
• Bileşenleri ve düğmeleri bir ızgaraya üç boyutta diz; dikey ve yatay için ayrı düzen yap.
• Saat, dünya saatleri, tarih, hava durumu, müzik, ses ve bilgisayarın ne kadar meşgul olduğu: işlemci, ekran kartı, bellek, ağ ve diskler.
• Her uygulamanın sesini ayrı ayarla, bilgisayarın ses çıkışını değiştir.

BİLGİSAYARIN İÇİN DÜĞMELER
• Uygulama, site, dosya ya da klasör aç.
• Klavye kısayoluna bas, metin yazdır, tıkla, medyayı kontrol et.
• Birkaçını aralarında beklemelerle arka arkaya dizip makro yap.
• Düğmeleri bilgisayarda yaparsın. Ne yaptıkları orada kalır; telefon yalnızca adlarını ve görünüşlerini bilir.

MÜZİK VE ŞARKI SÖZLERİ
• Bilgisayarda çalanı kapağıyla gör. Oynat, geç, ileri sar.
• Sözleri satır satır takip et, ister widget'ta ister tam ekranda. Bir satıra dokun, şarkı oradan çalsın. Sözler, o şarkı için bulunabildiğinde görünür.

TEMALAR
• Sade renkler, pasteller, hareketli arka planlar ya da kendi fotoğrafın. Bekleme'nin teması ayrı olabilir.

BEKLEME
• Standında duran cihaz için tarih, hava durumu ve müzikle tam ekran saat.
• Gece Modu ekranı kırmızıya çevirir. OLED ekranları korumak için görüntü azar azar kayar.

CLAUDE CODE KULLANANLAR İÇİN
• Açarsan, bilgisayarındaki Claude Code'un izin istekleri uygulama açıkken telefonda da görünür. Komutun tamamını oku, sonra izin ver ya da reddet.

DOSYALAR VE USB
• Herhangi bir uygulamanın Paylaş menüsünden ya da Deck'ten bilgisayarına fotoğraf ve dosya gönder, ondan dosya al.
• Wi-Fi yok mu? USB kablosu kullan. iPhone ve iPad için bilgisayarda Apple Devices ya da iTunes gerekir.

SANA ÖZEL
• Bir kez kod okutarak eşleştir. Bağlantı telefonunla bilgisayarın arasında kalır ve uçtan uca şifrelidir.
• Hesap yok, reklam yok, izleme yok.

Telefonun ve bilgisayarın aynı ağda ya da USB kablosuyla bağlı olmalı. Hava durumu: Open-Meteo. Claude, Anthropic'in markasıdır; Duri bağımsız bir projedir.
```

### What's New in 2.2

Release the desktop 2.2 first: files and the cable need it.

```
• Send photos and files to your PC: share them to Duri from any app, or add the new Send File widget.
• Get files from your PC. Save them to Photos or Files, or share them.
• Connect with a USB cable when there's no Wi-Fi. Duri on your PC shows how.
• Pin a music player, so a video in the browser doesn't take its place.
• Needs Duri 2.2 on the PC.
```

```
• Fotoğraf ve dosyalarını bilgisayarına gönder: herhangi bir uygulamadan Duri'ye paylaş ya da yeni Dosya Gönder widget'ını ekle.
• Bilgisayarından dosya al. Fotoğraflar'a ya da Dosyalar'a kaydet veya paylaş.
• Wi-Fi yokken USB kablosuyla bağlan. Nasıl yapılacağını bilgisayarındaki Duri gösterir.
• Bir müzik oynatıcıyı sabitle, tarayıcıdaki video onun yerini almasın.
• Bilgisayarda Duri 2.2 gerekir.
```

### What's New in 2.1

With 2.0.1's changes, which were never released. Release the desktop 2.1 first: Sleep and Shut Down need it.

```
• Themes: plain colors, pastels, and Nebula, Aurora, Durian and more with moving backgrounds. Or use your own photo. Idle can have a different theme.
• Lyrics widget. Put Music right under it and the two become one. Choose the cover or your theme behind the lyrics.
• Put your PC to sleep or shut it down from the Deck (needs Duri 2.1 on the PC).
• Weather widget: choose 3 or 7 days.
• Idle's Cover look has a progress bar you can drag.
• The Deck fills the whole screen and keeps it on. You can let it turn off in Settings.
• The largest System, Disk and Clock widgets show more, and you can hide the clock's seconds.
• The small volume widget is now a slider: slide up or down.
• In Idle, tap a line of lyrics to play the song from there, and set the PC's volume.
• Night Mode can turn on and off at set times.
• The Music page dims when the same cover stays on screen for long, to protect OLED screens.
• A short tour for new users, and a new icon background.
• Fixed cut-off names, and buttons that covered text while editing.
```

```
• Temalar: sade renkler, pasteller; Nebula, Aurora, Durian ve daha fazlası hareketli arka planlarıyla. İstersen kendi fotoğrafını koy. Bekleme'nin teması ayrı olabilir.
• Şarkı Sözleri widget'ı. Hemen altına Müzik koy, ikisi birleşsin. Sözlerin arkasında kapağı ya da temanı seç.
• Bilgisayarını Panel'den uyut ya da kapat (bilgisayarda Duri 2.1 gerekir).
• Hava Durumu widget'ında 3 ya da 7 gün seç.
• Bekleme'nin Kapak görünümünde sürükleyebileceğin bir ilerleme çubuğu var.
• Panel artık tam ekran ve açıkken ekran kapanmaz. Kapanmasını istersen Ayarlar'dan değiştir.
• En büyük Sistem, Disk ve Saat widget'ları daha çok şey gösterir; saatin saniyesini gizleyebilirsin.
• Küçük ses widget'ı artık bir kaydırıcı: yukarı ya da aşağı kaydır.
• Bekleme'de bir söze dokun, şarkı oradan çalsın; bilgisayarın sesini de oradan ayarla.
• Gece Modu seçtiğin saatlerde kendiliğinden açılıp kapanır.
• Aynı kapak uzun süre ekranda kalınca Müzik sayfası kararır, OLED ekranını korur.
• Yeni başlayanlar için kısa bir tanıtım ve yeni simge arka planı.
• Kesilen adlar ve düzenlerken yazıların üstüne gelen düğmeler düzeltildi.
```

## Pictures

| Where | Needed | Size |
| --- | --- | --- |
| App Store, iPhone | at least 1 | 1179 × 2556 or 1206 × 2622 (or turned) |
| App Store, iPad 13-inch | at least 1 | 2064 × 2752 or 2048 × 2732 (or turned) |
| Play, phone | 2 to 8 | 9:16 or 16:9, each side 320 to 3840 px |
| Play, tablet | optional | 9:16 or 16:9, 1080 to 7680 px |
| Play, icon | 1 | `store/play-icon.png`, 512 × 512 |
| Play, feature graphic | 1 | `store/play-feature.png`, 1024 × 500 |

The pictures of 2.1 show the Deck, lyrics, Idle's clock, the widgets, themes and arranging the Deck. The song in
them ("Night Road" / "Gece Yolu"), its cover and its lyrics were made for the pictures, as were the
apps' icons: never show a real song, cover, lyrics or logo. No private names on the buttons, and no
Android device or status bar in Apple's pictures.

## Privacy forms

The developer gets nothing, but both forms also ask about other companies. Open-Meteo keeps request
logs for 90 days, so its data is not "ephemeral"; ML Kit (Android's code scanner) reports usage to
Google. What goes between the phone and the PC is end-to-end encrypted and isn't declared; that
includes the photos and files people send since 2.2, so neither form changes for them.

**App Store › App Privacy.** Data is collected: yes.

| Data type | Purpose | Linked to the user | Tracking |
| --- | --- | --- | --- |
| Coarse Location | App Functionality | No | No |
| Search History (cities typed in the weather's search) | App Functionality | No | No |

**Play › Data safety.** Collects or shares data: yes. Encrypted in transit: yes. No accounts.

| Data type | Collected | Shared | Optional | Purpose |
| --- | --- | --- | --- | --- |
| Approximate location | Yes | Yes (Open-Meteo, its own data controller) | Yes | App functionality |
| In-app search history (city search) | Yes | Yes (Open-Meteo) | Yes | App functionality |
| Diagnostics (ML Kit) | Yes | No | No | Analytics |
| Device or other IDs (ML Kit, per installation) | Yes | No | No | Analytics |

The search rows are a cautious reading: Open-Meteo's terms mention coordinates and IP addresses in
its logs, not searches.

**Other declarations (Play › App content).** No ads. Not for children; target age 18 and over is the
simplest (13–17 may be added). No restricted access, but see the review notes. Content rating: answer
the questionnaire for a utility, no to everything.

## Encryption (Apple)

The link to the PC uses its own standard encryption (X25519, HKDF, XChaCha20-Poly1305, and AES-256-GCM for files) and not only
the system's. `app.json` leaves `ITSAppUsesNonExemptEncryption` out on purpose: `false` would answer
for us, and `true` is refused without the code Apple gives for uploaded documents (ITMS-90592).

So EAS asks before each production build: "only uses standard/exempt encryption?" **No**, "are you
sure?" **Yes** (it then changes nothing). That second question mentions yearly reports to the US
government; whether they apply to a free app with public source is still to be looked into.

App Store Connect then asks about each build: the app uses **standard algorithms instead of, or in addition to, those in Apple's
operating system**. For that answer Apple asks for a French encryption declaration, and only if the
app is distributed in France. Until there is one, leave France out of the App Store's countries.

## Notes for the reviewer

Paste into App Review › Notes (Apple) and App access (Play), with the video's link:

```
Duri Mobile is a companion to Duri, our free, open-source app for Windows. No account is needed.

WITHOUT A PC: the clock, date and weather widgets and the full-screen Idle clock (moon button) work as they are.

WITH A PC (on the same Wi-Fi):
1. Install Duri on Windows: https://github.com/yushadev0/duri/releases
2. In Duri's Settings > Duri Mobile, turn it on, allow it in Windows Firewall, and choose "Pair a Device".
3. In the app, tap "Pair with a PC" and scan the code.

VIDEO of pairing and using the app with a PC: <link>

FILES: share a photo or file to Duri from another app, or add the "Send File" widget to the Deck; it lands in Downloads\\Duri on the PC. Drag a file onto Duri's island on the PC to send it to the phone.

The app connects only to the user's own PC, on the local network or over a USB cable. It does not mirror the PC's screen. Buttons are created on the PC; the phone sends only a button's identifier. The connection is end-to-end encrypted with standard algorithms.
```

The PC side has to be downloadable while the app is reviewed, so the Duri release (or its beta)
must be published first.

**The video**, one take of about a minute, filmed with a second phone so that both screens show: Duri's Settings › Duri
Mobile on the PC, Pair a Device, the phone scanning and connecting, a Deck button opening an app, the
volume, music with lyrics, Idle. Unlisted on YouTube is fine.

## Builds

Both are made on EAS from `mobile/`; EAS counts the build numbers up by itself.

```
pnpm dlx eas-cli@latest build --profile production --platform ios
pnpm dlx eas-cli@latest build --profile production --platform android     # an .aab for Play
pnpm dlx eas-cli@latest submit --platform ios                             # to TestFlight
```

EAS's cloud ran out of memory on the Android release build (in R8), so the .aab for Play is built
locally, signed with the same upload key, downloaded from expo.dev › Credentials and kept outside
the repository (`plugins/with-android.js` wires it in). PowerShell, in `mobile/`:

```
pnpm dlx eas-cli@latest build:version:get -p android      # the last versionCode; use one more
$env:DURI_VERSION_CODE = "<one more>"
$env:DURI_UPLOAD_STORE = "<path to the .jks>"
$env:DURI_UPLOAD_KEY_ALIAS = "..."; $env:DURI_UPLOAD_STORE_PASSWORD = "..."; $env:DURI_UPLOAD_KEY_PASSWORD = "..."
pnpm expo prebuild --platform android                     # only after app.json or plugin changes
cd android; .\gradlew.bat :app:bundleRelease; cd ..        # app\build\outputs\bundle\release\app-release.aab
pnpm dlx eas-cli@latest build:version:set -p android      # the same number, so EAS's count stays ahead
```

The first Android build asks to make an upload key: let EAS make and keep it. The first .aab is
uploaded by hand in Play Console › Testing › Closed testing. A new personal account needs 12 testers opted
in for 14 days in a row there before it can ask for production.
