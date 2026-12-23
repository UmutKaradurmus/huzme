import type { Run } from '../core/types';

export interface ControlHost {
  /** The chamber the player may turn things in, or null. */
  active(): Run | null;
  toCell(x: number, y: number): { x: number; y: number };
  turn(piece: number, delta: number): void;
  focus(piece: number): void;
  key(action: 'pause' | 'mute' | 'hint' | 'reset'): void;
}

const SLOP = 10;
/** Fingers are less exact than the drawing: a piece may be hit a little outside its cell. */
const REACH = 0.72;

/** Tap or click turns a piece by one notch; dragging around it turns it like a dial. Keyboard: arrows and space. */
export function createControls(surface: HTMLElement, host: ControlHost, signal: AbortSignal): { reset(): void } {
  let grab: { id: number; piece: number; x: number; y: number; angle: number; dragging: boolean; back: boolean } | null = null;
  let focused = -1;
  let wheel = 0;

  const pick = (e: MouseEvent): number => {
    const run = host.active();
    if (!run) return -1;
    const c = host.toCell(e.clientX, e.clientY);
    let best = -1;
    let near = REACH;
    run.board.pieces.forEach((p, i) => {
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (p.group >= 0 && d < near) { near = d; best = i; }
    });
    // Another piece or wall right under the finger wins over a neighbour within reach.
    const under = run.board.pieces.findIndex((p) => p.x === Math.round(c.x) && p.y === Math.round(c.y));
    return under >= 0 && under !== best ? (run.board.pieces[under]!.group >= 0 ? under : -1) : best;
  };
  const angleAt = (piece: number, e: MouseEvent): number => {
    const p = host.active()!.board.pieces[piece]!;
    const c = host.toCell(e.clientX, e.clientY);
    return Math.atan2(c.y - p.y, c.x - p.x);
  };
  const setFocus = (piece: number): void => { if (piece !== focused) { focused = piece; host.focus(piece); } };

  surface.addEventListener('pointerdown', (e) => {
    if (grab || (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2)) return;
    const piece = pick(e);
    setFocus(piece);
    if (piece < 0) return;
    e.preventDefault();
    try { surface.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    grab = { id: e.pointerId, piece, x: e.clientX, y: e.clientY, angle: angleAt(piece, e), dragging: false, back: e.button === 2 || e.shiftKey };
  }, { signal });

  surface.addEventListener('pointermove', (e) => {
    if (!grab) { if (e.pointerType === 'mouse') setFocus(pick(e)); return; }
    if (e.pointerId !== grab.id) return;
    const run = host.active();
    if (!run) { grab = null; return; }
    const p = run.board.pieces[grab.piece]!;
    const c = host.toCell(e.clientX, e.clientY);
    const away = Math.hypot(c.x - p.x, c.y - p.y);
    const angle = Math.atan2(c.y - p.y, c.x - p.x);
    if (!grab.dragging) {
      if (Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < SLOP) return;
      grab.dragging = true;
      // The finger usually starts in the middle, where angles mean nothing: count from where it leaves.
      grab.angle = angle;
      return;
    }
    if (away < 0.22) { grab.angle = angle; return; }
    const notch = p.kind === 'lamp' ? Math.PI / 4 : Math.PI / 8;
    let d = angle - grab.angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const steps = Math.trunc(d / notch * 1.15);
    if (steps === 0) return;
    grab.angle += steps * notch;
    host.turn(grab.piece, ((steps % 8) + 8) % 8);
  }, { signal });

  const up = (e: PointerEvent): void => {
    if (!grab || e.pointerId !== grab.id) return;
    const g = grab;
    grab = null;
    if (e.type === 'pointerup' && !g.dragging && host.active()) host.turn(g.piece, g.back ? 7 : 1);
    if (e.pointerType !== 'mouse') setFocus(-1);
  };
  surface.addEventListener('pointerup', up, { signal });
  surface.addEventListener('pointercancel', up, { signal });
  surface.addEventListener('lostpointercapture', (e) => { if (grab?.id === e.pointerId) grab = null; }, { signal });
  surface.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
  surface.addEventListener('wheel', (e) => {
    e.preventDefault();
    const piece = pick(e);
    if (piece < 0) return;
    wheel += e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
    if (Math.abs(wheel) < 60) return;
    host.turn(piece, wheel > 0 ? 1 : 7);
    wheel = 0;
  }, { signal, passive: false });

  /** Next piece in the pressed direction: near ones first, straight ahead preferred. */
  const move = (run: Run, dx: number, dy: number): void => {
    const { pieces } = run.board;
    const from = focused >= 0 ? pieces[focused]! : { x: (run.board.w - 1) / 2 - dx * 99, y: (run.board.h - 1) / 2 - dy * 99 };
    let best = -1;
    let cost = Infinity;
    pieces.forEach((p, i) => {
      if (p.group < 0 || i === focused) return;
      const ahead = (p.x - from.x) * dx + (p.y - from.y) * dy;
      const side = Math.abs((p.x - from.x) * dy) + Math.abs((p.y - from.y) * dx);
      if (ahead > 0 && ahead + side * 2 < cost) { cost = ahead + side * 2; best = i; }
    });
    if (best >= 0) setFocus(best);
  };

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM' && !e.repeat) { host.key('mute'); return; }
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { host.key('pause'); return; }
    const run = host.active();
    if (!run) return;
    if (e.code === 'KeyH' && !e.repeat) { host.key('hint'); return; }
    if (e.code === 'KeyR' && !e.repeat) { host.key('reset'); return; }
    if (e.code === 'KeyN') {
      // Arrows cannot reach every piece on every board; this walks through all of them.
      const all = run.board.pieces.map((p, i) => ({ p, i })).filter(({ p }) => p.group >= 0).sort((a, b) => a.p.y - b.p.y || a.p.x - b.p.x);
      const at = all.findIndex(({ i }) => i === focused);
      setFocus(all[(at + (e.shiftKey && at >= 0 ? all.length - 1 : 1)) % all.length]!.i);
      return;
    }
    const dir = ({ ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] } as const)[e.code as 'KeyA'];
    if (dir) { e.preventDefault(); move(run, dir[0], dir[1]); return; }
    const onButton = document.activeElement instanceof HTMLButtonElement;
    const cw = e.code === 'KeyE' || ((e.code === 'Space' || e.code === 'Enter') && !onButton && !e.shiftKey);
    const ccw = e.code === 'KeyQ' || (e.code === 'Space' && !onButton && e.shiftKey);
    if ((cw || ccw) && focused >= 0) { e.preventDefault(); host.turn(focused, cw ? 1 : 7); }
  }, { signal });

  return { reset() { grab = null; wheel = 0; focused = -1; host.focus(-1); } };
}
