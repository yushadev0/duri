/**
 * Now playing, as an island tile for the Deck: the cover and the song open
 * the Music screen, the transport works right here. Becomes a widget with
 * the Deck's grid (docs/MOBILE.md › Deck).
 */
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { ChevronRight, Music, Pause, Play, SkipBack, SkipForward } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { accents, island, type } from "@/theme";

export function MusicTile() {
  const { t } = useTranslation();
  const { call, status } = useLink();
  const state = useTopic("music.state");
  const artwork = useTopic("music.artwork");
  const live = status.state === "connected";
  const playing = !!state?.available && !!state.title;
  const mine = playing && artwork?.trackKey === state.trackKey;
  const cover = mine ? artwork.dataUrl : null;
  const accent = mine ? artwork.accent : accents.music;

  const button = (label: string, command: "toggle" | "next" | "prev", enabled: boolean, icon: React.ReactNode) => (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        call("music.control", { command }).catch(() => {});
      }}
      disabled={!enabled || !live}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled || !live }}
      style={({ pressed }) => [s.control, { opacity: !enabled || !live ? 0.3 : pressed ? 0.5 : 1 }]}
    >
      {icon}
    </Pressable>
  );
  const PlayIcon = state?.playing ? Pause : Play;

  return (
    <View style={[s.tile, !live && s.dim]}>
      <Pressable
        onPress={() => router.push("/music")}
        accessibilityRole="button"
        accessibilityLabel={playing ? t("idle.nowPlaying", { title: state.title, artist: state.artist }) : t("music.nothingTitle")}
        accessibilityHint={t("music.open")}
        style={({ pressed }) => [s.song, { opacity: pressed ? 0.6 : 1 }]}
      >
        {cover ? (
          <Image source={{ uri: cover }} style={s.cover} />
        ) : (
          <View style={[s.cover, s.coverEmpty]}>
            <Music size={26} color={accent} />
          </View>
        )}
        <View style={s.text}>
          <Text style={s.title} numberOfLines={1}>
            {playing ? state.title : t("music.nothingTitle")}
          </Text>
          {playing && !!state.artist && (
            <Text style={[s.artist, { color: accent }]} numberOfLines={1}>
              {state.artist}
            </Text>
          )}
        </View>
        <ChevronRight size={20} color={island.fg3} />
      </Pressable>
      {playing && (
        <View style={s.controls}>
          {button(t("music.previous"), "prev", state.canPrev, <SkipBack size={26} color={island.fg} fill={island.fg} />)}
          {button(state.playing ? t("music.pause") : t("music.play"), "toggle", state.canToggle, <PlayIcon size={34} color={island.fg} fill={island.fg} />)}
          {button(t("music.next"), "next", state.canNext, <SkipForward size={26} color={island.fg} fill={island.fg} />)}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  tile: { backgroundColor: island.bg, borderRadius: 28, padding: 20, gap: 12, width: "100%", maxWidth: 560, alignSelf: "center" },
  dim: { opacity: 0.5 },
  song: { flexDirection: "row", alignItems: "center", gap: 14 },
  cover: { width: 60, height: 60, borderRadius: 12 },
  coverEmpty: { backgroundColor: "#1c1c1e", alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: 2 },
  title: { ...type.headline, color: island.fg },
  artist: { ...type.subhead, fontWeight: "500" },
  controls: { flexDirection: "row", justifyContent: "center", gap: 28 },
  control: { width: 60, height: 52, alignItems: "center", justifyContent: "center" },
});
