export const MAX_VOICES = 48;

export class Voices {
  private active = new Map<AudioScheduledSourceNode, AudioNode[]>();
  private noise: AudioBuffer;
  readonly bus: GainNode;
  readonly master: GainNode;
  private chain: AudioNode[];

  constructor(readonly ctx: AudioContext) {
    const rate = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, rate, rate);
    const grain = this.noise.getChannelData(0);
    for (let i = 0; i < rate; i++) grain[i] = Math.random() * 2 - 1;
    const hall = ctx.createBuffer(2, rate * 3, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = hall.getChannelData(ch);
      let low = 0;
      // Later reflections lose progressively more high-frequency energy.
      for (let i = Math.floor(rate * .023); i < data.length; i++) {
        const t = i / rate;
        low += (Math.random() * 2 - 1 - low) * .42 / (1 + 3 * t);
        data[i] = low * Math.exp(-2.35 * t);
      }
    }
    const room = ctx.createConvolver(), wet = ctx.createGain();
    room.buffer = hall;
    wet.gain.value = .4;
    this.bus = ctx.createGain();
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -15;
    limiter.ratio.value = 10;
    limiter.attack.value = .003;
    this.bus.connect(room);
    room.connect(wet);
    wet.connect(this.master);
    this.bus.connect(this.master);
    this.master.connect(limiter);
    limiter.connect(ctx.destination);
    this.chain = [this.bus, room, wet, this.master, limiter];
  }

  // For air and stone, pitch sweeps the noise filter instead of an oscillator.
  play(hz: number, level: number, length: number, delay = 0, end = hz,
       attack = .006, wave: OscillatorType | 'noise' = 'sine') {
    if (this.active.size >= MAX_VOICES) return;
    const c = this.ctx, t = c.currentTime + delay, stop = t + length;
    const env = c.createGain();
    let source: AudioScheduledSourceNode, pitch: AudioParam;
    const nodes: AudioNode[] = [env];
    if (wave === 'noise') {
      const n = c.createBufferSource(), filter = c.createBiquadFilter();
      n.buffer = this.noise;
      n.loop = true;
      filter.type = 'bandpass';
      filter.Q.value = .8;
      n.connect(filter);
      filter.connect(env);
      nodes.push(filter);
      source = n;
      pitch = filter.frequency;
    } else {
      const o = c.createOscillator();
      o.type = wave;
      o.connect(env);
      source = o;
      pitch = o.frequency;
    }
    pitch.setValueAtTime(hz, t);
    if (end !== hz) pitch.exponentialRampToValueAtTime(end, t + length * .65);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + attack);
    env.gain.exponentialRampToValueAtTime(.00005, stop);
    env.connect(this.bus);
    this.active.set(source, [source, ...nodes]);
    source.onended = () => this.release(source);
    try {
      source.start(t);
      source.stop(stop);
    } catch {
      this.release(source);
    }
  }

  private release(source: AudioScheduledSourceNode) {
    source.onended = null;
    this.active.get(source)?.forEach(node => node.disconnect());
    this.active.delete(source);
  }

  destroy() {
    for (const source of this.active.keys()) {
      try { source.stop(); } catch { /* Source already ended. */ }
      this.release(source);
    }
    this.chain.forEach(node => node.disconnect());
  }
}
