/** A tab's page: large title, an optional action beside it, content below. */
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { type, useColors } from "@/theme";

export function Screen({ title, action, children, scroll = true }: { title: string; action?: ReactNode; children: ReactNode; scroll?: boolean }) {
  const c = useColors();
  const header = (
    <View style={s.header}>
      <Text style={[type.largeTitle, { color: c.label }]} accessibilityRole="header">
        {title}
      </Text>
      {action}
    </View>
  );
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={[s.fill, { backgroundColor: c.background }]}>
      {scroll ? (
        <ScrollView contentContainerStyle={s.scroll}>
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={s.fill}>
          {header}
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { paddingBottom: 32 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 8 },
});
