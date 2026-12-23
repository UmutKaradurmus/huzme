import { describe, expect, it } from 'vitest';
import {
  CHAPTER_COUNT, CHAPTER_SIZE, LEVEL_COUNT,
  applyDeltas, createRun, decodeBoard, encodeBoard,
  groupCount, journeyBoard, solve, trace, type Kind,
} from '../../../src/core';
import { LEVELS } from '../../../src/core/levels-data';

const kinds: Kind[] = [
  'wall', 'lamp', 'mirror', 'splitter',
  'filter', 'prism', 'crystal', 'sleeper',
];

describe('journey catalogue', () => {
  it('contains six chapters of six distinct chambers', () => {
    expect(CHAPTER_COUNT).toBe(6);
    expect(CHAPTER_SIZE).toBe(6);
    expect(LEVEL_COUNT).toBe(36);
    expect(LEVELS).toHaveLength(36);
    expect(new Set(LEVELS).size).toBe(36);
    expect(CHAPTER_COUNT * CHAPTER_SIZE).toBe(LEVEL_COUNT);
  });

  it('decodes the first chamber against a literal reference', () => {
    expect(decodeBoard('561105760200001644700031000')).toEqual({
      w: 5, h: 6, par: 1,
      pieces: [
        { kind: 'lamp', x: 0, y: 5, color: 7, turn: 6, group: -1 },
        { kind: 'mirror', x: 0, y: 0, color: 0, turn: 0, group: 0 },
        { kind: 'crystal', x: 4, y: 4, color: 7, turn: 0, group: -1 },
        { kind: 'wall', x: 3, y: 1, color: 0, turn: 0, group: -1 },
      ],
    });
  });

  it('clamps out-of-range levels and returns independent board objects', () => {
    expect(journeyBoard(-1)).toEqual(journeyBoard(0));
    expect(journeyBoard(36)).toEqual(journeyBoard(35));
    expect(journeyBoard(999)).toEqual(journeyBoard(35));

    const first = journeyBoard(0);
    const again = journeyBoard(0);
    expect(first).toEqual(again);
    expect(first.pieces).not.toBe(again.pieces);
    first.pieces[0].turn = (first.pieces[0].turn + 1) % 8;
    expect(journeyBoard(0)).toEqual(again);
  });

  it.each(Array.from({ length: 36 }, (_, i) => i))(
    'level %i decodes, starts unsolved and has exactly its advertised par',
    (level) => {
      const encoded = LEVELS[level];
      const board = journeyBoard(level);
      expect(encoded).toMatch(/^[0-9a-z]+$/);
      expect((encoded.length - 3) % 6).toBe(0);
      expect(board).toEqual(decodeBoard(encoded));
      expect(encodeBoard(board)).toBe(encoded);
      expect(createRun('journey', level).board).toEqual(board);
      expect(board.w).toBeGreaterThan(0);
      expect(board.h).toBeGreaterThan(0);
      expect(board.par).toBeGreaterThan(0);
      expect(board.par).toBeLessThanOrEqual(groupCount(board));
      expect(board.pieces).toHaveLength((encoded.length - 3) / 6);

      const cells = new Set<number>();
      const groups = new Set<number>();

      for (const p of board.pieces) {
        expect(kinds).toContain(p.kind);
        expect([p.x, p.y, p.color, p.turn, p.group].every(Number.isInteger))
          .toBe(true);
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThan(board.w);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThan(board.h);
        expect(p.color).toBeGreaterThanOrEqual(0);
        expect(p.color).toBeLessThanOrEqual(7);
        expect(p.turn).toBeGreaterThanOrEqual(0);
        expect(p.turn).toBeLessThan(8);
        expect(p.group).toBeGreaterThanOrEqual(-1);

        const cell = p.y * board.w + p.x;
        expect(cells.has(cell)).toBe(false);
        cells.add(cell);

        if (p.kind === 'lamp' || p.kind === 'crystal' || p.kind === 'filter') {
          expect(p.color).toBeGreaterThan(0);
        }
        if (p.group >= 0) {
          expect(['lamp', 'mirror', 'splitter']).toContain(p.kind);
          groups.add(p.group);
        }
      }

      expect(groups.size).toBe(groupCount(board));
      expect(board.pieces.filter((p) => p.kind === 'lamp')).toHaveLength(1);
      expect(board.pieces.some((p) => p.kind === 'crystal')).toBe(true);

      const start = board.pieces.map((p) => p.turn);
      expect(trace(board, start).solved).toBe(false);

      const answer = solve(board, start, board.par, 500_000);
      expect(answer).not.toBeNull();
      expect(answer!.moves).toBe(board.par);
      expect(answer!.deltas.filter((d) => d !== 0)).toHaveLength(board.par);
      expect(solve(board, start, board.par - 1, 500_000)).toBeNull();

      const turns = applyDeltas(board, start, answer!.deltas);
      const final = trace(board, turns);
      expect(final.solved).toBe(true);

      board.pieces.forEach((p, i) => {
        if (p.kind === 'crystal') expect(final.received[i]).toBe(p.color);
        if (p.kind === 'sleeper') expect(final.received[i]).toBe(0);
        if (p.group < 0) expect(turns[i]).toBe(start[i]);
      });

      expect(encodeBoard(board)).toBe(encoded);
    },
  );

  it('retains the defining mechanics of the later chapters', () => {
    function chapter(index: number) {
      return Array.from(
        { length: CHAPTER_SIZE },
        (_, i) => journeyBoard(index * CHAPTER_SIZE + i),
      );
    }

    expect(chapter(0).every((b) =>
      b.pieces.every((p) => ['lamp', 'mirror', 'crystal', 'wall'].includes(p.kind)),
    )).toBe(true);
    expect(chapter(1).every((b) =>
      b.pieces.some((p) => p.kind === 'splitter'),
    )).toBe(true);
    expect(chapter(2).some((b) =>
      b.pieces.some((p) => p.kind === 'filter'),
    )).toBe(true);
    expect(chapter(2).some((b) =>
      b.pieces.some((p) => p.kind === 'prism'),
    )).toBe(true);
    expect(chapter(3).every((b) =>
      b.pieces.some((p) => p.kind === 'prism'),
    )).toBe(true);
    expect(chapter(4).every((b) =>
      b.pieces.some((p) => p.kind === 'sleeper'),
    )).toBe(true);
    expect(chapter(4).some((b) =>
      b.pieces.some((p) => p.kind === 'lamp' && p.group >= 0),
    )).toBe(true);
    expect(chapter(5).every((b) =>
      b.pieces.some((p) =>
        p.group >= 0 && b.pieces.some((q) => q !== p && q.group === p.group),
      ),
    )).toBe(true);
  });
});
