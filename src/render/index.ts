import { DX, DY, type Run } from '../core/types';
import type { GameEvent, Quality, Renderer, View } from '../contracts';
import { Beams } from './beams';
import { bindTexture, createTarget, deleteTarget, destination, Program, supportsHdr, type GL, type Target } from './gl';
import { LINK, lightColor } from './palette';
import * as S from './shaders';
import { wallField } from './wall-field';

const FLOATS = 12;
const MAX_INSTANCES = 512;
const DUST = 260;
const KIND = { wall: -1, lamp: 1, mirror: 2, splitter: 3, filter: 4, prism: 5, crystal: 6, sleeper: 7 } as const;
const HALF_NOTCH = Math.PI / 8;

/** Vertex buffer for instanced quads with three vec4 attributes (the last may be read as a vec2). */
class Instances {
  readonly data = new Float32Array(MAX_INSTANCES * FLOATS);
  count = 0;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;

  constructor(private readonly gl: GL) {
    this.vao = gl.createVertexArray()!;
    this.buffer = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  add(...v: number[]): void {
    if (this.count === MAX_INSTANCES) return;
    this.data.set(v, this.count++ * FLOATS);
  }

  draw(): void {
    const { gl } = this;
    if (this.count === 0) return;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * FLOATS);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    gl.bindVertexArray(null);
    this.count = 0;
  }

  destroy(): void { this.gl.deleteVertexArray(this.vao); this.gl.deleteBuffer(this.buffer); }
}

interface Resources {
  stone: Program; light: Program; hall: Program; beam: Program; dust: Program; piece: Program; blur: Program; post: Program;
  instances: Instances;
  dustVao: WebGLVertexArrayObject; dustBuffer: WebGLBuffer;
  sdf: WebGLTexture;
  hdr: boolean;
}
interface Targets { albedo: Target; normal: Target; light: Target; scene: Target; bloom: Target[] }

