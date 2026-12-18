/**
 * The Deck's grid on screen: pages swiped sideways, tiles at the places
 * grid.ts gives them. Long press to edit: the empty grid shows, and tiles
 * wiggle, can be dragged (to the edge for another page), resized from their
 * corner, removed, and tapped to set what they show (FlipCard.tsx).
 *
 * All tiles are children of one wide canvas, not of their pages, so one can
 * be dragged across pages without being remounted. Plain React Native
 * (PanResponder and Animated), no native module.
 */
import { deckColor } from "@duri/protocol";
import * as Haptics from "expo-haptics";
import { Minus, MoveDiagonal2, SlidersHorizontal } from "lucide-react-native";
import { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { useTranslation } from "react-i18next";
import { Animated, PanResponder, PixelRatio, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ColorValue, type LayoutChangeEvent } from "react-native";
import { useReduceMotion } from "@/idle/MusicPage";
import { useLink } from "@/link/LinkProvider";
import { tileStyles, type, useColors, useTile } from "@/theme";
import { cellAt, columnsFor, find, GAP, gridFor, joins, nearestSize, nextSize, pageOf, paginate, put, readingOrder, remove, resize, step, tileSize, turn, type Grid, type Item, type Join, type Page, type Size } from "./grid";
import { hasSettings } from "./options";
import { arrived, layoutFor, openSettings, savePages, setTarget, startEditing, useDeck, type Orientation } from "./store";
import { DeckContext } from "./context";
import { Tile as TileContent, useDeckButton, WIDGET_ICONS } from "./widgets";

/** A touch this long lifts a tile; a quicker move swipes the page. */
const LIFT_MS = 130;
/** And one this short that went nowhere is a tap, lifted or not. */
const TAP_MS = 350;
/** Dragging this near a side for this long turns the page. */
const EDGE = 36;
const EDGE_MS = 550;
const SPRING = { useNativeDriver: true, speed: 18, bounciness: 5 } as const;
/** Width and height are layout, which the native driver can't animate. */
const SIZE_SPRING = { useNativeDriver: false, speed: 16, bounciness: 6 } as const;
const FADE_MS = 180;
const POP_MS = 340;
/** How far the remove and settings badges stand out of the tile, off its text; little to the right, where the next tile's badge is. */
const BADGE_OUT = 8;
const BADGE_OUT_RIGHT = 3;
/** The bits a popped tile leaves, around a circle; every other one is smaller. */
const BITS = Array.from({ length: 12 }, (_, i) => ({ angle: ((i + 0.5) / 12) * 2 * Math.PI, side: i % 2 ? 6 : 10 }));

export function DeckGrid() {
  const { t } = useTranslation();
  const c = useColors();
  const s = useS();
  const deck = useDeck();
  const { editing } = deck;
  const { pc, status } = useLink();
  const window = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const [box, setBox] = useState({ w: 0, h: 0, x: 0 });
  const [page, setPage] = useState(0);
  /** The layout while a tile is dragged or resized; saved when the finger lifts. */
  const [draft, setDraft] = useState<Page[] | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [still, setStill] = useState(false);

  // From the measured box, so on a turned device everything changes at once.
  const orientation: Orientation = box.w > box.h ? "landscape" : "portrait";
  const columns = columnsFor(Math.min(window.width, window.height), Math.max(window.width, window.height));
  const cols = columns[orientation];
  const grid = useMemo(() => gridFor(box.w, box.h, cols), [box.w, box.h, cols]);
  const { pages: stored, from } = layoutFor(deck.layouts, orientation);
  const fromCols = columns[from];
  const pages = useMemo(() => {
    const fit = draft || from === orientation ? paginate(draft ?? stored, grid) : turn(stored, fromCols, grid);
    // An empty page at the end, to drop a tile on.
    if (editing && (!fit.length || fit[fit.length - 1].length)) fit.push([]);
    return fit;
  }, [draft, stored, from, fromCols, orientation, grid, editing]);
  const count = Math.max(1, pages.length);
  // In reading order, for screen readers; kept while a tile is held, as a view that changes places loses its touch.
  const order = useRef<string[]>([]);
  if (!held) order.current = pages.flatMap((p) => [...p].sort(readingOrder).map((i) => i.id));
  const tiles = pages
    .flatMap((p, on) => {
      // On whole pixels, or a joined pair shows a hairline between its parts.
      const whole = PixelRatio.roundToNearestPixel;
      // Apart while editing: they are two tiles to move.
      const joined = editing ? null : joins(p, grid.cell);
      return p.map((item) => ({ item, join: joined?.get(item.id), x: whole(on * box.w + grid.left + item.col * (grid.cell + GAP)), y: whole(grid.top + item.row * (grid.cell + GAP)) }));
    })
    .sort((a, b) => order.current.indexOf(a.item.id) - order.current.indexOf(b.item.id));
  const landing = tiles.find((p) => p.item.id === held);

  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollX = useRef(0);
  const follow = useRef<(() => void) | null>(null);
  const edge = useRef<{ side: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  /** The layout as it was when the tile was picked up. */
  const before = useRef<Page[]>([]);
  /** The cell the dragged tile is over. */
  const over = useRef<{ page: number; col: number; row: number } | null>(null);
  // Gestures outlive renders: they read the latest values here.
  const now = useRef({ pages, grid, box, count, orientation, tiles, changed: false });
  now.current = { pages, grid, box, count, orientation, tiles, changed: !!draft };

  const goTo = useCallback((to: number, animated = true) => {
    scroll.current?.scrollTo({ x: to * now.current.box.w, animated });
    setPage(to);
  }, []);

  // A new widget may be on another page. Wait for the sheet to close.
  useEffect(() => {
    if (deck.goTo === null) return;
    const to = deck.goTo;
    const timer = setTimeout(() => {
      arrived();
      goTo(to);
    }, 350);
    return () => clearTimeout(timer);
  }, [deck.goTo, goTo]);

  // Another width, or the page on screen is gone: go to one that exists.
  const width = useRef(0);
  useEffect(() => {
    if (!box.w || (width.current === box.w && page < count)) return;
    width.current = box.w;
    // After the canvas has its new width.
    const timer = setTimeout(() => goTo(Math.min(page, count - 1), false), 0);
    return () => clearTimeout(timer);
  }, [box.w, count, page, goTo]);

  // Where + adds to.
  useEffect(() => {
    if (editing) setTarget({ orientation, pages: pages.filter((p, i) => p.length || i < pages.length - 1), page, grid });
  }, [editing, orientation, pages, page, grid]);

  const clearEdge = useCallback(() => {
    if (edge.current) clearTimeout(edge.current.timer);
    edge.current = null;
  }, []);
  useEffect(() => clearEdge, [clearEdge]);

  const actions = useMemo<TileActions>(() => {
    const update = (next: Page[]) => {
      if (next === now.current.pages) return;
      now.current.pages = next;
      now.current.changed = true;
      setDraft(next);
      Haptics.selectionAsync().catch(() => {});
    };
    const save = (next: Page[]) => {
      savePages(now.current.orientation, paginate(next, now.current.grid));
      setDraft(null);
    };
    return {
      scrollX: () => scrollX.current,
      hold(id, onScroll) {
        const { pages } = now.current;
        const item = find(pages, id);
        before.current = pages;
        over.current = item ? { page: pageOf(pages, id), col: item.col, row: item.row } : null;
        follow.current = onScroll ?? null;
        setHeld(id);
      },
      drag(id, x, y, finger) {
        const { box, count, grid } = now.current;
        const item = find(before.current, id);
        if (!item) return;
        const on = Math.min(count - 1, Math.max(0, Math.round(scrollX.current / box.w)));
        const was = over.current;
        const cell = cellAt(item.size, x - on * box.w, y, grid, was?.page === on ? was : null);
        if (!was || was.page !== on || was.col !== cell.col || was.row !== cell.row) {
          over.current = { page: on, ...cell };
          // Always from the layout as it was: tiles pushed aside on the way go back.
          update(put(before.current, id, over.current, grid));
        }
        const at = finger - box.x;
        const side = at < EDGE ? -1 : at > box.w - EDGE ? 1 : 0;
        if (side === (edge.current?.side ?? 0)) return;
        clearEdge();
        if (side && on + side >= 0 && on + side < count) {
          edge.current = {
            side,
            timer: setTimeout(() => {
              edge.current = null;
              goTo(on + side);
            }, EDGE_MS),
          };
        }
      },
      drop() {
        clearEdge();
        follow.current = null;
        setHeld(null);
        if (now.current.changed) save(now.current.pages);
      },
      resizeTo(id, size) {
        const item = find(now.current.pages, id);
        if (item && item.size !== size) update(resize(before.current, id, size, now.current.grid));
      },
      open(id, x, y, width, height) {
        const size = find(now.current.pages, id)?.size;
        if (!size) return;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        host.current?.measureInWindow((left, top) => openSettings({ id, size, x: left + x - scrollX.current, y: top + y, width, height }));
      },
      set(id, size) {
        Haptics.selectionAsync().catch(() => {});
        save(resize(now.current.pages, id, size, now.current.grid));
      },
      remove(id) {
        save(remove(now.current.pages, id));
      },
      shift(id, by) {
        save(step(now.current.pages, id, by, now.current.grid));
      },
    };
  }, [clearEdge, goTo]);

  const context = useMemo(
    () => ({
      edit() {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        startEditing();
      },
      hold: setStill,
      settings(id: string) {
        const tile = now.current.tiles.find((p) => p.item.id === id);
        if (!tile) return;
        const { width, height } = tileSize(tile.item.size, now.current.grid.cell);
        actions.open(id, tile.x, tile.y, width, height);
      },
    }),
    [actions],
  );

  const host = useRef<ComponentRef<typeof View>>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    host.current?.measureInWindow((x) => setBox((b) => (b.w === w && b.h === h && b.x === x ? b : { w, h, x })));
  };

  return (
    <DeckContext.Provider value={context}>
      <View ref={host} style={s.fill} onLayout={onLayout} collapsable={false}>
        {deck.ready && box.w > 0 && (
          <ScrollView
            ref={scroll}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            scrollEnabled={!held && !still && count > 1}
            scrollEventThrottle={16}
            onScroll={(e) => {
              scrollX.current = e.nativeEvent.contentOffset.x;
              follow.current?.();
            }}
            onMomentumScrollEnd={(e) => setPage(Math.min(count - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / box.w))))}
            contentContainerStyle={{ width: box.w * count, height: box.h }}
          >
            <Pressable style={StyleSheet.absoluteFill} onLongPress={editing ? undefined : context.edit} accessible={false} />
            {editing && <Ghosts pages={count} grid={grid} width={box.w} color={c.fill} edge={c.separator} />}
            {landing && <View pointerEvents="none" style={[s.landing, tileSize(landing.item.size, grid.cell), { left: landing.x, top: landing.y, borderColor: c.brand }]} />}
            {tiles.map((p) => (
              <Tile
                key={p.item.id}
                item={p.item}
                join={p.join}
                x={p.x}
                y={p.y}
                grid={grid}
                editing={editing}
                lifted={held === p.item.id}
                away={deck.flip?.id === p.item.id}
                reduceMotion={reduceMotion}
                actions={actions}
              />
            ))}
          </ScrollView>
        )}
        {deck.ready && !editing && !tiles.length && (
          <View style={[StyleSheet.absoluteFill, s.empty]} pointerEvents="none">
            <Text style={[type.body, s.emptyText, { color: c.secondaryLabel }]}>{t("deck.empty")}</Text>
          </View>
        )}
      </View>
      {/* A fixed height, so the grid's rows don't change when the PC comes and goes. */}
      <View style={s.foot}>
        {pc && status.state === "offline" && (
          <View style={s.offline}>
            <View style={s.offlineDot} />
            <Text style={[type.footnote, { color: c.secondaryLabel }]} maxFontSizeMultiplier={1.3}>
              {t("idle.offline")}
            </Text>
          </View>
        )}
        {count > 1 && (
          <View
            style={s.dots}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={t("deck.page", { page: page + 1, count })}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(e) => goTo(Math.min(count - 1, Math.max(0, page + (e.nativeEvent.actionName === "increment" ? 1 : -1))))}
          >
            {pages.map((_, i) => (
              <View key={i} style={[s.dot, { backgroundColor: c.label, opacity: i === page ? 0.9 : 0.25 }]} />
            ))}
          </View>
        )}
      </View>
    </DeckContext.Provider>
  );
}

