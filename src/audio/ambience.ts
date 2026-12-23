import type { Voices } from './voices';

export function ambience(v: Voices, host: Pick<Window, 'setInterval' | 'clearInterval'>) {
  const c = v.ctx, filter = c.createBiquadFilter();
  filter.frequency.value = 135;
  filter.connect(v.bus);
  const tones = [73.42, 73.73, 110.12, 164.81].map((hz, i) => {
    const osc = c.createOscillator(), amp = c.createGain();
    osc.type = 'triangle';
    osc.frequency.value = hz;
    amp.gain.value = i < 2 ? .017 : 0;
    osc.connect(amp);
    amp.connect(filter);
    osc.start();
    return { osc, amp };
  });
  let timer: number | undefined;
  function pause() {
    if (timer !== undefined) host.clearInterval(timer);
    timer = undefined;
  }
  return {
    glow(x: number) {
      filter.frequency.setTargetAtTime(135 + 680 * x, c.currentTime, .85);
      tones[2].amp.gain.setTargetAtTime(.014 * x, c.currentTime, 1);
      tones[3].amp.gain.setTargetAtTime(.011 * x * x, c.currentTime, 1.4);
    },
    start() {
      if (timer !== undefined) return;
      timer = host.setInterval(() => {
        if (c.state !== 'running') return;
        const r = Math.random();
        if (r < .22) v.play(390, .056, 6, 0, 890, 2, 'noise');
        else if (r < .41) v.play(490, .014, 1.3, 0, 680, .014);
      }, 6500);
    },
    pause,
    destroy() {
      pause();
      for (const { osc, amp } of tones) {
        osc.stop();
        osc.disconnect();
        amp.disconnect();
      }
      filter.disconnect();
    },
  };
}
