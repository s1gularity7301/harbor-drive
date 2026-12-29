import { rng } from '../core/math.js';

// Smooth parameter change. Skipped when the target has not moved, so an idle car
// does not pile up automation events. `p.v` remembers the last target.
export function set(ac, p, v, tau = 0.02) {
  if (!Number.isFinite(v)) return;
  if (p.v !== undefined && Math.abs(v - p.v) <= 1e-4 + Math.abs(p.v) * 1e-3 && v !== 0) return;
  if (p.v === v) return;
  p.v = v;
  p.setTargetAtTime(v, ac.currentTime, tau);
}

export const gain = (ac, value = 1, to) => {
  const g = ac.createGain();
  g.gain.value = value;
  if (to) g.connect(to);
  return g;
};

export const filter = (ac, type, frequency, q = 0.707, to, db = 0) => {
  const f = ac.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  f.Q.value = q;
  f.gain.value = db;
  // Coefficients once per block: a sample-accurate filter sweep costs four times
  // as much and sounds the same here.
  for (const p of [f.frequency, f.Q, f.gain, f.detune]) if ('automationRate' in p) p.automationRate = 'k-rate';
  if (to) f.connect(to);
  return f;
};

export const osc = (ac, type, frequency, to) => {
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.value = frequency;
  if (to) o.connect(to);
  o.start();
  return o;
};

export const loop = (ac, buffer, to, rate = 1, offset = 0) => {
  const s = ac.createBufferSource();
  s.buffer = buffer;
  s.loop = true;
  s.playbackRate.value = rate;
  if (to) s.connect(to);
  s.start(0, offset % buffer.duration);
  return s;
};

// Connect `node` to `to` only while it is making sound: an unconnected branch is
// not rendered at all. Call with the current activity; returns whether connected.
export function gate(ac, node, to, hold = 0.6) {
  let on = false, last = 0;
  return (active) => {
    if (active) {
      last = ac.currentTime;
      if (!on) node.connect(to);
      on = true;
    } else if (on && ac.currentTime - last > hold) {
      node.disconnect(to);
      on = false;
    }
    return on;
  };
}

export function buffers(ac) {
  const sr = ac.sampleRate;
  const make = (seconds, fill) => {
    const b = ac.createBuffer(1, Math.round(seconds * sr), sr);
    const d = b.getChannelData(0), fade = Math.round(0.25 * sr);
    const long = new Float32Array(d.length + fade);
    fill(long, rng(9001));
    d.set(long.subarray(0, d.length));
    // The overrun is crossfaded into the start, so the loop has no seam.
    for (let i = 0; i < fade; i++) {
      const u = ((i + 0.5) / fade) * Math.PI * 0.5;
      d[i] = d[i] * Math.sin(u) + long[d.length + i] * Math.cos(u);
    }
    return b;
  };
  const white = make(5.3, (d, r) => {
    for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
  });
  const pink = make(11.7, (d, r) => {
    let a = 0, b = 0, c = 0;
    for (let i = 0; i < d.length; i++) {
      const w = r() * 2 - 1;
      a = 0.99765 * a + w * 0.099046;
      b = 0.963 * b + w * 0.2965164;
      c = 0.57 * c + w * 1.0526913;
      d[i] = (a + b + c + w * 0.1848) * 0.2;
    }
  });
  // Loose stones: sparse, short, random clicks.
  const gravel = make(6.1, (d, r) => {
    let env = 0;
    for (let i = 0; i < d.length; i++) {
      if (r() < 130 / sr) env = 0.3 + 0.7 * r();
      d[i] = env * (r() * 2 - 1);
      env *= 1 - 320 / sr;
    }
  });
  // Noise whose level jumps about 20 times a second: turf and scraping metal.
  const rough = make(7.3, (d, r) => {
    let level = 0.5, target = 0.5;
    const step = Math.round(sr / 22);
    for (let i = 0; i < d.length; i++) {
      if (i % step === 0) target = 0.15 + 0.85 * r();
      level += (target - level) * (200 / sr);
      d[i] = level * (r() * 2 - 1);
    }
  });
  return { white, pink, gravel, rough };
}

// One enveloped noise or tone burst; the nodes free themselves when it ends.
export function burst(ac, to, { buffer, type, freq, to: endFreq, q = 1, peak, attack = 0.002, decay, at = 0, offset = 0, wave }) {
  if (!(peak > 0.0005)) return;
  const t = ac.currentTime + at;
  const end = t + attack + decay;
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0002, end);
  g.connect(to);
  let src, head, f;
  if (buffer) {
    src = ac.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    f = head = filter(ac, type ?? 'lowpass', freq, q, g);
    src.connect(f);
    if (endFreq) {
      f.frequency.setValueAtTime(freq, t);
      f.frequency.exponentialRampToValueAtTime(endFreq, end);
    }
    src.start(t, offset % buffer.duration);
  } else {
    src = head = ac.createOscillator();
    src.type = wave ?? 'sine';
    src.frequency.setValueAtTime(freq, t);
    if (endFreq) src.frequency.exponentialRampToValueAtTime(endFreq, end);
    src.connect(g);
    src.start(t);
  }
  src.stop(end + 0.01);
  src.onended = () => {
    src.disconnect();
    f?.disconnect();
    g.disconnect();
  };
  return head;
}
