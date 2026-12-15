# Duri Mobile in the stores

What goes into App Store Connect and Play Console, kept here so both listings and the next release
start from the same text. Limits checked on 15 December 2026.

## App Store Connect: what's left

Checked on 15 December 2026, when almost everything was empty. Don't press **Add for Review** before
all of it is done. The texts are further down this page.

**Build** (TestFlight)
- [ ] Build and submit again: build 2 was refused over its encryption key (ITMS-90592), now removed from `app.json`
- [ ] Answer the encryption questions (see [Encryption](#encryption-apple)); say no to France
- [ ] Try it from TestFlight on the iPhone and the iPad

**iOS App › 1.0 Prepare for Submission**
- [ ] Version: `2.0.0` (it says 1.0)
- [ ] Screenshots: iPhone and 13-inch iPad ([Pictures](#pictures))
- [ ] Description and keywords, English; then add Turkish from the language menu
- [ ] Support URL: `https://github.com/yushadev0/duri/issues`; marketing URL: `https://github.com/yushadev0/duri`
- [ ] Copyright: `2026` and the developer's name
- [ ] Build: pick the new one
- [ ] App Review Information: turn off **Sign-in required**, fill in the contact, paste the [notes](#notes-for-the-reviewer) with the video's link
- [ ] Release: **Manually release this version**

**App Information**
- [ ] Subtitle: `Desk Clock & PC Deck` (Turkish: `Masa Saati ve PC Deck`). The name is `Duri`, already ours
- [ ] Category: Utilities
- [ ] Content Rights: the app shows third-party content (covers, lyrics); read the statement and decide
- [ ] Age Ratings: no to everything

**App Privacy**
- [ ] Privacy policy URL (English and Turkish)
- [ ] Get Started: Coarse Location and Search History ([Privacy forms](#privacy-forms)), then Publish

**Pricing and Availability**
- [ ] Price: free
- [ ] Countries: all but France (encryption declaration) and China mainland (security assessment and AI content declaration)

**App Compliance**
- [ ] Digital Services Act: trader or not. A free hobby app without ads leans to "not a trader"; the decision is the developer's

## Listing

| Field | Limit | English | Türkçe |
| --- | --- | --- | --- |
| Name (Apple) | 30 | Duri | Duri |
| Subtitle (Apple) | 30 | Desk Clock & PC Deck | Masa Saati ve PC Deck |
| Name (Play) | 30 | Duri: Desk Clock & PC Deck | Duri: Masa Saati ve PC Deck |
| Short description (Play) | 80 | A desk clock and a deck of buttons for your PC. Needs Duri on Windows. | Masa saati ve bilgisayarın için düğmeler. Windows'ta Duri gerekir. |
| Keywords (Apple, bytes) | 100 | stream,macro,remote,volume,mixer,music,lyrics,widget,shortcut,control,standby,monitor | makro,kumanda,ses,müzik,söz,bileşen,kısayol,kontrol,uzaktan,bilgisayar,masaüstü |

Category: Utilities (Apple), Tools (Play). Price: free, no in-app purchases, no ads.
Privacy policy: `https://github.com/yushadev0/duri/blob/main/docs/PRIVACY.md` (Turkish:
`PRIVACY.tr.md`). Support: `https://github.com/yushadev0/duri/issues`. Website:
`https://github.com/yushadev0/duri`.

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

MUSIC
• See what's playing on the PC, with its cover and lyrics. Play, skip, seek.

IDLE
• A full-screen clock with the date, weather and music for a device on its stand.
• Night Mode turns the screen red, and the picture moves a little to protect OLED screens.

FOR CLAUDE CODE USERS
• If you turn it on, permission prompts from Claude Code on your PC appear on the phone while the app is open. Read the whole command, then allow or deny.

PRIVATE
• Pair once by scanning a code. The connection stays on your network and is end-to-end encrypted.
• No account, no ads, no tracking.

Your phone and PC must be on the same network. Weather by Open-Meteo. Claude is a trademark of Anthropic; Duri is an independent project.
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

MÜZİK
• Bilgisayarda çalanı kapağı ve sözleriyle gör. Oynat, geç, ileri sar.

BEKLEME
• Standında duran cihaz için tarih, hava durumu ve müzikle tam ekran saat.
• Gece Modu ekranı kırmızıya çevirir. OLED ekranları korumak için görüntü azar azar kayar.

CLAUDE CODE KULLANANLAR İÇİN
• Açarsan, bilgisayarındaki Claude Code'un izin istekleri uygulama açıkken telefonda da görünür. Komutun tamamını oku, sonra izin ver ya da reddet.

SANA ÖZEL
• Bir kez kod okutarak eşleştir. Bağlantı kendi ağında kalır ve uçtan uca şifrelidir.
• Hesap yok, reklam yok, izleme yok.

Telefonun ve bilgisayarın aynı ağda olmalı. Hava durumu: Open-Meteo. Claude, Anthropic'in markasıdır; Duri bağımsız bir projedir.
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

Show the Deck, Idle's clock, Music, a button being made. Use a song, cover and lyrics we may show
(our own or freely licensed), no private names on the buttons, and no Android device or status bar in
Apple's pictures.

## Privacy forms

The developer gets nothing, but both forms also ask about other companies. Open-Meteo keeps request
logs for 90 days, so its data is not "ephemeral"; ML Kit (Android's code scanner) reports usage to
Google. What goes between the phone and the PC is end-to-end encrypted and isn't declared.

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

The link to the PC uses its own standard encryption (X25519, HKDF, XChaCha20-Poly1305) and not only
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

The app connects only to the user's own PC on the local network. It does not mirror the PC's screen. Buttons are created on the PC; the phone sends only a button's identifier. The connection is end-to-end encrypted with standard algorithms.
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

The first Android build asks to make an upload key: let EAS make and keep it. The first .aab is
uploaded by hand in Play Console › Testing › Closed testing. A new personal account needs 12 testers opted
in for 14 days in a row there before it can ask for production.
