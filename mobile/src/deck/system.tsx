/**
 * The Deck's system widgets: how busy the PC is, once a second, with the
 * last minute as a graph in the larger sizes. The PC measures only while one
 * of these is on the Deck (`system.stats`, src-tauri/src/remote/stats.rs).
 */
import type { SystemStats } from "@duri/protocol";
import { ArrowDown, ArrowUp } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { language } from "@/i18n";
import { useLink } from "@/link/LinkProvider";
import { getTopic, onTopic } from "@/link/topics";
import { accents, tileStyles, type, useTile } from "@/theme";
import { bytes, graphPath, rate } from "./format";
import type { Size, SystemKind } from "./grid";
import { orderDrives, type Options } from "./options";
import { T } from "./T";

/** Seconds a graph shows. */
const LENGTH = 60;

export const SYSTEM_COLORS: Record<SystemKind, string> = {
  system: accents.clipboard,
  cpu: accents.clipboard,
  gpu: accents.go,
  ram: accents.sessions,
  network: "#40c8e0",
  disk: accents.timer,
  temp: accents.stop,
};

/** Cool, warm, hot: the colour of a temperature. */
export const heat = (c: number) => (c < 60 ? accents.go : c < 80 ? accents.timer : accents.stop);

/** The last minute, shared by every system widget. Starts again after a gap. */
let history: SystemStats[] = [];
onTopic("system.stats", (data) => {
  history = data ? [...history.slice(1 - LENGTH), data as SystemStats] : [];
});

function useStats() {
  const { want, status } = useLink();
  const [, update] = useState(0);
  useEffect(() => {
    const off = onTopic("system.stats", () => update((n) => n + 1));
    const done = want("system.stats");
    return () => {
      off();
      done();
    };
  }, [want]);
  return { stats: getTopic("system.stats"), history, live: status.state === "connected" };
}

interface Props {
  options?: Options;
  kind: SystemKind;
  size: Size;
  width: number;
  height: number;
}

/** The CPU's or GPU's temperature, when the PC has one. */
const tempOf = (k: "cpu" | "gpu" | "ram", stats?: SystemStats) => {
  const c = k === "cpu" ? stats?.cpuTemp : k === "gpu" ? stats?.gpuTemp : null;
  return typeof c === "number" ? c : null;
};
/** "GPU 53°": the short name, with the temperature when asked for and known. */
const shortName = (t: (key: string) => string, k: "cpu" | "gpu" | "ram", stats: SystemStats | undefined, temps: boolean) => {
  const c = temps ? tempOf(k, stats) : null;
  return c === null ? t(`deck.system.${k}`) : `${t(`deck.system.${k}`)} ${c}°`;
};

const percent = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `${v}%`);

function Ring({ value, size, color, children }: { value: number; size: number; color: string; children?: ReactNode }) {
  const s = useS();
  const tile = useTile();
  const stroke = Math.max(5, size * 0.1);
  const r = (size - stroke) / 2;
  const around = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={tile.fill} strokeWidth={stroke} fill="none" />
        {value > 0 && (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={[(around * Math.min(100, value)) / 100, around]}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            fill="none"
          />
        )}
      </Svg>
      <View style={s.center}>{children}</View>
    </View>
  );
}

/** Lines over the last minute, filling the space they are given. */
export function Graph({ lines, max, shade = 0.2 }: { lines: { values: number[]; color: string }[]; max: number; /** Under each line. */ shade?: number }) {
  const s = useS();
  const [box, setBox] = useState({ w: 0, h: 0 });
  return (
    <View style={s.graph} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {box.w > 0 && (
        <Svg width={box.w} height={box.h}>
          {lines.map(({ values, color }) => {
            // Room for the line's own thickness at the top and the bottom.
            const path = graphPath(values, max, box.w, box.h - 2, LENGTH);
            return (
              path && [
                <Path key={`${color}a`} d={path.area} y={1} fill={color} fillOpacity={shade} />,
                <Path key={`${color}l`} d={path.line} y={1} stroke={color} strokeWidth={2} strokeLinejoin="round" fill="none" />,
              ]
            );
          })}
        </Svg>
      )}
    </View>
  );
}