/** The empty grid, behind the tiles while editing: every place one can go. */
const Ghosts = memo(function Ghosts({ pages, grid, width, color, edge }: { pages: number; grid: Grid; width: number; color: ColorValue; edge: ColorValue }) {
  const s = useS();
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start();
  }, [opacity]);
  const cells = grid.rows * grid.cols;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {Array.from({ length: pages * cells }, (_, i) => (
        <View
          key={i}
          style={[
            s.ghost,
            {
              left: Math.floor(i / cells) * width + grid.left + (i % grid.cols) * (grid.cell + GAP),
              top: grid.top + (Math.floor(i / grid.cols) % grid.rows) * (grid.cell + GAP),
              width: grid.cell,
              height: grid.cell,
              backgroundColor: color,
              borderColor: edge,
            },
          ]}
        />
      ))}
    </Animated.View>
  );
});

interface TileActions {
  scrollX(): number;
  /** A tile is held; `onScroll` runs as the pages move under it. */
  hold(id: string, onScroll?: () => void): void;
  /** Its centre on the canvas, and the finger's x on the screen. */
  drag(id: string, x: number, y: number, finger: number): void;
  drop(): void;
  resizeTo(id: string, size: Size): void;
  /** Turns it over, from its place and size on the canvas. */
  open(id: string, x: number, y: number, width: number, height: number): void;
  set(id: string, size: Size): void;
  remove(id: string): void;
  /** One cell earlier or later, for screen readers. */
  shift(id: string, by: 1 | -1): void;
}

