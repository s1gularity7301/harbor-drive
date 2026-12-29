// Sample-level synthesis for everything that hits, scrapes or beeps. Buffers are
// computed once in plain loops; playing one costs a source and a gain.
// Recipes and their reasons: docs/research/impact-audio.md.
import { rng, TAU } from '../core/math.js';

const span = (r, a, b) => a + (b - a) * r();
const logSpan = (r, a, b) => a * (b / a) ** r();

// One damped mode: a two-pole resonator rung from `at` with a random phase.
function mode(d, sr, at, f, tau, amp, r) {
  const k = Math.exp(-1 / (tau * sr)), w = (TAU * f) / sr, phase = r() * TAU;
  const c = 2 * k * Math.cos(w), kk = k * k;
  let y2 = amp * Math.sin(phase - w) / k, y1 = amp * Math.sin(phase);
  const rise = Math.max(1, Math.round(0.0008 * sr));
  const i0 = Math.round(at * sr), n = Math.min(d.length - i0, Math.round(6 * tau * sr));
  for (let i = 0; i < n; i++) {
    d[i0 + i] += i < rise ? (y1 * i) / rise : y1;
    const y = c * y1 - kk * y2;
    y2 = y1;
    y1 = y;
  }
}

// Many inharmonic modes, higher ones dying sooner. `tilt` < 0 darkens.
export function modes(d, sr, r, { at = 0, n, lo, hi, tau, amp, tilt = -0.3, damp = 0.5 }) {
  const ratio = hi / lo;
  for (let i = 0; i < n; i++) {
    // Stratified in log frequency, so no two pile up into one loud line.
    const f = lo * ratio ** ((i + r()) / n);
    mode(d, sr, at + r() * 0.002, f, tau * (600 / (f + 200)) ** damp * span(r, 0.6, 1.4),
      (amp / Math.sqrt(n)) * span(r, 0.6, 1.2) * (f / 600) ** tilt, r);
  }
}

// Band-limited noise with its own attack and decay (one-pole edges, run twice).
export function noise(d, sr, r, { at = 0, lo = 30, hi = 8000, attack = 0.001, tau, amp, len }) {
  const a = 1 - Math.exp((-TAU * hi) / sr), b = 1 - Math.exp((-TAU * lo) / sr);
  const i0 = Math.round(at * sr), n = Math.min(d.length - i0, Math.round((len ?? attack + 6 * tau) * sr));
  if (n <= 0) return;
  const norm = amp / Math.sqrt(Math.max(0.01, a - b * 0.8));
  let l1 = 0, l2 = 0, h1 = 0, h2 = 0;
  const up = Math.max(1, attack * sr), k = Math.exp(-1 / (tau * sr));
  let env = 1;
  for (let i = 0; i < n; i++) {
    const w = r() * 2 - 1;
    l1 += (w - l1) * a;
    l2 += (l1 - l2) * a;
    h1 += (l2 - h1) * b;
    const hp = l2 - h1;
    h2 += (hp - h2) * b;
    if (i >= up) env *= k;
    d[i0 + i] += (hp - h2) * env * norm * (i < up ? i / up : 1);
  }
}

// A cloud of short grains: crunching metal, grit, glass, loose trim.
function grains(d, sr, r, { at = 0, dur, rate, fall, lo, hi, tau, amp }) {
  let t = 0;
  while (t < dur) {
    const level = Math.exp(-t / fall) * amp;
    const f = logSpan(r, lo, hi);
    noise(d, sr, r, { at: at + t, lo: f * 0.6, hi: f * 1.5, attack: 0.0004, tau: tau * span(r, 0.4, 1.6), amp: level * r() ** 0.7 });
    t += -Math.log(1 - r()) / (rate * Math.exp(-t / (fall * 2)) + 4);
  }
}

