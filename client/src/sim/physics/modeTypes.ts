import type { SimAppProps } from "../types";
export interface ModeProps {
  /** inner drawing width/height in px (box minus chrome) */
  width: number;
  height: number;
  interactive: boolean;
  /** this mode's saved state (JSON-able) or undefined the first time */
  saved: unknown;
  /** save this mode's state (one Undo step). Call on pause/drop/slider release, never every frame */
  save: (state: unknown, label: string) => void;
  sim: SimAppProps;
}
