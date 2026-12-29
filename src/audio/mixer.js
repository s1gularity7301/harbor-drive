import { rng } from '../core/math.js';
import { set, gain, filter, gate } from './util.js';

export const BUSES = ['engine', 'tyres', 'ambience', 'effects'];

// Linear up to 0.8, then bends so that nothing can ever reach full scale.
function ceilingCurve() {
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 2048) - 1;
    const a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.17 * Math.tanh((a - 0.8) / 0.17));
  }
  return curve;
}

// Concrete bore: dense, dark, about 1.8 s.
function tunnelImpulse(ac) {
  const sr = ac.sampleRate, n = Math.round(1.8 * sr);
  const buf = ac.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c), r = rng(77 + c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      lp += ((r() * 2 - 1) - lp) * (0.55 - 0.35 * (i / n));
      d[i] = lp * Math.exp(-t / 0.36) * (t < 0.012 ? t / 0.012 : 1) * (1 - i / n);
    }
    // Early slaps off the walls.
    for (const ms of [13, 23, 37, 58]) d[Math.round((ms + c * 3) * sr / 1000)] += 0.8 * (20 / (ms + 10));
  }
  return buf;
}

// Cheap stand-in for the convolver on slow machines: two damped echoes.
function echo(ac, from, to) {
  for (const [time, pan] of [[0.037, -0.5], [0.059, 0.5]]) {
    const delay = ac.createDelay(0.1);
    delay.delayTime.value = time;
    const damp = filter(ac, 'lowpass', 2600, 0.5);
    from.connect(delay).connect(damp).connect(gain(ac, 0.62, delay));
    const p = ac.createStereoPanner();
    p.pan.value = pan;
    damp.connect(p).connect(to);
  }
}

export function createMixer(ac, { lite = false } = {}) {
  const clip = ac.createWaveShaper();
  clip.curve = ceilingCurve();
  clip.connect(ac.destination);
  // The compressor adds its own make-up gain; the trim takes it back out.
  const trim = gain(ac, 0.62, clip);
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.knee.value = 6;
  comp.ratio.value = 20;
  comp.attack.value = 0.003;
  comp.release.value = 0.18;
  comp.connect(trim);
  const mute = gain(ac, 1, comp);
  const master = gain(ac, 0.9, mute);

  // Everything but the menu; it closes while the game is paused.
  const world = gain(ac, 1, master);
  const reverbReturn = gain(ac, 0.5);
  const reverbSend = gain(ac, 0);
  if (lite) echo(ac, reverbSend, reverbReturn);
  else {
    const convolver = ac.createConvolver();
    convolver.buffer = tunnelImpulse(ac);
    reverbSend.connect(convolver).connect(reverbReturn);
  }
  const reverbGate = gate(ac, reverbReturn, world, 2);
  function tunnel(inside) {
    set(ac, reverbSend.gain, inside, 0.12);
    reverbGate(inside > 0);
  }

  const vol = {};
  for (const name of BUSES) {
    vol[name] = gain(ac, 1, world);
    if (name !== 'ambience') vol[name].connect(reverbSend);
  }

  // Sources on the car: dry or muffled (cockpit), then pan and distance.
  const car = {};
  for (const name of ['engine', 'tyres', 'effects']) {
    const panner = ac.createStereoPanner();
    const dist = gain(ac, 1, vol[name]);
    panner.connect(dist);
    const level = gain(ac, 1, panner);
    const input = gain(ac, 1);
    const dry = gain(ac, 1, level);
    const wet = gain(ac, 0, level);
    const muffle = filter(ac, 'lowpass', 1500, 0.5, wet);
    input.connect(dry);
    const wetGate = gate(ac, muffle, wet, 0.4);
    input.connect(muffle);
    wetGate(false);
    muffle.disconnect();
    // cutoff 0 = open air.
    const enclose = (cutoff) => {
      if (cutoff) set(ac, muffle.frequency, cutoff, 0.05);
      set(ac, dry.gain, cutoff ? 0 : 1, 0.04);
      set(ac, wet.gain, cutoff ? 1 : 0, 0.04);
      wetGate(!!cutoff);
    };
    car[name] = { in: input, direct: panner, level, panner, dist, enclose };
  }

  return { out: clip, master, mute, world, vol, car, reverbSend, tunnel };
}
