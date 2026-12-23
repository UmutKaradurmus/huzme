import { applyDeltas, solve } from '../core';
import type { Run } from '../core/types';

/** The next useful move from here: a piece and the orientation it should get. */
export function findHint(run: Run): { piece: number; turn: number } | null {
  const { board, turns } = run;
  let deltas = solve(board, turns, 8, 25_000)?.deltas;
  if (!deltas) {
    // Too far off to search quickly: lead back to the known solution.
    const start = board.pieces.map((p) => p.turn);
    const known = solve(board, start, board.par, 200_000);
    if (!known) return null;
    const goal = applyDeltas(board, start, known.deltas);
    deltas = known.deltas.map((_, g) => { const i = board.pieces.findIndex((p) => p.group === g); return (goal[i]! - turns[i]! + 8) % 8; });
  }
  const useful = board.pieces.map((_, i) => i).filter((i) => board.pieces[i]!.group >= 0 && deltas[board.pieces[i]!.group]! > 0);
  // Prefer a piece the light already reaches: its effect can be seen at once.
  const piece = useful.find((i) => run.trace.segments.some((s) => s.to === i || s.from === i)) ?? useful[0];
  return piece === undefined ? null : { piece, turn: (turns[piece]! + deltas[board.pieces[piece]!.group]!) % 8 };
}
