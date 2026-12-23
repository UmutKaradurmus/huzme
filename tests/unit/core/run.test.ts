import { describe, expect, it } from 'vitest';
import {
  DAILY_CHAMBERS, MAX_TICKS, OPENING, SKIP_COST, TICKS, WATCH_OIL, WATCH_OIL_MAX,
  canSkip, canTurn, chamberBoard, createRun, groupCount, journeyBoard,
  next, skip, solve, stars, tick, trace, turn, type Run,
} from '../../../src/core';

function advance(run: Run, ticks: number): void {
  for (let i = 0; i < ticks; i++) tick(run);
}

function finishChamber(run: Run): void {
  const answer = solve(run.board, run.turns, groupCount(run.board));
  expect(answer).not.toBeNull();
  for (const [group, delta] of answer!.deltas.entries()) {
    if (delta !== 0) expect(turn(run, group, delta)).toBe(true);
  }
  expect(run.trace.solved).toBe(true);
}

function snapshot(run: Run): string {
  return JSON.stringify(run);
}

describe('run clock and controls', () => {
  it('uses the documented 60 Hz clock and oil limits', () => {
    expect(TICKS).toBe(60);
    expect(OPENING).toBe(30);
    expect(WATCH_OIL).toBe(6000);
    expect(WATCH_OIL_MAX).toBe(7200);
    expect(SKIP_COST).toBe(900);
    expect(DAILY_CHAMBERS).toBe(3);
  });

  it('initialises each mode with the correct board and counters', () => {
    for (const mode of ['journey', 'daily', 'watch'] as const) {
      const run = createRun(mode, 1);
      expect(run).toMatchObject({
        mode, seed: 1, index: 0, phase: 'playing', moves: 0,
        lastGroup: -1, ticks: 0, chamberTicks: 0, solved: 0,
        perfect: 0, score: 0, gained: 0, oilGained: 0,
        oil: mode === 'watch' ? 6000 : 0,
      });
      expect(run.board).toEqual(chamberBoard(mode, 1, 0));
      expect(run.turns).toEqual(run.board.pieces.map((p) => p.turn));
      expect(run.trace).toEqual(trace(run.board, run.turns));
      expect(run.trace.solved).toBe(false);
      expect(next(run)).toBe(false);
      expect(canTurn(run, 0)).toBe(false);
      expect(canSkip(run)).toBe(false);
    }
  });

  it('charges the opening to the clock and unlocks precisely at tick 30', () => {
    const run = createRun('watch', 1);
    advance(run, 29);
    const before = snapshot(run);
    expect(canTurn(run, 0)).toBe(false);
    expect(turn(run, 0, 1)).toBe(false);
    expect(skip(run)).toBe(false);
    expect(snapshot(run)).toBe(before);
    tick(run);
    expect(run.ticks).toBe(30);
    expect(run.chamberTicks).toBe(30);
    expect(run.oil).toBe(5970);
    expect(canTurn(run, 0)).toBe(true);
    expect(canSkip(run)).toBe(true);
  });

  it('rejects unavailable groups and out-of-range rotations without mutation', () => {
    const run = createRun('journey', 1);
    advance(run, OPENING);
    const before = snapshot(run);
    for (const group of [-1, groupCount(run.board), 100]) {
      expect(canTurn(run, group)).toBe(false);
      expect(turn(run, group, 1)).toBe(false);
    }
    for (const delta of [-1, 0, 8, 9, Infinity]) {
      expect(turn(run, 0, delta)).toBe(false);
    }
    expect(snapshot(run)).toBe(before);
  });

  it('rejects fractional group indices without counting phantom moves', () => {
    const run = createRun('journey', 0);
    advance(run, OPENING);
    const before = snapshot(run);
    expect(canTurn(run, 0.5)).toBe(false);
    expect(turn(run, 0.5, 1)).toBe(false);
    expect(snapshot(run)).toBe(before);
  });

  it.each([1.5, NaN])('rejects non-integer delta %s before tracing', (delta) => {
    const run = createRun('watch', 1);
    advance(run, OPENING);

    // A dark group makes this rejection test safe even on broken builds.
    const lit = new Set(run.trace.segments.map((s) => s.to));
    const dark = run.board.pieces.find((p) =>
      p.group >= 0 && p.kind !== 'lamp' &&
      run.board.pieces.every((q, i) =>
        q.group !== p.group || (!lit.has(i) && q.kind !== 'lamp'),
      ),
    );
    expect(dark).toBeDefined();
    const before = snapshot(run);
    expect(turn(run, dark!.group, delta)).toBe(false);
    expect(snapshot(run)).toBe(before);
  });

  it('coalesces consecutive turns and counts returning to an earlier group', () => {
    const run = createRun('watch', 1);
    advance(run, OPENING);
    const initial = run.turns.slice();

    expect(turn(run, 1, 3)).toBe(true);
    expect(turn(run, 1, 5)).toBe(true);
    expect(run.moves).toBe(1);
    expect(run.turns).toEqual(initial);
    expect(turn(run, 2, 1)).toBe(true);
    expect(run.moves).toBe(2);
    expect(turn(run, 1, 2)).toBe(true);
    expect(run.moves).toBe(3);
    expect(run.lastGroup).toBe(1);
    expect(run.ticks).toBe(OPENING);
    expect(run.trace).toEqual(trace(run.board, run.turns));
  });

  it('turns all linked members together and preserves the board definition', () => {
    const run = createRun('journey', 30);
    advance(run, OPENING);
    const original = journeyBoard(30);
    const group = run.board.pieces.find((p) =>
      p.group >= 0 && run.board.pieces.filter((q) => q.group === p.group).length > 1,
    )!.group;
    const expected = run.board.pieces.map((p) =>
      p.group === group ? (p.turn + 7) % 8 : p.turn,
    );

    expect(turn(run, group, 7)).toBe(true);
    expect(run.turns).toEqual(expected);
    expect(run.board).toEqual(original);
    expect(run.moves).toBe(1);
  });
});

