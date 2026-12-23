import { describe, expect, it } from 'vitest';
import {
  BLUE, GREEN, RED, WHITE, occupancy, reflect, trace,
  type Board, type Kind, type Piece,
} from '../../../src/core';

function piece(
  kind: Kind, x: number, y: number, turn = 0, color = 0, group = -1,
): Piece {
  return { kind, x, y, turn, color, group };
}

function board(...pieces: Piece[]): Board {
  return { w: 7, h: 7, par: 0, pieces };
}

function fire(b: Board) {
  return trace(b, b.pieces.map((p) => p.turn));
}

describe('integer light tracing', () => {
  it('traces all eight directions to the correct boundary', () => {
    const ends = [
      [6, 3], [6, 6], [3, 6], [0, 6],
      [0, 3], [0, 0], [3, 0], [6, 0],
    ];

    ends.forEach(([x1, y1], dir) => {
      const b = board(piece('lamp', 3, 3, dir, WHITE));
      expect(fire(b).segments).toEqual([{
        x0: 3, y0: 3, x1, y1, dir, color: WHITE,
        from: 0, to: -1, depth: 0,
      }]);
    });
  });

  it('reflects on all eight two-sided surfaces', () => {
    const expected = [
      [0, 7, 6, 5, 4, 3, 2, 1],
      [1, 0, 7, 6, 5, 4, 3, 2],
      [2, 1, 0, 7, 6, 5, 4, 3],
      [3, 2, 1, 0, 7, 6, 5, 4],
      [4, 3, 2, 1, 0, 7, 6, 5],
      [5, 4, 3, 2, 1, 0, 7, 6],
      [6, 5, 4, 3, 2, 1, 0, 7],
      [7, 6, 5, 4, 3, 2, 1, 0],
    ];

    expected.forEach((row, turn) => {
      row.forEach((out, dir) => {
        expect(reflect(dir, turn)).toBe(out);
        expect(reflect(out, turn)).toBe(dir);
        expect(reflect((dir + 4) % 8, turn)).toBe((out + 4) % 8);
      });
    });
  });

  it('measures depth in cells, including diagonal travel', () => {
    const b = board(
      piece('lamp', 0, 0, 1, RED),
      piece('mirror', 2, 2, 1),
      piece('mirror', 5, 2, 2),
      piece('crystal', 5, 6, 0, RED),
    );
    const t = fire(b);

    expect(t.solved).toBe(true);
    expect(t.received).toEqual([0, 0, 0, RED]);
    expect(t.segments.map((s) => [
      s.x0, s.y0, s.x1, s.y1, s.dir, s.depth, s.from, s.to,
    ])).toEqual([
      [0, 0, 2, 2, 1, 0, 0, 1],
      [2, 2, 5, 2, 0, 2, 1, 2],
      [5, 2, 5, 6, 2, 5, 2, 3],
    ]);
  });

  it('blocks diagonal travel only between two touching walls', () => {
    const cases = [
      [1, 1, 1],
      [3, -1, 1],
      [5, -1, -1],
      [7, 1, -1],
    ];

    for (const [dir, dx, dy] of cases) {
      const lamp = piece('lamp', 3, 3, dir, WHITE);
      const goal = piece('crystal', 3 + 2 * dx, 3 + 2 * dy, 0, WHITE);
      const a = piece('wall', 3 + dx, 3);
      const b = piece('wall', 3, 3 + dy);

      expect(fire(board(lamp, goal, a)).solved).toBe(true);
      expect(fire(board(lamp, goal, b)).solved).toBe(true);
      expect(fire(board(lamp, goal, a, { ...b, kind: 'mirror' })).solved)
        .toBe(true);

      const blocked = fire(board(lamp, goal, a, b));
      expect(blocked.solved).toBe(false);
      expect(blocked.segments).toHaveLength(1);
      expect(blocked.segments[0]).toMatchObject({ x1: 3, y1: 3, to: -1 });
    }
  });

  it('checks corners along the entire ray', () => {
    const b = board(
      piece('lamp', 0, 0, 1, WHITE),
      piece('wall', 3, 2),
      piece('wall', 2, 3),
      piece('crystal', 5, 5, 0, WHITE),
    );
    const t = fire(b);
    expect(t.solved).toBe(false);
    expect(t.segments[0]).toMatchObject({ x1: 2, y1: 2, to: -1 });
  });

  it('stops light at walls, lamps, crystals and sleepers', () => {
    const kinds: Kind[] = ['wall', 'lamp', 'crystal', 'sleeper'];
    for (const kind of kinds) {
      const b = board(
        piece('lamp', 0, 3, 0, RED),
        piece(kind, 2, 3, 6, RED),
        piece('crystal', 5, 3, 0, RED),
      );
      const t = fire(b);
      expect(t.segments[0]).toMatchObject({ x1: 2, y1: 3, to: 1 });
      expect(t.received[2]).toBe(0);
      expect(t.solved).toBe(false);
    }
  });

  it('splits into transmitted and reflected rays', () => {
    const b = board(
      piece('lamp', 0, 2, 0, WHITE),
      piece('splitter', 2, 2, 2),
      piece('crystal', 6, 2, 0, WHITE),
      piece('crystal', 2, 6, 0, WHITE),
    );
    const t = fire(b);
    expect(t.solved).toBe(true);
    expect(t.received).toEqual([0, 0, WHITE, WHITE]);
    expect(t.segments).toHaveLength(3);
    expect(t.segments.slice(1).map((s) => s.dir).sort()).toEqual([0, 2]);
    expect(t.segments.slice(1).every((s) => s.depth === 2)).toBe(true);
  });

  it('does not duplicate coincident splitter outputs', () => {
    const t = fire(board(
      piece('lamp', 0, 2, 0, BLUE),
      piece('splitter', 2, 2, 0),
      piece('crystal', 5, 2, 0, BLUE),
    ));
    expect(t.solved).toBe(true);
    expect(t.segments).toHaveLength(2);
  });

  it('intersects colour masks and extinguishes empty intersections', () => {
    for (let color = 1; color <= WHITE; color++) {
      for (let filter = 1; filter <= WHITE; filter++) {
        const passed = color & filter;
        const t = fire(board(
          piece('lamp', 0, 3, 0, color),
          piece('filter', 2, 3, 0, filter),
          piece('crystal', 5, 3, 0, passed || WHITE),
        ));

        expect(t.received[2]).toBe(passed);
        expect(t.solved).toBe(passed !== 0);
        expect(t.segments).toHaveLength(passed ? 2 : 1);
      }
    }
  });

  it('disperses red left, green straight and blue right in every direction', () => {
    const steps = [
      [1, 0], [1, 1], [0, 1], [-1, 1],
      [-1, 0], [-1, -1], [0, -1], [1, -1],
    ];

    for (let dir = 0; dir < 8; dir++) {
      const [dx, dy] = steps[dir];
      const targets = [RED, GREEN, BLUE].map((color, i) => {
        const [x, y] = steps[(dir + i + 7) % 8];
        return piece('crystal', 3 + 2 * x, 3 + 2 * y, 0, color);
      });

      const t = fire(board(
        piece('lamp', 3 - 2 * dx, 3 - 2 * dy, dir, WHITE),
        piece('prism', 3, 3, 0, WHITE),
        ...targets,
      ));
      expect(t.received).toEqual([0, 0, RED, GREEN, BLUE]);
      expect(t.solved).toBe(true);
      expect(t.segments).toHaveLength(4);
    }
  });

  it('does not invent missing components at a prism', () => {
    const t = fire(board(
      piece('lamp', 0, 3, 0, RED | BLUE),
      piece('prism', 3, 3, 0, WHITE),
      piece('crystal', 5, 1, 0, RED),
      piece('sleeper', 5, 3),
      piece('crystal', 5, 5, 0, BLUE),
    ));
    expect(t.received).toEqual([0, 0, RED, 0, BLUE]);
    expect(t.solved).toBe(true);
  });

  it('mixes components by union and requires exact crystal colours', () => {
    const lamps = [
      piece('lamp', 0, 3, 0, RED),
      piece('lamp', 3, 0, 2, BLUE),
      piece('lamp', 6, 3, 4, RED),
    ];
    for (let color = 1; color <= WHITE; color++) {
      const t = fire(board(...lamps, piece('crystal', 3, 3, 0, color)));
      expect(t.received[3]).toBe(RED | BLUE);
      expect(t.solved).toBe(color === (RED | BLUE));
    }
  });

  it('fails when a sleeper wakes even if every crystal is correct', () => {
    const t = fire(board(
      piece('lamp', 0, 2, 0, GREEN),
      piece('splitter', 2, 2, 2),
      piece('crystal', 6, 2, 0, GREEN),
      piece('sleeper', 2, 5),
    ));
    expect(t.received).toEqual([0, 0, GREEN, GREEN]);
    expect(t.solved).toBe(false);
  });

  it('terminates a mirror circuit without losing its exit rays', () => {
    const b = board(
      piece('lamp', 1, 0, 2, WHITE),
      piece('splitter', 1, 1, 2),
      piece('mirror', 1, 4, 2),
      piece('mirror', 4, 4, 6),
      piece('mirror', 4, 1, 2),
      piece('crystal', 0, 1, 0, WHITE),
    );
    const t = fire(b);
    expect(t.solved).toBe(true);
    expect(t.received[5]).toBe(WHITE);
    expect(t.segments.some((s) => s.from === 4 && s.to === 1)).toBe(true);

    const sent = new Set<string>();
    for (const s of t.segments) {
      for (const bit of [RED, GREEN, BLUE]) {
        if (!(s.color & bit)) continue;
        const key = `${s.from}/${s.dir}/${bit}`;
        expect(sent.has(key)).toBe(false);
        sent.add(key);
      }
    }
    expect(t.segments.length).toBeLessThanOrEqual(b.pieces.length * 8 * 3);
  });

  it('preserves later colours through an already illuminated splitter', () => {
    const b = board(
      piece('lamp', 0, 3, 0, RED),
      piece('lamp', 3, 0, 2, BLUE),
      piece('splitter', 3, 3, 2),
      piece('crystal', 6, 3, 0, RED | BLUE),
      piece('crystal', 3, 6, 0, RED | BLUE),
    );
    const t = fire(b);
    expect(t.solved).toBe(true);
    expect(t.received.slice(3)).toEqual([RED | BLUE, RED | BLUE]);
  });

  it('is repeatable, integer-valued and independent of cached occupancy', () => {
    const b = board(
      piece('lamp', 0, 0, 1, WHITE),
      piece('splitter', 2, 2, 1),
      piece('prism', 4, 2, 0, WHITE),
      piece('crystal', 6, 2, 0, GREEN),
    );
    const turns = b.pieces.map((p) => p.turn);
    const saved = JSON.stringify({ b, turns });
    const grid = occupancy(b);
    const first = trace(b, turns);
    expect(grid[0]).toBe(0);
    expect(grid[1]).toBe(-1);
    expect(trace(b, turns, grid)).toEqual(first);
    expect(trace(b, turns)).toEqual(first);
    expect(JSON.stringify({ b, turns })).toBe(saved);

    for (const s of first.segments) {
      expect(Object.values(s).every(Number.isInteger)).toBe(true);
      expect(s.dir).toBeGreaterThanOrEqual(0);
      expect(s.dir).toBeLessThan(8);
      expect(s.color).toBeGreaterThan(0);
      expect(s.color).toBeLessThanOrEqual(WHITE);
    }
  });
});