// Contact recipes per material. Times in seconds.
const HIT = {
  concrete(d, sr, r) {
    noise(d, sr, r, { lo: 600, hi: 9000, attack: 0.0003, tau: 0.004, amp: 1.2 });
    noise(d, sr, r, { lo: 120, hi: 2600, attack: 0.001, tau: 0.035, amp: 0.8 });
    modes(d, sr, r, { n: 90, lo: 110, hi: 4200, tau: 0.02, amp: 1.4 });
    grains(d, sr, r, { at: 0.006, dur: 0.22, rate: 260, fall: 0.07, lo: 900, hi: 6000, tau: 0.002, amp: 0.35 });
  },
  steel(d, sr, r) {
    noise(d, sr, r, { lo: 700, hi: 10000, attack: 0.0003, tau: 0.005, amp: 1 });
    noise(d, sr, r, { lo: 200, hi: 3500, attack: 0.001, tau: 0.04, amp: 0.45 });
    // The beam rings on; its modes come in close, beating pairs.
    modes(d, sr, r, { n: 150, lo: 160, hi: 4200, tau: 0.11, amp: 1.5, tilt: -0.35, damp: 1 });
    modes(d, sr, r, { at: 0.004, n: 110, lo: 210, hi: 3200, tau: 0.075, amp: 1, damp: 1 });
    noise(d, sr, r, { at: 0.01, lo: 800, hi: 5000, attack: 0.004, tau: 0.09, amp: 0.16 });
    // Neighbouring posts answer a little later.
    for (const at of [span(r, 0.05, 0.08), span(r, 0.12, 0.17)]) {
      noise(d, sr, r, { at, lo: 200, hi: 2500, tau: 0.012, amp: 0.3 });
      modes(d, sr, r, { at, n: 30, lo: 130, hi: 2400, tau: 0.05, amp: 0.45 });
    }
  },
  wood(d, sr, r) {
    noise(d, sr, r, { lo: 300, hi: 4500, attack: 0.0004, tau: 0.006, amp: 1 });
    noise(d, sr, r, { lo: 90, hi: 1400, attack: 0.002, tau: 0.05, amp: 0.7 });
    modes(d, sr, r, { n: 80, lo: 90, hi: 2400, tau: 0.04, amp: 1.5, tilt: -0.5 });
    grains(d, sr, r, { at: 0.01, dur: 0.18, rate: 90, fall: 0.06, lo: 700, hi: 3500, tau: 0.003, amp: 0.45 });
  },
  pole(d, sr, r) {
    noise(d, sr, r, { lo: 500, hi: 8000, attack: 0.0003, tau: 0.005, amp: 1.1 });
    noise(d, sr, r, { lo: 100, hi: 1800, attack: 0.001, tau: 0.035, amp: 0.7 });
    modes(d, sr, r, { n: 130, lo: 130, hi: 3000, tau: 0.1, amp: 1.3, tilt: -0.5, damp: 0.9 });
    noise(d, sr, r, { at: 0.008, lo: 500, hi: 3500, attack: 0.003, tau: 0.07, amp: 0.14 });
  },
  prop(d, sr, r) {
    // Cardboard and plastic: a slap, a hollow knock, then tumbling.
    noise(d, sr, r, { lo: 250, hi: 5000, attack: 0.001, tau: 0.016, amp: 1 });
    modes(d, sr, r, { n: 45, lo: 180, hi: 1600, tau: 0.012, amp: 1 });
    for (let k = 0, at = span(r, 0.06, 0.1); k < 4; k++, at += span(r, 0.05, 0.14)) {
      noise(d, sr, r, { at, lo: 300, hi: 3500, tau: 0.01, amp: 0.55 / (k + 1) });
      modes(d, sr, r, { at, n: 18, lo: 220, hi: 1400, tau: 0.01, amp: 0.5 / (k + 1) });
    }
  },
  rock(d, sr, r) {
    noise(d, sr, r, { lo: 900, hi: 11000, attack: 0.0002, tau: 0.003, amp: 1.4 });
    noise(d, sr, r, { lo: 100, hi: 2000, attack: 0.001, tau: 0.03, amp: 0.8 });
    modes(d, sr, r, { n: 70, lo: 150, hi: 5000, tau: 0.014, amp: 1.2 });
    grains(d, sr, r, { at: 0.005, dur: 0.3, rate: 320, fall: 0.09, lo: 700, hi: 7000, tau: 0.0025, amp: 0.5 });
  },
};