function Bar({ value, color }: { value: number; color: string }) {
  const s = useS();
  return (
    <View style={s.track}>
      <View style={[s.bar, { width: `${Math.min(100, Math.max(0, value))}%`, backgroundColor: color }]} />
    </View>
  );
}

function Speed({ up, value, color, big }: { up?: boolean; value: number | undefined; color: string; big?: boolean }) {
  const s = useS();
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <View style={s.speed}>
      <Icon size={big ? 18 : 15} strokeWidth={2.5} color={color} />
      <T style={[big ? s.value : s.small, s.shrink]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {value === undefined ? "–" : rate(value, language)}
      </T>
    </View>
  );
}

/** CPU, GPU and memory: one percentage each. */
function Usage({ kind, size, width, height, stats, past }: Props & { kind: "cpu" | "gpu" | "ram"; stats?: SystemStats; past: SystemStats[] }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const color = tile.tint(SYSTEM_COLORS[kind]);
  const value = stats?.[kind];
  const name = t(`deck.widgets.${kind}`);
  const detail =
    kind === "ram" && stats
      ? t("deck.system.of", { used: bytes(stats.ramUsed, language), total: bytes(stats.ramTotal, language) })
      : tempOf(kind, stats) !== null
        ? t("deck.system.temp", { c: tempOf(kind, stats) })
        : null;
  if (size === "1x1") {
    const ring = Math.min(width, height) - 24;
    return (
      <View style={s.center}>
        <Ring value={value ?? 0} size={ring} color={color}>
          <T style={[s.value, { fontSize: Math.round(ring * 0.24) }]} maxFontSizeMultiplier={1}>
            {percent(value)}
          </T>
          <T style={[s.sub, { fontSize: Math.max(11, Math.round(ring * 0.14)) }]} maxFontSizeMultiplier={1}>
            {shortName(t, kind, stats, true)}
          </T>
        </Ring>
      </View>
    );
  }
  const graph = <Graph max={100} lines={[{ values: past.map((p) => p[kind] ?? 0), color }]} />;
  return (
    <View style={s.pad}>
      <View style={s.head}>
        <View style={s.grow}>
          <T style={[s.title, { color }]} numberOfLines={1}>
            {name}
          </T>
          {detail && (
            <T style={s.sub} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {detail}
            </T>
          )}
        </View>
        <T style={[s.value, size === "2x2" && s.valueBig]}>{percent(value)}</T>
      </View>
      {graph}
    </View>
  );
}

function Network({ size, stats, past }: Props & { stats?: SystemStats; past: SystemStats[] }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const down = tile.tint(SYSTEM_COLORS.network);
  const up = tile.accents.sessions;
  if (size === "1x1") {
    return (
      <View style={[s.pad, s.middle]}>
        <T style={[s.title, { color: down }]} numberOfLines={1}>
          {t("deck.widgets.network")}
        </T>
        <Speed value={stats?.down} color={down} />
        <Speed up value={stats?.up} color={up} />
      </View>
    );
  }
  const [downs, ups] = [past.map((p) => p.down), past.map((p) => p.up)];
  // At least 100 KB/s tall, so an idle network doesn't look busy.
  const max = Math.max(100 * 1024, ...downs, ...ups) * 1.1;
  return (
    <View style={s.pad}>
      {size === "2x2" && (
        <T style={[s.title, { color: down }]} numberOfLines={1}>
          {t("deck.widgets.network")}
        </T>
      )}
      <View style={s.head}>
        <View style={s.grow}>
          <Speed big value={stats?.down} color={down} />
        </View>
        <View style={s.grow}>
          <Speed big up value={stats?.up} color={up} />
        </View>
      </View>
      <Graph
        max={max}
        lines={[
          { values: downs, color: down },
          { values: ups, color: up },
        ]}
      />
    </View>
  );
}

