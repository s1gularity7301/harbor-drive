// What a driver would feel in the hands, for whatever can shake: blows as they happen and
// a steady hum from scraping along something, painted kerbs and loose ground.
import { saturate } from './math.js';

const GROUND = { paint: 0.3, metal: 0.35, grass: 0.4, gravel: 0.6 };

export function createRumble(bus) {
  const rumble = {
    hum: 0,
    blows: 0, // counts up, so that nobody misses one or feels it twice
    power: 0, // of the latest blow, 0..1
    onBlow: null,
    update(state) {
      const speed = Math.abs(state.speed || 0);
      let ground = 0;
      for (const w of state.wheels ?? []) if (w.contact) ground += (GROUND[w.surface] ?? 0) / 4;
      const scrape = state.scrape?.level ? 0.35 + 0.65 * state.scrape.level : 0;
      rumble.hum = Math.max(scrape * saturate((state.scrape?.speed ?? 0) / 6), ground * saturate(speed / 12));
    },
  };
  let last = 0;
  const off = bus.on('impact', ({ impulse = 0, kind, speed = 0, first }) => {
    // The same scale as the sound: a cone says little by its weight, so it goes by speed.
    const light = kind === 'cone' || kind === 'prop';
    const power = light ? 0.12 + 0.3 * saturate(speed / 20) : Math.sqrt(saturate((impulse - 40) / 14000));
    const now = performance.now();
    if (!first && (impulse < 700 || speed < 1.2)) return; // sparks along a rail, not a blow
    if (now - last < 120 && power < rumble.power) return;
    last = now;
    rumble.power = power;
    rumble.blows++;
    rumble.onBlow?.();
  });
  rumble.dispose = () => off?.();
  return rumble;
}
