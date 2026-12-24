/**
 * Permission prompts of Claude Code, Codex and Gemini CLI, over whatever the app shows: Idle, a
 * modal, the Deck. The card shows everything the tool was given, as the
 * person may be answering from another room.
 */
import type { AgentPrompt } from "@duri/protocol";
import { usePathname } from "expo-router";
import * as Haptics from "expo-haptics";
import { Asterisk, Sparkle, SquareTerminal } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, Animated, AppState, Easing, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type TextProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FullWindowOverlay } from "react-native-screens";
import { CardList } from "@/deck/CardList";
import { NightTint, useNight } from "@/idle/NightTint";
import { useReduceMotion } from "@/idle/MusicPage";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { accents, island, type } from "@/theme";

/** A tap meant for what was under the card doesn't answer it. */
const SETTLE = 700;

type Answer = "allow" | "deny" | "terminal";

const AGENTS = {
  claude: { name: "Claude", app: "Claude Code", icon: <Asterisk size={18} color={accents.claude} strokeWidth={2.6} /> },
  codex: { name: "Codex", app: "Codex", icon: <SquareTerminal size={18} color={island.fg} /> },
  gemini: { name: "Gemini", app: "Gemini CLI", icon: <Sparkle size={18} color={accents.gemini} fill={accents.gemini} /> },
};

function useOnScreen() {
  const [on, setOn] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setOn(s !== "background"));
    return () => sub.remove();
  }, []);
  return on;
}

export function PermissionLayer() {
  const { want, status } = useLink();
  const onScreen = useOnScreen();
  // Subscribed only while a prompt would be seen: Duri counts on it.
  useEffect(() => {
    if (!onScreen) return;
    const stop = [want("agent.prompts"), want("claude.prompts")];
    return () => stop.forEach((s) => s());
  }, [onScreen, want]);
  const all = useTopic("agent.prompts");
  // A PC before 2.2.2 has only these.
  const claudes = useTopic("claude.prompts");
  const prompts = all ?? claudes;
  const waiting = status.state === "connected" ? (prompts ?? []) : [];
  const current = waiting[0] as AgentPrompt | undefined;
  /** Stays while its card leaves. */
  const [last, setLast] = useState<AgentPrompt | null>(null);
  useEffect(() => {
    if (current) setLast(current);
  }, [current]);

  const shown = current ?? last;
  if (!shown) return null;
  return (
    <Over>
      <Card key={shown.id} prompt={shown} total={waiting.length} leaving={!current} onGone={() => setLast(null)} />
    </Over>
  );
}

/** iOS presents Idle and the modals above the app's own view, so this has to be above those. */
function Over({ children }: { children: ReactNode }) {
  const layer = (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {children}
    </View>
  );
  return Platform.OS === "ios" ? <FullWindowOverlay>{layer}</FullWindowOverlay> : layer;
}

const T = (props: TextProps) => <Text maxFontSizeMultiplier={1.4} {...props} />;

function title(tool: string) {
  if (["Bash", "PowerShell", "Shell"].includes(tool)) return "claude.command";
  if (["Edit", "MultiEdit", "Write", "NotebookEdit"].includes(tool)) return "claude.file";
  if (tool === "WebFetch") return "claude.web";
  return tool === "ExitPlanMode" ? "claude.plan" : "claude.tool";
}