type Drive = SystemStats["drives"][number];
const usedPart = (d: Drive) => Math.round((1 - d.free / d.total) * 100);

function Disk({ size, width, height, stats, past, options }: Props & { stats?: SystemStats; past: SystemStats[] }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const color = tile.tint(SYSTEM_COLORS.disk);
  const drives = orderDrives(stats?.drives ?? [], options?.drive);
  if (size === "1x1") {
    const ring = Math.min(width, height) - 24;
    const c = drives[0]?.drive;
    return (
      <View style={s.center}>
        <Ring value={c ? usedPart(c) : 0} size={ring} color={color}>
          <T style={[s.value, { fontSize: Math.round(ring * 0.24) }]} maxFontSizeMultiplier={1}>
            {percent(c && usedPart(c))}
          </T>
          <T style={[s.sub, { fontSize: Math.max(11, Math.round(ring * 0.14)) }]} maxFontSizeMultiplier={1}>
            {drives[0]?.name ?? t("deck.widgets.disk")}
          </T>
        </Ring>
      </View>
    );
  }
  const big = size === "2x2";
  // As many as the tile holds: about 40 pt each, under the title and the speeds.
  const room = big ? Math.max(1, Math.floor((height - 90) / 42)) : 1;
  const rows = drives.slice(0, room);
  // One drive's own speeds, or everything's under several.
  const first = drives[0]?.drive;
  const speeds = big ? stats && { diskRead: stats.diskRead, diskWrite: stats.diskWrite } : first && { diskRead: first.read, diskWrite: first.write };
  // The last minute, where the drives leave room for it.
  const [reads, writes] = [past.map((p) => p.diskRead), past.map((p) => p.diskWrite)];
  const graph = big && rows.length * 42 < height - 150 && (
    <Graph
      max={Math.max(1024 * 1024, ...reads, ...writes) * 1.1}
      lines={[
        { values: reads, color },
        { values: writes, color: tile.accents.sessions },
      ]}
    />
  );
  return (
    <View style={[s.pad, graph ? s.parts : s.spread]}>
      {big && (
        <T style={[s.title, { color }]} numberOfLines={1}>
          {t("deck.widgets.disk")}
        </T>
      )}
      <View style={s.drives}>
        {rows.map(({ name, drive: d }) => (
          <View key={name} style={s.drive}>
            <View style={s.head}>
              <T style={[s.title, s.grow]}>{name}</T>
              <T style={s.sub} numberOfLines={1}>
                {d ? t("deck.system.free", { size: bytes(d.free, language) }) : stats ? t("deck.options.driveGone") : "–"}
              </T>
            </View>
            <Bar value={d ? usedPart(d) : 0} color={color} />
          </View>
        ))}
      </View>
      {graph}
      <View style={s.head}>
        {(["diskRead", "diskWrite"] as const).map((k) => (
          <View key={k} style={s.grow}>
            <T style={s.sub} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {t(`deck.system.${k}`)} <T style={s.small}>{speeds ? rate(speeds[k], language) : "–"}</T>
            </T>
          </View>
        ))}
      </View>
    </View>
  );
}