interface TileProps {
  item: Item;
  join?: Join;
  x: number;
  y: number;
  grid: Grid;
  editing: boolean;
  lifted: boolean;
  /** Turned over: FlipCard draws it meanwhile. */
  away: boolean;
  reduceMotion: boolean;
  actions: TileActions;
}

const Tile = memo(function Tile({ item, join, x, y, grid, editing, lifted, away, reduceMotion, actions }: TileProps) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const { edit } = useContext(DeckContext);
  const { id, kind, size } = item;
  const { width, height } = tileSize(size, grid.cell);
  const pos = useRef(new Animated.ValueXY({ x, y })).current;
  const scale = useRef(new Animated.Value(1)).current;
  const wiggle = useRef(new Animated.Value(0)).current;
  /** Width and height on screen: under the finger while resizing, else springing to the tile's size. */
  const frame = useRef(new Animated.ValueXY({ x: width, y: height })).current;
  const fade = useRef(new Animated.Value(1)).current;
  /** 0 to 1 as a removed tile swells, bursts and is gone. */
  const burst = useRef(new Animated.Value(0)).current;
  const [popping, setPopping] = useState(false);
  const dragging = useRef(false);
  const sizing = useRef(false);
  const latest = useRef({ x, y, width, height, size, cell: grid.cell, reduceMotion });
  latest.current = { x, y, width, height, size, cell: grid.cell, reduceMotion };

  const settle = useCallback(() => {
    const to = latest.current;
    if (to.reduceMotion) pos.setValue({ x: to.x, y: to.y });
    else Animated.spring(pos, { toValue: { x: to.x, y: to.y }, ...SPRING }).start();
  }, [pos]);

  const settleFrame = useCallback(() => {
    const to = latest.current;
    if (to.reduceMotion) frame.setValue({ x: to.width, y: to.height });
    else Animated.spring(frame, { toValue: { x: to.width, y: to.height }, ...SIZE_SPRING }).start();
  }, [frame]);

  // Another grid (a turned device) places tiles at once; other moves glide.
  const placedOn = useRef(grid);
  useEffect(() => {
    if (dragging.current) return;
    if (placedOn.current !== grid) {
      placedOn.current = grid;
      pos.setValue({ x, y });
      frame.setValue({ x: latest.current.width, y: latest.current.height });
    } else settle();
  }, [x, y, grid, pos, frame, settle]);

  // Another size: the frame springs to it, and what it shows fades in.
  const shown = useRef(size);
  useLayoutEffect(() => {
    if (shown.current === size) return;
    shown.current = size;
    if (!sizing.current) settleFrame();
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start();
  }, [size, fade, settleFrame]);

  useEffect(() => {
    if (!editing || reduceMotion || lifted || popping || away) return;
    const swing = (toValue: number, duration: number) => Animated.timing(wiggle, { toValue, duration, useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([swing(1, 110), swing(-1, 220), swing(0, 110)]));
    // Not all in step.
    const timer = setTimeout(() => loop.start(), Math.random() * 260);
    return () => {
      clearTimeout(timer);
      loop.stop();
      wiggle.setValue(0);
    };
  }, [editing, reduceMotion, lifted, popping, away, wiggle]);

  const settable = hasSettings(kind);
  const open = useCallback(() => {
    const { x, y, width, height } = latest.current;
    if (settable) actions.open(id, x, y, width, height);
  }, [actions, id, settable]);

  const mover = useMemo(() => {
    let began = 0;
    let furthest = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let from = { x: 0, y: 0, scroll: 0 };
    let finger = { dx: 0, dy: 0, x: 0 };
    const cancel = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const follow = () => {
      // The pages may scroll under the finger.
      const at = { x: from.x + finger.dx + actions.scrollX() - from.scroll, y: from.y + finger.dy };
      pos.setValue(at);
      actions.drag(id, at.x + latest.current.width / 2, at.y + latest.current.height / 2, finger.x);
    };
    const end = () => {
      cancel();
      if (!dragging.current) return;
      dragging.current = false;
      Animated.spring(scale, { toValue: 1, ...SPRING }).start();
      actions.drop();
      settle();
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // Until it lifts, the scroll view may take the touch and swipe the page.
      onPanResponderTerminationRequest: () => !dragging.current,
      onShouldBlockNativeResponder: () => false,
      onPanResponderGrant: (e) => {
        finger = { dx: 0, dy: 0, x: e.nativeEvent.pageX };
        began = Date.now();
        furthest = 0;
        timer = setTimeout(() => {
          timer = null;
          dragging.current = true;
          from = { x: latest.current.x - finger.dx, y: latest.current.y - finger.dy, scroll: actions.scrollX() };
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          Animated.spring(scale, { toValue: 1.06, ...SPRING }).start();
          actions.hold(id, follow);
        }, LIFT_MS);
      },
      onPanResponderMove: (e, g) => {
        finger = { dx: g.dx, dy: g.dy, x: e.nativeEvent.pageX };
        furthest = Math.max(furthest, Math.hypot(g.dx, g.dy));
        if (dragging.current) follow();
        else if (Math.hypot(g.dx, g.dy) > 10) cancel();
      },
      onPanResponderRelease: () => {
        end();
        if (furthest < 8 && Date.now() - began < TAP_MS) open();
      },
      onPanResponderTerminate: end,
    });
  }, [actions, id, pos, scale, settle, open]);

  const corner = useMemo(() => {
    let from = { width: 0, height: 0 };
    let moved = false;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        from = { width: latest.current.width, height: latest.current.height };
        moved = false;
        sizing.current = true;
        actions.hold(id);
      },
      onPanResponderMove: (_, g) => {
        moved ||= Math.hypot(g.dx, g.dy) > 8;
        if (!moved) return;
        // The corner stays under the finger, from a little under 1×1 to a little over 2×2.
        const { cell } = latest.current;
        const within = (v: number) => Math.min(tileSize("2x2", cell).width * 1.06, Math.max(cell * 0.92, v));
        const to = { x: within(from.width + g.dx), y: within(from.height + g.dy) };
        frame.setValue(to);
        actions.resizeTo(id, nearestSize(to.x, to.y, cell));
      },
      onPanResponderRelease: () => {
        sizing.current = false;
        settleFrame();
        actions.drop();
        // A tap steps through the sizes.
        if (!moved) actions.set(id, nextSize(latest.current.size));
      },
      onPanResponderTerminate: () => {
        sizing.current = false;
        settleFrame();
        actions.drop();
      },
    });
  }, [actions, id, frame, settleFrame]);

  const button = useDeckButton(item.button);
  const name = kind === "button" ? (button?.name ?? t("deck.deleted")) : t(`deck.widgets.${kind}`);
  const tint = kind === "button" ? deckColor(button?.color ?? "") : WIDGET_ICONS[kind].color;
  const pop = () => {
    if (popping) return;
    setPopping(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    // Removed whether or not the animation got to its end.
    Animated.timing(burst, { toValue: 1, duration: reduceMotion ? FADE_MS : POP_MS, useNativeDriver: true }).start(() => actions.remove(id));
  };
  const popStyle = reduceMotion
    ? { opacity: burst.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }
    : {
        opacity: burst.interpolate({ inputRange: [0, 0.35, 0.6, 1], outputRange: [1, 1, 0, 0] }),
        transform: [{ scale: burst.interpolate({ inputRange: [0, 0.35, 0.6, 1], outputRange: [1, 1.1, 0.5, 0.5] }) }],
      };
  // Not past the top of the page, where they would be cut.
  const badgeUp = -Math.min(BADGE_OUT, grid.top);
  const rotate = wiggle.interpolate({ inputRange: [-1, 1], outputRange: size === "1x1" ? ["-1.4deg", "1.4deg"] : ["-0.7deg", "0.7deg"] });
  return (
    <Animated.View pointerEvents={popping ? "none" : "auto"} style={[s.tile, { zIndex: lifted ? 2 : 1, opacity: away ? 0 : 1, transform: [...pos.getTranslateTransform(), { scale }, { rotate }] }]}>
      {/* Its own view: one view can't mix native and layout animations. */}
      <Animated.View style={{ width: frame.x, height: frame.y }}>
        <Animated.View style={[s.fill, popStyle]}>
          <Pressable
            onLongPress={edit}
            accessible={false}
            style={[s.card, join && (join.part === "top" ? [s.joinTop, !join.plain && s.overlap] : s.joinBottom)]}
            pointerEvents={editing ? "none" : "auto"}
            accessibilityElementsHidden={editing}
            importantForAccessibility={editing ? "no-hide-descendants" : "auto"}
          >
            {/* At its full size, in the middle: the frame uncovers it. */}
            <Animated.View style={{ width, height: join?.part === "top" ? height + GAP + 1 : height, opacity: fade }}>
              <TileContent item={item} width={width} height={height} join={join} />
            </Animated.View>
          </Pressable>
          {editing && (
            <>
              <View
                {...mover.panHandlers}
                style={StyleSheet.absoluteFill}
                accessible
                accessibilityLabel={t("deck.tile", { name, size: size.replace("x", "×") })}
                accessibilityHint={settable ? t("deck.options.hint") : undefined}
                accessibilityActions={[
                  ...(settable ? [{ name: "activate", label: t("deck.options.open") }] : []),
                  { name: "earlier", label: t("deck.earlier") },
                  { name: "later", label: t("deck.later") },
                  { name: "size", label: t("deck.resize") },
                  { name: "remove", label: t("deck.remove", { name }) },
                ]}
                onAccessibilityAction={(e) => {
                  const action = e.nativeEvent.actionName;
                  if (action === "activate") open();
                  else if (action === "earlier") actions.shift(id, -1);
                  else if (action === "later") actions.shift(id, 1);
                  else if (action === "size") actions.set(id, nextSize(size));
                  else if (action === "remove") pop();
                }}
              />
              {/* Says the tile can be tapped; the tap is the tile's. */}
              {settable && (
                <View pointerEvents="none" style={[s.handle, s.settingsAt]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                  <View style={[s.badge, { transform: [{ translateX: BADGE_OUT_RIGHT }, { translateY: badgeUp }] }]}>
                    <SlidersHorizontal size={14} strokeWidth={2.5} color={tile.solid} />
                  </View>
                </View>
              )}
              <Pressable onPress={pop} hitSlop={BADGE_OUT} style={[s.handle, s.removeAt]} accessibilityRole="button" accessibilityLabel={t("deck.remove", { name })}>
                <View style={[s.badge, { transform: [{ translateX: -BADGE_OUT }, { translateY: badgeUp }] }]}>
                  <Minus size={16} strokeWidth={3} color={tile.solid} />
                </View>
              </Pressable>
              <View {...corner.panHandlers} style={[s.handle, s.resizeAt]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <View style={s.badge}>
                  <MoveDiagonal2 size={15} strokeWidth={2.5} color={tile.solid} />
                </View>
              </View>
            </>
          )}
        </Animated.View>
        {popping && !reduceMotion && <Burst progress={burst} width={width} height={height} color={tile.paint(tint)} />}
      </Animated.View>
    </Animated.View>
  );
});

/** The bits flying off a popped tile, from inside its edge to a little outside. */
function Burst({ progress, width, height, color }: { progress: Animated.Value; width: number; height: number; color: string }) {
  const s = useS();
  const along = (from: number, to: number) => progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [from, from, to] });
  const opacity = progress.interpolate({ inputRange: [0, 0.34, 0.36, 0.7, 1], outputRange: [0, 0, 1, 1, 0] });
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.burst]}>
      {BITS.map(({ angle, side }) => {
        const x = (Math.cos(angle) * width) / 2;
        const y = (Math.sin(angle) * height) / 2;
        return (
          <Animated.View
            key={angle}
            style={{
              position: "absolute",
              width: side,
              height: side,
              borderRadius: side / 2,
              backgroundColor: color,
              opacity,
              transform: [{ translateX: along(x * 0.45, x * 1.15) }, { translateY: along(y * 0.45, y * 1.15) }, { scale: along(1, 0.4) }],
            }}
          />
        );
      })}
    </View>
  );
}

