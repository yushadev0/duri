/**
 * Android builds on Windows: pnpm's paths pass 260 characters, which the
 * ninja in CMake 3.22.1 (the Android plugin's default) can't open. The
 * generated android/ folder (it is not in git) is pointed at the newest
 * CMake 4 installed with Android Studio's SDK Manager, and packages that
 * still name a CMake older than 3.5 are allowed.
 *
 * After changing this file: `pnpm expo prebuild --platform android`.
 */
const { withAppBuildGradle, withDangerousMod, withProjectBuildGradle } = require("expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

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

// Local store builds: signed with the Play upload key (the one EAS keeps) when DURI_UPLOAD_STORE is set.
// Play wants a versionCode above the last upload, so it must be given too. EAS builds don't set these.
const SIGN_MARK = "// Duri: Play upload key (plugins/with-android.js)";
const SIGN_GRADLE = `
${SIGN_MARK}
def duriStore = System.getenv("DURI_UPLOAD_STORE")
if (duriStore) {
  def code = System.getenv("DURI_VERSION_CODE")
  if (!code) throw new GradleException("Set DURI_VERSION_CODE above the last build sent to Play")
  android.defaultConfig.versionCode code.toInteger()
  android.signingConfigs.create("upload") {
    storeFile file(duriStore)
    storePassword System.getenv("DURI_UPLOAD_STORE_PASSWORD")
    keyAlias System.getenv("DURI_UPLOAD_KEY_ALIAS")
    keyPassword System.getenv("DURI_UPLOAD_KEY_PASSWORD")
  }
  android.buildTypes.release.signingConfig android.signingConfigs.upload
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

function writeLocalProperties(android) {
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
  config = withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes(SIGN_MARK)) c.modResults.contents += SIGN_GRADLE;
    return c;
  });
  return withDangerousMod(config, [
    "android",
    (c) => {
      writeLocalProperties(c.modRequest.platformProjectRoot);
      return c;
    },
  ]);
};
