/**
 * The few building blocks the screens share: inset grouped sections and rows
 * (as in iOS Settings), buttons, an empty state. Sizes follow Apple's
 * defaults: 17 pt body, 44 pt minimum touch targets.
 */
import * as Haptics from "expo-haptics";
import { Minus, Plus } from "lucide-react-native";
import type { ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Switch, Text, View, type ColorValue } from "react-native";
import { type, useColors, useTile } from "@/theme";

export function Section({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={s.section}>
      {title && <Text style={[s.sectionTitle, { color: c.secondaryLabel }]}>{title}</Text>}
      <View style={[s.card, { backgroundColor: c.surface }]}>{children}</View>
      {footer && <Text style={[s.footer, { color: c.secondaryLabel }]}>{footer}</Text>}
    </View>
  );
}

export function Row({
  title,
  detail,
  leading,
  trailing,
  onPress,
  tone,
  accessibilityLabel,
}: {
  title: string;
  detail?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  /** Colours the title, for a row that acts (blue-ish brand, or destructive). */
  tone?: ColorValue;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const body = (
    <View style={s.row}>
      {leading}
      <View style={s.rowText}>
        <Text style={[type.body, { color: tone ?? c.label }]}>{title}</Text>
        {detail ? <Text style={[type.subhead, { color: c.secondaryLabel }]}>{detail}</Text> : null}
      </View>
      {trailing}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={({ pressed }) => pressed && { backgroundColor: c.fill }}
    >
      {body}
    </Pressable>
  );
}

/** A row with a switch; the whole row toggles it. */
export function SwitchRow({ title, detail, value, onChange }: { title: string; detail?: string; value: boolean; onChange(v: boolean): void }) {
  const c = useColors();
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityLabel={title} accessibilityHint={detail} accessibilityState={{ checked: value }}>
      <View style={s.row}>
        <View style={s.rowText}>
          <Text style={[type.body, { color: c.label }]}>{title}</Text>
          {detail ? <Text style={[type.footnote, { color: c.secondaryLabel }]}>{detail}</Text> : null}
        </View>
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ true: c.brand }}
          // Android's own is teal in every theme.
          thumbColor={Platform.OS === "android" && value ? c.onBrand : undefined}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        />
      </View>
    </Pressable>
  );
}

interface SegmentsProps<T> {
  /** For screen readers. */
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange(v: T): void;
  disabled?: boolean;
}

