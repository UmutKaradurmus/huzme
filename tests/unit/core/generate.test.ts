import { describe, expect, it } from 'vitest';
import {
  applyDeltas, dailySeed, decodeBoard, encodeBoard, generate,
  groupCount, solve, trace, type Board, type Spec,
} from '../../../src/core';

const base: Spec = {
  w: 6, h: 7, par: [2, 2], splitters: 0, prisms: 0, filters: 0,
  sleepers: 0, decoys: 1, links: 0, walls: 2,
};

const specs: Spec[] = [
  base,
  { ...base, par: [1, 2], splitters: 1 },
  { ...base, par: [1, 2], prisms: 1 },
  { ...base, filters: 1 },
  { ...base, links: 1, sleepers: 1 },
  { ...base, lampTurns: true, sleepers: 2 },
  { ...base, w: 7, h: 8, par: [2, 3], prisms: 1, mix: true },
  {
    ...base, w: 7, h: 8, par: [3, 4], splitters: 1,
    filters: 1, decoys: 2, sleepers: 1, links: 1,
  },
];

function validate(board: Board, label: string): void {
  const occupied = new Set<number>();
  const groups = new Set<number>();

  for (const p of board.pieces) {
    expect([p.x, p.y, p.turn, p.group, p.color].every(Number.isInteger), label)
      .toBe(true);
    expect(p.x, label).toBeGreaterThanOrEqual(0);
    expect(p.x, label).toBeLessThan(board.w);
    expect(p.y, label).toBeGreaterThanOrEqual(0);
    expect(p.y, label).toBeLessThan(board.h);
    expect(p.turn, label).toBeGreaterThanOrEqual(0);
    expect(p.turn, label).toBeLessThan(8);
    expect(p.color, label).toBeGreaterThanOrEqual(0);
    expect(p.color, label).toBeLessThanOrEqual(7);
    expect(p.group, label).toBeGreaterThanOrEqual(-1);

    const cell = p.y * board.w + p.x;
    expect(occupied.has(cell), label).toBe(false);
    occupied.add(cell);
    if (p.group >= 0) groups.add(p.group);
  }

  expect(groups.size, label).toBe(groupCount(board));
  expect(board.pieces.filter((p) => p.kind === 'lamp'), label).toHaveLength(1);
  expect(board.pieces.some((p) => p.kind === 'crystal'), label).toBe(true);
  expect(decodeBoard(encodeBoard(board)), label).toEqual(board);

  const start = board.pieces.map((p) => p.turn);
  expect(trace(board, start).solved, label).toBe(false);
  expect(board.par, label).toBeGreaterThan(0);
  expect(solve(board, start, board.par - 1), label).toBeNull();

  const answer = solve(board, start, board.par);
  expect(answer?.moves, label).toBe(board.par);
  expect(trace(board, applyDeltas(board, start, answer!.deltas)).solved, label)
    .toBe(true);
}

describe('deterministic generation', () => {
  it('pins a cross-engine seed and board fixture', () => {
    expect(dailySeed('2026-12-23')).toBe(2939359658);
    expect(encodeBoard(generate(1, base).board)).toBe(
      '672106700236071231072613700251013002000052000014000044000',
    );
  });

  it('is independent of prior generations and does not mutate its spec', () => {
    const before = JSON.stringify(specs);
    const seeds = [0, 1, -1, 0x80000000, 0xffffffff];

    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i];
      const seed = seeds[i % seeds.length];
      const first = generate(seed, spec);
      const saved = JSON.stringify(first);
      generate(seed + 12345, base);
      const again = generate(seed, spec);
      expect(again).toEqual(first);
      expect(JSON.stringify(first)).toBe(saved);
      expect(again.board).not.toBe(first.board);
      expect(again.board.pieces).not.toBe(first.board.pieces);
    }
    expect(JSON.stringify(specs)).toBe(before);
  });

  it('builds valid unsolved boards at the true minimum across feature sets', () => {
    const seen = new Set<string>();

    for (let i = 0; i < specs.length; i++) {
      for (const seed of [11, 104729, 999983]) {
        const spec = specs[i];
        const { board } = generate(seed, spec);
        const label = `spec=${i} seed=${seed}`;
        expect(board.w, label).toBe(spec.w);
        expect(board.h, label).toBe(spec.h);
        validate(board, label);
        seen.add(encodeBoard(board));
      }
    }

    expect(seen.size).toBeGreaterThan(16);
  });

  it('honours feasible feature and difficulty requests', () => {
    for (const spec of specs.slice(0, 6)) {
      const { board } = generate(17, spec);
      expect(board.par).toBeGreaterThanOrEqual(spec.par[0]);
      expect(board.par).toBeLessThanOrEqual(spec.par[1]);

      for (const kind of ['splitter', 'prism', 'filter', 'sleeper'] as const) {
        const counts = {
          splitter: spec.splitters,
          prism: spec.prisms,
          filter: spec.filters,
          sleeper: spec.sleepers,
        };
        expect(board.pieces.filter((p) => p.kind === kind)).toHaveLength(counts[kind]);
      }

      const lamp = board.pieces.find((p) => p.kind === 'lamp')!;
      expect(lamp.group >= 0).toBe(Boolean(spec.lampTurns));

      const mirrors = board.pieces.filter((p) => p.kind === 'mirror');
      const linked = mirrors.filter((p) =>
        p.group >= 0 && mirrors.some((q) => q !== p && p.group === q.group),
      );
      expect(linked).toHaveLength(2 * spec.links);
    }
  });

  it('never returns an already solved board when the range includes zero', () => {
    const spec: Spec = { ...base, par: [0, 1] };
    const { board } = generate(6, spec);
    const start = board.pieces.map((p) => p.turn);
    expect(trace(board, start).solved).toBe(false);
    expect(board.par).toBe(1);
  });

  it('produces stable unsigned daily seeds for different UTC dates', () => {
    const days = ['2024-02-28', '2024-02-29', '2024-03-01', '2026-12-23'];
    const values = days.map(dailySeed);
    expect(new Set(values).size).toBe(days.length);
    for (let i = 0; i < days.length; i++) {
      expect(values[i]).toBe(dailySeed(days[i]));
      expect(values[i] >>> 0).toBe(values[i]);
    }
  });
});
