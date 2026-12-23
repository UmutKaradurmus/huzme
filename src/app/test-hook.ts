import type { Mode, Run } from '../core/types';
import type { Quality, Screen } from '../contracts';

/** `window.__huzme`, present only with `?test=1`. While `manual` is on, real time does not advance the run. */
export interface TestHook {
  readonly screen: Screen;
  readonly quality: Quality;
  snapshot(): Run | null;
  setManual(on: boolean): void;
  start(mode: Mode, seed: number): void;
  tick(n: number): void;
  turn(group: number, delta: number): void;
  /** Turns that solve the current chamber, as [group, delta] pairs. */
  solution(): [number, number][];
  /** Screen position of a piece in CSS pixels. */
  at(piece: number): { x: number; y: number };
}

declare global {
  interface Window { __huzme?: TestHook }
}
