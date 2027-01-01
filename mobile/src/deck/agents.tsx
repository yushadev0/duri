/**
 * The Deck's Coding Agents widget: the island's Sessions list
 * (`agent.sessions`, src-tauri/src/apps/sessions.rs), while one is on the Deck.
 * 1×1 is the first session's status in a word, 2×1 that session in more
 * detail, 2×2 every session, or one agent's latest in full (its settings).
 */
import type { AgentSession } from "@duri/protocol";
import { Asterisk, Sparkle, SquareTerminal } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { useNow } from "@/idle/widgets";
import { useLink } from "@/link/LinkProvider";
import { accents, tileStyles, type, useTile, type TilePalette } from "@/theme";
import { elapsed } from "./format";
import type { Size } from "./grid";
import { useNewTopic } from "./mixer";
import type { Options } from "./options";
import { T } from "./T";

export const AGENT_APPS = { claude: "Claude Code", codex: "Codex", gemini: "Gemini CLI" } as const;
export type AgentId = keyof typeof AGENT_APPS;

/** The island's colours for each status (src/apps/sessions/index.tsx). */
const STATUS_COLORS = { working: "#64d2ff", waiting: accents.timer, done: accents.go } as const;
const statusColor = (tile: TilePalette, status: AgentSession["status"] | "none") => (status === "idle" || status === "none" ? tile.fg2 : tile.tint(STATUS_COLORS[status]));

function AgentIcon({ agent, size }: { agent: AgentId; size: number }) {
  const tile = useTile();
  if (agent === "claude") return <Asterisk size={size} color={tile.paint(accents.claude)} strokeWidth={2.6} />;
  if (agent === "gemini") return <Sparkle size={size} color={tile.paint(accents.gemini)} fill={tile.paint(accents.gemini)} />;
  return <SquareTerminal size={size} color={tile.fg} />;
}

/** "Working · 3 min", "Done · 5 min ago": by the PC's clock. */
function useStatusText() {
  const { t } = useTranslation();
  const { clockOffset } = useLink();
  const now = useNow(1000).getTime() + clockOffset;
  const word = (s: AgentSession) => t(`deck.agents.${s.status}`);
  const since = (s: AgentSession) => {
    const { unit, count } = elapsed(now - s.statusSince);
    const time = t(`deck.agents.${unit}`, { count });
    return s.status === "done" || s.status === "idle" ? t("deck.agents.ago", { time }) : time;
  };
  return { word, since, full: (s: AgentSession) => `${word(s)} · ${since(s)}` };
}

