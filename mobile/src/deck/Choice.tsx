/** A row to choose, and a note under the rows, in the tile's own colours. */
import * as Haptics from "expo-haptics";
import { Check, type LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { tileStyles, type, useTile } from "@/theme";

/** Larger than on a tile: the card has the room, and scrolls. */
export const SCALE = 1.5;

export function Choice({ title, detail, leading, on, Mark = Check, onPress }: { title: string; detail?: string; leading?: ReactNode; on: boolean; Mark?: LucideIcon; onPress(): void }) {
  const s = useS();
  const tile = useTile();
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      accessibilityState={{ checked: on }}
      style={({ pressed }) => [s.choice, pressed && s.pressed]}
    >
      {leading}
      <View style={s.grow}>
        <Text style={s.title} maxFontSizeMultiplier={SCALE}>
          {title}
        </Text>
        {!!detail && (
          <Text style={s.sub} maxFontSizeMultiplier={SCALE}>
            {detail}
          </Text>
        )}
      </View>
      {on && <Mark size={20} strokeWidth={2.5} color={tile.accents.go} />}
    </Pressable>
  );
}

export function Note({ children }: { children: ReactNode }) {
  const s = useS();
  return (
    <Text style={[s.sub, s.note]} maxFontSizeMultiplier={SCALE}>
      {children}
    </Text>
  );
}

const useS = tileStyles((tile) => ({
  grow: { flex: 1, gap: 1 },
  pressed: { opacity: 0.6 },
  choice: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingVertical: 8 },
  title: { ...type.body, color: tile.fg },
  sub: { ...type.footnote, color: tile.fg2 },
  note: { marginHorizontal: 18, marginVertical: 10 },
}));
