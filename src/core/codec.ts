import type { Board, Kind, Piece } from './types';

const KINDS: readonly Kind[] = ['wall', 'lamp', 'mirror', 'splitter', 'filter', 'prism', 'crystal', 'sleeper'];

/** Six digits of base 36 per piece: kind, x, y, colour, turn, group + 1. */
export function encodeBoard(b: Board): string {
  const d = (n: number): string => n.toString(36);
  return d(b.w) + d(b.h) + d(b.par) + b.pieces.map((p) =>
    d(KINDS.indexOf(p.kind)) + d(p.x) + d(p.y) + d(p.color) + d(p.turn) + d(p.group + 1)).join('');
}

export function decodeBoard(text: string): Board {
  const n = (i: number): number => parseInt(text[i]!, 36);
  const pieces: Piece[] = [];
  for (let i = 3; i < text.length; i += 6) {
    pieces.push({ kind: KINDS[n(i)]!, x: n(i + 1), y: n(i + 2), color: n(i + 3), turn: n(i + 4), group: n(i + 5) - 1 });
  }
  return { w: n(0), h: n(1), par: n(2), pieces };
}
