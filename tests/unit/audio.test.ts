import { expect, it } from 'vitest';
import { createAudio, type AudioHost } from '../../src/audio';
import { MAX_VOICES } from '../../src/audio/voices';
import type { GameEvent } from '../../src/contracts';

const turn = { type: 'turn', step: 3, x: 1, y: 1 } as const;

function fixture() {
  const nodes: Array<{ connected: boolean }> = [];
  const sources: Array<{ onended: (() => void) | null }> = [];
  const param = { value: 0, setValueAtTime() {}, setTargetAtTime() {},
    exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} };
  function node() {
    const n = { gain: { ...param }, frequency: param, threshold: param, ratio: param,
      Q: param, attack: param, connected: false, onended: null as (() => void) | null,
      connect() { this.connected = true; }, disconnect() { this.connected = false; },
      start() { sources.push(this); }, stop() {} };
    nodes.push(n);
    return n;
  }
  let count = 0, resumes = 0, intervals = 0;
  const host = new EventTarget();
  const c = Object.assign(new EventTarget(), {
    currentTime: 0, state: 'suspended', sampleRate: 8000,
    createBuffer: () => ({ getChannelData: () => new Float32Array(24000) }),
    createGain: node, createOscillator: node, createBufferSource: node,
    createConvolver: node, createDynamicsCompressor: node, createBiquadFilter: node,
    async suspend() { c.state = 'suspended'; }, async close() { c.state = 'closed'; },
    async resume() {
      if (++resumes === 1) return new Promise<void>(() => {});
      c.state = 'running';
      c.dispatchEvent(new Event('statechange'));
    },
  });
  let timeout = () => {};
  Object.assign(host, {
    webkitAudioContext: class { constructor() { count++; return c; } },
    setInterval() { return ++intervals; }, clearInterval() { intervals--; },
    setTimeout(fn: () => void) { timeout = fn; return 1; }, clearTimeout() { timeout = () => {}; },
  });
  const audio = createAudio(host as unknown as AudioHost);
  return { audio, c, sources, count: () => count, intervals: () => intervals,
    connected: () => nodes.filter(n => n.connected).length, flush: () => timeout(),
    gesture: () => host.dispatchEvent(new Event('pointerup')) };
}

it('works without Web Audio', () => {
  const a = createAudio({} as AudioHost);
  a.unlock(); a.consume([turn]); a.ui('click'); a.suspend(); a.resume(); a.destroy();
});

it('waits for unlock, retries activation and respects lifecycle gates', () => {
  const { audio: a, c, count, gesture, intervals, sources, flush, connected } = fixture();
  a.resume(); a.setGlow(.6); a.consume([turn]); a.ui('hover'); gesture();
  expect(count()).toBe(0);
  a.unlock(); expect(intervals()).toBe(0);
  gesture(); expect(intervals()).toBe(1);
  c.state = 'interrupted'; c.dispatchEvent(new Event('statechange'));
  expect(intervals()).toBe(0);
  gesture(); expect(intervals()).toBe(1);
  a.setMuted(true); a.ui('click'); flush(); gesture();
  expect(a.muted).toBe(true);
  expect(c.state).toBe('suspended');
  a.suspend(); a.setMuted(false); gesture(); a.consume([turn]);
  expect(sources.length).toBe(4);
  a.resume(); expect(c.state).toBe('running');
  a.suspend(); expect(c.state).toBe('suspended');
  a.resume(); a.ui('click'); a.destroy(); a.destroy(); gesture(); a.unlock();
  expect(count()).toBe(1);
  expect(c.state).toBe('closed');
  expect(intervals()).toBe(0);
  expect(connected()).toBe(0);
});

it('throttles dragging, plays all cues and releases bounded voices', () => {
  const { audio: a, gesture, c, sources, connected } = fixture();
  a.unlock(); gesture(); a.setGlow(1);
  const base = connected();
  a.consume([turn]); c.currentTime = .05; a.consume([turn]);
  expect(sources.length).toBe(7);
  c.currentTime = .1; a.consume([turn]); expect(sources.length).toBe(10);
  const events: GameEvent[] = [
    { ...turn, type: 'crystal_on', color: 2, awake: 1, total: 2 },
    { ...turn, type: 'crystal_off', color: 4 }, { ...turn, type: 'sleeper_hit' },
    { type: 'solved', perfect: true }, { type: 'chamber_enter' }, { type: 'skip' },
    { type: 'hint' }, { type: 'oil_low', seconds: 3 }, { type: 'gameover' },
  ];
  for (const e of events) {
    const before = sources.length;
    a.consume([e]); expect(sources.length).toBeGreaterThan(before);
  }
  for (let i = 0; i < 100; i++) a.ui('hover');
  expect(sources.length).toBe(MAX_VOICES + 4);
  sources.forEach(s => s.onended?.());
  expect(connected()).toBe(base);
  a.ui('click'); expect(sources.length).toBe(MAX_VOICES + 5);
  a.destroy();
});
