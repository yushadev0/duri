import "@/i18n";
import "@/appearance";
import { Stack, router, usePathname } from "expo-router";
import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { AppState, View } from "react-native";
import { useIdleSettings } from "@/idle/settings";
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
    if (!autoStart || pathname === "/idle" || pathname === "/pair") return;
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

export default function RootLayout() {
  const { t } = useTranslation();
  const touched = useAutoIdle();
  const { dark } = useColors();
  return (
    <View style={{ flex: 1 }} onTouchStart={touched}>
      <LinkProvider>
        <StatusBar style="auto" />
        {/* The navigation bars' colours. */}
        <ThemeProvider value={dark ? DarkTheme : DefaultTheme}>
          <Stack screenOptions={{ headerBackButtonDisplayMode: "minimal" }}>
            <Stack.Screen name="index" options={{ headerShown: false, title: t("deck.title") }} />
            <Stack.Screen name="music" options={{ title: t("music.title"), headerTransparent: true }} />
            <Stack.Screen name="settings" options={{ title: t("pc.title") }} />
            <Stack.Screen name="add-widget" options={{ presentation: "modal", title: t("deck.add") }} />
            <Stack.Screen name="pair" options={{ presentation: "modal", title: t("pair.title") }} />
            {/* Idle is the island at full size: always dark, nothing else on screen. */}
            <Stack.Screen
              name="idle"
              options={{
                presentation: "fullScreenModal",
                headerShown: false,
                animation: "fade",
                // The screen's own options: iOS ignores expo-status-bar over a modal.
                statusBarHidden: true,
                autoHideHomeIndicator: true,
              }}
            />
          </Stack>
        </ThemeProvider>
        <PermissionLayer />
      </LinkProvider>
    </View>
  );
}
