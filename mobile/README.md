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

**Android**: `pnpm dlx eas-cli@latest build --profile development --platform android`, or with
Android Studio installed, `pnpm expo run:android`.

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
