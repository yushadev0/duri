import "@/i18n";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useTranslation } from "react-i18next";
import { LinkProvider } from "@/link/LinkProvider";

export default function RootLayout() {
  const { t } = useTranslation();
  return (
    <LinkProvider>
      <StatusBar style="auto" />
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="pair" options={{ presentation: "modal", title: t("pair.title") }} />
        {/* Idle is the island at full size: always dark, nothing else on screen. */}
        <Stack.Screen name="idle" options={{ presentation: "fullScreenModal", headerShown: false, animation: "fade" }} />
      </Stack>
    </LinkProvider>
  );
}
