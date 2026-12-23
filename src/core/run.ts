import { generate, type Spec } from './generate';
import { journeyBoard } from './levels';
import { groupCount } from './solver';
import { trace } from './trace';
import type { Board, Mode, Run } from './types';

export const TICKS = 60;
/** The doors open: nothing can be turned yet, but the clock already runs. */
export const OPENING = 30;
export const WATCH_OIL = 100 * TICKS;
export const WATCH_OIL_MAX = 120 * TICKS;
export const SKIP_COST = 15 * TICKS;
export const DAILY_CHAMBERS = 3;
/** One hour of play is the most a verifier accepts. The clock of the daily halls stops there, the watch ends. */
export const MAX_TICKS = 60 * 60 * TICKS;

const plain: Spec = { w: 7, h: 8, par: [2, 2], splitters: 0, prisms: 0, filters: 0, sleepers: 0, decoys: 1, links: 0, walls: 4 };

const DAILY: readonly Spec[] = [
  { ...plain, par: [3, 3], splitters: 1, decoys: 2 },
  { ...plain, par: [4, 5], prisms: 1, sleepers: 1, decoys: 2 },
  { ...plain, par: [5, 7], prisms: 1, splitters: 1, filters: 1, sleepers: 2, decoys: 2, links: 1, mix: true },
];

/** The watch gets harder in stages; every stage has a few faces so that it does not feel like a ladder. */
const WATCH: readonly (readonly Spec[])[] = [
  [{ ...plain, w: 6, h: 7, par: [1, 2] }, { ...plain, w: 6, h: 7 }],
  [{ ...plain }, { ...plain, par: [2, 3], splitters: 1 }, { ...plain, par: [2, 3], filters: 1 }],
  [{ ...plain, par: [3, 3], decoys: 2 }, { ...plain, par: [2, 3], prisms: 1 }, { ...plain, par: [3, 3], splitters: 1, sleepers: 1 }],
  [{ ...plain, par: [3, 4], prisms: 1, sleepers: 1 }, { ...plain, par: [3, 4], splitters: 1, links: 1, decoys: 2 }, { ...plain, par: [3, 4], splitters: 1, filters: 1, lampTurns: true }],
  [{ ...plain, par: [4, 5], prisms: 1, splitters: 1, decoys: 2 }, { ...plain, par: [3, 5], prisms: 1, mix: true, decoys: 2 }, { ...plain, par: [4, 5], splitters: 2, sleepers: 2, links: 1 }],
  [{ ...plain, par: [5, 6], prisms: 1, splitters: 1, sleepers: 2, links: 1, decoys: 2 }, { ...plain, par: [4, 6], prisms: 1, mix: true, filters: 1, sleepers: 1, decoys: 3 }],
];

function chamberSeed(seed: number, index: number): number {
  return Math.imul(seed ^ Math.imul(index + 1, 0x9e3779b1), 0x85ebca6b) >>> 0;
}

export function chamberBoard(mode: Mode, seed: number, index: number): Board {
  if (mode === 'journey') return journeyBoard(seed);
  const s = chamberSeed(seed, index);
  if (mode === 'daily') return generate(s, DAILY[Math.min(index, DAILY.length - 1)]!).board;
  const stage = WATCH[Math.min(WATCH.length - 1, Math.floor((index + 1) / 3))]!;
  return generate(s, stage[(s >>> 8) % stage.length]!).board;
}

/** `seed` is the level number for the journey. */
export function createRun(mode: Mode, seed: number): Run {
  const run: Run = {
    mode, seed, index: 0, board: { w: 0, h: 0, pieces: [], par: 0 }, turns: [],
    trace: { segments: [], received: [], solved: false }, phase: 'playing', moves: 0, lastGroup: -1,
    chamberTicks: 0, ticks: 0, oil: mode === 'watch' ? WATCH_OIL : 0, score: 0, solved: 0, gained: 0, oilGained: 0, perfect: 0,
  };
  enter(run, 0);
  return run;
}

function enter(run: Run, index: number): void {
  run.index = index;
  run.board = chamberBoard(run.mode, run.seed, index);
  run.turns = run.board.pieces.map((p) => p.turn);
  run.trace = trace(run.board, run.turns);
  run.moves = 0;
  run.lastGroup = -1;
  run.chamberTicks = 0;
  run.phase = 'playing';
}

/** Advances the clock. The watch ends when the oil does. */
export function tick(run: Run): void {
  if (run.phase !== 'playing') return;
  if (run.ticks >= MAX_TICKS) {
    if (run.mode === 'watch') run.phase = 'over';
    return;
  }
  run.chamberTicks++;
  run.ticks++;
  if (run.mode === 'watch' && (--run.oil <= 0 || run.ticks === MAX_TICKS)) run.phase = 'over';
}

export function canTurn(run: Run, group: number): boolean {
  return run.phase === 'playing' && run.chamberTicks >= OPENING && Number.isInteger(group) && group >= 0 && group < groupCount(run.board);
}

/** Turns every piece of a group by `delta` * 22.5° (lamps: 45°), 1..7. Returns false when that is not allowed now. */
export function turn(run: Run, group: number, delta: number): boolean {
  if (!canTurn(run, group) || !Number.isInteger(delta) || delta < 1 || delta > 7) return false;
  run.board.pieces.forEach((p, i) => { if (p.group === group) run.turns[i] = (run.turns[i]! + delta) % 8; });
  if (run.lastGroup !== group) run.moves++;
  run.lastGroup = group;
  run.trace = trace(run.board, run.turns);
  if (run.trace.solved) solveChamber(run);
  return true;
}

function solveChamber(run: Run): void {
  const { par } = run.board;
  const perfect = run.moves <= par;
  const quick = (points: number, half: number): number => Math.floor(points * half / (half + run.chamberTicks));
  run.solved++;
  if (perfect) run.perfect++;
  run.oilGained = 0;
  if (run.mode === 'daily') {
    run.gained = 1000 * (run.index + 1) + quick(1500, 45 * TICKS) + Math.max(0, 600 - 100 * Math.max(0, run.moves - par));
  } else if (run.mode === 'watch') {
    run.gained = 100 * par + 25 * run.index + (perfect ? 50 * par : 0) + quick(100 * par, 20 * TICKS);
    const reward = Math.floor((10 + 4 * par) * TICKS * 16 / (16 + run.index));
    run.oilGained = Math.min(WATCH_OIL_MAX - run.oil, reward);
    run.oil += run.oilGained;
  } else {
    run.gained = 0;
  }
  run.score += run.gained;
  run.phase = run.mode === 'journey' || (run.mode === 'daily' && run.index + 1 >= DAILY_CHAMBERS) ? 'over' : 'solved';
}

/** Walk on to the next chamber after solving one. */
export function next(run: Run): boolean {
  if (run.phase !== 'solved') return false;
  enter(run, run.index + 1);
  return true;
}

export function canSkip(run: Run): boolean {
  return run.mode === 'watch' && run.phase === 'playing' && run.oil > SKIP_COST && run.chamberTicks >= OPENING;
}

/** Leave a chamber unsolved, for some oil. */
export function skip(run: Run): boolean {
  if (!canSkip(run)) return false;
  run.oil -= SKIP_COST;
  enter(run, run.index + 1);
  return true;
}

/** 1..3, for the journey. */
export function stars(moves: number, par: number, hinted: boolean): number {
  return moves <= par && !hinted ? 3 : moves <= par + 2 ? 2 : 1;
}

