import { occupancy, trace } from './trace';
import type { Board } from './types';

export interface Solution {
  /** Turns to add per group (0..7); its non-zero entries are the moves. */
  deltas: number[];
  moves: number;
  /** Search effort: a rough measure of how much there is to get wrong. */
  nodes: number;
}

export function groupCount(board: Board): number {
  return board.pieces.reduce((n, p) => Math.max(n, p.group + 1), 0);
}

export function applyDeltas(board: Board, turns: readonly number[], deltas: readonly number[]): number[] {
  return board.pieces.map((p, i) => (p.group < 0 ? turns[i]! : (turns[i]! + (deltas[p.group] ?? 0)) % 8));
}

/**
 * Finds a solution with the fewest moves, or null when there is none within `maxMoves` (or the search exceeds `maxNodes`).
 *
 * The search follows the light: it only ever decides the next piece the light actually reaches. That is complete, because
 * a group that receives no light in the solved chamber can be put back without changing anything.
 */
export function solve(board: Board, turns: readonly number[], maxMoves: number, maxNodes = 60_000): Solution | null {
  const grid = occupancy(board);
  const groups = groupCount(board);
  const deltas = new Array<number>(groups).fill(0);
  const decided = new Array<boolean>(groups).fill(false);
  let nodes = 0;

  const isPending = (i: number): boolean => {
    const g = board.pieces[i]!.group;
    return g >= 0 && !decided[g];
  };

  const search = (movesLeft: number): boolean => {
    if (++nodes > maxNodes) return false;
    let next = -1;
    const t = trace(board, applyDeltas(board, turns, deltas), grid, isPending, (i) => { if (next < 0) next = board.pieces[i]!.group; });
    // Light only ever adds up: a wrong component or a woken sleeper cannot be repaired further down.
    for (let i = 0; i < board.pieces.length; i++) {
      const p = board.pieces[i]!;
      const got = t.received[i]!;
      if ((p.kind === 'crystal' && got & ~p.color) || (p.kind === 'sleeper' && got)) return false;
    }
    if (next < 0) return t.solved;
    decided[next] = true;
    for (let d = 0; d < 8; d++) {
      if (d > 0 && movesLeft === 0) break;
      deltas[next] = d;
      if (search(d > 0 ? movesLeft - 1 : movesLeft)) return true;
    }
    deltas[next] = 0;
    decided[next] = false;
    return false;
  };

  for (let limit = 0; limit <= maxMoves; limit++) {
    if (search(limit)) return { deltas: deltas.slice(), moves: deltas.filter((d) => d > 0).length, nodes };
    deltas.fill(0);
    decided.fill(false);
    if (nodes > maxNodes) return null;
  }
  return null;
}
