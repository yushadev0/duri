import { NativeTabs } from "expo-router/native-tabs";
import { useTranslation } from "react-i18next";

/** Four sections; Idle is a full-screen mode over them, not a tab (docs/MOBILE.md › Design). */
export default function TabLayout() {
  const { t } = useTranslation();
  return (
    <NativeTabs>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf="square.grid.2x2.fill" md="grid_view" />
        <NativeTabs.Trigger.Label>{t("tabs.deck")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="music">
        <NativeTabs.Trigger.Icon sf="music.note" md="music_note" />
        <NativeTabs.Trigger.Label>{t("tabs.music")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="sound">
        <NativeTabs.Trigger.Icon sf="speaker.wave.2.fill" md="volume_up" />
        <NativeTabs.Trigger.Label>{t("tabs.sound")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="pc">
        <NativeTabs.Trigger.Icon sf="desktopcomputer" md="computer" />
        <NativeTabs.Trigger.Label>{t("tabs.pc")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