const LAYERS = {
  // The body's own low thump: no sweep, a dense clump of heavily damped modes.
  thump: [0.45, (d, sr, r) => {
    noise(d, sr, r, { lo: 35, hi: 150, attack: 0.004, tau: 0.06, amp: 0.9 });
    modes(d, sr, r, { n: 22, lo: 45, hi: 240, tau: 0.045, amp: 1.6, tilt: -0.3 });
  }],
  // Panel buckling and plastic cracking.
  crunch: [0.6, (d, sr, r) => {
    grains(d, sr, r, { at: 0.004, dur: 0.34, rate: 480, fall: 0.09, lo: 350, hi: 5500, tau: 0.004, amp: 0.8 });
    modes(d, sr, r, { n: 90, lo: 110, hi: 2800, tau: 0.028, amp: 0.9 });
    for (let k = 0; k < 4; k++) noise(d, sr, r, { at: span(r, 0.01, 0.2), lo: 1200, hi: 7000, tau: 0.003, amp: 0.7 });
  }],
  // Glass and trim coming down afterwards.
  debris: [1.5, (d, sr, r) => {
    grains(d, sr, r, { at: 0.07, dur: 1.2, rate: 85, fall: 0.35, lo: 2200, hi: 9000, tau: 0.003, amp: 0.8 });
    for (let k = 0; k < 14; k++) {
      const at = 0.1 + r() ** 1.6;
      modes(d, sr, r, { at, n: 9, lo: 1400, hi: 8000, tau: 0.012, amp: 0.55 * Math.exp(-at / 0.5) });
    }
  }],
  // Loose things in the cabin buzzing against their mounts.
  rattle: [0.75, (d, sr, r) => {
    for (let t = 0.015; t < 0.6; t += span(r, 0.018, 0.045)) {
      const a = Math.exp(-t / 0.2);
      noise(d, sr, r, { at: t, lo: 400, hi: 3500, tau: 0.004, amp: 0.8 * a });
      modes(d, sr, r, { at: t, n: 10, lo: 250, hi: 2200, tau: 0.008, amp: 0.6 * a });
    }
  }],
  // A light brush: paint against whatever it is, no crunch.
  tap: [0.3, (d, sr, r) => {
    noise(d, sr, r, { lo: 250, hi: 3500, attack: 0.002, tau: 0.02, amp: 0.8 });
    modes(d, sr, r, { n: 60, lo: 120, hi: 2400, tau: 0.018, amp: 1.1 });
    grains(d, sr, r, { at: 0.01, dur: 0.09, rate: 150, fall: 0.04, lo: 900, hi: 4500, tau: 0.002, amp: 0.35 });
  }],
};

