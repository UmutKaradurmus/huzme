import { chance, createRng, int, type Rng } from './rng';
import { solve } from './solver';
import { trace } from './trace';
import { BLUE, DX, DY, GREEN, RED, WHITE, type Board, type Color, type Piece } from './types';

export interface Spec {
  w: number;
  h: number;
  /** Accepted number of moves. */
  par: [min: number, max: number];
  /** Things the light may meet on its way. */
  splitters: number;
  prisms: number;
  filters: number;
  sleepers: number;
  /** Mirrors that are not needed. */
  decoys: number;
  /** Pairs of mirrors that turn together. */
  links: number;
  /** Pairs of walls. */
  walls: number;
  lampTurns?: boolean;
  /** A crystal must need light from two sides. */
  mix?: boolean;
}

interface Beam { x: number; y: number; dir: number; color: Color }

/**
 * Builds one candidate backwards from its solution: send light through an empty hall, put a piece wherever it should
 * bend, end every branch in a crystal, then turn the pieces away. Returns null when the attempt did not work out.
 */
function attempt(rng: Rng, spec: Spec): { board: Board; nodes: number } | null {
  const { w, h } = spec;
  const cell = (x: number, y: number): number => y * w + x;
  const used = new Map<number, Piece>();
  const lit = new Uint8Array(w * h);
  const pieces: Piece[] = [];
  const add = (kind: Piece['kind'], x: number, y: number, color: Color, turn: number): Piece => {
    const p: Piece = { kind, x, y, color, turn, group: -1 };
    used.set(cell(x, y), p);
    pieces.push(p);
    return p;
  };
  const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h;
  /** Floor cells ahead, and the piece at the end if there is one. */
  const look = (x: number, y: number, dir: number): { free: number; hit: Piece | null } => {
    for (let n = 1; ; n++) {
      const cx = x + DX[dir]! * n;
      const cy = y + DY[dir]! * n;
      if (!inside(cx, cy)) return { free: n - 1, hit: null };
      const p = used.get(cell(cx, cy));
      if (p) return { free: n - 1, hit: p };
    }
  };

  // The lamp stands at the edge and shines into the hall.
  const side = int(rng, 4);
  const lx = side === 0 ? 0 : side === 1 ? w - 1 : int(rng, w);
  const ly = side === 2 ? 0 : side === 3 ? h - 1 : int(rng, h);
  const lampDir = int(rng, 8);
  if (look(lx, ly, lampDir).free < 3) return null;
  const lamp = add('lamp', lx, ly, WHITE, lampDir);

  let { splitters, prisms, filters } = spec;
  let bends = spec.par[1] - (spec.lampTurns ? 1 : 0);
  let mixed = false;
  const beams: Beam[] = [{ x: lx, y: ly, dir: lampDir, color: WHITE }];
  const needed: Piece[] = spec.lampTurns ? [lamp] : [];

  while (beams.length) {
    const b = beams.splice(int(rng, beams.length), 1)[0]!;
    const ahead = look(b.x, b.y, b.dir);
    if (ahead.hit) {
      // The branch already points at a crystal that wants another colour: let them mix there.
      if (ahead.hit.kind !== 'crystal' || ahead.hit.color & b.color) return null;
      ahead.hit.color |= b.color;
      mixed = true;
      for (let n = 1; n <= ahead.free; n++) lit[cell(b.x + DX[b.dir]! * n, b.y + DY[b.dir]! * n)] = 1;
      continue;
    }
    const spots: number[] = [];
    for (let n = 1; n <= ahead.free; n++) if (!lit[cell(b.x + DX[b.dir]! * n, b.y + DY[b.dir]! * n)]) spots.push(n);
    const far = spots.filter((n) => n >= 2);
    const from = far.length ? far : spots;
    if (!from.length) return null;
    const n = from[int(rng, from.length)]!;
    const x = b.x + DX[b.dir]! * n;
    const y = b.y + DY[b.dir]! * n;
    for (let k = 1; k <= n; k++) lit[cell(b.x + DX[b.dir]! * k, b.y + DY[b.dir]! * k)] = 1;

    const white = b.color === WHITE;
    if (white && prisms > 0 && chance(rng, 0.6)) {
      const dirs = [(b.dir + 7) % 8, b.dir, (b.dir + 1) % 8];
      if (dirs.every((d) => look(x, y, d).free >= 1)) {
        prisms--;
        add('prism', x, y, WHITE, 0);
        [RED, GREEN, BLUE].forEach((color, i) => beams.push({ x, y, dir: dirs[i]!, color }));
        continue;
      }
    }
    if (white && filters > 0 && look(x, y, b.dir).free >= 1 && chance(rng, 0.5)) {
      filters--;
      const color = 1 + int(rng, 6);
      add('filter', x, y, color, b.dir);
      beams.push({ x, y, dir: b.dir, color });
      continue;
    }
    if (bends > 0 && chance(rng, 0.9)) {
      const options: number[] = [];
      for (let d = 0; d < 8; d++) {
        if (d === b.dir || d === (b.dir + 4) % 8) continue;
        const l = look(x, y, d);
        const mixes = l.hit?.kind === 'crystal' && !(l.hit.color & b.color);
        if (l.hit ? mixes : l.free >= 2) for (let k = mixes ? 6 : 1; k > 0; k--) options.push(d);
      }
      if (options.length) {
        const out = options[int(rng, options.length)]!;
        const split = splitters > 0 && look(x, y, b.dir).free >= 1 && chance(rng, 0.6);
        bends--;
        if (split) { splitters--; beams.push({ x, y, dir: b.dir, color: b.color }); }
        needed.push(add(split ? 'splitter' : 'mirror', x, y, 0, (out + b.dir) % 8));
        beams.push({ x, y, dir: out, color: b.color });
        continue;
      }
    }
    add('crystal', x, y, b.color, 0);
  }
  if (splitters || prisms || filters || bends > spec.par[1] - spec.par[0] || (spec.mix && !mixed)) return null;

  const free = (x: number, y: number): boolean => !used.has(cell(x, y)) && !lit[cell(x, y)];
  const pick = (): [number, number] | null => {
    for (let t = 0; t < 40; t++) {
      const x = int(rng, w);
      const y = int(rng, h);
      if (free(x, y)) return [x, y];
    }
    return null;
  };
  for (let i = 0; i < spec.sleepers; i++) {
    const at = pick();
    if (!at) return null;
    add('sleeper', at[0], at[1], 0, 0);
  }
  const spare: Piece[] = [];
  for (let i = 0; i < spec.decoys; i++) {
    const at = pick();
    if (!at) return null;
    spare.push(add('mirror', at[0], at[1], 0, int(rng, 8)));
  }
  // Walls come in mirrored pairs where possible: the hall should look built, not strewn.
  for (let i = 0; i < spec.walls; i++) {
    const at = pick();
    if (!at) break;
    const other = w - 1 - at[0];
    add('wall', at[0], at[1], 0, 0);
    if (free(other, at[1])) add('wall', other, at[1], 0, 0);
  }

  const board: Board = { w, h, pieces, par: 0 };
  // Walls placed later may pinch a diagonal beam between two corners.
  if (!trace(board, pieces.map((p) => p.turn)).solved) return null;

  const turnable = [...needed, ...spare];
  const order = turnable.slice();
  for (let i = order.length - 1; i > 0; i--) { const j = int(rng, i + 1); [order[i], order[j]] = [order[j]!, order[i]!]; }
  let group = 0;
  const mirrors = order.filter((p) => p.kind === 'mirror');
  for (let i = 0; i < spec.links; i++) {
    const a = mirrors.pop();
    const b = mirrors.pop();
    if (!a || !b) return null;
    a.group = b.group = group++;
  }
  for (const p of turnable) if (p.group < 0) p.group = group++;
  const deltas = Array.from({ length: group }, () => 1 + int(rng, 7));
  for (const p of turnable) p.turn = (p.turn + deltas[p.group]!) % 8;

  const start = pieces.map((p) => p.turn);
  const solution = solve(board, start, spec.par[1], 20_000);
  if (!solution || solution.moves < Math.max(1, spec.par[0])) return null;
  board.par = solution.moves;
  return { board, nodes: solution.nodes };
}

/** Same seed and spec, same chamber, on every machine. Throws RangeError for a spec nothing fits into. */
export function generate(seed: number, spec: Spec): { board: Board; nodes: number } {
  const rng = createRng(seed);
  for (let i = 0; i < 4000; i++) {
    const found = attempt(rng, spec);
    if (found) return found;
  }
  // Practically unreachable: ask for less rather than fail.
  const simple: Spec = { ...spec, par: [1, Math.max(1, spec.par[1])], splitters: 0, prisms: 0, filters: 0, sleepers: 0, links: 0, walls: 0, mix: false };
  for (let i = 0; i < 4000; i++) {
    const found = attempt(rng, simple);
    if (found) return found;
  }
  throw new RangeError('no chamber fits this spec');
}