describe('oil, skipping and phases', () => {
  it('expires exactly on the last tick and freezes all controls', () => {
    const run = createRun('watch', 1);
    advance(run, WATCH_OIL - 1);
    expect(run.phase).toBe('playing');
    expect(run.oil).toBe(1);
    expect(canTurn(run, 0)).toBe(true);
    tick(run);
    expect(run.phase).toBe('over');
    expect(run.oil).toBe(0);
    expect(run.ticks).toBe(6000);
    const before = snapshot(run);
    tick(run);
    expect(next(run)).toBe(false);
    expect(skip(run)).toBe(false);
    expect(turn(run, 0, 1)).toBe(false);
    expect(snapshot(run)).toBe(before);
  });

  it('requires strictly more oil than the skip price', () => {
    const run = createRun('watch', 1);
    advance(run, WATCH_OIL - SKIP_COST);
    expect(run.oil).toBe(900);
    expect(canSkip(run)).toBe(false);
    const before = snapshot(run);
    expect(skip(run)).toBe(false);
    expect(snapshot(run)).toBe(before);

    const other = createRun('watch', 1);
    advance(other, WATCH_OIL - SKIP_COST - 1);
    expect(canSkip(other)).toBe(true);
    expect(skip(other)).toBe(true);
    expect(other.oil).toBe(1);
    expect(other.index).toBe(1);
    tick(other);
    expect(other.phase).toBe('over');
  });

  it('skips without awarding points or advancing the global clock', () => {
    const run = createRun('watch', 1);
    advance(run, 60);
    expect(turn(run, 1, 1)).toBe(true);
    expect(skip(run)).toBe(true);
    expect(run).toMatchObject({
      index: 1, ticks: 60, chamberTicks: 0, oil: 5040,
      moves: 0, lastGroup: -1, score: 0, solved: 0, perfect: 0,
      phase: 'playing',
    });
    expect(run.board).toEqual(chamberBoard('watch', 1, 1));
    expect(run.turns).toEqual(run.board.pieces.map((p) => p.turn));
    expect(run.trace.solved).toBe(false);
    expect(skip(run)).toBe(false);
    expect(canTurn(run, 0)).toBe(false);
  });

  it('never consumes oil or permits skipping outside watch mode', () => {
    for (const mode of ['journey', 'daily'] as const) {
      const run = createRun(mode, 1);
      advance(run, 5000);
      expect(run.phase).toBe('playing');
      expect(run.oil).toBe(0);
      expect(run.ticks).toBe(5000);
      expect(canSkip(run)).toBe(false);
      expect(skip(run)).toBe(false);
    }
  });

  it('freezes between chambers and resets only chamber-local state on next', () => {
    const run = createRun('watch', 1);
    advance(run, 120);
    finishChamber(run);
    expect(run.phase).toBe('solved');
    const before = snapshot(run);
    advance(run, 100);
    expect(skip(run)).toBe(false);
    expect(turn(run, 0, 1)).toBe(false);
    expect(snapshot(run)).toBe(before);

    const { ticks, score, oil, solved, perfect } = run;
    expect(next(run)).toBe(true);
    expect(run).toMatchObject({
      ticks, score, oil, solved, perfect, index: 1, moves: 0,
      lastGroup: -1, chamberTicks: 0, phase: 'playing',
    });
    expect(next(run)).toBe(false);
    expect(canTurn(run, 0)).toBe(false);
    expect(run.trace.solved).toBe(false);
  });
});

