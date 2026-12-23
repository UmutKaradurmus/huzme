import type { Board } from '../core/types';

const PER_CELL = 16;
const MARGIN = 1;

export interface WallField { width: number; height: number; data: Float32Array; /** World → texture coordinates: scale x/y, offset x/y. */ map: [number, number, number, number] }

/** Signed distance to walls, positive on the floor. The hall's outer wall counts as one. */
export function wallField(board: Board): WallField {
  const width = (board.w + MARGIN * 2) * PER_CELL;
  const height = (board.h + MARGIN * 2) * PER_CELL;
  const data = new Float32Array(width * height);
  const walls = board.pieces.filter((p) => p.kind === 'wall');
  const box = (x: number, y: number, bx: number, by: number, r: number): number => {
    const dx = Math.abs(x) - bx + r;
    const dy = Math.abs(y) - by + r;
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
  };
  const cx = (board.w - 1) / 2;
  const cy = (board.h - 1) / 2;
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const x = (i + 0.5) / PER_CELL - MARGIN - 0.5;
      const y = (j + 0.5) / PER_CELL - MARGIN - 0.5;
      let d = -box(x - cx, y - cy, board.w / 2, board.h / 2, 0.02);
      for (const p of walls) d = Math.min(d, box(x - p.x, y - p.y, 0.45, 0.45, 0.14));
      data[j * width + i] = d;
    }
  }
  const sx = 1 / (board.w + MARGIN * 2);
  const sy = 1 / (board.h + MARGIN * 2);
  return { width, height, data, map: [sx, sy, (MARGIN + 0.5) * sx, (MARGIN + 0.5) * sy] };
}