export function createRenderer(canvas: HTMLCanvasElement, options: { reducedMotion: boolean }): Renderer {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' })!;
  if (!gl) throw new Error('webgl2-unavailable');

  let reducedMotion = options.reducedMotion;
  let quality: Quality = 2;
  let css = { w: 1, h: 1, dpr: 1, top: 0, bottom: 0 };
  let run: Run | null = null;
  let res: Resources | null = null;
  let targets: Targets | null = null;
  let stoneDirty = true;
  let sdfMap: [number, number, number, number] = [1, 1, 0, 0];
  let time = 0;
  let open = 1;
  /** Dawn: centre, radius of the wave, strength. */
  const dawn = { x: 0, y: 0, r: 0, on: 0 };
  const beams = new Beams();
  let angles: number[] = [];
  let levels: number[] = [];
  /** CSS pixels per cell and the position of cell 0,0. */
  const cam = { scale: 40, x: 0, y: 0 };

  function init(): Resources {
    const hdr = supportsHdr(gl);
    const p = (v: string, f: string): Program => new Program(gl, v, f);
    const dustVao = gl.createVertexArray()!;
    const dustBuffer = gl.createBuffer()!;
    gl.bindVertexArray(dustVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dustBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: DUST * 4 }, () => Math.random()), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return {
      stone: p(S.FULLSCREEN, S.STONE), light: p(S.LIGHT_VS, S.LIGHT_FS), hall: p(S.FULLSCREEN, S.HALL),
      beam: p(S.BEAM_VS, S.BEAM_FS), dust: p(S.DUST_VS, S.DUST_FS), piece: p(S.PIECE_VS, S.PIECE_FS),
      blur: p(S.FULLSCREEN, S.BLUR), post: p(S.FULLSCREEN, S.POST),
      instances: new Instances(gl), dustVao, dustBuffer, sdf: gl.createTexture()!, hdr,
    };
  }

  function freeTargets(): void {
    if (!targets) return;
    const { bloom, ...rest } = targets;
    for (const t of [...Object.values(rest), ...bloom]) deleteTarget(gl, t);
    targets = null;
  }

  /** Drawing size: a density cap and a pixel budget, so that huge windows do not cost more than they show. */
  function pixels(): { w: number; h: number } {
    const budget = [1.4e6, 2.8e6, 5e6][quality]!;
    const dpr = Math.min(css.dpr, [1, 1.5, 2][quality]!, Math.sqrt(budget / (css.w * css.h)));
    return { w: Math.max(1, Math.round(css.w * dpr)), h: Math.max(1, Math.round(css.h * dpr)) };
  }

  function makeTargets(r: Resources): Targets {
    const { w, h } = pixels();
    canvas.width = w;
    canvas.height = h;
    const at = (f: number, hdr: boolean): Target => createTarget(gl, Math.max(1, Math.round(w * f)), Math.max(1, Math.round(h * f)), hdr);
    const lf = [0.4, 0.4, 0.5][quality]!;
    stoneDirty = true;
    return {
      albedo: at(1, false), normal: at(1, false), light: at(lf, r.hdr), scene: at(1, r.hdr),
      bloom: [0.25, 0.25, 0.125, 0.125, 0.0625, 0.0625].map((f) => at(f, r.hdr)),
    };
  }

  function layout(): void {
    if (!run) return;
    const { w, h } = run.board;
    const usable = css.h - css.top - css.bottom;
    cam.scale = Math.min(css.w / (w + 1.2), usable / (h + 1.1), 104);
    cam.x = css.w / 2 - (w - 1) / 2 * cam.scale;
    cam.y = css.top + usable / 2 - (h - 1) / 2 * cam.scale;
    stoneDirty = true;
  }

  /** World → clip and texture coordinate → world. Clip y points up, world y points down. */
  function view(): { view: [number, number, number, number]; inv: [number, number, number, number] } {
    return {
      view: [2 * cam.scale / css.w, -2 * cam.scale / css.h, 2 * cam.x / css.w - 1, 1 - 2 * cam.y / css.h],
      inv: [css.w / cam.scale, -css.h / cam.scale, -cam.x / cam.scale, (css.h - cam.y) / cam.scale],
    };
  }

  function uploadWalls(r: Resources): void {
    const f = wallField(run!.board);
    sdfMap = f.map;
    bindTexture(gl, 0, r.sdf);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, f.width, f.height, 0, gl.RED, gl.FLOAT, f.data);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  }

  const triangle = (): void => gl.drawArrays(gl.TRIANGLES, 0, 3);

  function drawStone(r: Resources, t: Targets): void {
    stoneDirty = false;
    uploadWalls(r);
    const { inv } = view();
    gl.disable(gl.BLEND);
    r.stone.use();
    gl.uniform4fv(r.stone.at('uInv'), inv);
    gl.uniform4fv(r.stone.at('uSdfMap'), sdfMap);
    gl.uniform2f(r.stone.at('uBoard'), run!.board.w, run!.board.h);
    const first = run!.board.pieces.reduce((n, p) => (n * 31 + p.x * 8 + p.y) % 997, 7);
    gl.uniform1f(r.stone.at('uSeed'), first / 37);
    gl.uniform1i(r.stone.at('uSdf'), 0);
    gl.uniform1f(r.stone.at('uPx'), css.w / (cam.scale * canvas.width));
    [t.albedo, t.normal].forEach((target, part) => {
      destination(gl, target);
      bindTexture(gl, 0, r.sdf);
      gl.uniform1i(r.stone.at('uPart'), part);
      triangle();
    });
  }

  /** Visible part of a beam: light stops at the face of a wall, not in its middle. */
  function ends(b: Beams['live'][number]): [number, number, number, number] {
    const { seg } = b;
    const n = Math.max(Math.abs(seg.x1 - seg.x0), Math.abs(seg.y1 - seg.y0));
    const stop = seg.to < 0 ? n + 0.46 : run!.board.pieces[seg.to]!.kind === 'wall' ? n - 0.5 : n;
    const len = Math.max(0, b.shown >= n ? stop : Math.min(b.shown, stop));
    return [seg.x0, seg.y0, seg.x0 + DX[seg.dir]! * len, seg.y0 + DY[seg.dir]! * len];
  }

  function drawLights(r: Resources, t: Targets, v: View, uView: number[]): void {
    destination(gl, t.light);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const { instances: q } = r;
    const flicker = reducedMotion ? 1 : 0.96 + 0.04 * Math.sin(time * 9.1) * Math.sin(time * 5.3);
    const lamp = v.lampLevel * flicker;
    for (const b of beams.live) {
      if (b.delay > 0) continue;
      const c = lightColor(b.seg.color);
      q.add(...ends(b), c[0], c[1], c[2], 0.62 * b.level * lamp, 2.1, 0.3, 0, 0);
    }
    run!.board.pieces.forEach((p, i) => {
      if (p.kind === 'lamp') q.add(p.x, p.y, p.x, p.y, 1, 0.66, 0.3, 0.95 * lamp, 3.4, 0.55, 0, 0);
      const l = levels[i]!;
      if (l < 0.01) return;
      const c = lightColor(p.color);
      if (p.kind === 'crystal') q.add(p.x, p.y, p.x, p.y, c[0], c[1], c[2], 0.85 * l, 3.3, 0.6, 0, 0);
      if (p.kind === 'sleeper') q.add(p.x, p.y, p.x, p.y, 1, 0.1, 0.05, 0.8 * l, 2, 0.5, 0, 0);
    });
    r.light.use();
    gl.uniform4fv(r.light.at('uView'), uView);
    gl.uniform4fv(r.light.at('uSdfMap'), sdfMap);
    gl.uniform2f(r.light.at('uTexel'), 1 / t.light.width, 1 / t.light.height);
    gl.uniform1i(r.light.at('uSteps'), [6, 9, 14][quality]!);
    gl.uniform1i(r.light.at('uSdf'), 0);
    gl.uniform1i(r.light.at('uNormal'), 1);
    bindTexture(gl, 0, r.sdf);
    bindTexture(gl, 1, t.normal.texture);
    q.draw();
  }

  function drawPieces(r: Resources, t: Targets, v: View, uView: number[], layer: 0 | 1): void {
    const { instances: q } = r;
    const { pieces } = run!.board;
    const links = linkIndex();
    // Dotted lines on the floor connect pieces that turn together.
    for (const [group, link] of links) {
      const members = pieces.filter((p) => p.group === group);
      for (let m = 1; layer === 0 && m < members.length; m++) {
        const a = members[m - 1]!;
        const b = members[m]!;
        const n = Math.round(Math.hypot(b.x - a.x, b.y - a.y) * 5);
        for (let i = 2; i < n - 1; i++) q.add(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n, 0, 10, 0, 0, 0, 1, 0, 0, link + 1, 0);
      }
    }
    for (const p of pieces) if (p.kind !== 'wall' && layer === 0) q.add(p.x, p.y, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0);
    pieces.forEach((p, i) => {
      if (p.kind === 'wall') return;
      const c = lightColor(p.color);
      q.add(p.x, p.y, angles[i]!, KIND[p.kind], c[0], c[1], c[2], levels[i]!,
        p.kind === 'crystal' ? p.color : 0, beams.arrived(i) ? run!.trace.received[i]! : 0, (links.get(p.group) ?? -1) + 1, p.group >= 0 ? 1 : 0);
    });
    if (layer === 1 && v.focus >= 0) {
      const p = pieces[v.focus]!;
      for (const m of p.group >= 0 ? pieces.filter((o) => o.group === p.group) : [p]) q.add(m.x, m.y, 0, 8, 1, 1, 1, 1, 0, 0, 0, 0);
    }
    if (layer === 1 && v.hint) {
      const p = pieces[v.hint.piece]!;
      q.add(p.x, p.y, v.hint.turn * (p.kind === 'lamp' ? 2 : 1) * HALF_NOTCH, 9, 1, 1, 1, 1, 0, 0, 0, 0);
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    r.piece.use();
    gl.uniform4fv(r.piece.at('uView'), uView);
    gl.uniform1f(r.piece.at('uTime'), reducedMotion ? 0 : time);
    gl.uniform1f(r.piece.at('uAa'), 1.3 / (cam.scale * canvas.width / css.w));
    gl.uniform1f(r.piece.at('uLamp'), v.lampLevel * open);
    gl.uniform1f(r.piece.at('uDawnW'), dawn.on * Math.min(1, dawn.r / 6));
    gl.uniform3fv(r.piece.at('uLink[0]'), LINK.flat());
    gl.uniform1i(r.piece.at('uLayer'), layer);
    gl.uniform1i(r.piece.at('uLight'), 0);
    bindTexture(gl, 0, t.light.texture);
    q.draw();
  }

  /** Groups with more than one member, numbered. */
  function linkIndex(): Map<number, number> {
    const count = new Map<number, number>();
    for (const p of run!.board.pieces) if (p.group >= 0) count.set(p.group, (count.get(p.group) ?? 0) + 1);
    return new Map([...count].filter(([, n]) => n > 1).map(([g], i) => [g, i % LINK.length]));
  }

  function animate(dt: number): void {
    time += dt;
    open = Math.min(1, open + dt / 0.45);
    beams.update(run!.trace, open < 0.35 ? 0 : dt, reducedMotion);
    if (dawn.on > 0) dawn.r += dt * 15;
    const { pieces } = run!.board;
    pieces.forEach((p, i) => {
      const goal = run!.turns[i]! * HALF_NOTCH * (p.kind === 'lamp' ? 2 : 1);
      // A mirror looks the same after half a turn: always take the short way.
      const period = p.kind === 'lamp' ? Math.PI * 2 : Math.PI;
      let d = (goal - angles[i]!) % period;
      if (d > period / 2) d -= period;
      if (d < -period / 2) d += period;
      angles[i] = Math.abs(d) < 0.002 || reducedMotion ? goal : angles[i]! + d * (1 - Math.exp(-dt * 26));
      const got = run!.trace.received[i]!;
      const on = p.kind === 'crystal' ? got === p.color && beams.arrived(i)
        : p.kind === 'sleeper' ? got !== 0 && beams.arrived(i)
          : beams.live.some((b) => !b.dying && b.seg.from === i && b.delay <= 0);
      levels[i] = levels[i]! + ((on ? 1 : 0) - levels[i]!) * (1 - Math.exp(-dt * (on ? 9 : 14)));
    });
  }

  function blur(r: Resources, from: Target, to: Target, dx: number, dy: number, knee: number): void {
    destination(gl, to);
    bindTexture(gl, 0, from.texture);
    gl.uniform2f(r.blur.at('uDir'), dx / from.width, dy / from.height);
    gl.uniform1f(r.blur.at('uKnee'), knee);
    triangle();
  }

  function draw(v: View): void {
    if (gl.isContextLost()) return;
    const r = res ??= init();
    const t = targets ??= makeTargets(r);
    if (stoneDirty) drawStone(r, t);
    const { view: uView, inv } = view();
    drawLights(r, t, v, uView);

    destination(gl, t.scene);
    gl.disable(gl.BLEND);
    r.hall.use();
    gl.uniform4fv(r.hall.at('uInv'), inv);
    gl.uniform2f(r.hall.at('uBoard'), run!.board.w, run!.board.h);
    gl.uniform1f(r.hall.at('uTime'), reducedMotion ? 0 : time);
    gl.uniform1f(r.hall.at('uOpen'), open * open * (3 - 2 * open));
    gl.uniform4f(r.hall.at('uDawn'), dawn.x, dawn.y, dawn.r, dawn.on);
    ['uAlbedo', 'uNormal', 'uLight'].forEach((n, i) => gl.uniform1i(r.hall.at(n), i));
    bindTexture(gl, 2, t.light.texture);
    bindTexture(gl, 1, t.normal.texture);
    bindTexture(gl, 0, t.albedo.texture);
    triangle();
    bindTexture(gl, 2, null);

    gl.enable(gl.BLEND);
    drawPieces(r, t, v, uView, 0);

    gl.blendFunc(gl.ONE, gl.ONE);
    for (const b of beams.live) {
      if (b.delay > 0) continue;
      const c = lightColor(b.seg.color);
      r.instances.add(...ends(b), c[0], c[1], c[2], b.level * v.lampLevel, 0, b.seg.depth, 0, 0);
    }
    r.beam.use();
    gl.uniform4fv(r.beam.at('uView'), uView);
    gl.uniform1f(r.beam.at('uTime'), reducedMotion ? 0 : time);
    r.instances.draw();
    drawPieces(r, t, v, uView, 1);
    gl.blendFunc(gl.ONE, gl.ONE);

    if (quality > 0) {
      r.dust.use();
      gl.uniform4fv(r.dust.at('uView'), uView);
      gl.uniform2f(r.dust.at('uBoard'), run!.board.w, run!.board.h);
      gl.uniform1f(r.dust.at('uTime'), reducedMotion ? 0 : time);
      gl.uniform1f(r.dust.at('uPx'), cam.scale * canvas.width / css.w);
      gl.uniform1i(r.dust.at('uLight'), 0);
      bindTexture(gl, 0, t.light.texture);
      gl.bindVertexArray(r.dustVao);
      gl.drawArrays(gl.POINTS, 0, DUST);
      gl.bindVertexArray(null);
    }
    gl.disable(gl.BLEND);

    r.blur.use();
    gl.uniform1i(r.blur.at('uTex'), 0);
    const b = t.bloom;
    blur(r, t.scene, b[0]!, 2, 0, 0.75);
    blur(r, b[0]!, b[1]!, 0, 1, 0);
    blur(r, b[1]!, b[2]!, 1, 0, 0);
    blur(r, b[2]!, b[3]!, 0, 1, 0);
    blur(r, b[3]!, b[4]!, 1, 0, 0);
    blur(r, b[4]!, b[5]!, 0, 1, 0);

    destination(gl, null);
    r.post.use();
    ['uScene', 'uB0', 'uB1', 'uB2'].forEach((n, i) => gl.uniform1i(r.post.at(n), i));
    [t.scene, b[1]!, b[3]!, b[5]!].forEach((x, i) => bindTexture(gl, i, x.texture));
    gl.uniform1f(r.post.at('uTime'), reducedMotion ? 0 : time);
    gl.uniform1f(r.post.at('uDim'), v.backdrop ? 1 : 0);
    gl.uniform1f(r.post.at('uBloom'), 0.62);
    triangle();
    for (let i = 3; i >= 0; i--) bindTexture(gl, i, null);
  }

  const onLost = (e: Event): void => { e.preventDefault(); res = null; targets = null; };
  const onRestored = (): void => { stoneDirty = true; };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  // Compile now, so that a broken driver is noticed before the menu opens.
  res = init();

  return {
    resize(w, h, dpr, top, bottom) {
      css = { w: Math.max(1, w), h: Math.max(1, h), dpr, top, bottom };
      const { w: pw, h: ph } = pixels();
      if (pw !== canvas.width || ph !== canvas.height) freeTargets();
      layout();
    },
    setQuality(q) { if (q !== quality) { quality = q; freeTargets(); } },
    setRun(next, fade) {
      run = next;
      beams.reset();
      angles = next.turns.map((t, i) => t * HALF_NOTCH * (next.board.pieces[i]!.kind === 'lamp' ? 2 : 1));
      levels = next.turns.map(() => 0);
      dawn.on = 0;
      open = fade && !reducedMotion ? 0 : 1;
      layout();
    },
    consume(events: readonly GameEvent[]) {
      for (const e of events) {
        if (e.type === 'crystal_on') { dawn.x = e.x; dawn.y = e.y; }
        if (e.type === 'solved') { dawn.on = 1; dawn.r = reducedMotion ? 30 : 0; }
      }
    },
    render(next, dt, v) {
      if (next !== run) this.setRun(next, false);
      animate(Math.min(dt, 0.1));
      draw(v);
    },
    screenToCell: (x, y) => ({ x: (x - cam.x) / cam.scale, y: (y - cam.y) / cam.scale }),
    cellToScreen: (x, y) => ({ x: x * cam.scale + cam.x, y: y * cam.scale + cam.y }),
    setReducedMotion(on) { reducedMotion = on; },
    get ready() { return !gl.isContextLost(); },
    destroy() {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      freeTargets();
      if (res) {
        const { instances, dustVao, dustBuffer, sdf, hdr: _hdr, ...programs } = res;
        for (const p of Object.values(programs)) p.destroy();
        instances.destroy();
        gl.deleteVertexArray(dustVao);
        gl.deleteBuffer(dustBuffer);
        gl.deleteTexture(sdf);
      }
      res = null;
    },
  };
}
