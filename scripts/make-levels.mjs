// Picks the journey's chambers: generates many candidates per slot, keeps the one that scores best, writes levels-data.ts.
// One process per chapter: the search is pure CPU work.
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { createServer } from 'vite';

const CANDIDATES = 1500;
const base = { w: 7, h: 8, splitters: 0, prisms: 0, filters: 0, sleepers: 0, decoys: 1, links: 0, walls: 4 };
const small = { ...base, w: 5, h: 6, walls: 2, decoys: 0 };
const mid = { ...base, w: 6, h: 7, walls: 3 };
const slots = [
  // 1 Dawn: mirrors
  { ...small, par: [1, 1], walls: 1 }, { ...small, par: [2, 2] }, { ...mid, par: [2, 2] }, { ...mid, par: [3, 3] }, { ...base, par: [3, 3], decoys: 2 }, { ...base, par: [4, 4], decoys: 2 },
  // 2 Two paths: half mirrors
  { ...small, par: [1, 2], splitters: 1 }, { ...mid, par: [2, 2], splitters: 1 }, { ...mid, par: [3, 3], splitters: 1 }, { ...base, par: [3, 4], splitters: 2 }, { ...base, par: [4, 4], splitters: 2, decoys: 2 }, { ...base, par: [5, 5], splitters: 2, decoys: 2 },
  // 3 Spectrum: glass and prisms
  { ...mid, par: [1, 2], filters: 1 }, { ...mid, par: [1, 2], prisms: 1 }, { ...mid, par: [3, 3], prisms: 1 }, { ...base, par: [3, 3], prisms: 1, filters: 1 }, { ...base, par: [4, 4], prisms: 1, decoys: 2 }, { ...base, par: [5, 5], prisms: 1, splitters: 1, decoys: 2 },
  // 4 Meeting: colours mix again
  { ...mid, par: [2, 2], prisms: 1, mix: true }, { ...mid, par: [3, 3], prisms: 1, mix: true }, { ...base, par: [3, 4], prisms: 1, mix: true, decoys: 2 }, { ...base, par: [4, 4], prisms: 1, mix: true, decoys: 2 }, { ...base, par: [4, 5], prisms: 1, splitters: 1, mix: true, decoys: 2 }, { ...base, par: [5, 5], prisms: 1, filters: 1, splitters: 1, mix: true, decoys: 2 },
  // 5 Night: sleepers, turning lamps
  { ...mid, par: [2, 2], sleepers: 2 }, { ...mid, par: [2, 3], sleepers: 2, lampTurns: true }, { ...base, par: [3, 4], sleepers: 3, splitters: 1, decoys: 2 }, { ...base, par: [4, 4], sleepers: 3, prisms: 1, decoys: 2 }, { ...base, par: [5, 5], sleepers: 3, prisms: 1, lampTurns: true, decoys: 2 }, { ...base, par: [5, 6], sleepers: 3, prisms: 1, splitters: 1, mix: true, decoys: 2 },
  // 6 Chain: linked mirrors, everything together
  { ...mid, par: [1, 2], links: 1 }, { ...base, par: [3, 3], links: 1, splitters: 1, decoys: 2 }, { ...base, par: [4, 4], links: 2, prisms: 1, decoys: 2, sleepers: 1 }, { ...base, par: [4, 5], links: 2, splitters: 1, prisms: 1, sleepers: 2, decoys: 2 }, { ...base, par: [5, 6], links: 2, prisms: 1, splitters: 1, filters: 1, mix: true, decoys: 3 }, { ...base, par: [6, 7], links: 1, prisms: 1, splitters: 2, sleepers: 3, mix: true, decoys: 3, lampTurns: true },
];

async function search(chapter) {
  const server = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true } });
  try {
    const { generate, encodeBoard, trace, solve, applyDeltas } = await server.ssrLoadModule('/src/core/index.ts');
    const lines = [];
    slots.slice(chapter * 6, chapter * 6 + 6).forEach((spec, n) => {
      const level = chapter * 6 + n;
      let best = null;
      for (let i = 0; i < CANDIDATES; i++) {
        const { board, nodes } = generate(level * 100_003 + i * 7 + 11, spec);
        if (board.par < spec.par[0]) continue;
        const start = board.pieces.map((p) => p.turn);
        const { deltas } = solve(board, start, board.par);
        const lit = trace(board, applyDeltas(board, start, deltas));
        const before = trace(board, start);
        const crystals = board.pieces.filter((p) => p.kind === 'crystal').length;
        const awake = board.pieces.filter((p, k) => p.kind === 'crystal' && before.received[k] === p.color).length;
        // Light should fill the hall and be blocked from doing so at first; dead ends make it a puzzle.
        const cells = new Set(lit.segments.flatMap((s) => Array.from({ length: Math.max(Math.abs(s.x1 - s.x0), Math.abs(s.y1 - s.y0)) + 1 },
          (_, n) => `${s.x0 + Math.sign(s.x1 - s.x0) * n},${s.y0 + Math.sign(s.y1 - s.y0) * n}`)));
        const rows = new Set(board.pieces.filter((p) => p.kind !== 'wall').map((p) => p.y)).size / board.h;
        const cols = new Set(board.pieces.filter((p) => p.kind !== 'wall').map((p) => p.x)).size / board.w;
        const score = Math.log2(nodes) * 1.5 + cells.size * 0.35 + (rows + cols) * 4 + Math.min(crystals, 4) - awake * 3;
        if (!best || score > best.score) best = { score, board, nodes };
      }
      lines.push([encodeBoard(best.board), `${level + 1}: par ${best.board.par}, ${best.nodes} nodes, ${best.board.pieces.length} pieces`]);
    });
    process.stdout.write(JSON.stringify(lines));
  } finally { await server.close(); }
}

if (process.argv[2] !== undefined) await search(Number(process.argv[2]));
else {
  const run = promisify(execFile);
  const chapters = await Promise.all([0, 1, 2, 3, 4, 5].map((c) => run(process.execPath, [process.argv[1], String(c)])));
  const levels = chapters.flatMap(({ stdout }) => JSON.parse(stdout));
  for (const [, note] of levels) console.log(note);
  const rows = levels.map(([code]) => `  '${code}',`).join('\n');
  writeFileSync('src/core/levels-data.ts', `// Generated by scripts/make-levels.mjs. Players' progress refers to these by position.\nexport const LEVELS: readonly string[] = [\n${rows}\n];\n`);
}
