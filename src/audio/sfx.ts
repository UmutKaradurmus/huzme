import type { GameEvent, UiSound } from '../contracts';
import type { Voices } from './voices';

const note = (steps: number) => 293.665 * 2 ** (steps / 12);
const scale = [0, 2, 3, 7, 9, 12];

export class Sfx {
  private last = -Infinity;
  constructor(private v: Voices) {}

  ui(sound: UiSound) {
    const click = sound === 'click';
    this.v.play(click ? 510 : 680, click ? .038 : .017, .075, 0, 320, .002, 'triangle');
  }

  private bell(f: number, delay: number, color: number, off = false) {
    const tail = off ? .62 : 3.4, gain = off ? .032 : .085;
    const end = off ? f * .75 : f;
    this.v.play(f, gain, tail, delay, end);
    this.v.play(f * 2.013, gain * (.15 + color * .019), tail * .62, delay, end * 2);
    this.v.play(f * 3.43, gain * .095, tail * .31, delay, end * 3.43);
  }

  event(e: GameEvent) {
    const v = this.v;
    switch (e.type) {
      case 'turn': {
        const now = v.ctx.currentTime;
        if (now - this.last < .085) return;
        this.last = now;
        const f = 550 + e.step * 17;
        v.play(f * 2, .085, .046, 0, f, .002, 'noise');
        v.play(f, .024, .095, 0, f, .002);
        v.play(f * 2.38, .008, .06);
        break;
      }
      case 'crystal_on':
        this.bell(note(scale[Math.round(5 * e.awake / Math.max(1, e.total))]), 0, e.color);
        break;
      case 'crystal_off':
        this.bell(note(0), 0, e.color, true);
        break;
      case 'sleeper_hit':
        v.play(156, .065, .95, 0, 98, .085);
        v.play(149, .035, .8, .11, 92, .09, 'triangle');
        break;
      case 'solved':
        [0, 7, 14, 21].forEach((n, i) => {
          this.bell(note(n), .32 * i, 3);
          v.play(note(n - 12), .038, 5, 0, note(n - 12), 1.25, 'triangle');
        });
        if (e.perfect) {
          v.play(note(24), .024, 3, 1.32, note(24), .24);
          v.play(note(24) + 4, .018, 3, 1.32, note(24), .32);
        }
        break;
      case 'chamber_enter':
        v.play(93, .1, 2.3, 0, 44, .31, 'triangle');
        v.play(170, .38, 2.1, 0, 66, .25, 'noise');
        v.play(460, .12, 2, .18, 1250, .48, 'noise');
        break;
      case 'skip':
        v.play(1650, .16, .48, 0, 190, .07, 'noise');
        break;
      case 'hint':
        v.play(note(7), .054, 1);
        v.play(note(14), .046, 1.25, .24);
        break;
      case 'oil_low': {
        const beat = (delay: number) => v.play(170, .068 - .003 * e.seconds, .18, delay, 80, .012);
        beat(0);
        beat(.13 + .012 * e.seconds);
        break;
      }
      case 'gameover':
        v.play(1250, .21, 1.45, 0, 210, .095, 'noise');
        v.play(220, .065, 1.6, 0, 146.83, .04);
        v.play(146.83, .048, 2.1, .54, 97.89, .08);
    }
  }
}
