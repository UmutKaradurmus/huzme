import { describe, expect, it } from 'vitest';
import {
  BLUE, RED, WHITE, applyDeltas, generate, groupCount, solve, trace,
  type Board, type Kind, type Piece, type Spec,
} from '../../../src/core';

/**
 * Independent breadth-first search over the entire orientation graph.
 * No light-directed pruning, groupCount, applyDeltas or production solver.
 * A vertex stores the accumulated rotation of every group in base eight.
 */
function bruteForce(board: Board, start: readonly number[]): number | null {
  const groups = [...new Set(
    board.pieces.filter((p) => p.group >= 0).map((p) => p.group),
  )];
  if (groups.length > 4) throw new Error('Reference board exceeds four groups');

  const slots = board.pieces.map((p) => groups.indexOf(p.group));
  const size = 1 << (3 * groups.length);
  const distance = new Int16Array(size).fill(-1);
  const queue = new Uint16Array(size);
  let head = 0;
  let tail = 1;
  distance[0] = 0;
  queue[0] = 0;

  while (head < tail) {
    const state = queue[head++];
    const turns = start.map((angle, i) => {
      const slot = slots[i];
      return slot < 0 ? angle : (angle + ((state >> (3 * slot)) & 7)) % 8;
    });

    if (trace(board, turns).solved) return distance[state];

    for (let group = 0; group < groups.length; group++) {
      const shift = 3 * group;
      const mask = 7 << shift;
      const old = (state >> shift) & 7;
      for (let delta = 0; delta < 8; delta++) {
        const next = (state & ~mask) | (((old + delta) % 8) << shift);
        if (distance[next] !== -1) continue;
        distance[next] = distance[state] + 1;
        queue[tail++] = next;
      }
    }
  }
  return null;
}

function check(board: Board, start: number[], label: string): number | null {
  const original = JSON.stringify({ board, start });
  const minimum = bruteForce(board, start);
  const result = solve(board, start, 4, 100_000);

  expect(result?.moves ?? null, label).toBe(minimum);
  expect(JSON.stringify({ board, start }), label).toBe(original);

  if (minimum === null) {
    expect(result, label).toBeNull();
    return null;
  }

  expect(result, label).not.toBeNull();
  const deltas = result!.deltas;
  expect(deltas, label).toHaveLength(groupCount(board));
  expect(deltas.every((d) => Number.isInteger(d) && d >= 0 && d < 8), label)
    .toBe(true);
  expect(deltas.filter((d) => d !== 0).length, label).toBe(minimum);

  const turns = board.pieces.map((p, i) =>
    p.group < 0 ? start[i] : (start[i] + deltas[p.group]) % 8,
  );
  expect(applyDeltas(board, start, deltas), label).toEqual(turns);
  expect(trace(board, turns).solved, label).toBe(true);
  expect(solve(board, start, minimum, 100_000)?.moves, label).toBe(minimum);
  if (minimum > 0) {
    expect(solve(board, start, minimum - 1, 100_000), label).toBeNull();
  }
  return minimum;
}

function p(
  kind: Kind, x: number, y: number, turn = 0, color = 0, group = -1,
): Piece {
  return { kind, x, y, turn, color, group };
}

function make(...pieces: Piece[]): Board {
  return { w: 7, h: 7, pieces, par: 0 };
}

const base: Spec = {
  w: 7, h: 8, par: [2, 2], splitters: 0, prisms: 0, filters: 0,
  sleepers: 0, decoys: 1, links: 0, walls: 2,
};

const specs: Spec[] = [
  base,
  { ...base, par: [1, 2], splitters: 1, sleepers: 1 },
  { ...base, par: [1, 2], prisms: 1, sleepers: 2 },
  { ...base, filters: 1, lampTurns: true },
  { ...base, links: 1, decoys: 2 },
  { ...base, par: [2, 3], lampTurns: true, splitters: 1 },
  { ...base, par: [2, 3], prisms: 1, links: 1 },
  { ...base, par: [2, 3], filters: 1, sleepers: 1 },
];

