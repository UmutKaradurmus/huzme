import type { Run, Trace } from '../core/types';
import type { GameEvent } from '../contracts';

/** What turning `group` changed, told as events for sound and visual effects. */
export function turnEvents(run: Run, before: Trace, piece: number): GameEvent[] {
  const { pieces } = run.board;
  const p = pieces[piece]!;
  const out: GameEvent[] = [{ type: 'turn', step: run.turns[piece]!, x: p.x, y: p.y }];
  const total = pieces.filter((c) => c.kind === 'crystal').length;
  let awake = pieces.filter((c, i) => c.kind === 'crystal' && before.received[i] === c.color && run.trace.received[i] === c.color).length;
  pieces.forEach((c, i) => {
    const was = before.received[i]!;
    const now = run.trace.received[i]!;
    if (c.kind === 'crystal') {
      if (was === c.color && now !== c.color) out.push({ type: 'crystal_off', color: c.color, x: c.x, y: c.y });
      if (was !== c.color && now === c.color) out.push({ type: 'crystal_on', color: c.color, awake: ++awake, total, x: c.x, y: c.y });
    }
    if (c.kind === 'sleeper' && !was && now) out.push({ type: 'sleeper_hit', x: c.x, y: c.y });
  });
  if (run.trace.solved) out.push({ type: 'solved', perfect: run.moves <= run.board.par });
  return out;
}

export function awakeShare(run: Run): number {
  const { pieces } = run.board;
  const crystals = pieces.map((p, i) => (p.kind === 'crystal' ? Number(run.trace.received[i] === p.color) : -1)).filter((v) => v >= 0);
  return crystals.length ? crystals.reduce((a, b) => a + b, 0) / crystals.length : 0;
}
