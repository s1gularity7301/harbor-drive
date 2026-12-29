// When the best lap passed each 10 m of the course, so that the running lap can
// be compared with it. Without a complete recording of the current best there is
// no difference to show.
import { recordKey } from '../physics/lap.js';

const KEY = () => recordKey('bestTrace');
const BIN = 10;

export function createLapTrace() {
  let length = 0, stamps = null, best = null, before = 0;

  function open(total) {
    length = total;
    stamps = new Float32Array(Math.ceil(total / BIN)).fill(-1);
    try {
      const saved = JSON.parse(localStorage.getItem(KEY()));
      if (saved?.length === Math.round(total) && saved.stamps?.length === stamps.length) best = saved;
    } catch { /* no storage: the recording lasts for this visit */ }
  }

  return {
    wear() { length = 0; best = null; }, // another car has its own best lap
    record(total, s, lapTime) {
      if (total !== length) open(total);
      if (lapTime < before - 0.5) stamps.fill(-1);
      before = lapTime;
      if (!(lapTime > 0)) return;
      const bin = Math.min(stamps.length - 1, Math.max(0, Math.floor(s / BIN)));
      // Early in a lap the car may still count as being at the end of the course.
      if (stamps[bin] >= 0 || (bin > stamps.length / 2 && lapTime < 10)) return;
      stamps[bin] = lapTime;
      // A fast frame may step over one bin.
      if (bin > 1 && stamps[bin - 1] < 0 && stamps[bin - 2] >= 0) stamps[bin - 1] = (stamps[bin - 2] + lapTime) / 2;
    },
    // Seconds behind (+) or ahead (-) of the best lap here, or null.
    delta(s, lapTime, bestLap) {
      if (!best || !(lapTime > 1) || Math.abs(best.time - bestLap) > 0.005) return null;
      const at = s / BIN, bin = Math.min(best.stamps.length - 1, Math.floor(at));
      if (stamps[bin] < 0) return null;
      const from = best.stamps[bin];
      const to = bin + 1 < best.stamps.length ? best.stamps[bin + 1] : best.time;
      return lapTime - (from + (to - from) * Math.min(1, at - bin));
    },
    // The lap just finished is the new best: keep it if nothing is missing.
    keep(time) {
      if (!stamps || stamps.some((t) => t < 0)) return;
      best = { time, length: Math.round(length), stamps: Array.from(stamps, (t) => +t.toFixed(3)) };
      try {
        localStorage.setItem(KEY(), JSON.stringify(best));
      } catch { /* as above */ }
    },
  };
}