describe('scoring', () => {
  it('ends journey immediately and awards stars with the hint penalty', () => {
    const run = createRun('journey', 0);
    advance(run, OPENING);
    finishChamber(run);
    expect(run).toMatchObject({
      phase: 'over', score: 0, gained: 0, solved: 1, perfect: 1,
      oilGained: 0, moves: 1,
    });
    expect(next(run)).toBe(false);
    expect(stars(3, 3, false)).toBe(3);
    expect(stars(3, 3, true)).toBe(2);
    expect(stars(4, 3, false)).toBe(2);
    expect(stars(5, 3, true)).toBe(2);
    expect(stars(6, 3, false)).toBe(1);
    expect(stars(6, 3, true)).toBe(1);
  });

  it('awards watch speed, perfect and indexed bonuses and oil', () => {
    const run = createRun('watch', 1);
    advance(run, 1200);
    const par = run.board.par;
    finishChamber(run);
    expect(run.gained).toBe(200 * par);
    expect(run.score).toBe(200 * par);
    expect(run.perfect).toBe(1);
    expect(run.oilGained).toBe((10 + 4 * par) * 60);
    expect(run.oil).toBe(4800 + run.oilGained);

    const prior = run.score;
    expect(next(run)).toBe(true);
    advance(run, 1200);
    const second = run.board.par;
    finishChamber(run);
    expect(run.gained).toBe(200 * second + 25);
    expect(run.score).toBe(prior + run.gained);
    expect(run.oilGained).toBe(Math.floor((10 + 4 * second) * 60 * 16 / 17));
  });

  it('withholds the perfect watch bonus after unnecessary moves', () => {
    const run = createRun('watch', 1);
    advance(run, 1200);
    expect(turn(run, 1, 1)).toBe(true);
    expect(turn(run, 1, 7)).toBe(true);
    finishChamber(run);
    expect(run.moves).toBeGreaterThan(run.board.par);
    expect(run.perfect).toBe(0);
    expect(run.gained).toBe(150 * run.board.par);
  });

  it('caps oil and reports only the amount actually credited', () => {
    const run = createRun('watch', 1);
    let capped = false;
    for (let i = 0; i < 5; i++) {
      advance(run, OPENING);
      const before = run.oil;
      const reward = Math.floor((10 + 4 * run.board.par) * 60 * 16 / (16 + i));
      finishChamber(run);
      expect(run.oil).toBe(Math.min(7200, before + reward));
      expect(run.oilGained).toBe(run.oil - before);
      if (run.oil === 7200) {
        capped = true;
        break;
      }
      expect(next(run)).toBe(true);
    }
    expect(capped).toBe(true);
  });

  it('scores three daily chambers and ends without an extra transition', () => {
    const run = createRun('daily', 1);
    let score = 0;
    for (let i = 0; i < 3; i++) {
      advance(run, 2700);
      finishChamber(run);
      const gained = 1000 * (i + 1) + 750 + 600;
      score += gained;
      expect(run.gained).toBe(gained);
      expect(run.score).toBe(score);
      expect(run.solved).toBe(i + 1);
      expect(run.perfect).toBe(i + 1);
      expect(run.ticks).toBe((i + 1) * 2700);
      expect(run.phase).toBe(i === 2 ? 'over' : 'solved');
      expect(next(run)).toBe(i !== 2);
    }
    expect(run.score).toBe(10050);
    const before = snapshot(run);
    tick(run);
    expect(turn(run, 0, 1)).toBe(false);
    expect(snapshot(run)).toBe(before);
  });

  it('floors the daily speed bonus and clamps the move bonus at zero', () => {
    const run = createRun('daily', 1);
    advance(run, 31);

    // Each pair restores the original orientation, alternating groups.
    for (let i = 0; i < 8; i++) {
      expect(turn(run, i % 2, 1)).toBe(true);
      expect(turn(run, i % 2, 7)).toBe(true);
    }
    finishChamber(run);
    expect(run.moves - run.board.par).toBeGreaterThanOrEqual(6);
    expect(run.gained).toBe(1000 + Math.floor(1500 * 2700 / 2731));
    expect(run.perfect).toBe(0);
  });

  it('deducts exactly 100 daily points for one excess move', () => {
    const run = createRun('daily', 1);
    advance(run, 2700);
    const answer = solve(run.board, run.turns, run.board.par)!;
    const first = answer.deltas.findIndex((d) => d !== 0);
    const other = (first + 1) % groupCount(run.board);
    expect(turn(run, other, 1)).toBe(true);
    expect(turn(run, other, 7)).toBe(true);
    finishChamber(run);
    expect(run.moves).toBe(run.board.par + 1);
    expect(run.gained).toBe(2250);
    expect(run.perfect).toBe(0);
  });
});

describe('the longest run', () => {
  it('stops the daily clock and ends the watch after one hour, both still verifiable', () => {
    const daily = createRun('daily', 1);
    for (let i = 0; i < MAX_TICKS + 500; i++) tick(daily);
    expect(daily).toMatchObject({ phase: 'playing', ticks: MAX_TICKS });
    const watch = createRun('watch', 1);
    watch.oil = MAX_TICKS * 2;
    for (let i = 0; i < MAX_TICKS + 500; i++) tick(watch);
    expect(watch).toMatchObject({ phase: 'over', ticks: MAX_TICKS });
  });
});