export function AgentsWidget({ size, height, options }: { size: Size; width: number; height: number; options?: Options }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const { data: sessions, live, old } = useNewTopic("agent.sessions");
  const text = useStatusText();

  const chosen = size === "2x2" ? options?.agent : undefined;
  const list = chosen ? (sessions ?? []).filter((x) => x.agent === chosen) : (sessions ?? []);
  const first = chosen ? [...list].sort((a, b) => b.updatedAt - a.updatedAt)[0] : list[0];
  const dim = !live && [s.dim];

  // Nothing to show: why, in the tile's own words.
  if (!first) {
    const note = old ? t("deck.power.update") : !live && !sessions ? t("deck.power.offline") : size !== "1x1" ? t(chosen ? "deck.agents.noneOf" : "deck.agents.noneHint", { app: chosen && AGENT_APPS[chosen] }) : null;
    return (
      <View style={[size === "1x1" ? s.center : s.pad, dim]} accessible accessibilityLabel={[t("deck.widgets.agents"), t("deck.agents.none"), note].filter(Boolean).join(", ")}>
        {chosen ? <AgentIcon agent={chosen} size={22} /> : <T style={s.label}>{t("deck.widgets.agents")}</T>}
        <T style={[s.word, { color: statusColor(tile, "none") }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {t("deck.agents.none")}
        </T>
        {note && (
          <T style={s.sub} numberOfLines={size === "2x2" ? 4 : 2}>
            {note}
          </T>
        )}
      </View>
    );
  }

  if (size === "1x1") {
    return (
      <View style={[s.center, dim]} accessible accessibilityLabel={`${AGENT_APPS[first.agent]}, ${first.project}, ${text.full(first)}`}>
        <AgentIcon agent={first.agent} size={Math.round(height * 0.2)} />
        <T style={[s.word, { color: statusColor(tile, first.status) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
          {text.word(first)}
        </T>
        <T style={s.sub} numberOfLines={1}>
          {first.project}
        </T>
      </View>
    );
  }

  if (size === "2x1") return <Summary session={first} more={list.length - 1} dim={!live} />;
  if (chosen) return <Detail session={first} height={height} dim={!live} />;

  // Every session, as many as fit under the title.
  const room = Math.max(1, Math.floor((height - 52) / 46));
  const shown = list.slice(0, room);
  const rest = list.length - shown.length;
  return (
    <View style={[s.pad, dim]}>
      <T style={s.label} numberOfLines={1}>
        {t("deck.widgets.agents")}
      </T>
      {shown.map((x) => (
        <View key={x.id} style={s.row} accessible accessibilityLabel={`${x.project}, ${AGENT_APPS[x.agent]}, ${text.full(x)}`}>
          <AgentIcon agent={x.agent} size={18} />
          <View style={s.grow}>
            <T style={s.title} numberOfLines={1}>
              {x.project}
            </T>
            <T style={[s.sub, { color: statusColor(tile, x.status) }]} numberOfLines={1}>
              {text.full(x)}
            </T>
          </View>
        </View>
      ))}
      {rest > 0 && <T style={s.sub}>{t("deck.agents.more", { count: rest })}</T>}
    </View>
  );
}

function Summary({ session, more, dim }: { session: AgentSession; more: number; dim: boolean }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const text = useStatusText();
  const step = session.permission?.detail ?? session.detail;
  return (
    <View style={[s.wide, dim && s.dim]} accessible accessibilityLabel={[AGENT_APPS[session.agent], session.project, text.full(session), step].filter(Boolean).join(", ")}>
      <AgentIcon agent={session.agent} size={26} />
      <View style={s.grow}>
        <T style={s.title} numberOfLines={1}>
          {session.project}
          {more > 0 && <T style={s.sub}>{`  +${more}`}</T>}
        </T>
        <T style={[s.status, { color: statusColor(tile, session.status) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {text.full(session)}
        </T>
        <T style={s.sub} numberOfLines={1}>
          {step ?? AGENT_APPS[session.agent]}
        </T>
      </View>
      {/* Read by the status line above. */}
      {session.permission && <T style={[s.badge, { color: tile.tint(accents.timer) }]}>{t("deck.agents.ask")}</T>}
    </View>
  );
}

function Detail({ session, height, dim }: { session: AgentSession; height: number; dim: boolean }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const text = useStatusText();
  const step = session.permission
    ? `${t("deck.agents.permission")}: ${session.permission.detail}`
    : session.detail
      ? `${t(session.status === "working" ? "deck.agents.now" : "deck.agents.last")}: ${session.detail}`
      : null;
  // The prompt gets what is left: the three lines above, the gaps and the box's own label and padding.
  const lines = Math.max(1, Math.floor((height - 24 - 60 - 12 - 28 - (step ? 0 : -18)) / PROMPT_LINE));
  return (
    <View style={[s.detail, dim && s.dim]} accessible accessibilityLabel={[AGENT_APPS[session.agent], session.project, text.full(session), step, session.prompt && `${t("deck.agents.asked")}: ${session.prompt}`].filter(Boolean).join(", ")}>
      <View style={s.line}>
        <AgentIcon agent={session.agent} size={18} />
        <T style={[s.title, s.grow]} numberOfLines={1}>
          {session.project}
        </T>
      </View>
      <T style={[s.status, { color: statusColor(tile, session.status) }]} numberOfLines={1}>
        {text.full(session)}
      </T>
      {step && (
        <T style={s.sub} numberOfLines={1}>
          {step}
        </T>
      )}
      {session.prompt && (
        <View style={[s.box, s.grow]}>
          <T style={s.boxLabel}>{t("deck.agents.asked")}</T>
          <T style={s.prompt} numberOfLines={lines} maxFontSizeMultiplier={1}>
            {session.prompt}
          </T>
        </View>
      )}
    </View>
  );
}

const PROMPT_LINE = 17;

const useS = tileStyles((tile) => ({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 10 },
  pad: { flex: 1, padding: 14, gap: 6 },
  wide: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 },
  grow: { flex: 1, minWidth: 0 },
  dim: { opacity: 0.5 },
  label: { ...type.footnote, fontWeight: "600", color: tile.fg2 },
  word: { ...type.headline, fontWeight: "700", textAlign: "center" },
  title: { ...type.subhead, fontWeight: "600", color: tile.fg },
  status: { ...type.subhead, fontWeight: "600" },
  sub: { ...type.footnote, color: tile.fg2 },
  badge: { ...type.footnote, fontWeight: "700" },
  detail: { flex: 1, padding: 12, gap: 4 },
  line: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 22 },
  prompt: { fontSize: 13, lineHeight: PROMPT_LINE, color: tile.fg },
  box: { overflow: "hidden", borderRadius: 10, backgroundColor: tile.fill, paddingHorizontal: 10, paddingVertical: 6, gap: 1 },
  boxLabel: { fontSize: 11, fontWeight: "600", color: tile.fg2, textTransform: "uppercase" },
}));