describe('minimum-move solver', () => {
  it('matches exhaustive BFS on 160 seeded boards with up to four groups', () => {
    const kinds = new Set<Kind>();
    const unique = new Set<string>();
    let linked = 0;
    let turningLamps = 0;
    let fourGroups = 0;

    for (let i = 0; i < 160; i++) {
      const spec = specs[i % specs.length];
      const seed = Math.imul(i + 1, 0x9e3779b1) >>> 0;
      const { board } = generate(seed, spec);
      const label = `case=${i} seed=${seed} board=${JSON.stringify(board)}`;
      const groups = board.pieces.filter((q) => q.group >= 0).map((q) => q.group);
      const distinct = new Set(groups);

      expect(distinct.size, label).toBeLessThanOrEqual(4);
      expect(groupCount(board), label).toBe(distinct.size);
      if (distinct.size === 4) fourGroups++;
      if (groups.length > distinct.size) linked++;
      if (board.pieces.some((q) => q.kind === 'lamp' && q.group >= 0)) {
        turningLamps++;
      }
      board.pieces.forEach((q) => kinds.add(q.kind));
      unique.add(JSON.stringify(board));

      const start = board.pieces.map((q) => q.turn);
      expect(check(board, start, label), label).toBe(board.par);
    }

    expect(unique.size).toBeGreaterThanOrEqual(150);
    expect([...kinds].sort()).toEqual([
      'crystal', 'filter', 'lamp', 'mirror',
      'prism', 'sleeper', 'splitter', 'wall',
    ]);
    expect(linked).toBeGreaterThan(0);
    expect(turningLamps).toBeGreaterThan(0);
    expect(fourGroups).toBeGreaterThan(0);
  });

  it('matches BFS on random arrangements, including unreachable goals', () => {
    let state = 0x243f6a88;
    function random(n: number): number {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return Math.floor((state / 4294967296) * n);
    }

    let impossible = 0;
    for (let i = 0; i < 48; i++) {
      const cells = Array.from({ length: 25 }, (_, n) => n);
      function randomPiece(kind: Kind, color: number, group = -1): Piece {
        const cell = cells.splice(random(cells.length), 1)[0];
        return p(kind, cell % 5, Math.floor(cell / 5), random(8), color, group);
      }

      const board: Board = {
        w: 5, h: 5, par: 0,
        pieces: [
          randomPiece('lamp', WHITE, 0),
          randomPiece('mirror', 0, 1),
          randomPiece('splitter', 0, 2),
          randomPiece('mirror', 0, i % 2),
          randomPiece('filter', 1 + random(7)),
          randomPiece('prism', WHITE),
          randomPiece('crystal', 1 + random(7)),
          randomPiece('sleeper', 0),
          randomPiece('wall', 0),
        ],
      };

      const start = board.pieces.map((q) => q.turn);
      if (check(board, start, `random=${i} ${JSON.stringify(board)}`) === null) {
        impossible++;
      }
    }
    expect(impossible).toBeGreaterThan(0);
  });

  it('counts a linked pair as one move even when the second starts dark', () => {
    const b = make(
      p('lamp', 0, 1, 0, WHITE),
      p('mirror', 2, 1, 1, 0, 0),
      p('mirror', 2, 4, 1, 0, 0),
      p('crystal', 6, 4, 0, WHITE),
    );
    const start = b.pieces.map((q) => q.turn);
    expect(check(b, start, 'linked')).toBe(1);
    expect(applyDeltas(b, start, [1])).toEqual([0, 2, 2, 0]);
  });

  it('handles a lamp linked to a mirror and searches from supplied turns', () => {
    const b = make(
      p('lamp', 0, 1, 7, RED, 0),
      p('mirror', 2, 1, 1, 0, 0),
      p('crystal', 2, 5, 0, RED),
    );
    expect(check(b, [7, 1, 0], 'lamp linked to mirror')).toBe(1);
    expect(check(b, [0, 2, 0], 'already aligned')).toBe(0);
    expect(check(b, [6, 0, 0], 'different start')).toBe(1);
  });

  it('does not discard a solution when the current beam wakes a sleeper', () => {
    const b = make(
      p('lamp', 0, 2, 0, RED),
      p('mirror', 2, 2, 0, 0, 0),
      p('sleeper', 5, 2),
      p('crystal', 2, 5, 0, RED),
    );
    const start = b.pieces.map((q) => q.turn);
    expect(trace(b, start).received[2]).toBe(RED);
    expect(check(b, start, 'repairable sleeper')).toBe(1);
  });

  it('distinguishes repairable and permanent colour contamination', () => {
    const b = make(
      p('lamp', 0, 3, 0, RED),
      p('lamp', 3, 0, 2, BLUE, 0),
      p('crystal', 3, 3, 0, RED),
    );
    const start = b.pieces.map((q) => q.turn);
    expect(check(b, start, 'turn blue away')).toBe(1);
    b.pieces[1].group = -1;
    expect(check(b, start, 'fixed contamination')).toBeNull();
  });

  it('combines separately controlled colours on one crystal', () => {
    const b = make(
      p('lamp', 0, 3, 6, RED, 0),
      p('lamp', 3, 0, 0, BLUE, 1),
      p('crystal', 3, 3, 0, RED | BLUE),
    );
    expect(check(b, b.pieces.map((q) => q.turn), 'two lamps')).toBe(2);
  });

  it('finds the minimum around a splitter-fed mirror circuit', () => {
    const b = make(
      p('lamp', 1, 0, 2, WHITE),
      p('splitter', 1, 1, 2, 0, 0),
      p('mirror', 1, 4, 2, 0, 1),
      p('mirror', 4, 4, 6, 0, 2),
      p('mirror', 4, 1, 2, 0, 1),
      p('crystal', 0, 1, 0, WHITE),
    );
    const aligned = b.pieces.map((q) => q.turn);
    expect(check(b, aligned, 'closed circuit')).toBe(0);

    for (let i = 0; i < 8; i++) {
      const start = b.pieces.map((q) =>
        q.group < 0 ? q.turn : (q.turn + i + q.group) % 8,
      );
      check(b, start, `circuit rotation ${i}`);
    }
  });

  it('returns null for impossible fixed boards and respects search budgets', () => {
    const fixed = make(
      p('lamp', 0, 0, 0, WHITE),
      p('wall', 1, 0),
      p('crystal', 2, 0, 0, WHITE),
    );
    expect(check(fixed, [0, 0, 0], 'blocked fixed board')).toBeNull();

    const b = make(
      p('lamp', 0, 0, 2, WHITE, 0),
      p('crystal', 3, 0, 0, WHITE),
    );
    expect(solve(b, [2, 0], 1, 0)).toBeNull();
    expect(solve(b, [2, 0], 0)).toBeNull();
    expect(solve(b, [2, 0], 1)?.moves).toBe(1);
    expect(solve(b, [0, 0], 0)?.moves).toBe(0);
  });
});
