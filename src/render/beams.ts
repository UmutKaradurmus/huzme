import type { Segment, Trace } from '../core/types';

/** Cells per second at which new light pours through the hall. */
const SPEED = 42;
const FADE = 0.14;

export interface LiveBeam {
  seg: Segment;
  /** Length shown so far, in steps between cells. */
  shown: number;
  delay: number;
  /** 1 while lit; runs to 0 after the light was taken away. */
  level: number;
  dying: boolean;
}

const key = (s: Segment): string => `${s.x0},${s.y0},${s.dir},${s.color}`;
export const cells = (s: Segment): number => Math.max(Math.abs(s.x1 - s.x0), Math.abs(s.y1 - s.y0));

/** Turns the instant jumps of the simulation into light that pours in and fades out. */
export class Beams {
  readonly live: LiveBeam[] = [];
  private shownTrace: Trace | null = null;

  reset(): void { this.live.length = 0; this.shownTrace = null; }

  update(trace: Trace, dt: number, instant: boolean): void {
    if (trace !== this.shownTrace) {
      this.shownTrace = trace;
      const old = new Map(this.live.filter((b) => !b.dying).map((b) => [key(b.seg), b]));
      const fresh = trace.segments.filter((s) => !old.has(key(s)));
      const first = Math.min(...fresh.map((s) => s.depth));
      for (const s of trace.segments) {
        const b = old.get(key(s));
        old.delete(key(s));
        if (!b) this.live.push({ seg: s, shown: 0, delay: (s.depth - first) / SPEED, level: 1, dying: false });
        else { b.seg = s; b.shown = Math.min(b.shown, cells(s)); }
      }
      for (const b of old.values()) b.dying = true;
    }
    for (let i = this.live.length - 1; i >= 0; i--) {
      const b = this.live[i]!;
      if (b.dying) { b.level -= dt / FADE; if (b.level <= 0) this.live.splice(i, 1); continue; }
      if (instant) { b.delay = 0; b.shown = Infinity; }
      else if (b.delay > 0) b.delay -= dt;
      else b.shown += dt * SPEED;
      b.shown = Math.min(b.shown, cells(b.seg));
    }
  }

  /** True once the light has arrived at the piece (or none is on its way). */
  arrived(piece: number): boolean {
    return this.live.every((b) => b.dying || b.seg.to !== piece || (b.delay <= 0 && b.shown >= cells(b.seg)));
  }
}
