import type { GameAudio } from '../contracts';
import { ambience } from './ambience';
import { Voices } from './voices';
import { Sfx } from './sfx';

export interface AudioHost extends Pick<Window, 'setInterval' | 'clearInterval' | 'setTimeout'
  | 'clearTimeout' | 'addEventListener' | 'removeEventListener'> {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

const gestures = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];

function attempt(action: () => Promise<void>, done = () => {}) {
  try { void action().then(done).catch(() => {}); } catch { /* Older WebKit can throw synchronously. */ }
}

export function createAudio(
  host: AudioHost | undefined = typeof window === 'undefined' ? undefined : window,
): GameAudio {
  let graph: { v: Voices; air: ReturnType<typeof ambience>; fx: Sfx } | undefined;
  let muted = false, paused = false, dead = false, glow = 0;
  let timer: number | undefined;
  const enabled = () => !dead && !paused && !muted;
  const audible = () => enabled() && graph?.v.ctx.state === 'running';

  function sleep() {
    timer = undefined;
    const c = graph?.v.ctx;
    if (c && !enabled() && c.state !== 'closed') attempt(() => c.suspend(), () => {
      if (enabled() && c.state === 'suspended') retry();
    });
  }

  function sync() {
    if (!graph) return;
    if (audible()) graph.air.start();
    else {
      graph.air.pause();
      if (graph.v.ctx.state === 'running' && timer === undefined) sleep();
    }
  }

  function retry() {
    const c = graph?.v.ctx;
    if (!c || !enabled() || c.state === 'closed') return;
    // Touch press may leave resume pending forever. Retry on release even then.
    if (c.state !== 'running') attempt(() => c.resume(), sync);
    else sync();
  }

  function update() {
    if (!graph || !host) return;
    if (timer !== undefined) host.clearTimeout(timer);
    timer = undefined;
    const { ctx, master } = graph.v;
    const gain = master.gain, t = ctx.currentTime;
    gain.cancelScheduledValues(t);
    gain.setValueAtTime(gain.value, t);
    gain.linearRampToValueAtTime(enabled() ? 1 : 0, t + .02);
    if (enabled()) retry();
    else {
      graph.air.pause();
      if (paused || ctx.state !== 'running') sleep();
      else timer = host.setTimeout(sleep, 25);
    }
  }

  function dispose() {
    if (!graph) return;
    const { v, air } = graph;
    graph = undefined;
    if (timer !== undefined) host?.clearTimeout(timer);
    gestures.forEach(k => host?.removeEventListener(k, retry, true));
    v.ctx.removeEventListener('statechange', sync);
    air.destroy();
    v.destroy();
    attempt(() => v.ctx.close());
  }

  return {
    unlock() {
      if (dead || !host) return;
      if (graph) return retry();
      const C = host.AudioContext ?? host.webkitAudioContext;
      if (!C) return;
      let c: AudioContext | undefined;
      try {
        const ctx = c = new C();
        const v = new Voices(ctx);
        graph = { v, air: ambience(v, host), fx: new Sfx(v) };
        graph.air.glow(glow);
        ctx.addEventListener('statechange', sync);
        gestures.forEach(k => host.addEventListener(k, retry, true));
        update();
      } catch {
        if (graph) dispose();
        else if (c) attempt(() => c!.close());
      }
    },
    consume(events) { if (audible()) for (const e of events) graph?.fx.event(e); },
    ui(sound) { if (audible()) graph?.fx.ui(sound); },
    setGlow(value) {
      const x = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
      if (dead || glow === x) return;
      glow = x;
      graph?.air.glow(x);
    },
    get muted() { return muted; },
    setMuted(m) { if (!dead && muted !== m) { muted = m; update(); } },
    suspend() { if (!dead && !paused) { paused = true; update(); } },
    resume() { if (!dead) { paused = false; update(); } },
    destroy() { dead = true; dispose(); },
  };
}
