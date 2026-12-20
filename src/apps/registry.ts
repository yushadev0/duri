import { batteryApp } from "./battery";
import { bluetoothApp } from "./bluetooth";
import { brightnessApp } from "./brightness";
import { clipboardApp } from "./clipboard";
import { convertApp } from "./convert";
import { filesApp } from "./files";
import { keysApp } from "./keys";
import { musicApp } from "./music";
import { notesApp } from "./notes";
import { notificationsApp } from "./notifications";
import { privacyApp } from "./privacy";
import { sessionsApp } from "./sessions";
import { stopwatchApp } from "./timers/stopwatch";
import { timerApp } from "./timers/timer";
import { updateApp } from "./update";
import { videoApp } from "./video";
import { volumeApp } from "./volume";
import type { DuriApp } from "./types";

/**
 * Every app Duri ships with, in launcher order. To add an app, build it under
 * src/apps/<id>/ and list it here (see docs/ADDING_AN_APP.md).
 */
export const registry: DuriApp[] = [
  musicApp,
  sessionsApp,
  notificationsApp,
  clipboardApp,
  notesApp,
  convertApp,
  videoApp,
  filesApp,
  timerApp,
  stopwatchApp,
  volumeApp,
  keysApp,
  bluetoothApp,
  batteryApp,
  brightnessApp,
  privacyApp,
  updateApp,
];
