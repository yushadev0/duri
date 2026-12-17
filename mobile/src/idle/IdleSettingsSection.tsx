/** Settings › Idle: what the desk clock shows and when it starts. */
import { useTranslation } from "react-i18next";
import { Alert, Linking } from "react-native";
import { ChoiceRow, Section, Separator, StepperRow, SwitchRow } from "@/components/ui";
import { AUTO_START_CHOICES, MUSIC_LOOKS, updateIdleSettings, useIdleSettings } from "./settings";
import { stepTime } from "./night";
import { nightSupported } from "./NightTint";
import { askForLocation } from "./weather";
import { timeText } from "./widgets";

export function IdleSettingsSection() {
  const { t } = useTranslation();
  const v = useIdleSettings();

  const setWeather = async (on: boolean) => {
    if (!on) return updateIdleSettings({ weather: false });
    // Asked here, when the person chose the widget, with the reason on screen.
    if (await askForLocation()) return updateIdleSettings({ weather: true });
    Alert.alert(t("idleSettings.locationTitle"), t("idleSettings.locationText"), [
      { text: t("pc.cancel"), style: "cancel" },
      { text: t("pair.openSettings"), onPress: () => Linking.openSettings() },
    ]);
  };

  return (
    <Section title={t("idleSettings.title")} footer={t("idleSettings.footer")}>
      <ChoiceRow
        title={t("idleSettings.clock")}
        value={v.clock}
        options={[
          { value: "digital", label: t("idleSettings.digital") },
          { value: "analog", label: t("idleSettings.analog") },
        ]}
        onChange={(clock) => updateIdleSettings({ clock })}
      />
      <Separator />
      <SwitchRow title={t("idleSettings.seconds")} value={v.seconds} onChange={(seconds) => updateIdleSettings({ seconds })} />
      <Separator />
      <SwitchRow title={t("idleSettings.date")} value={v.date} onChange={(date) => updateIdleSettings({ date })} />
      <Separator />
      <SwitchRow title={t("idleSettings.weather")} detail={t("idleSettings.weatherHint")} value={v.weather} onChange={setWeather} />
      <Separator />
      <SwitchRow title={t("idleSettings.music")} detail={t("idleSettings.musicHint")} value={v.music} onChange={(music) => updateIdleSettings({ music })} />
      {v.music && (
        <>
          <Separator />
          <ChoiceRow
            title={t("idleSettings.musicLook")}
            value={v.musicLook}
            options={MUSIC_LOOKS.map((look) => ({ value: look, label: t(`idleSettings.${look}`) }))}
            onChange={(musicLook) => updateIdleSettings({ musicLook })}
          />
        </>
      )}
      {nightSupported && (
        <>
          <Separator />
          <ChoiceRow
            title={t("idleSettings.night")}
            detail={t("idleSettings.nightHint")}
            value={v.night}
            options={[
              { value: "off", label: t("idleSettings.off") },
              { value: "on", label: t("idleSettings.on") },
              { value: "auto", label: t("idleSettings.auto") },
            ]}
            onChange={(night) => updateIdleSettings({ night })}
          />
          {v.night === "auto" && (
            <>
              <Separator />
              <StepperRow
                title={t("idleSettings.nightFrom")}
                value={timeText(v.nightFrom)}
                less={t("idleSettings.earlier")}
                more={t("idleSettings.later")}
                onStep={(by) => updateIdleSettings({ nightFrom: stepTime(v.nightFrom, by, v.nightTo) })}
              />
              <Separator />
              <StepperRow
                title={t("idleSettings.nightTo")}
                value={timeText(v.nightTo)}
                less={t("idleSettings.earlier")}
                more={t("idleSettings.later")}
                onStep={(by) => updateIdleSettings({ nightTo: stepTime(v.nightTo, by, v.nightFrom) })}
              />
            </>
          )}
        </>
      )}
      <Separator />
      <ChoiceRow
        title={t("idleSettings.autoStart")}
        value={v.autoStart}
        options={AUTO_START_CHOICES.map((m) => ({ value: m as number, label: m ? t("idleSettings.minutes", { count: m }) : t("idleSettings.never") }))}
        onChange={(autoStart) => updateIdleSettings({ autoStart })}
      />
    </Section>
  );
}
