import { NativeTabs } from "expo-router/native-tabs";
import { useTranslation } from "react-i18next";

/** Three sections; Idle is a full-screen mode over them, not a tab (docs/MOBILE.md › Design). */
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
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Icon sf="gearshape.fill" md="settings" />
        <NativeTabs.Trigger.Label>{t("tabs.settings")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