export function normalise(d, peak = 0.9) {
  let m = 0;
  for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
  if (m > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / m;
  // No step at the end.
  const tail = Math.min(d.length, 480);
  for (let i = 0; i < tail; i++) d[d.length - 1 - i] *= i / tail;
}

// Seamless 4 s of dragging contact: irregular grains over a stick-slip swell.
function scrapeLoop(ac, steel) {
  const sr = ac.sampleRate, n = 4 * sr, r = rng(steel ? 511 : 733);
  const d = new Float32Array(n + sr);
  grains(d, sr, r, steel
    ? { dur: 4, rate: 420, fall: 1e9, lo: 600, hi: 7500, tau: 0.0035, amp: 0.7 }
    : { dur: 4, rate: 800, fall: 1e9, lo: 250, hi: 5000, tau: 0.0022, amp: 0.8 });
  noise(d, sr, r, { lo: steel ? 500 : 180, hi: steel ? 6000 : 3000, attack: 0.001, tau: 1e3, amp: steel ? 0.09 : 0.14, len: 4 });
  for (let i = n; i < d.length; i++) d[i - n] += d[i];
  const dry = d.slice(0, n);
  if (steel) {
    // The rail or panel answers: broad, weak resonances, warmed up for one pass.
    for (let m = 0; m < 28; m++) {
      const f = 350 * (5200 / 350) ** ((m + r()) / 28), k = Math.exp((-TAU * f) / (60 * sr)), c = 2 * k * Math.cos((TAU * f) / sr);
      const g = (1 - k) * 0.9;
      let y1 = 0, y2 = 0;
      for (let i = -sr / 4; i < n; i++) {
        const y = g * dry[(i + n) % n] + c * y1 - k * k * y2;
        y2 = y1;
        y1 = y;
        if (i >= 0) d[i] += y;
      }
    }
  }
  const out = ac.createBuffer(1, n, sr), o = out.getChannelData(0);
  // Level wanders a few times a second; the table wraps with the loop.
  const steps = 72, level = Float32Array.from({ length: steps }, () => span(r, 0.35, 1));
  let m = 0;
  for (let i = 0; i < n; i++) {
    const x = (i / n) * steps, k = x | 0, u = x - k;
    o[i] = d[i] * (level[k] * (1 - u) + level[(k + 1) % steps] * u);
    m = Math.max(m, Math.abs(o[i]));
  }
  for (let i = 0; i < n; i++) o[i] *= 0.9 / m;
  return out;
}

// Start-light tones: three short, one higher and longer. Fundamental plus two
// harmonics gives them an edge that carries over a revving V8.
function beep(ac, go) {
  const sr = ac.sampleRate, len = go ? 0.75 : 0.17, f = go ? 1760 : 880;
  const out = ac.createBuffer(1, Math.round(len * sr), sr), d = out.getChannelData(0);
  const release = go ? 0.12 : 0.025;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, w = TAU * f * t;
    const env = Math.min(1, t / 0.004, (len - t) / release);
    d[i] = env * 0.62 * (Math.sin(w) + 0.4 * Math.sin(2 * w) + 0.2 * Math.sin(3 * w));
  }
  return out;
}

// Lazy, cached bank of everything above.
export function createBank(ac, lite) {
  const cache = new Map();
  const counts = lite ? { hit: 2, tap: 2, thump: 1, crunch: 2, debris: 1, rattle: 1 }
    : { hit: 4, tap: 3, thump: 3, crunch: 4, debris: 3, rattle: 2 };
  function render(name, i) {
    const key = name + i;
    let buf = cache.get(key);
    if (buf) return buf;
    const [seconds, fill] = LAYERS[name] ?? [name === 'steel' || name === 'pole' ? 1 : 0.6, HIT[name]];
    buf = ac.createBuffer(1, Math.round(seconds * ac.sampleRate), ac.sampleRate);
    const d = buf.getChannelData(0);
    let seed = 17;
    for (const c of key) seed = seed * 31 + c.charCodeAt(0);
    fill(d, ac.sampleRate, rng(seed));
    normalise(d);
    cache.set(key, buf);
    return buf;
  }
  const last = {};
  const random = rng(8086);
  return {
    // A variant, never the one just played.
    pick(name) {
      const n = counts[name] ?? counts.hit;
      let i = Math.floor(random() * n);
      if (n > 1 && i === last[name]) i = (i + 1) % n;
      last[name] = i;
      return render(name, i);
    },
    scrape(steel) {
      const key = steel ? 'scrapeSteel' : 'scrapeStone';
      if (!cache.has(key)) cache.set(key, scrapeLoop(ac, steel));
      return cache.get(key);
    },
    beep(go) {
      const key = go ? 'go' : 'ready';
      if (!cache.has(key)) cache.set(key, beep(ac, go));
      return cache.get(key);
    },
    // Fill the cache in small slices so that no frame stalls on the first crash.
    warm() {
      const jobs = [() => this.beep(false), () => this.beep(true), () => this.scrape(false), () => this.scrape(true)];
      for (const [name, n] of Object.entries(counts)) {
        for (const id of name === 'hit' ? Object.keys(HIT) : [name]) {
          for (let i = 0; i < n; i++) jobs.push(() => render(id, i));
        }
      }
      const next = () => {
        if (!jobs.length || ac.state === 'closed') return;
        jobs.shift()();
        setTimeout(next, 40);
      };
      setTimeout(next, 200);
    },
  };
}
