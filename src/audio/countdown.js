import { gain } from './util.js';

// Start lights: bus 'countdown {step}' 3, 2, 1, then 0 = green, -1 = called off.
export function createCountdown(ac, mixer, engine, bank) {
  // Not panned or muffled: it is the race calling the driver.
  const out = gain(ac, 0.42, mixer.vol.effects);
  let src = null;
  const stop = () => {
    try { src?.stop(); } catch { /* already ended */ }
    src = null;
  };
  return (step) => {
    stop();
    if (!(step >= 0)) return engine.duck(1, 0);
    src = ac.createBufferSource();
    src.buffer = bank.beep(step === 0);
    src.connect(out);
    src.start();
    const mine = src;
    src.onended = () => mine.disconnect();
    // Hold the revving engine down under each tone.
    engine.duck(0.45, step === 0 ? 0.6 : 0.2);
  };
}
