/** Bit mask of light components: 1 red, 2 green, 4 blue. 7 is white. */
export type Color = number;
export const RED = 1;
export const GREEN = 2;
export const BLUE = 4;
export const WHITE = 7;

/** Directions 0..7 in steps of 45°, clockwise on screen (y points down): 0 east, 2 south, 4 west, 6 north. */
export const DX = [1, 1, 0, -1, -1, -1, 0, 1] as const;
export const DY = [0, 1, 1, 1, 0, -1, -1, -1] as const;

export type Kind =
  | 'wall'
  /** Emits `color` in direction `turn`. */
  | 'lamp'
  /** Two-sided. Its surface lies at `turn` * 22.5°. */
  | 'mirror'
  /** Half mirror: reflects like a mirror and lets the same light through. */
  | 'splitter'
  /** Coloured glass: only the components in `color` pass. */
  | 'filter'
  /** Bends red 45° left, leaves green, bends blue 45° right. */
  | 'prism'
  /** Awake when it receives exactly `color`. */
  | 'crystal'
  /** Must stay dark. */
  | 'sleeper';

export interface Piece {
  kind: Kind;
  x: number;
  y: number;
  color: Color;
  /** Orientation at the start of the chamber, 0..7. */
  turn: number;
  /** Pieces with the same group turn together; -1 cannot be turned. */
  group: number;
}

export interface Board {
  w: number;
  h: number;
  pieces: Piece[];
  /** Fewest moves that solve it (proven by the solver). */
  par: number;
}

/** One straight stretch of light. Coordinates are cell centres; `to` is the piece that stopped it, or -1 for the outer wall. */
export interface Segment {
  x0: number; y0: number; x1: number; y1: number;
  dir: number;
  color: Color;
  from: number;
  to: number;
  /** Cells travelled from the lamp up to the start of this stretch; lets the renderer pour the light in. */
  depth: number;
}

export interface Trace {
  segments: Segment[];
  /** Light received, per piece index (crystals and sleepers). */
  received: Color[];
  solved: boolean;
}

export type Mode = 'journey' | 'daily' | 'watch';
export type Phase = 'playing' | 'solved' | 'over';

export interface Run {
  mode: Mode;
  seed: number;
  /** Chamber number within the run, from 0. */
  index: number;
  board: Board;
  /** Current orientation per piece. */
  turns: number[];
  trace: Trace;
  phase: Phase;
  moves: number;
  /** Group of the current move: turning the same thing again is still one move. */
  lastGroup: number;
  /** Ticks (1/60 s) spent in this chamber and in the whole run. The clock stands still between chambers. */
  chamberTicks: number;
  ticks: number;
  /** Lamp oil left, in ticks. Only used by the watch. */
  oil: number;
  score: number;
  /** Chambers solved. */
  solved: number;
  /** Points of the last solved chamber. */
  gained: number;
  oilGained: number;
  perfect: number;
}