/** A segmented control, as wide as its labels, or as its box when that stretches it. */
export function Segments<T extends string | number>({ label, value, options, onChange, disabled }: SegmentsProps<T>) {
  const c = useColors();
  return (
    <View style={[s.segments, { backgroundColor: c.fill, opacity: disabled ? 0.5 : 1 }]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            disabled={disabled}
            onPress={() => {
              if (on) return;
              Haptics.selectionAsync().catch(() => {});
              onChange(o.value);
            }}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on, checked: on, disabled }}
            style={[s.segment, on && { backgroundColor: c.surface, ...s.segmentOn }]}
          >
            <Text style={[type.subhead, { color: c.label, fontWeight: on ? "600" : "400" }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A row with a small segmented control, for two to four choices. */
export function ChoiceRow<T extends string | number>({
  title,
  detail,
  value,
  options,
  onChange,
  disabled,
}: {
  title: string;
  detail?: string;
  disabled?: boolean;
  value: T;
  options: { value: T; label: string }[];
  onChange(v: T): void;
}) {
  const c = useColors();
  return (
    <View style={[s.row, s.choiceRow]}>
      <View style={detail ? s.choiceText : undefined}>
        <Text style={[type.body, { color: c.label }]}>{title}</Text>
        {detail ? <Text style={[type.footnote, { color: c.secondaryLabel }]}>{detail}</Text> : null}
      </View>
      <Segments label={title} value={value} options={options} onChange={onChange} disabled={disabled} />
    </View>
  );
}

/** A row whose value goes up and down in steps. */
export function StepperRow({ title, value, less, more, onStep }: { title: string; value: string; less: string; more: string; onStep(by: 1 | -1): void }) {
  const c = useColors();
  const step = (by: 1 | -1) => {
    Haptics.selectionAsync().catch(() => {});
    onStep(by);
  };
  return (
    <View
      style={s.row}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={title}
      accessibilityValue={{ text: value }}
      accessibilityActions={[
        { name: "increment", label: more },
        { name: "decrement", label: less },
      ]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === "increment" ? 1 : -1)}
    >
      <Text style={[type.body, s.stepTitle, { color: c.label }]}>{title}</Text>
      <Text style={[type.body, s.stepValue, { color: c.secondaryLabel }]}>{value}</Text>
      <View style={[s.stepper, { backgroundColor: c.fill }]}>
        {([-1, 1] as const).map((by) => {
          const Icon = by < 0 ? Minus : Plus;
          return (
            <Pressable key={by} onPress={() => step(by)} hitSlop={{ top: 6, bottom: 6 }} style={({ pressed }) => [s.step, { opacity: pressed ? 0.4 : 1 }]}>
              <Icon size={18} strokeWidth={2.5} color={c.label as string} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Separator() {
  const c = useColors();
  return <View style={[s.separator, { backgroundColor: c.separator }]} />;
}

export function Button({
  title,
  onPress,
  variant = "filled",
  busy,
  disabled,
}: {
  title: string;
  onPress: () => void;
  variant?: "filled" | "tinted" | "plain";
  busy?: boolean;
  disabled?: boolean;
}) {
  const c = useColors();
  const filled = variant === "filled";
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      style={({ pressed }) => [
        s.button,
        filled && { backgroundColor: c.brand },
        variant === "tinted" && { backgroundColor: c.fill },
        (pressed || disabled) && { opacity: disabled ? 0.4 : 0.7 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={filled ? c.onBrand : c.brand} />
      ) : (
        <Text style={[type.headline, { color: filled ? c.onBrand : c.brand }]}>{title}</Text>
      )}
    </Pressable>
  );
}

/** A screen with nothing in it yet: what goes here, and what to do. */
export function Empty({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children?: ReactNode }) {
  const c = useColors();
  return (
    <View style={s.empty}>
      {icon}
      <Text style={[type.title, s.center, { color: c.label }]} accessibilityRole="header">
        {title}
      </Text>
      <Text style={[type.body, s.center, { color: c.secondaryLabel }]}>{text}</Text>
      {children ? <View style={s.emptyActions}>{children}</View> : null}
    </View>
  );
}

/** Duri's island as a tile, with one bold colour on it. */
export function IslandTile({ children, size = 72 }: { children: ReactNode; size?: number }) {
  const tile = useTile();
  return <View style={[s.tile, { backgroundColor: tile.solid, width: size, height: size, borderRadius: size * 0.28 }]}>{children}</View>;
}

/** The icon before a row's title. */
export function RowIcon({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={[s.rowIcon, { backgroundColor: c.fill }]}>{children}</View>;
}

export function Dot({ color }: { color: ColorValue }) {
  return <View style={[s.dot, { backgroundColor: color }]} />;
}

const s = StyleSheet.create({
  section: { marginHorizontal: 16, marginTop: 24 },
  sectionTitle: { ...type.footnote, textTransform: "uppercase", marginHorizontal: 16, marginBottom: 6 },
  card: { borderRadius: 12, overflow: "hidden" },
  footer: { ...type.footnote, marginHorizontal: 16, marginTop: 6 },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  rowText: { flex: 1, gap: 2 },
  choiceRow: { flexWrap: "wrap", justifyContent: "space-between" },
  // With a detail, the choices go under the text.
  choiceText: { width: "100%", gap: 2 },
  segments: { flexDirection: "row", borderRadius: 9, padding: 2, flexShrink: 1, maxWidth: "100%" },
  segment: { flexGrow: 1, minHeight: 32, minWidth: 44, flexShrink: 1, paddingHorizontal: 10, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  segmentOn: { shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  stepTitle: { flex: 1 },
  stepValue: { fontVariant: ["tabular-nums"] },
  stepper: { flexDirection: "row", borderRadius: 9, marginVertical: -5 },
  step: { width: 48, height: 34, alignItems: "center", justifyContent: "center" },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  button: { minHeight: 50, borderRadius: 12, paddingHorizontal: 20, alignItems: "center", justifyContent: "center", alignSelf: "stretch" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 32, maxWidth: 520, alignSelf: "center" },
  emptyActions: { marginTop: 12, alignSelf: "stretch", gap: 10 },
  center: { textAlign: "center" },
  rowIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  tile: { alignItems: "center", justifyContent: "center", marginBottom: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
