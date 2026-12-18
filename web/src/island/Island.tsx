import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import type { ReactNode, Ref } from "react";
import s from "./island.module.css";

export interface Size {
  w: number;
  h: number;
}
/** The app's own springs (src/design/motion.ts). */
const morph: Transition = { type: "spring", visualDuration: 0.42, bounce: 0.24 };
const settle: Transition = { type: "spring", visualDuration: 0.34, bounce: 0.08 };

const radius = ({ h }: Size) => (h < 50 ? h / 2 : h < 150 ? Math.min(30, h / 2) : 34);

interface Props {
  size: Size;
  /** Names the content, so a new one fades in. */
  view: string;
  tint?: string;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/** The black shape that changes size around its content. */
export function Island({ size, view, tint, children, ref }: Props) {
  const still = useReducedMotion();
  const open = size.h > 50;
  return (
    <motion.div
      ref={ref}
      className={s.island}
      data-open={open}
      initial={false}
      animate={{ width: size.w, height: size.h, borderRadius: radius(size) }}
      transition={still ? { duration: 0 } : open ? morph : settle}
    >
      <div
        className={s.tint}
        style={tint ? { opacity: open ? 1 : 0, background: `radial-gradient(120% 130% at 0 0, color-mix(in srgb, ${tint} 38%, transparent), transparent 62%)` } : undefined}
      />
      <AnimatePresence initial={false}>
        <motion.div
          key={view}
          className={s.layer}
          style={{ width: size.w, height: size.h }}
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1, transition: { duration: 0.2, delay: 0.05 } }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}
