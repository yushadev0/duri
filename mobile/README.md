# Duri Mobile

The companion app for Duri: a desk clock and a deck of buttons for your PC. Expo (React Native),
iOS and Android, phones and tablets. The plan is in [`docs/MOBILE.md`](../docs/MOBILE.md).

## Run it

From the repository root, once: `pnpm install`.

The app uses native modules (camera, Keychain, native tabs), so it runs in a **development
build** rather than Expo Go.

**iPhone / iPad** (no Mac needed, the build runs on Expo's servers):

```
cd mobile
pnpm dlx eas-cli@latest login
pnpm dlx eas-cli@latest device:create          # register the device once, from its browser
pnpm dlx eas-cli@latest build --profile development --platform ios
```

Install the build from the link EAS gives, then on the PC:

```
pnpm start                                     # in mobile/, scan the dev-server QR with the camera
```

**Android** builds on the PC, with the phone connected and USB debugging on (on Xiaomi, also Install
via USB):

```
pnpm android
```

It needs Android Studio with `ANDROID_HOME` set to its SDK and `JAVA_HOME` to its `jbr` folder, and
from SDK Manager › SDK Tools, CMake 4 (on Windows the default CMake can't open pnpm's long paths; see
`plugins/with-android.js`). After changing that plugin or `app.json`, first run
`pnpm expo prebuild --platform android`.

## Pair it with the PC

1. On the PC, Duri › Settings › Duri Mobile: turn it on, allow Duri on private networks when Windows
   asks, and choose **Pair a Device**.
2. In the app: **Pair with a PC**, and scan the code.

The phone and the PC must be on the same network.

## Checks

```
pnpm typecheck                     # in mobile/
pnpm dlx expo-doctor@latest
pnpm test                          # at the root: the protocol's tests
```
