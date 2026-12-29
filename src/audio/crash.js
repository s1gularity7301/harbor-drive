import { clamp, saturate, rng } from '../core/math.js';
import { set, gain, filter, gate } from './util.js';
import { createBank } from './synth.js';

// Collider kind -> what it sounds like. `thump`/`crunch`: how much the body gives.
const MATERIAL = {
  wall: { hit: 'concrete', thump: 1, crunch: 1, gain: 1.2 },
  concrete: { hit: 'concrete', thump: 1, crunch: 1 },
  steps: { hit: 'concrete', thump: 1, crunch: 0.8 },
  ground: { hit: 'concrete', thump: 1, crunch: 0.3 },
  barrier: { hit: 'steel', thump: 0.7, crunch: 0.7, steel: true },
  guardrail: { hit: 'steel', thump: 0.7, crunch: 0.7, steel: true },
  steel: { hit: 'steel', thump: 0.7, crunch: 0.7, steel: true },
  vehicle: { hit: 'steel', thump: 0.9, crunch: 1.1, steel: true, rate: 0.75 },
  wood: { hit: 'wood', thump: 0.8, crunch: 0.7 },
  building: { hit: 'wood', thump: 0.9, crunch: 0.8 },
  shop: { hit: 'wood', thump: 0.8, crunch: 0.7 },
  window: { hit: 'wood', thump: 0.7, crunch: 0.7, glass: true },
  market: { hit: 'wood', thump: 0.7, crunch: 0.5 },
  boat: { hit: 'wood', thump: 0.9, crunch: 0.6, rate: 0.8 },
  tree: { hit: 'wood', thump: 1.2, crunch: 0.9, rate: 0.7 },
  pole: { hit: 'pole', thump: 1, crunch: 1, steel: true },
  bollard: { hit: 'pole', thump: 1, crunch: 0.9, steel: true, rate: 1.15 },
  prop: { hit: 'prop', thump: 0.15, crunch: 0, light: true },
  cone: { hit: 'prop', thump: 0.1, crunch: 0, light: true, rate: 0.85 },
  rock: { hit: 'rock', thump: 1, crunch: 1 },
};

