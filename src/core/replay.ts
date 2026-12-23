import { createRun, MAX_TICKS, next, skip, tick, turn } from './run';
import type { Mode, Run } from './types';

/**
 * A run is a seed plus the player's turns and their timing, so replaying them reproduces the score exactly.
 *
 * Byte stream, one record after another: [ticks since the last record: LEB128] [group << 3 | turn 1..7]
 * A turn of 0 is special: group 0 only lets time pass (end of the watch), group 1 skips a chamber.
 * Walking into the next chamber is not recorded: it takes no time and there is nothing else to do.
 *
 * Bump RULES_VERSION with every change that can alter a run (scores, generator, chamber specs, random numbers).
 */
export const RULES_VERSION = 1;
export const MAX_RECORDING = 40_000;
export type ScoredMode = Exclude<Mode, 'journey'>;

const WAIT = 0;
const SKIP = 1 << 3;

export class Recorder {
  private readonly bytes: number[];
  private last: number;

  /** Pass an unfinished recording and the ticks it covers to continue it. */
  constructor(bytes: Uint8Array = new Uint8Array(), last = 0) { this.bytes = [...bytes]; this.last = last; }

  turn(run: Run, group: number, delta: number): void { this.push(run, group << 3 | delta); }
  skip(run: Run): void { this.push(run, SKIP); }

  finish(run: Run): Uint8Array {
    if (run.ticks > this.last) this.push(run, WAIT);
    return Uint8Array.from(this.bytes);
  }

  private push(run: Run, code: number): void {
    let n = run.ticks - this.last;
    this.last = run.ticks;
    while (n > 127) { this.bytes.push((n & 127) | 128); n >>>= 7; }
    this.bytes.push(n, code);
  }
}

export interface ReplayResult {
  score: number;
  /** Chambers solved. */
  solved: number;
  /** Of those, with the fewest possible moves. */
  perfect: number;
  ticks: number;
}

/**
 * Runs a recording to its end. Returns null when it is malformed, too long or does not end in a finished run.
 * `cancelled` is asked between records, so that a server can enforce a time budget.
 */
export function replay(mode: ScoredMode, seed: number, data: Uint8Array, cancelled?: () => boolean): ReplayResult | null {
  const run = restore(mode, seed, data, cancelled);
  if (!run || run.phase !== 'over') return null;
  return { score: run.score, solved: run.solved, perfect: run.perfect, ticks: run.ticks };
}

/** The run as it stood when the recording was made, finished or not. */
export function restore(mode: ScoredMode, seed: number, data: Uint8Array, cancelled?: () => boolean): Run | null {
  if (data.length > MAX_RECORDING) return null;
  const run = createRun(mode, seed);
  let i = 0;
  while (i < data.length) {
    if (cancelled?.() || !(run.phase === 'playing' || next(run))) return null;
    const before = run.ticks;
    let wait = 0;
    for (let shift = 0; ; shift += 7) {
      if (i >= data.length || shift > 21) return null;
      const b = data[i++]!;
      wait |= (b & 127) << shift;
      if (b < 128) {
        // One way to write a number: no padding with empty groups.
        if (b === 0 && shift > 0) return null;
        break;
      }
    }
    if (i >= data.length || run.ticks + wait > MAX_TICKS) return null;
    for (; wait > 0; wait--) {
      if (run.phase !== 'playing') return null;
      tick(run);
    }
    const code = data[i++]!;
    if (code === WAIT) {
      if (run.ticks === before) return null;
      continue;
    }
    if (!(code === SKIP ? skip(run) : turn(run, code >> 3, code & 7))) return null;
  }
  return run;
}

