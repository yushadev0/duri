/**
 * What Duri needs in the generated android/ folder (it is not in git):
 *
 * - A tab bar of 64 dp, the height of Material 3's current navigation bar,
 *   instead of the 80 dp react-native-screens gets from Material's older one.
 * - Builds on Windows: pnpm's paths pass 260 characters, which the ninja in
 *   CMake 3.22.1 (the Android plugin's default) can't open. The build is
 *   pointed at the newest CMake 4 installed with Android Studio's SDK
 *   Manager, and packages that still name a CMake older than 3.5 are allowed.
 *
 * After changing this file: `pnpm expo prebuild --platform android`.
 */
const { withDangerousMod, withProjectBuildGradle } = require("expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

const DIMENS = `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by plugins/with-android.js. Icon pill 32 + gap 4 + label 16 + 6 above and below = 64. -->
<resources>
  <dimen name="m3_bottom_nav_min_height">64dp</dimen>
  <dimen name="m3_bottom_nav_item_padding_top">6dp</dimen>
  <dimen name="m3_bottom_nav_item_padding_bottom">6dp</dimen>
</resources>
`;

const MARK = "// Duri: CMake 4 on Windows (plugins/with-android.js)";
const GRADLE = `
${MARK}
if (System.getProperty("os.name").startsWith("Windows")) {
  subprojects {
    plugins.withId("com.android.library") {
      android.defaultConfig.externalNativeBuild.cmake.arguments("-DCMAKE_POLICY_VERSION_MINIMUM=3.5")
    }
  }
}
`;

/** The SDK's newest CMake from version 4, or null. */
function newestCmake(sdk) {
  const root = path.join(sdk, "cmake");
  if (!fs.existsSync(root)) return null;
  const versions = fs
    .readdirSync(root)
    .filter((v) => /^\d+\./.test(v) && Number.parseInt(v, 10) >= 4)
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  return versions.length ? path.join(root, versions[versions.length - 1]) : null;
}

/** A Windows path as a .properties value. */
const escaped = (p) => p.replace(/\\/g, "\\\\").replace(/:/g, "\\:");

function writeFiles(android) {
  const values = path.join(android, "app/src/main/res/values");
  fs.mkdirSync(values, { recursive: true });
  fs.writeFileSync(path.join(values, "duri_dimens.xml"), DIMENS);

  if (process.platform !== "win32") return;
  const sdk = process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA || "", "Android", "Sdk");
  const cmake = newestCmake(sdk);
  if (!cmake) {
    console.warn("with-android: no CMake 4 in the Android SDK; install it in Android Studio › SDK Manager › SDK Tools, or the build will fail.");
    return;
  }
  fs.writeFileSync(path.join(android, "local.properties"), `# Written by plugins/with-android.js\nsdk.dir=${escaped(sdk)}\ncmake.dir=${escaped(cmake)}\n`);
}

module.exports = function withAndroid(config) {
  config = withProjectBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes(MARK)) c.modResults.contents += GRADLE;
    return c;
  });
  return withDangerousMod(config, [
    "android",
    (c) => {
      writeFiles(c.modRequest.platformProjectRoot);
      return c;
    },
  ]);
};
