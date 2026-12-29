import { saturate, smoothstep } from '../core/math.js';
import { set, gain, filter, osc, loop, gate } from './util.js';

// Squeal per hard surface: pitch multiplier and level.
const SQUEAL = { asphalt: [1, 1], concrete: [1.14, 0.9], paint: [1.22, 0.6], metal: [1.3, 0.55] };
const PEAK_SLIP = 0.1, PEAK_ANGLE = 0.13;

export function createTyres(ac, mixer, noise) {
  const bus = mixer.car.tyres;

  // One squeal voice per axle, each a little differently tuned.
  const squeal = [1, 0.93].map((tune, axle) => {
    const panner = ac.createStereoPanner();
    panner.connect(bus.in);
    const out = gain(ac, 0);
    const use = gate(ac, out, panner);
    const src = loop(ac, noise.white, null, 1, axle * 0.9);
    const bands = [650, 950, 1400].map((f, i) => {
      const bp = filter(ac, 'bandpass', f * tune, 12, gain(ac, [2.6, 2.2, 1.4][i], out));
      src.connect(bp);
      return [bp, f * tune];
    });
    const toneLp = filter(ac, 'lowpass', 2200, 0.7, gain(ac, 0.09, out));
    const tone = osc(ac, 'sawtooth', 780 * tune, toneLp);
    // A slow wobble keeps the tone from sounding like an oscillator.
    const wobble = gain(ac, 18);
    wobble.connect(tone.frequency);
    osc(ac, 'sine', 11 + axle * 4, wobble);
    return { out, use, bands, tone, base: 780 * tune, panner };
  });

  const layer = (buffer, type, freq, q, offset = 0) => {
    const g = gain(ac, 0);
    const use = gate(ac, g, bus.in);
    const f = filter(ac, type, freq, q, g);
    loop(ac, buffer, f, 1, offset);
    return { g, f, use };
  };
  const road = layer(noise.white, 'bandpass', 900, 0.7, 0.2);
  const rumble = layer(noise.pink, 'lowpass', 150, 0.7, 0.5);
  const turf = layer(noise.rough, 'lowpass', 700, 0.6);
  const stones = layer(noise.gravel, 'bandpass', 2000, 0.5);

  // Painted kerbs and metal decking: periodic knocks, one loop sped up with the car.
  const knockBuf = ac.createBuffer(1, Math.round(ac.sampleRate * 0.1), ac.sampleRate);
  const k = knockBuf.getChannelData(0);
  for (let i = 0; i < k.length; i++) {
    const t = i / ac.sampleRate;
    k[i] = Math.sin(2 * Math.PI * 130 * t) * Math.exp(-t / 0.008) * Math.min(1, t / 0.001);
  }
  const knocks = gain(ac, 0);
  const knockGate = gate(ac, knocks, bus.in);
  const knockSrc = loop(ac, knockBuf, knocks);

  return {
    update(dt, state, view) {
      const wheels = state.wheels;
      if (!wheels) return;
      const speed = Math.abs(state.speed ?? 0);
      let hard = 0, concrete = 0, grass = 0, gravel = 0, kerb = 0, spray = 0, spraySoft = 0;
      for (let axle = 0; axle < 2; axle++) {
        let level = 0, pitch = 1, side = 0, total = 0;
        for (let j = 0; j < 2; j++) {
          const w = wheels[axle * 2 + j];
          if (!w || !w.contact) continue;
          const slip = Math.abs(w.slipSpeed ?? 0);
          const weight = saturate((w.load ?? 0) / 4000);
          if (w.surface === 'grass') {
            grass += 0.25;
            spraySoft = Math.max(spraySoft, saturate(slip / 8));
            continue;
          }
          if (w.surface === 'gravel') {
            gravel += 0.25;
            spray = Math.max(spray, saturate(slip / 8));
            continue;
          }
          hard += 0.25;
          if (w.surface === 'concrete') concrete += 0.25;
          if (w.surface === 'paint' || w.surface === 'metal') kerb += 0.25;
          const rho = Math.hypot((w.slipRatio ?? 0) / PEAK_SLIP, (w.slipAngle ?? 0) / PEAK_ANGLE);
          const [p, amount] = SQUEAL[w.surface] ?? SQUEAL.asphalt;
          const a = smoothstep(1, 2, rho) * weight * saturate(slip / 3) * amount;
          total += a;
          side += j === 0 ? -a : a;
          if (a > level) {
            level = a;
            pitch = p * (1 + 0.1 * Math.min(2, Math.max(0, rho - 1)));
          }
        }
        const v = squeal[axle];
        set(ac, v.out.gain, level * 0.6, 0.03);
        v.use(level > 0);
        if (level > 0) {
          for (let b = 0; b < 3; b++) set(ac, v.bands[b][0].frequency, v.bands[b][1] * pitch, 0.04);
          set(ac, v.tone.frequency, v.base * pitch, 0.04);
          set(ac, v.panner.pan, total > 0 ? (side / total) * 0.3 : 0, 0.05);
        }
      }
      const roll = Math.min(1.3, speed / 55) ** 1.6;
      const concreteShare = hard > 0 ? concrete / hard : 0;
      set(ac, road.f.frequency, 900 + 500 * concreteShare, 0.05);
      set(ac, road.g.gain, 0.17 * roll * hard, 0.05);
      set(ac, rumble.g.gain, 0.3 * roll * (hard + grass + gravel), 0.05);
      const moving = saturate(speed / 6);
      set(ac, turf.g.gain, grass * (0.45 * moving + 0.6 * spraySoft), 0.04);
      set(ac, stones.g.gain, gravel * (0.8 * moving + 1.1 * spray), 0.03);
      set(ac, knockSrc.playbackRate, Math.max(0.2, Math.min(9, speed / 0.3 / 10)), 0.03);
      set(ac, knocks.gain, kerb * saturate(speed / 4) * 0.35, 0.02);
      road.use(hard > 0 && speed > 0.5);
      rumble.use(speed > 0.5 && hard + grass + gravel > 0);
      turf.use(grass > 0 && (moving > 0.01 || spraySoft > 0));
      stones.use(gravel > 0 && (moving > 0.01 || spray > 0));
      knockGate(kerb > 0 && speed > 0.5);
    },
  };
}
