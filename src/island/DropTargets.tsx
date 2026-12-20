import type { CSSProperties } from "react";
import type { DropTarget, Size } from "../apps/types";
import { WINDOW_WIDTH } from "./geometry";
import styles from "./DropTargets.module.css";

/** As wide as the targets need, within the island's window. */
export const targetsSize = (count: number): Size => ({ w: Math.min(600, 40 + 180 * count), h: 96 });

/** The target under the pointer, `x` from the window's left edge. The island is centred in it. */
export function targetAt(x: number, count: number): number {
  const { w } = targetsSize(count);
  const from = (WINDOW_WIDTH - w) / 2;
  return Math.max(0, Math.min(count - 1, Math.floor(((x - from) / w) * count)));
}

/** Files dragged over the island that could go to more than one place: side by side, the one under the pointer lit. */
export function DropTargets({ targets, over }: { targets: DropTarget[]; over: number }) {
  return (
    <div className={styles.targets}>
      {targets.map(({ key, label, accent, Icon }, i) => (
        <div key={key} className={styles.target} data-over={i === over} style={{ "--accent": accent } as CSSProperties}>
          <span className={styles.tile}>
            <Icon size={18} />
          </span>
          <span className={styles.label}>{label}</span>
        </div>
      ))}
    </div>
  );
}
