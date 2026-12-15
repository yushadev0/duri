import { createContext } from "react";

/** What a widget needs from the grid around it. */
export const DeckContext = createContext<{
  /** Long press anywhere on a tile. */
  edit(): void;
  /** Keeps the pages still while a slider is dragged. */
  hold(on: boolean): void;
  /** Turns a tile over to its settings, also outside editing. */
  settings(id: string): void;
}>({ edit: () => {}, hold: () => {}, settings: () => {} });
