import "@/i18n";
import "@/appearance";
import { Stack, router, usePathname } from "expo-router";
import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Platform, View } from "react-native";
import { useIdleSettings } from "@/idle/settings";
import { FilesRunner } from "@/files/files";
import { PermissionLayer } from "@/claude/PermissionLayer";
import { LinkProvider } from "@/link/LinkProvider";
import { useColors } from "@/theme";

/**
 * Settings › Idle › Start Automatically: opens Idle after that many minutes
 * without a touch, while the app is on screen. Returns the touch handler.
 */
function useAutoIdle() {
  const { autoStart } = useIdleSettings();
  const pathname = usePathname();
  const last = useRef(Date.now());
  useEffect(() => {
    last.current = Date.now();
    if (!autoStart || pathname === "/idle" || pathname === "/pair" || pathname === "/welcome") return;
    const timer = setInterval(() => {
      if (AppState.currentState === "active" && Date.now() - last.current >= autoStart * 60_000) {
        last.current = Date.now();
        router.push("/idle");
      }
    }, 5000);
    const sub = AppState.addEventListener("change", (state) => state === "active" && (last.current = Date.now()));
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [autoStart, pathname]);
  return () => {
    last.current = Date.now();
  };
}

/** On iOS the bar always lies over the page, blurred; Screen leaves room for its real height. */
const BAR = Platform.OS === "ios" ? ({ headerTransparent: true, headerBlurEffect: "regular" } as const) : {};

export default function RootLayout() {
  const { t } = useTranslation();
  const touched = useAutoIdle();
  const c = useColors();
  const base = c.dark ? DarkTheme : DefaultTheme;
  return (
    <View style={{ flex: 1 }} onTouchStart={touched}>
      <LinkProvider>
        {/* The navigation bars' colours. */}
        <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: c.brand, background: c.background as string, card: c.background as string, text: c.label as string } }}>
          <Stack screenOptions={{ headerBackButtonDisplayMode: "minimal", statusBarStyle: c.dark ? "light" : "dark" }}>
            <Stack.Screen name="index" options={{ headerShown: false, title: t("deck.title"), statusBarHidden: true, navigationBarHidden: true }} />
            <Stack.Screen name="music" options={{ title: t("music.title"), headerTransparent: true }} />
            <Stack.Screen name="settings" options={{ title: t("pc.title"), ...BAR }} />
            <Stack.Screen name="themes" options={{ title: t("themes.title"), ...BAR }} />
            <Stack.Screen name="files" options={{ presentation: "modal", title: t("files.title"), ...BAR }} />
            <Stack.Screen name="add-widget" options={{ presentation: "modal", title: t("deck.add"), ...BAR }} />
            <Stack.Screen name="welcome" options={{ presentation: "fullScreenModal", headerShown: false, animation: "fade" }} />
            <Stack.Screen name="pair" options={{ presentation: "modal", title: t("pair.title") }} />
            {/* Always dark, nothing else on screen. */}
            <Stack.Screen
              name="idle"
              options={{
                presentation: "fullScreenModal",
                headerShown: false,
                animation: "fade",
                // The screen's own options: iOS ignores expo-status-bar over a modal.
                statusBarHidden: true,
                autoHideHomeIndicator: true,
                // The same on Android, here and on the Deck: a swipe from the edge shows it for a moment.
                navigationBarHidden: true,
              }}
            />
          </Stack>
        </ThemeProvider>
        <PermissionLayer />
        <FilesRunner />
      </LinkProvider>
    </View>
  );
}
