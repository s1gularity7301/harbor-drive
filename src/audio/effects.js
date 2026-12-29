import { clamp, saturate, smoothstep, rng } from '../core/math.js';
import { set, gain, filter, osc, loop, burst, gate } from './util.js';

// Everything the car does besides the V8 and the tyres: turbo, exhaust pops,
// motor whine, wind, bumps and the horn. Crashes and scraping are in crash.js.
export function createEffects(ac, mixer, noise) {
  const bus = mixer.car.effects;
  const random = rng(4242);

  // Turbo: mostly a band of rushing air, with only a trace of tone inside it.
  const whistle = gain(ac, 0);
  const whistleGate = gate(ac, whistle, bus.in);
  const whistleOsc = osc(ac, 'sine', 1800, gain(ac, 0.12, whistle));
  const whistleBp = filter(ac, 'bandpass', 1800, 7, gain(ac, 2.4, whistle));
  loop(ac, noise.white, whistleBp, 1, 0.7);
  const flutter = gain(ac, 35);
  flutter.connect(whistleOsc.frequency);
  osc(ac, 'sine', 6.3, flutter);

  // Short exhaust pipe shared by all pops.
  const exhaust = gain(ac, 1);
  const exhaustGate = gate(ac, exhaust, bus.in, 0);
  const delay = ac.createDelay(0.02);
  delay.delayTime.value = 0.0041;
  const damp = filter(ac, 'lowpass', 2500, 0.5);
  const feedback = gain(ac, -0.45);
  exhaust.connect(delay).connect(damp).connect(feedback).connect(delay);
  const pipeOut = gain(ac, 1);
  damp.connect(pipeOut);
  const pipeGate = gate(ac, pipeOut, bus.in, 0.5);

  // Electric motors: gear tone at eight times motor speed.
  const motor = gain(ac, 0);
  const motorGate = gate(ac, motor, bus.in);
  const motorSine = osc(ac, 'sine', 100, motor);
  const motorTri = osc(ac, 'triangle', 200, gain(ac, 0.35, motor));

  // Wind is at the camera, not on the car, so it is not panned. Two copies of
  // the noise at unrelated speeds: the pair does not come round again.
  const wind = gain(ac, 0);
  const windGate = gate(ac, wind, mixer.vol.effects);
  const windLp = filter(ac, 'lowpass', 300, 0.6, wind);
  loop(ac, noise.pink, windLp, 1, 1.1);
  loop(ac, noise.pink, gain(ac, 0.7, windLp), 0.83, 6.4);

  const horn = gain(ac, 0);
  const hornGate = gate(ac, horn, bus.in, 0.3);
  const hornLp = filter(ac, 'lowpass', 3200, 0.8, horn);
  const hornMix = filter(ac, 'peaking', 1800, 1, hornLp, 6);
  osc(ac, 'sawtooth', 415, gain(ac, 0.5, hornMix));
  osc(ac, 'square', 494, gain(ac, 0.35, hornMix));

  // Rewinding: air drawn backwards, fluttering like tape over a head.
  const tape = gain(ac, 0);
  const tapeGate = gate(ac, tape, mixer.vol.effects, 0.4);
  const tapeBp = filter(ac, 'bandpass', 700, 1.4, tape);
  loop(ac, noise.pink, gain(ac, 2.2, tapeBp), 1.6, 2.2);
  const tapeTone = gain(ac, 0.05, tapeBp), tapeSaw = osc(ac, 'sawtooth', 240, tapeTone);
  const wobble = gain(ac, 0.35, tape.gain), wobbleOsc = osc(ac, 'triangle', 13, wobble);
  wobble.gain.value = 0;
  let taping = false;

  let lastPop = -1, lastThud = -1, honking = false;
  const prev = new Float32Array(4);
  let havePrev = false;

  function pop(strength) {
    const t = ac.currentTime;
    if (t - lastPop < 0.03) return;
    lastPop = t;
    exhaustGate(true);
    pipeGate(true);
    const s = strength * (0.55 + 0.45 * random());
    burst(ac, exhaust, {
      buffer: noise.white, type: 'bandpass', freq: 700 + 1500 * random(), q: 0.8,
      peak: 0.9 * s, attack: 0.001, decay: 0.008 + 0.017 * random(), offset: random() * 2,
    });
    burst(ac, exhaust, { freq: 90 + 110 * random(), to: 60, peak: 0.5 * s, attack: 0.002, decay: 0.07 });
  }

  function thud(strength) {
    burst(ac, bus.in, { freq: 85 + 25 * random(), to: 42, peak: 0.45 * strength, attack: 0.003, decay: 0.14 });
    burst(ac, bus.in, {
      buffer: noise.white, type: 'lowpass', freq: 420, peak: 0.35 * strength,
      attack: 0.002, decay: 0.07, offset: random() * 2,
    });
  }

  return {
    pop,
    thud,
    blowoff(spool) {
      burst(ac, bus.in, {
        buffer: noise.white, type: 'bandpass', freq: 4000, to: 1200, q: 1.5,
        peak: 0.45 * clamp(spool, 0.3, 1), attack: 0.005, decay: 0.25, offset: random() * 2,
      });
    },
    horn(on) {
      honking = on;
      if (on) hornGate(true);
      set(ac, horn.gain, on ? 0.22 : 0, on ? 0.008 : 0.025);
    },
    reset() {
      havePrev = false;
    },
    // on: the drive starts to run backwards; off: it goes on from there.
    rewind(on) {
      taping = on;
      havePrev = false;
      if (on) tapeGate(true);
      set(ac, tape.gain, on ? 0.34 : 0, on ? 0.03 : 0.05);
      set(ac, wobble.gain, on ? 0.12 : 0, 0.03);
      if (!on) thud(0.5);
      burst(ac, mixer.vol.effects, {
        buffer: noise.white, type: 'bandpass', freq: on ? 500 : 2600, to: on ? 2600 : 420, q: 1.1,
        peak: 0.3, attack: on ? 0.09 : 0.004, decay: 0.16, offset: random() * 2,
      });
    },
    // A few skills in a row, a star, a chain paid out: short dry clicks, higher the better.
    tick(level) {
      for (let i = 0; i <= level; i++) {
        burst(ac, mixer.vol.effects, { wave: 'triangle', freq: 620 * 1.26 ** (level + i), to: 600 * 1.26 ** (level + i), peak: 0.24, attack: 0.002, decay: 0.16, at: i * 0.09 });
        burst(ac, mixer.vol.effects, { buffer: noise.white, type: 'bandpass', freq: 3200, q: 1.2, peak: 0.14, attack: 0.001, decay: 0.03, at: i * 0.09, offset: random() * 2 });
      }
    },
    // The shutter of a speed camera.
    shutter() {
      for (const at of [0, 0.07]) burst(ac, mixer.vol.effects, { buffer: noise.white, type: 'bandpass', freq: 2100 - at * 9000, q: 0.9, peak: 0.42, attack: 0.001, decay: 0.03, at, offset: random() * 2 });
    },
    update(dt, state, view) {
      tapeGate(taping);
      if (taping) {
        const rate = state.rewinding || 0;
        set(ac, tapeBp.frequency, 380 + 330 * rate, 0.05);
        set(ac, tapeSaw.frequency, 90 + 75 * rate, 0.05);
        set(ac, wobbleOsc.frequency, 7 + 3 * rate, 0.05);
      }
      const speed = Math.abs(state.speed ?? 0);
      const spool = saturate(state.boost ?? 0);
      const pitch = 1800 + 2600 * spool;
      set(ac, whistleOsc.frequency, pitch, 0.05);
      set(ac, whistleBp.frequency, pitch, 0.05);
      set(ac, whistle.gain, 0.035 * spool * spool * (view === 'cockpit' ? 0.8 : 1), 0.04);
      whistleGate(spool > 0.03);
      hornGate(honking);
      exhaustGate(ac.currentTime - lastPop < 0.2);
      pipeGate(ac.currentTime - lastPop < 0.2);

      const power = saturate(Math.abs(state.motorPower ?? 0) / 162);
      const motorRpm = (speed / (2 * Math.PI * 0.346)) * 60 * 9;
      const f = Math.max(30, (motorRpm / 60) * 8);
      set(ac, motorSine.frequency, f, 0.03);
      set(ac, motorTri.frequency, f * 2.01, 0.03);
      const slow = 1 - 0.8 * smoothstep(9, 40, speed);
      set(ac, motor.gain, saturate(speed / 1.5) * slow * (0.03 + 0.12 * Math.sqrt(power))
        * (view === 'cockpit' ? 1.2 : 1), 0.04);
      motorGate(speed > 0.05);

      set(ac, windLp.frequency, (300 + 25 * speed) * (view === 'cockpit' ? 0.45 : 1), 0.1);
      windGate(speed > 3);
      set(ac, wind.gain, 0.36 * Math.min(1.2, speed / 90) ** 2.5 * (view === 'cockpit' ? 0.55 : 1), 0.1);

      const wheels = state.wheels;
      if (!wheels || !(dt > 0)) return;
      let hit = 0;
      for (let i = 0; i < 4; i++) {
        const c = wheels[i]?.compression ?? 0;
        if (havePrev) hit = Math.max(hit, (c - prev[i]) / dt);
        prev[i] = c;
      }
      havePrev = true;
      if (hit > 0.55 && ac.currentTime - lastThud > 0.09) {
        lastThud = ac.currentTime;
        thud(saturate((hit - 0.35) / 1.6));
      }
    },
  };
}
