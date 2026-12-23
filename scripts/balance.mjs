// How long does a night watch last? Plays it with assumed thinking times and prints chambers and minutes.
import { createServer } from 'vite';
const server = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true } });
try {
  const c = await server.ssrLoadModule('/src/core/index.ts');
  // Seconds to look at a hall and seconds per move, for three kinds of players; `extra` moves are detours.
  for (const [name, look, move, extra] of [['new', 7, 7, 2], ['average', 4, 4, 1], ['good', 2, 2.5, 0]]) {
    const runs = [];
    for (let seed = 1; seed <= 40; seed++) {
      const run = c.createRun('watch', seed * 7919);
      while (run.phase !== 'over' && run.ticks < c.MAX_TICKS) {
        const { par, pieces } = run.board;
        const kinds = new Set(pieces.map((p) => p.kind)).size;
        for (let t = (look + kinds * 0.4 + move * (par + extra)) * 60; t > 0 && run.phase === 'playing'; t--) c.tick(run);
        if (run.phase !== 'playing') break;
        for (const [g, d] of c.solve(run.board, run.turns, 9, 1e6).deltas.entries()) if (d) c.turn(run, g, d);
        c.next(run);
      }
      runs.push(run);
    }
    const mid = (f) => runs.map(f).sort((a, b) => a - b)[20];
    console.log(name.padEnd(8), 'halls', mid((r) => r.solved), 'minutes', (mid((r) => r.ticks) / 3600).toFixed(1), 'score', mid((r) => r.score));
  }
} finally { await server.close(); }
