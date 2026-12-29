import workletSource from './engine.worklet.js?raw';
import { set, gain, filter, loop, gate } from './util.js';
import { VOICES } from './voices.js';

const waveOf = (ac, { orders }) => {
  const imag = new Float32Array(25);
  for (let n = 1; n <= 24; n++) imag[n] = orders[n] ?? (n <= 20 ? 0.03 : 0);
  return ac.createPeriodicWave(new Float32Array(25), imag);
};

function fallbackVoice(ac, to, voice) {
  const wave = waveOf(ac, voice);
  const shaper = ac.createWaveShaper();
  const curve = new Float32Array(1025);
  for (let i = 0; i < 1025; i++) curve[i] = Math.tanh(2.5 * (i / 512 - 1));
  shaper.curve = curve;
  const level = gain(ac, 0.2, to);
  shaper.connect(level);
  const pre = gain(ac, 0.8, shaper);
  const oscs = [-6, 6].map((cents) => {
    const o = ac.createOscillator();
    o.setPeriodicWave(wave);
    o.detune.value = cents;
    o.frequency.value = 1000 / 60;
    o.connect(pre);
    o.start();
    return o;
  });
  return {
    update(rpm, load, boost, limit) {
      for (const o of oscs) set(ac, o.frequency, rpm / 60);
      set(ac, level.gain, (0.16 + 0.2 * load) * (limit ? 0.6 : 1));
    },
    speakAs(next) { const to = waveOf(ac, next); for (const o of oscs) o.setPeriodicWave(to); },
    dispose() {
      for (const o of oscs) o.stop();
      level.disconnect();
    },
  };
}

async function workletVoice(ac, to, voice) {
  const url = URL.createObjectURL(new Blob([workletSource], { type: 'text/javascript' }));
  try {
    await ac.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const node = new AudioWorkletNode(ac, 'kaze-engine', { numberOfInputs: 0, outputChannelCount: [1], processorOptions: voice });
  node.connect(to);
  const p = (name) => node.parameters.get(name);
  const rpmP = p('rpm'), loadP = p('load'), boostP = p('boost'), limitP = p('limit');
  return {
    update(rpm, load, boost, limit) {
      set(ac, rpmP, rpm);
      set(ac, loadP, load);
      set(ac, boostP, boost);
      set(ac, limitP, limit ? 1 : 0, 0.002);
    },
    speakAs(next) { node.port.postMessage(next); },
    dispose() {
      node.port.postMessage('stop');
      node.disconnect();
    },
  };
}

export function createEngine(ac, mixer, noise, { forceFallback = false, car = 'gth' } = {}) {
  let tone = VOICES[car] ?? VOICES.gth;
  const bus = mixer.car.engine;
  // voice -> cut (shifts) -> brightness lowpass -> body and bark peaks -> car bus
  const ducker = gain(ac, 1, bus.in);
  const out = gain(ac, 0.85, ducker);
  const bark = filter(ac, 'peaking', tone.bark[0], 1.1, out, tone.bark[1]);
  const body = filter(ac, 'peaking', tone.body[0], 0.9, bark, tone.body[1]);
  const bright = filter(ac, 'lowpass', 2000, 0.8, body);
  const cut = gain(ac, 1, bright);

  // Structure-borne drone, heard only from the seat.
  const structure = gain(ac, 0);
  const structureGate = gate(ac, structure, bus.direct);
  const structureLp = filter(ac, 'lowpass', 190, 1.2, structure);
  cut.connect(structureLp);

  // Intake roar bypasses the cockpit muffling: the plenum is behind the driver.
  const intake = gain(ac, 0);
  const intakeGate = gate(ac, intake, bus.direct);
  const intakeBp = filter(ac, 'bandpass', 400, 3, intake);
  loop(ac, noise.white, intakeBp, 1, 0.3);

  let voice = null, disposed = false, kind = 'none';
  const useFallback = () => {
    voice = fallbackVoice(ac, cut, tone);
    kind = 'oscillator';
  };
  let ready;
  if (forceFallback || !ac.audioWorklet) {
    useFallback();
    ready = Promise.resolve();
  } else {
    const first = tone;
    ready = workletVoice(ac, cut, first).then((v) => {
      if (disposed) return v.dispose();
      voice = v;
      if (tone !== first) v.speakAs(tone);
      kind = 'worklet';
    }).catch((error) => {
      console.warn('[audio] worklet unavailable, using oscillators', error);
      if (!disposed) useFallback();
    });
  }

  let dip = 0;
  return {
    ready,
    get kind() { return kind; },
    speakAs(id) {
      tone = VOICES[id] ?? VOICES.gth;
      for (const [node, [hz, db]] of [[bark, tone.bark], [body, tone.body]]) { set(ac, node.frequency, hz); set(ac, node.gain, db); }
      voice?.speakAs(tone);
    },
    // Drop to `level` for `hold` seconds, then come back.
    duck(level, hold) {
      const t = ac.currentTime;
      ducker.gain.cancelScheduledValues(t);
      ducker.gain.setTargetAtTime(level, t, 0.012);
      if (level < 1) ducker.gain.setTargetAtTime(1, t + hold, 0.12);
    },
    shift() {
      const t = ac.currentTime;
      cut.gain.setTargetAtTime(0.18, t, 0.006);
      cut.gain.setTargetAtTime(1, t + 0.06, 0.012);
    },
    update(rpm, load, boost, limit, view) {
      voice?.update(rpm, load, boost, limit);
      set(ac, bright.frequency, (1200 + 6000 * load + 0.3 * rpm) * tone.bright, 0.03);
      const cockpit = view === 'cockpit';
      set(ac, structure.gain, cockpit ? 0.55 : 0, 0.08);
      structureGate(cockpit);
      set(ac, intakeBp.frequency, Math.max(60, (rpm / 60) * tone.banks.length));
      const rev = Math.min(1, rpm / 6000);
      set(ac, intake.gain, load * load * tone.intake * (0.04 + 0.16 * rev) * (cockpit ? 2.4 : view === 'hood' ? 1.4 : 0.7), 0.03);
      intakeGate(load > 0.02);
    },
    dispose() {
      disposed = true;
      voice?.dispose();
    },
  };
}
