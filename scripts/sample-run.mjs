// Writes dist-verify/sample-run.json: a short recorded watch. Hosts can use it to test their score API.
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true } });
try {
  const core = await server.ssrLoadModule('/src/core/index.ts');
  const seed = 20261223;
  const run = core.createRun('watch', seed);
  const recorder = new core.Recorder();
  // Solves three halls, then lets the lamp burn down.
  for (let hall = 0; hall < 3; hall++) {
    for (let i = 0; i < 300; i++) core.tick(run);
    for (const [group, delta] of core.solve(run.board, run.turns, 9, 1e6).deltas.entries()) {
      if (delta && core.turn(run, group, delta)) recorder.turn(run, group, delta);
    }
    core.next(run);
  }
  while (run.phase === 'playing') core.tick(run);
  const data = Buffer.from(recorder.finish(run)).toString('base64');
  writeFileSync('dist-verify/sample-run.json', `${JSON.stringify({ rules: core.RULES_VERSION, mode: 'watch', day: null, seed, score: run.score, data })}\n`);
  console.log(`sample run: score ${run.score}, ${run.solved} halls, ${data.length} base64 characters`);
} finally { await server.close(); }
