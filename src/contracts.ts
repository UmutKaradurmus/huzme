/** Contracts between the app and the outer layers. Each layer exports a factory returning one of these. */
import type { Color, Mode, Run } from './core/types';

/** 0 = low, 1 = medium, 2 = high. */
export type Quality = 0 | 1 | 2;
export type Lang = 'tr' | 'en';
export type Screen = 'menu' | 'levels' | 'playing' | 'paused' | 'result' | 'unsupported' | 'crashed';

/** What just happened, for sound and visual effects. */
export type GameEvent =
  /** A piece moved one notch. `step` is its new orientation 0..7. */
  | { type: 'turn'; step: number; x: number; y: number }
  /** A crystal now has exactly its colour. `awake` crystals of `total` are lit. */
  | { type: 'crystal_on'; color: Color; awake: number; total: number; x: number; y: number }
  | { type: 'crystal_off'; color: Color; x: number; y: number }
  /** Light fell on something that must stay dark. */
  | { type: 'sleeper_hit'; x: number; y: number }
  | { type: 'solved'; perfect: boolean }
  | { type: 'chamber_enter' }
  | { type: 'skip' }
  | { type: 'hint' }
  /** The watch has less than ten seconds of oil left; sent once per second. */
  | { type: 'oil_low'; seconds: number }
  | { type: 'gameover' };

/** src/render/index.ts → createRenderer(canvas, { reducedMotion }). Throws Error('webgl2-unavailable'). */
export interface Renderer {
  /** CSS pixel size, devicePixelRatio and the space the HUD needs at the top and bottom (CSS px). */
  resize(cssWidth: number, cssHeight: number, dpr: number, top: number, bottom: number): void;
  setQuality(q: Quality): void;
  /** Show another chamber; `fade` plays the opening. */
  setRun(run: Run, fade: boolean): void;
  consume(events: readonly GameEvent[]): void;
  render(run: Run, dt: number, view: View): void;
  /** CSS pixel → cell coordinates (fractional; the centre of cell 0,0 is 0,0). */
  screenToCell(cssX: number, cssY: number): { x: number; y: number };
  /** Cell coordinates → CSS pixel. */
  cellToScreen(x: number, y: number): { x: number; y: number };
  setReducedMotion(on: boolean): void;
  /** False while the browser has taken the graphics context away. */
  readonly ready: boolean;
  destroy(): void;
}

export interface View {
  /** Piece index under the pointer or keyboard focus, or -1. */
  focus: number;
  /** Piece to turn and the orientation it should get, or null. */
  hint: { piece: number; turn: number } | null;
  /** 1 bright … 0 out of oil. */
  lampLevel: number;
  /** Behind a menu: dim and out of focus. */
  backdrop: boolean;
}

export type UiSound = 'hover' | 'click';

/** src/audio/index.ts → createAudio(). Must be a safe no-op when WebAudio is missing. */
export interface GameAudio {
  /** Call from a user gesture. */
  unlock(): void;
  consume(events: readonly GameEvent[]): void;
  /** 0..1: share of awake crystals; opens up the ambience. */
  setGlow(v: number): void;
  setMuted(m: boolean): void;
  readonly muted: boolean;
  suspend(): void;
  resume(): void;
  ui(sound: UiSound): void;
  destroy(): void;
}

/** Everything a server needs to replay a run (see src/core/replay.ts). `score` is only for display: never trust it. */
export interface RunRecord {
  rules: number;
  mode: Exclude<Mode, 'journey'>;
  day: string | null;
  seed: number;
  score: number;
  /** Base64 of the recorded turns. */
  data: string;
}

/** postMessage contract with the embedding page. */
export type EmbedInMessage =
  | { target: 'huzme'; type: 'pause' | 'resume' }
  | { target: 'huzme'; type: 'mute'; muted: boolean }
  /** Sent by the host in reply to 'ready' when it can take scores. */
  | { target: 'huzme'; type: 'host'; leaderboard: boolean };
export type EmbedOutMessage =
  | { source: 'huzme'; type: 'ready' }
  | { source: 'huzme'; type: 'gameover'; score: number; solved: number }
  | ({ source: 'huzme'; type: 'submit' } & RunRecord);