/** All of it in one tile. */
function Overview({ size, width, height, stats, past, options }: Props & { stats?: SystemStats; past: SystemStats[] }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const kinds = ["cpu", "gpu", "ram"] as const;
  if (size === "1x1") {
    return (
      <View style={[s.pad, s.middle, s.bars]}>
        {kinds.map((k) => (
          <View key={k} style={s.mini}>
            <View style={s.head}>
              <T style={[s.sub, s.grow, s.tiny]} maxFontSizeMultiplier={1}>
                {shortName(t, k, stats, options?.temps === true)}
              </T>
              <T style={[s.small, s.tiny]} maxFontSizeMultiplier={1}>
                {percent(stats?.[k])}
              </T>
            </View>
            <Bar value={stats?.[k] ?? 0} color={tile.paint(SYSTEM_COLORS[k])} />
          </View>
        ))}
      </View>
    );
  }
  const big = size === "2x2";
  const drives = stats?.drives.slice(0, 1) ?? [];
  const ring = Math.floor(Math.min((width - 24 - 20) / 3, big ? height * 0.36 : height - 24));
  return (
    <View style={[s.pad, big ? s.parts : s.middle]}>
      <View style={s.rings}>
        {kinds.map((k) => (
          <Ring key={k} value={stats?.[k] ?? 0} size={ring} color={tile.paint(SYSTEM_COLORS[k])}>
            <T style={[s.value, { fontSize: Math.round(ring * 0.22) }]} maxFontSizeMultiplier={1}>
              {percent(stats?.[k])}
            </T>
            <T style={[s.sub, { fontSize: Math.max(11, Math.round(ring * 0.15)) }]} maxFontSizeMultiplier={1}>
              {shortName(t, k, stats, options?.temps === true)}
            </T>
          </Ring>
        ))}
      </View>
      {big && <Graph max={100} lines={kinds.map((k) => ({ values: past.map((p) => p[k] ?? 0), color: tile.paint(SYSTEM_COLORS[k]) }))} shade={0.08} />}
      {big && (
        <View style={s.lines}>
          {/* A column as wide as its longest name, so none is cut. */}
          <View style={s.lineNames}>
            {[t("deck.widgets.network"), ...drives.map((d) => d.name)].map((name) => (
              <View key={name} style={s.line}>
                <T style={s.sub} numberOfLines={1}>
                  {name}
                </T>
              </View>
            ))}
          </View>
          <View style={[s.grow, s.lineNames]}>
            <View style={s.line}>
              <View style={s.grow}>
                <Speed value={stats?.down} color={tile.tint(SYSTEM_COLORS.network)} />
              </View>
              <View style={s.grow}>
                <Speed up value={stats?.up} color={tile.accents.sessions} />
              </View>
            </View>
            {drives.map((d) => (
              <View key={d.name} style={s.line}>
                <T style={[s.small, s.grow]} numberOfLines={1}>
                  {t("deck.system.free", { size: bytes(d.free, language) })}
                </T>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

export function SystemWidget(props: Props) {
  const s = useS();
  const { t } = useTranslation();
  const { stats, history: past, live } = useStats();
  const { kind } = props;

  let spoken = t("sound.unavailable");
  if (stats) {
    const usage = (k: "cpu" | "gpu" | "ram") => (stats[k] === null ? null : `${t(`deck.widgets.${k}`)} ${t("sound.percent", { value: stats[k] })}`);
    const traffic = t("deck.system.spokenNetwork", { down: rate(stats.down, language), up: rate(stats.up, language) });
    const disks = orderDrives(stats.drives, props.options?.drive)
      .slice(0, props.size === "2x2" ? undefined : 1)
      .map(({ name, drive }) => `${name} ${drive ? t("deck.system.free", { size: bytes(drive.free, language) }) : t("deck.options.driveGone")}`)
      .join(", ");
    if (kind === "network") spoken = traffic;
    else if (kind === "disk") spoken = disks;
    else if (kind === "temp")
      spoken = (["cpu", "gpu"] as const)
        .map((k) => (tempOf(k, stats) === null ? null : `${t(`deck.system.${k}`)} ${t("deck.system.temp", { c: tempOf(k, stats) })}`))
        .filter(Boolean)
        .join(", ") || t("deck.system.noTemps");
    else if (kind === "system") spoken = [usage("cpu"), usage("gpu"), usage("ram"), traffic].filter(Boolean).join(", ");
    else spoken = usage(kind) ?? spoken;
  }

  return (
    <View style={[s.fill, !(live && stats) && s.dim]} accessible accessibilityLabel={`${t(`deck.widgets.${kind}`)}: ${spoken}`}>
      {kind === "system" ? (
        <Overview {...props} stats={stats} past={past} />
      ) : kind === "network" ? (
        <Network {...props} stats={stats} past={past} />
      ) : kind === "disk" ? (
        <Disk {...props} stats={stats} past={past} />
      ) : kind === "temp" ? (
        <Temps {...props} stats={stats} />
      ) : (
        <Usage {...props} kind={kind} stats={stats} past={past} />
      )}
    </View>
  );
}

/** The CPU's and GPU's temperatures, and at 2×2 each core's. */
function Temps({ size, width, height, stats, options }: Props & { stats?: SystemStats }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const [cpu, gpu] = [tempOf("cpu", stats), tempOf("gpu", stats)];
  const cores = options?.cores === false ? [] : (stats?.cpuCores ?? []);
  // Without LibreHardwareMonitor there is no CPU: say how to get one where there is room.
  const hint = stats && cpu === null && size !== "1x1" ? t("deck.system.noCpuTemp") : null;
  const reading = (k: "cpu" | "gpu", c: number | null, big: number) => (
    <View key={k} style={s.grow}>
      <T style={s.sub} numberOfLines={1}>
        {t(`deck.system.${k}`)}
      </T>
      <T style={[s.value, { fontSize: big, color: c === null ? tile.fg2 : tile.tint(heat(c)) }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1}>
        {c === null ? "–" : `${c}°`}
      </T>
    </View>
  );
  if (size === "1x1") {
    return (
      <View style={[s.pad, s.middle]}>
        {reading("cpu", cpu, Math.round(height * 0.2))}
        {reading("gpu", gpu, Math.round(height * 0.2))}
      </View>
    );
  }
  const big = size === "2x2" ? 34 : Math.round(height * 0.3);
  const cols = cores.length <= 6 ? 2 : cores.length <= 12 ? 3 : 4;
  const chip = Math.floor((width - 24 - (cols - 1) * 6) / cols);
  return (
    <View style={[s.pad, size === "2x1" && s.middle]}>
      <View style={s.head}>
        {reading("cpu", cpu, big)}
        {reading("gpu", gpu, big)}
      </View>
      {hint && (
        <T style={s.sub} numberOfLines={size === "2x2" ? 3 : 1}>
          {hint}
        </T>
      )}
      {size === "2x2" && cores.length > 0 && (
        <View style={s.cores}>
          {cores.map((c, i) => (
            <View key={i} style={[s.core, { width: chip }]}>
              <T style={[s.sub, s.tiny]} maxFontSizeMultiplier={1}>
                {i + 1}
              </T>
              <T style={[s.small, { color: tile.tint(heat(c)) }]} maxFontSizeMultiplier={1}>
                {`${c}°`}
              </T>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const useS = tileStyles((tile) => ({
  fill: { flex: 1 },
  cores: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  core: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 8, height: 24, borderRadius: 8, backgroundColor: tile.fill },
  dim: { opacity: 0.5 },
  pad: { flex: 1, padding: 12, gap: 6 },
  parts: { gap: 10 },
  middle: { justifyContent: "center" },
  spread: { justifyContent: "space-between" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  title: { ...type.subhead, fontWeight: "600", color: tile.fg },
  sub: { ...type.footnote, color: tile.fg2 },
  small: { ...type.footnote, fontWeight: "600", color: tile.fg, fontVariant: ["tabular-nums"] },
  tiny: { fontSize: 11 },
  value: { ...type.headline, color: tile.fg, fontVariant: ["tabular-nums"] },
  valueBig: { fontSize: 34 },
  graph: { flex: 1, minHeight: 0, overflow: "hidden" },
  track: { height: 6, borderRadius: 3, backgroundColor: tile.fill, overflow: "hidden" },
  bar: { height: "100%", borderRadius: 3 },
  speed: { flexDirection: "row", alignItems: "center", gap: 4 },
  drives: { gap: 10 },
  drive: { gap: 5 },
  bars: { gap: 8 },
  mini: { gap: 3 },
  rings: { flexDirection: "row", justifyContent: "space-around" },
  lines: { flexDirection: "row", gap: 12 },
  lineNames: { gap: 4 },
  // One height in both columns, with room for the largest text a tile shows.
  line: { height: 20, flexDirection: "row", alignItems: "center", gap: 8 },
}));
