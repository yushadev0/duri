/** The Send File widget: its tile, and the card it turns over to. */
import { CircleAlert, CircleCheck, FileUp, Images, X } from "lucide-react-native";
import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, Text, View } from "react-native";
import { CardList } from "@/deck/CardList";
import { Note, SCALE } from "@/deck/Choice";
import { DeckContext } from "@/deck/context";
import { bytes } from "@/deck/format";
import type { Size } from "@/deck/grid";
import { T } from "@/deck/T";
import { Tap } from "@/deck/Tap";
import { language } from "@/i18n";
import { useLink } from "@/link/LinkProvider";
import { accents, tileStyles, type, useTile } from "@/theme";
import { cancelFile, dismissFile, sendFiles, sendPhotos, useFiles } from "./files";
import { isOver, overall, type PhoneFile } from "./queue";

const REASONS = ["noSpace", "unknownMethod", "lost", "disk", "corrupt", "missing", "changed"];

/** "43% of 12 MB", "Waiting", or why it didn't work. */
export function useFileDetail() {
  const { t } = useTranslation();
  return (f: PhoneFile) => {
    switch (f.status) {
      case "running":
        return t("files.progress", { percent: f.size ? Math.floor((f.done / f.size) * 100) : 100, size: bytes(f.size, language) });
      case "done":
        return `${t(f.toPc ? "files.sent" : "files.received")} · ${bytes(f.size, language)}`;
      case "failed":
        return t(`files.errors.${f.error && REASONS.includes(f.error) ? f.error : "other"}`);
      default:
        return t(`files.${f.status}`);
    }
  };
}

export function FilesTile({ id, size, height }: { id: string; size: Size; height: number }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const { settings } = useContext(DeckContext);
  const sending = useFiles().filter((f) => f.toPc);
  const progress = overall(sending);
  const name = t("deck.widgets.files");
  const text = progress === null ? name : t("files.percent", { percent: Math.floor(progress * 100) });
  const wide = size === "2x1";
  return (
    <Tap label={progress === null ? name : `${name}, ${text}`} hint={t("files.open")} onPress={() => settings(id)} style={wide ? s.wide : s.center}>
      <FileUp size={Math.round(height * (size === "2x2" ? 0.3 : 0.34))} color={tile.paint(accents.files)} />
      <View style={wide ? s.grow : s.under}>
        <T style={[size === "1x1" ? s.small : s.name, !wide && s.middle]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
          {text}
        </T>
        {progress !== null && <Bar value={progress} />}
      </View>
    </Tap>
  );
}

function Bar({ value }: { value: number }) {
  const s = useS();
  return (
    <View style={s.bar}>
      <View style={[s.barFill, { width: `${Math.round(value * 100)}%` }]} />
    </View>
  );
}

export function FilesCard() {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const { status } = useLink();
  const files = useFiles().filter((f) => f.toPc);
  const detail = useFileDetail();
  const [unreadable, setUnreadable] = useState(false);
  const pick = (from: () => Promise<boolean | null>) => () => {
    setUnreadable(false);
    from()
      .then((ok) => setUnreadable(ok === false))
      .catch(() => setUnreadable(true));
  };
  const busy = files.some((f) => !isOver(f));
  const choose = (label: string, Icon: typeof Images, onPress: () => void) => (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.choose, pressed && s.pressed]}>
      <Icon size={22} color={tile.paint(accents.files)} />
      <Text style={s.chooseText} maxFontSizeMultiplier={SCALE} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <>
      <View style={s.chooseRow}>
        {choose(t("files.photos"), Images, pick(sendPhotos))}
        {choose(t("files.files"), FileUp, pick(sendFiles))}
      </View>
      <CardList>
        {unreadable && <Note>{t("files.unreadable")}</Note>}
        {busy && status.state !== "connected" && <Note>{t("files.offline")}</Note>}
        {busy && Platform.OS === "ios" && <Note>{t("files.keepOpen")}</Note>}
        {!files.length && !unreadable && <Note>{t("files.where")}</Note>}
        {[...files].reverse().map((f) => {
          const over = isOver(f);
          const label = t(over ? "files.dismiss" : "files.cancel", { name: f.name });
          return (
            <View key={f.id} style={s.file}>
              {f.status === "done" ? <CircleCheck size={20} color={tile.paint(accents.go)} /> : f.status === "failed" ? <CircleAlert size={20} color={tile.paint(accents.stop)} /> : <FileUp size={20} color={tile.fg2} />}
              <View style={s.grow}>
                <Text style={s.fileName} numberOfLines={1} ellipsizeMode="middle" maxFontSizeMultiplier={SCALE}>
                  {f.name}
                </Text>
                <Text style={s.detail} numberOfLines={2} maxFontSizeMultiplier={SCALE}>
                  {detail(f)}
                </Text>
                {f.status === "running" && <Bar value={f.size ? f.done / f.size : 1} />}
              </View>
              <Pressable onPress={() => (over ? dismissFile(f.id) : cancelFile(f.id))} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.x, pressed && s.pressed]}>
                <X size={18} color={tile.fg2} />
              </Pressable>
            </View>
          );
        })}
      </CardList>
    </>
  );
}

const useS = tileStyles((tile) => ({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 8 },
  wide: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  grow: { flex: 1, minWidth: 0 },
  under: { alignSelf: "stretch" },
  middle: { textAlign: "center" },
  small: { ...type.footnote, fontWeight: "600", color: tile.fg, fontVariant: ["tabular-nums"] },
  name: { ...type.subhead, fontWeight: "600", color: tile.fg, fontVariant: ["tabular-nums"] },
  bar: { height: 4, borderRadius: 2, marginTop: 6, backgroundColor: tile.fill, overflow: "hidden" },
  barFill: { height: 4, borderRadius: 2, backgroundColor: tile.paint(accents.files) },
  chooseRow: { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingBottom: 8 },
  choose: { flex: 1, minHeight: 72, borderRadius: 14, gap: 6, padding: 10, alignItems: "center", justifyContent: "center", backgroundColor: tile.fill },
  chooseText: { ...type.subhead, fontWeight: "600", color: tile.fg },
  pressed: { opacity: 0.6 },
  file: { flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 18, paddingRight: 8, paddingVertical: 8 },
  fileName: { ...type.subhead, color: tile.fg },
  detail: { ...type.footnote, color: tile.fg2, fontVariant: ["tabular-nums"] },
  x: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
}));
