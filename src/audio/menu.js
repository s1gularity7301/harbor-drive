// Menu sounds for bus 'ui {kind}': short dry clicks made of noise and a few
// damped inharmonic modes. Nothing sustained, nothing tuned, all under 120 ms.
import { rng } from '../core/math.js';
import { gain } from './util.js';
import { noise, modes, normalise } from './synth.js';

// kind: [seconds, level, shortest gap between repeats, fill]
const SOUNDS = {
  // A soft tick.
  move: [0.03, 0.05, 0.06, (d, sr, r) => {
    noise(d, sr, r, { lo: 1800, hi: 5200, attack: 0.0006, tau: 0.003, amp: 1 });
    modes(d, sr, r, { n: 7, lo: 900, hi: 3200, tau: 0.004, amp: 0.7 });
  }],
  // Two parts: a catch, then a fuller click.
  select: [0.1, 0.03, 0.08, (d, sr, r) => {
    noise(d, sr, r, { lo: 1500, hi: 6000, attack: 0.0005, tau: 0.003, amp: 0.7 });
    modes(d, sr, r, { n: 8, lo: 1100, hi: 3600, tau: 0.004, amp: 0.5 });
    noise(d, sr, r, { at: 0.038, lo: 350, hi: 2600, attack: 0.001, tau: 0.008, amp: 1 });
    modes(d, sr, r, { at: 0.038, n: 18, lo: 280, hi: 1600, tau: 0.011, amp: 1.1 });
  }],
  // Lower and duller.
  back: [0.08, 0.028, 0.08, (d, sr, r) => {
    noise(d, sr, r, { lo: 250, hi: 1500, attack: 0.001, tau: 0.008, amp: 1 });
    modes(d, sr, r, { n: 16, lo: 160, hi: 650, tau: 0.012, amp: 1.1 });
  }],
  // A light sweep: air whose colour rises as it passes.
  tab: [0.11, 0.027, 0.11, (d, sr, r) => {
    let low = 0, band = 0;
    for (let i = 0; i < d.length; i++) {
      const u = i / d.length;
      const f = 2 * Math.sin((Math.PI * 700 * 6 ** u) / sr);
      low += f * band;
      band += f * (r() * 2 - 1 - low - 0.9 * band);
      d[i] = band * Math.sin(Math.PI * u ** 0.7) ** 2;
    }
  }],
};

export function createMenu(ac, to) {
  const out = gain(ac, 1, to);
  const cache = {}, last = {};
  function buffer(kind) {
    if (cache[kind]) return cache[kind];
    const [seconds, , , fill] = SOUNDS[kind];
    const b = ac.createBuffer(1, Math.round(seconds * ac.sampleRate), ac.sampleRate);
    fill(b.getChannelData(0), ac.sampleRate, rng(kind.length * 97 + 5));
    normalise(b.getChannelData(0));
    return (cache[kind] = b);
  }
  return {
    out,
    // Returns whether anything was started.
    play(kind) {
      const sound = SOUNDS[kind];
      const t = ac.currentTime;
      // A held key repeats far faster than the ear wants clicks.
      if (!sound || t - (last[kind] ?? -1) < sound[2]) return false;
      last[kind] = t;
      const src = ac.createBufferSource(), g = gain(ac, sound[1], out);
      src.buffer = buffer(kind);
      src.connect(g);
      src.start();
      src.onended = () => {
        src.disconnect();
        g.disconnect();
      };
      return true;
    },
  };
}