export function createCrash(ac, mixer, engine, { lite }) {
  const bank = createBank(ac, lite);
  const random = rng(1999);
  const span = (a, b) => a + (b - a) * random();
  const bus = mixer.car.effects;
  const maxVoices = lite ? 6 : 16;
  let voices = 0, view = 'chase', lastHit = -1, lastSmall = -1;

  function play(buffer, peak, { to = bus.in, rate = 1, at = 0 } = {}) {
    if (!(peak > 0.004) || voices >= maxVoices) return null;
    const src = ac.createBufferSource(), g = gain(ac, peak, to);
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.connect(g);
    src.start(ac.currentTime + at);
    voices++;
    src.onended = () => {
      voices--;
      src.disconnect();
      g.disconnect();
    };
    return src;
  }

  // s: 0..1, from a brush to a wall at 40 km/h and beyond.
  function strike(kind, s) {
    const m = MATERIAL[kind] ?? MATERIAL.wall;
    const cockpit = view === 'cockpit';
    const level = (0.08 + 1.12 * s ** 1.25) * (m.gain ?? 1);
    const rate = () => (m.rate ?? 1) * span(0.9, 1.1);
    if (s < 0.22) {
      play(bank.pick(m.light ? 'prop' : 'tap'), level * 1.1, { rate: rate() });
      // A trace of the material, so a brush on a rail is not a brush on a wall.
      play(bank.pick(m.hit), level * 0.35, { rate: rate() * 1.1 });
      return;
    }
    play(bank.pick(m.hit), level * (cockpit ? 0.75 : 1), { rate: rate() });
    play(bank.pick('thump'), level * s * m.thump * (cockpit ? 1.1 : 0.7), { rate: span(0.85, 1.15) });
    play(bank.pick('crunch'), level * saturate((s - 0.25) / 0.5) * m.crunch, { rate: rate() });
    if ((s > 0.6 && !m.light) || (m.glass && s > 0.35)) {
      play(bank.pick('debris'), level * 0.4, { rate: span(0.85, 1.2) });
      // A heavy car bounces: one softer second contact.
      if (!lite) play(bank.pick(m.hit), level * 0.3, { rate: rate() * 0.85, at: span(0.09, 0.19) });
    }
    if (!m.light && s > (cockpit ? 0.25 : 0.6)) {
      play(bank.pick('rattle'), level * (cockpit ? 0.4 : 0.18), { to: cockpit ? bus.direct : bus.in, rate: span(0.85, 1.15), at: 0.02 });
    }
    if (s > 0.5) engine.duck(1 - 0.45 * s, 0.25);
  }

  // Dragging contact: one looped source, started on demand and stopped when quiet.
  let drag = null, dragSteel = false, fallback = 0, fallbackKind = 'wall';
  const dragGain = gain(ac, 0);
  const dragLp = filter(ac, 'lowpass', 2000, 0.6, dragGain);
  const dragGate = gate(ac, dragGain, bus.in, 0.3);

  function stopDrag(at) {
    if (!drag) return;
    drag.stop(at);
    drag.onended = drag.disconnect.bind(drag);
    drag = null;
  }

  return {
    warm: () => bank.warm(),
    bank,
    set view(v) { view = v; },
    impact(e, speed) {
      const impulse = e.impulse ?? 0;
      const kind = e.kind ?? 'wall';
      // N s. A 1750 kg car losing 1 m/s is 1750.
      // A cone weighs next to nothing, so its impulse says little: go by speed.
      const s = MATERIAL[kind]?.light ? 0.1 + 0.4 * saturate((e.speed ?? impulse / 4) / 20)
        : Math.sqrt(saturate((impulse - 40) / 14000));
      if (!(s > 0)) return;
      const t = ac.currentTime;
      // Mid-contact events: only a real blow sounds. The rest is the trickle that
      // feeds the sparks; state.scrape already drives the dragging noise.
      const blow = e.first === false && impulse > 700 && (e.speed ?? 0) > 1.2;
      if (e.first === false && !blow) return;
      // Older physics sends no `first`: a fast trickle of small hits is a slide.
      const sliding = e.first === undefined && t - lastHit < 0.25 && Math.abs(speed) > 3;
      fallback = Math.min(1, Math.max(fallback, 0.3 + s));
      fallbackKind = kind;
      if (sliding && (s < 0.35 || t - lastHit < 0.2)) {
        lastHit = t;
        if (!(MATERIAL[kind]?.light) || t - lastSmall < 0.15) return;
        lastSmall = t;
      } else if (t - lastHit < 0.07) return;
      lastHit = t;
      strike(kind, s);
    },
    reset() {
      fallback = 0;
      set(ac, dragGain.gain, 0, 0.02);
    },
    update(dt, state) {
      const speed = Math.abs(state.speed ?? 0);
      let level, kind, v;
      if (state.scrape !== undefined) {
        level = saturate(state.scrape?.level ?? 0);
        kind = state.scrape?.kind ?? fallbackKind;
        v = Math.abs(state.scrape?.speed ?? speed);
      } else {
        // Older physics: infer the contact from the trickle of impacts.
        fallback *= Math.exp(-dt / 0.12);
        level = fallback < 0.05 ? 0 : fallback;
        kind = fallbackKind;
        v = speed;
      }
      const on = dt > 0 && level > 0.01 && v > 0.4 && !MATERIAL[kind]?.light;
      const amount = on ? Math.sqrt(level) * saturate(v / 4) * (0.35 + 0.65 * saturate(v / 35)) : 0;
      set(ac, dragGain.gain, amount, amount > (dragGain.gain.v ?? 0) ? 0.008 : 0.03);
      if (on) {
        const steel = !!MATERIAL[kind]?.steel;
        if (drag && steel !== dragSteel) stopDrag();
        if (!drag) {
          dragSteel = steel;
          drag = ac.createBufferSource();
          drag.buffer = bank.scrape(steel);
          drag.loop = true;
          drag.playbackRate.value = clamp(0.55 + v / 45, 0.55, 1.7);
          drag.connect(dragLp);
          drag.start(ac.currentTime, random() * 3);
        }
        set(ac, drag.playbackRate, clamp(0.55 + v / 45, 0.55, 1.7), 0.05);
        set(ac, dragLp.frequency, 900 + 110 * v + 3500 * level, 0.04);
      }
      if (!dragGate(on)) stopDrag();
    },
  };
}
