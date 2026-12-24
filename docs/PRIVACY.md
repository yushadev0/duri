# Duri Mobile Privacy Policy

Last updated: 20 December 2026 · [Türkçe](PRIVACY.tr.md)

This is the privacy policy of **Duri Mobile** (listed as "Duri" in the App Store and on Google Play),
the companion app for [Duri](https://github.com/yushadev0/duri) on Windows. It is made by the
developer **yushadev0** and its source code is public.

**In short:** there is no account, no ads, no tracking, and no server of ours. Your phone talks to
your own PC, encrypted. The app sends the developer nothing. Two things do reach other companies: the weather
you turn on, and, on Android, usage data from the Google library that reads the pairing code.

## What stays between your phone and your PC

The app connects to Duri on your PC over your own network or a USB cable. Everything after the first greeting
is end-to-end encrypted between the two, and no other server is involved.

- **From the PC to the phone, to be shown:** what's playing (title, artist, cover, lyrics), volume
  levels, the names and icons of apps that make sound, sound outputs, how busy the PC is, the names of
  your Deck buttons, and permission prompts from Claude Code, Codex and Gemini CLI if you
  turned them on. Prompts can contain
  commands and file contents. They are kept in memory only.
- **From the phone to the PC:** the device's model name and a random id, so you can recognize and
  remove it on the PC, and what you tap.
- **Files, only those you send:** photos and files you pick or share to Duri go to your PC, into
  Downloads › Duri. Files you send from the PC come to the phone.

## What the app keeps on your phone

- The keys of the connection, your PC's name and its addresses, in the system's protected storage
  (Keychain on iOS, encrypted with the Keystore on Android).
- Your Deck's layout, the names of its buttons, the cities you picked, your settings, and a copy of
  the photo you chose as a background, if any. Your phone's own backup
  (iCloud or Google) may include these.
- Files your PC sent, until you remove them from the list in the app. Copies you save to Photos, Files
  or Downloads are yours to delete there.

## Camera

Used only to read the pairing code your PC shows. Pictures are not saved or sent.

On Android the code is read by Google's ML Kit, on the phone. ML Kit itself sends Google
diagnostic and usage data: device model and system version, the app's name and version, a
per-installation identifier, and performance figures. It doesn't send the picture. See
[what ML Kit collects](https://developers.google.com/ml-kit/android-data-disclosure) and
[Google's privacy policy](https://policies.google.com/privacy).

## Photos

Only those you choose, as a background or to send to your PC. You pick them in the phone's own photo picker,
so the app sees no other photo. A background stays on the phone; what you send goes only to your PC.
When you save a received photo, the app adds it to your library and can't look at the rest.

## Location and weather

The weather is optional. The app asks for your **approximate** location only when you turn on the
weather for where you are, and only while you use the app. You can pick a city instead, and then no
location is used.

- The location is rounded to about 10 km on the phone, then sent to
  [Open-Meteo](https://open-meteo.com) (OpenMeteo GmbH, Switzerland) to get the forecast. If you
  picked a city, the city's coordinates are sent.
- When you search for a city, the text you type is sent to Open-Meteo.
- To show the name of the place, the rounded location is given to the phone's own geocoder, which
  is run by Apple or Google.

Like any web service, Open-Meteo sees your IP address. It says it keeps log files, which can contain
IP addresses and coordinates, for 90 days, and doesn't link them to people. See
[its terms and privacy policy](https://open-meteo.com/en/terms).

## Lyrics

Lyrics are looked up by Duri on your PC, not by the phone. The PC sends the song's title, artist,
album and length to [LRCLIB](https://lrclib.net).

## If you write to us

The form on [Duri's support page](https://yusa.app/duri/support/) is optional and not part of the app.
Your email address, your message, and your name and files if you add them, are sent by email to the
developer's Gmail inbox, so Google processes them too. They are used only to answer you and to fix what you report. The
website's server passes them on without keeping a copy; like any web server, it logs IP addresses. Ask
in the same way and your messages are deleted.

## What we don't do

The developer doesn't collect, sell or share your data, and the app has no analytics or advertising
of the developer's own.

## Keeping and deleting

Unless you have written to us, the developer holds no data about you, so there is nothing for us to delete. On your side:

- **Forget This PC** in the app's settings deletes the PC and its addresses from the phone. **Remove** in
  Duri's Settings › Duri Mobile on the PC deletes the phone from there.
- Deleting the app removes its settings. On iOS, the system may keep the connection keys in the
  Keychain after that; use **Forget This PC** first, and remove the phone on the PC, to make the
  pairing useless.
- Location access can be turned off at any time in the phone's settings.

For data held by Open-Meteo or Google, contact them through the links above.

## Children

The app is not directed at children.

## Changes and contact

Changes to this policy are published on this page, with their history in the repository. Questions:
[write to us](https://yusa.app/duri/support/), or [open an issue](https://github.com/yushadev0/duri/issues).
Issues are public, so please leave personal details out of them.