function Card({ prompt: p, total, leaving, onGone }: { prompt: AgentPrompt; total: number; leaving: boolean; onGone(): void }) {
  const { t } = useTranslation();
  const { call } = useLink();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const pathname = usePathname();
  const red = useNight();
  const night = red && pathname === "/idle";
  const agent = AGENTS[p.agent ?? "claude"] ?? AGENTS.claude;
  const answerable = p.answerable ?? true;
  const heading = t(answerable ? title(p.tool) : "claude.waiting", { agent: agent.name, tool: p.tool });

  const [ready, setReady] = useState(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), SETTLE);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    AccessibilityInfo.announceForAccessibility(heading);
    return () => clearTimeout(timer);
    // Once, as it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const on = useRef(new Animated.Value(0)).current;
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => {
    const move = leaving
      ? Animated.timing(on, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true })
      : Animated.spring(on, { toValue: 1, stiffness: 260, damping: 26, mass: 1, useNativeDriver: true });
    move.start(({ finished }) => finished && leaving && gone.current());
    return () => move.stop();
  }, [leaving, on]);

  const answer = (a: Answer) => {
    setSending(true);
    setFailed(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    // Answered, the PC takes it off the list and the card leaves.
    call("claude.answer", { id: p.id, answer: a }).catch((e: unknown) => {
      setSending(false);
      if (!(e instanceof Error && e.message === "gone")) setFailed(true);
    });
  };
  const disabled = !ready || sending || leaving;

  const width = Math.min(600, window.width - insets.left - insets.right - 24);
  const wide = width >= 520;
  const room = window.height - insets.top - insets.bottom - (wide ? 190 : 260);
  const lines = p.diff ? p.body.split("\n") : null;

  const button = (a: Answer, style: "main" | "plain" | "text", label = `claude.${a}`) => (
    <Pressable
      onPress={() => answer(a)}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [s.button, s[style], !wide && style !== "text" && s.grow, { opacity: disabled ? 0.5 : pressed ? 0.7 : 1 }]}
    >
      <T style={[style === "text" ? type.subhead : type.headline, { color: style === "main" ? "#000000" : style === "text" ? island.fg2 : island.fg }]} numberOfLines={1}>
        {t(label)}
      </T>
    </Pressable>
  );

  return (
    <Animated.View
      accessibilityViewIsModal
      style={[
        s.card,
        {
          width,
          top: insets.top + 8,
          left: insets.left + (window.width - insets.left - insets.right - width) / 2,
          opacity: on,
          transform: reduceMotion ? [] : [{ translateY: on.interpolate({ inputRange: [0, 1], outputRange: [-160, 0] }) }],
        },
      ]}
    >
      <View style={s.head}>
        {agent.icon}
        <T style={[s.sub, s.fill]} numberOfLines={1}>
          {p.project ? `${p.project} · ${agent.app}` : agent.app}
        </T>
        {total > 1 && <T style={s.sub}>{t("claude.count", { total })}</T>}
      </View>
      <T style={s.title} accessibilityRole="header">
        {heading}
      </T>
      {p.reason && (
        <T style={s.sub} numberOfLines={3}>
          {p.reason}
        </T>
      )}
      {(p.file || p.body || p.rest) && (
        <View style={s.box}>
          <CardList max={Math.max(64, Math.min(420, room))}>
            <View style={s.inner}>
              {p.file && <T style={[s.code, s.dim]}>{p.file}</T>}
              {!!p.body && (
                <T style={s.code}>
                  {lines
                    ? lines.map((line, i) => (
                        <Text key={i} style={line[0] === "-" ? s.minus : line[0] === "+" ? s.plus : s.dim}>
                          {i ? `\n${line}` : line}
                        </Text>
                      ))
                    : p.body}
                </T>
              )}
              {p.rest && <T style={[s.code, s.dim]}>{p.rest}</T>}
            </View>
          </CardList>
        </View>
      )}
      {(p.cut || failed) && <T style={s.warn}>{t(failed ? "claude.failed" : "claude.cut")}</T>}
      {!answerable ? (
        <View style={s.buttons}>{button("terminal", "main", "claude.ok")}</View>
      ) : wide ? (
        <View style={s.buttons}>
          {button("terminal", "text")}
          <View style={s.fill} />
          {button("deny", "plain")}
          {button("allow", "main")}
        </View>
      ) : (
        <View>
          <View style={s.buttons}>
            {button("deny", "plain")}
            {button("allow", "main")}
          </View>
          {button("terminal", "text")}
        </View>
      )}
      {night && <NightTint />}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  // The island, with an edge for when what is under it is black too.
  card: {
    position: "absolute",
    padding: 16,
    paddingBottom: 12,
    gap: 8,
    borderRadius: 28,
    borderCurve: "continuous",
    overflow: "hidden",
    isolation: "isolate",
    backgroundColor: island.bg,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
  },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { ...type.headline, color: island.fg },
  sub: { ...type.footnote, color: island.fg2 },
  box: { borderRadius: 14, borderCurve: "continuous", overflow: "hidden", backgroundColor: "#1c1c1e" },
  inner: { padding: 12, gap: 8 },
  code: { fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace", fontSize: 13, lineHeight: 19, color: island.fg },
  dim: { color: "rgba(255,255,255,0.62)" },
  minus: { color: "#ff7b72" },
  plus: { color: accents.go },
  warn: { ...type.footnote, fontWeight: "600", color: accents.timer },
  buttons: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
  grow: { flex: 1 },
  button: { minHeight: 48, borderRadius: 24, paddingHorizontal: 20, alignItems: "center", justifyContent: "center" },
  main: { backgroundColor: accents.timer },
  plain: { backgroundColor: "rgba(255,255,255,0.16)" },
  text: { minHeight: 44, paddingHorizontal: 8 },
});
