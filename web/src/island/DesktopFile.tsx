import { motion } from "motion/react";
import { useRef, useState, type ReactNode, type RefObject } from "react";
import s from "../sections/hero.module.css";

/** How near the island a dragged file counts as over it. */
const NEAR = 28;
export type Drag = "away" | "over" | null;

interface Props {
  island: RefObject<HTMLDivElement | null>;
  label: string;
  onDrag: (drag: Drag) => void;
  /** Dropped on the island, or just pressed. */
  onDrop: () => void;
  children: ReactNode;
}

/** A file on a desktop that can be dragged onto its island. */
export function DesktopFile({ island, label, onDrag, onDrop, children }: Props) {
  const dragged = useRef(false);
  const [held, setHeld] = useState(false);
  const over = (e: Event) => {
    const { clientX: x, clientY: y } = e as PointerEvent;
    const r = island.current!.getBoundingClientRect();
    return x > r.left - NEAR && x < r.right + NEAR && y > r.top - NEAR && y < r.bottom + NEAR;
  };
  return (
    <motion.button
      type="button"
      className={s.icon}
      data-held={held}
      aria-label={label}
      drag
      dragSnapToOrigin
      dragMomentum={false}
      dragElastic={1}
      onDragStart={() => {
        dragged.current = true;
        setHeld(true);
        onDrag("away");
      }}
      onDrag={(e) => onDrag(over(e) ? "over" : "away")}
      onDragEnd={(e) => {
        setHeld(false);
        if (over(e)) onDrop();
        else onDrag(null);
        setTimeout(() => (dragged.current = false), 0);
      }}
      onClick={() => !dragged.current && onDrop()}
    >
      {children}
    </motion.button>
  );
}