const useS = tileStyles((tile) => ({
  fill: { flex: 1 },
  tile: { position: "absolute", left: 0, top: 0 },
  card: { flex: 1, backgroundColor: tile.bg, borderRadius: 22, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  // Over the gap, to meet the tile below.
  joinTop: { marginBottom: -GAP, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, justifyContent: "flex-start" },
  // A little under it: where they only touch, a hairline of the tiles' own colour shows.
  overlap: { marginBottom: -GAP - 1 },
  joinBottom: { borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  burst: { alignItems: "center", justifyContent: "center" },
  ghost: { position: "absolute", borderRadius: 22, borderWidth: 1 },
  landing: { position: "absolute", borderRadius: 22, borderWidth: 2 },
  // 44 pt to touch, inside the tile (Android doesn't deliver touches outside a view).
  handle: { position: "absolute", width: 44, height: 44 },
  removeAt: { left: 0, top: 0, alignItems: "flex-start", justifyContent: "flex-start" },
  settingsAt: { right: 0, top: 0, alignItems: "flex-end", justifyContent: "flex-start" },
  resizeAt: { right: 0, bottom: 0, padding: 4, alignItems: "flex-end", justifyContent: "flex-end" },
  badge: { width: 26, height: 26, borderRadius: 13, backgroundColor: tile.fg, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", justifyContent: "center", padding: 40 },
  emptyText: { textAlign: "center" },
  foot: { height: 32, justifyContent: "center" },
  dots: { alignSelf: "center", flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  offline: { position: "absolute", left: 20, top: 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: 6 },
  offlineDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: tile.accents.stop },
}));
