/**
 * A screen's page: content below a header. The Deck, the root, has its own
 * large title with actions beside it; other screens pass no title and get
 * the navigation bar's.
 */
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { type, useColors } from "@/theme";

export function Screen({ title, action, children, scroll = true, behind }: { title?: string; action?: ReactNode; children: ReactNode; scroll?: boolean; /** Under everything, to the screen's edges. */ behind?: ReactNode }) {
  const c = useColors();
  const { bottom } = useSafeAreaInsets();
  const header = title && (
    <View style={s.header}>
      <Text style={[type.largeTitle, s.title, { color: c.label }]} accessibilityRole="header">
        {title}
      </Text>
      {action}
    </View>
  );
  return (
    <SafeAreaView edges={title ? ["top", "left", "right"] : ["left", "right"]} style={[s.fill, { backgroundColor: c.background }]}>
      {behind}
      {scroll ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 32 + bottom }}>
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={[s.fill, { paddingBottom: bottom }]}>
          {header}
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 20, paddingTop: 8 },
  title: { flex: 1 },
});
