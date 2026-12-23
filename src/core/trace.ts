import { BLUE, DX, DY, GREEN, RED, type Board, type Color, type Segment, type Trace } from './types';

/** Reflection on a surface at `turn` * 22.5°: angles are whole numbers, so there is nothing to round. */
export function reflect(dir: number, turn: number): number {
  return (turn - dir + 16) % 8;
}

/** Piece index per cell, -1 for empty floor. */
export function occupancy(board: Board): Int16Array {
  const grid = new Int16Array(board.w * board.h).fill(-1);
  board.pieces.forEach((p, i) => { grid[p.y * board.w + p.x] = i; });
  return grid;
}

/** Light does not squeeze through the gap between two walls that touch at a corner. */
export function cornerBlocked(board: Board, grid: Int16Array, x: number, y: number, dir: number): boolean {
  if (dir % 2 === 0) return false;
  const a = grid[y * board.w + x + DX[dir]!]!;
  const b = grid[(y + DY[dir]!) * board.w + x]!;
  return a >= 0 && b >= 0 && board.pieces[a]!.kind === 'wall' && board.pieces[b]!.kind === 'wall';
}

interface Ray { piece: number; dir: number; color: Color; depth: number }

/**
 * Follows all light. `pending` marks pieces that are not decided yet (used by the solver): light stops there and the
 * piece is reported through `onPending`.
 */
export function trace(
  board: Board, turns: readonly number[], grid = occupancy(board),
  pending?: (piece: number) => boolean, onPending?: (piece: number) => void,
): Trace {
  const { w, h, pieces } = board;
  const segments: Segment[] = [];
  const received: Color[] = new Array<Color>(pieces.length).fill(0);
  /** Components already sent out of a piece in a direction: a loop of mirrors ends here. */
  const sent = new Uint8Array(pieces.length * 8);
  const queue: Ray[] = [];

  const emit = (piece: number, dir: number, color: Color, depth: number): void => {
    const slot = piece * 8 + dir;
    const fresh = color & ~sent[slot]!;
    if (!fresh) return;
    sent[slot]! |= fresh;
    queue.push({ piece, dir, color: fresh, depth });
  };

  pieces.forEach((p, i) => {
    if (p.kind !== 'lamp') return;
    if (pending?.(i)) onPending?.(i);
    else emit(i, turns[i]!, p.color, 0);
  });

  for (let q = 0; q < queue.length; q++) {
    const { piece, dir, color, depth } = queue[q]!;
    const start = pieces[piece]!;
    let x = start.x;
    let y = start.y;
    let hit = -1;
    let steps = 0;
    for (;;) {
      const nx = x + DX[dir]!;
      const ny = y + DY[dir]!;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || cornerBlocked(board, grid, x, y, dir)) break;
      x = nx;
      y = ny;
      steps++;
      hit = grid[y * w + x]!;
      if (hit >= 0) break;
    }
    segments.push({ x0: start.x, y0: start.y, x1: x, y1: y, dir, color, from: piece, to: hit, depth });
    if (hit < 0) continue;
    const target = pieces[hit]!;
    const next = depth + steps;
    if (pending?.(hit)) { onPending?.(hit); continue; }
    switch (target.kind) {
      case 'mirror': emit(hit, reflect(dir, turns[hit]!), color, next); break;
      case 'splitter':
        emit(hit, reflect(dir, turns[hit]!), color, next);
        emit(hit, dir, color, next);
        break;
      case 'filter': emit(hit, dir, color & target.color, next); break;
      case 'prism':
        emit(hit, (dir + 7) % 8, color & RED, next);
        emit(hit, dir, color & GREEN, next);
        emit(hit, (dir + 1) % 8, color & BLUE, next);
        break;
      case 'crystal':
      case 'sleeper': received[hit]! |= color; break;
      default: break;
    }
  }

  const solved = pieces.every((p, i) =>
    (p.kind !== 'crystal' || received[i] === p.color) && (p.kind !== 'sleeper' || received[i] === 0));
  return { segments, received, solved };
}
