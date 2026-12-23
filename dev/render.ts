// Renderer playground: /dev/render.html?level=17&solve=1&quality=2
import { applyDeltas, createRun, solve, trace } from '../src/core';
import { createRenderer } from '../src/render';
import type { Quality } from '../src/contracts';

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const r = createRenderer(canvas, { reducedMotion: false });
r.setQuality(Number(q.get('quality') ?? 2) as Quality);
const run = createRun('journey', Number(q.get('level') ?? 17));
if (q.get('solve')) {
  run.turns = applyDeltas(run.board, run.turns, solve(run.board, run.turns, 9, 1e6)!.deltas);
  run.trace = trace(run.board, run.turns);
}
r.resize(innerWidth, innerHeight, devicePixelRatio, 56, 64);
r.setRun(run, true);
if (q.get('dawn')) setTimeout(() => r.consume([{ type: 'solved', perfect: true }]), 900);
let last = 0;
let frames = 0;
const t0 = performance.now();
const loop = (now: number): void => {
  r.render(run, last ? (now - last) / 1000 : 0, { focus: Number(q.get('focus') ?? -1), hint: null, lampLevel: 1, backdrop: false });
  last = now;
  frames++;
  (window as unknown as { fps: number }).fps = frames / ((now - t0) / 1000);
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
