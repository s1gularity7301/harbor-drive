import { saturate, smoothstep, rng, TAU } from '../core/math.js';
import { set, gain, filter, osc, loop, burst, gate } from './util.js';

// Harbour life around the listener: sea and gulls by the water, insects and
// leaves up the hill, a working boat off the quay and a chime now and then.
export function createAmbience(ac, mixer, noise, ctx, lite = false) {
  const random = rng(31337);
  const span = (a, b) => a + (b - a) * random();
  const muffle = filter(ac, 'lowpass', 20000, 0.5);
  const muffleGate = gate(ac, muffle, mixer.vol.ambience);
  muffleGate(true);
  const out = gain(ac, 0.4, muffle);
  // Looping layers are wired in only where they can be heard.
  const gates = [];
  const bed = () => {
    const g = gain(ac, 0);
    gates.push({ g, use: gate(ac, g, out, 4) });
    return g;
  };

  const layer = (buffer, type, freq, q, offset) => {
    const g = bed();
    const f = filter(ac, type, freq, q, g);
    loop(ac, buffer, f, 1, offset);
    return { g, f };
  };
  // Slow swell: an LFO rides on top of a steady level.
  const swell = (param, rate, depth) => {
    const d = gain(ac, depth);
    d.connect(param);
    osc(ac, 'sine', rate, d);
  };

  const sea = bed();
  const waves = gain(ac, 1, sea);
  loop(ac, noise.pink, filter(ac, 'lowpass', 520, 0.5, waves), 0.8, 0.4);
  swell(waves.gain, 0.11, 0.45);
  swell(waves.gain, 0.073, 0.25);

  const trees = layer(noise.pink, 'bandpass', 1700, 0.6, 2.1);
  const leaves = gain(ac, 1);
  gates[gates.length - 1].use = gate(ac, leaves, out, 4);
  trees.g.connect(leaves);
  swell(leaves.gain, 0.19, 0.4);

  // Evening cicadas: a high band chopped at wing-beat rate.
  const cicada = bed();
  const chop = gain(ac, 0.5, cicada);
  swell(chop.gain, 41, 0.45);
  loop(ac, noise.white, filter(ac, 'bandpass', 4600, 9, chop), 1, 1.3);

  // A small diesel offshore.
  const boatPan = ac.createStereoPanner();
  boatPan.connect(out);
  const boat = gain(ac, 0);
  const boatGate = gate(ac, boat, boatPan, 4);
  const thump = gain(ac, 0.6, boat);
  swell(thump.gain, 8.5, 0.55);
  osc(ac, 'sawtooth', 43, filter(ac, 'lowpass', 190, 1, thump));

  // One-shots go through their own level so they follow the place.
  const birdsPan = ac.createStereoPanner();
  birdsPan.connect(out);
  const birds = gain(ac, 0, birdsPan);
  const lap = gain(ac, 0, out);
  const crickets = gain(ac, 0, out);
  const chime = gain(ac, 0.5, out);

  function gull() {
    set(ac, birdsPan.pan, span(-0.7, 0.7), 0.01);
    const cries = 1 + Math.floor(random() * 4);
    const base = span(1100, 1500), level = span(0.04, 0.11);
    for (let i = 0; i < cries; i++) {
      const at = i * span(0.28, 0.36);
      burst(ac, birds, { wave: 'triangle', freq: base, to: base * 1.45, peak: level * 0.6, attack: 0.04, decay: 0.05, at });
      burst(ac, birds, { wave: 'triangle', freq: base * 1.45, to: base * 0.8, peak: level, attack: 0.03, decay: 0.2, at: at + 0.08 });
    }
  }
  function lapping() {
    burst(ac, lap, {
      buffer: noise.white, type: 'bandpass', freq: span(500, 1100), to: span(250, 450), q: 2,
      peak: span(0.08, 0.22), attack: span(0.04, 0.12), decay: span(0.15, 0.4), offset: span(0, 2),
    });
  }
  function cricket() {
    const f = span(4100, 4500), level = span(0.008, 0.02);
    for (let i = 0; i < 4; i++) burst(ac, crickets, { freq: f, peak: level, attack: 0.006, decay: 0.022, at: i * 0.045 });
  }
  function ringChime() {
    // Our own four notes, as if from a loudspeaker across the harbour.
    [659.3, 880, 740, 987.8].forEach((f, i) => {
      burst(ac, chime, { freq: f, peak: 0.07, attack: 0.02, decay: 2.2, at: i * 0.75 });
      burst(ac, chime, { freq: f * 2.76, peak: 0.012, attack: 0.01, decay: 0.7, at: i * 0.75 });
    });
  }

  let nextGull = 2, nextLap = 1, nextCricket = 3, nextChime = 40, nextLook = 0;
  let seaNear = 0.6, hill = 0.2, boatSide = 0;

  // Sea and hill weights at the listener, from the world's own terrain.
  function look(x, y, z) {
    const world = ctx.world;
    if (!world?.terrainHeight) {
      seaNear = 0.6;
      hill = 0.3;
      return;
    }
    let wet = 0;
    for (let i = 0; i < 8; i++) {
      for (let r = 35; r <= 105; r += 70) {
        if (world.terrainHeight(x + Math.cos((i * TAU) / 8) * r, z + Math.sin((i * TAU) / 8) * r) < 0) {
          wet += r < 50 ? 2 : 1;
        }
      }
    }
    seaNear = saturate(wet / 9) * (1 - 0.6 * smoothstep(8, 60, y));
    const q = world.quay;
    if (q && x > q.x0 - 40 && x < q.x1 + 40) {
      seaNear = Math.max(seaNear, 1 - saturate((Math.abs(z - q.edgeZ) - 15) / 110));
    }
    hill = Math.max(smoothstep(6, 35, y), 0.35 * (1 - seaNear));
  }

  return {
    update(listener, view) {
      const t = ac.currentTime;
      const x = listener ? listener[12] : 0, y = listener ? listener[13] : 2, z = listener ? listener[14] : 0;
      if (t >= nextLook) {
        nextLook = t + 0.5;
        look(x, y, z);
        const tunnel = 1 - (mixer.reverbSend.gain.v ?? 0);
        set(ac, sea.gain, 0.16 * seaNear * tunnel, 0.8);
        set(ac, trees.g.gain, 0.09 * hill * tunnel, 0.8);
        set(ac, cicada.gain, 0.012 * hill * tunnel, 1.2);
        set(ac, crickets.gain, hill * tunnel, 0.8);
        set(ac, birds.gain, (0.2 + 0.8 * seaNear) * tunnel, 0.5);
        set(ac, lap.gain, seaNear * seaNear * tunnel, 0.5);
        set(ac, boat.gain, 0.055 * seaNear * tunnel, 1.5);
        boatGate(!lite && seaNear > 0.1);
        set(ac, chime.gain, 0.5 * tunnel, 0.5);
        // On slow machines only the sea and the leaves keep running.
        for (const { g, use } of gates) use((g.gain.v ?? 0) > 0.004 && !(lite && g === cicada));
      }
      set(ac, muffle.frequency, view === 'cockpit' ? 1400 : 20000, 0.1);
      set(ac, out.gain, view === 'cockpit' ? 0.2 : 0.4, 0.1);
      // The boat stays out to sea (+z): pan it by which way the camera faces.
      if (listener) boatSide = listener[2] * 0.6;
      set(ac, boatPan.pan, boatSide, 0.2);
      if (t >= nextGull) { nextGull = t + span(3, 11); if (seaNear > 0.15) gull(); }
      if (t >= nextLap) { nextLap = t + span(0.3, 1.6); if (seaNear > 0.3) lapping(); }
      if (t >= nextCricket) { nextCricket = t + span(0.5, 1.8); if (hill > 0.25) cricket(); }
      if (t >= nextChime) { nextChime = t + span(100, 170); ringChime(); }
    },
  };
}
