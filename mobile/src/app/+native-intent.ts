/** Files from another app's Share menu arrive as a link of expo-sharing's; they go to the Files screen. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return path.includes("expo-sharing") ? `/files?shared=${Date.now()}` : path;
}
