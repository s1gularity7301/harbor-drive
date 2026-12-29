// Progress along the track: lap times, valid direction, last good place.
import { CAR } from '../core/carSpec.js';
import { mod } from '../core/math.js';

// Every car has its own best lap; the GT-H keeps the place it had when it was the only one.
export const recordKey = (name) => `harbor-drive.${name}${CAR.id === 'gth' ? '' : `.${CAR.id}`}`;
const GATES = 16;

// `kept` false: laps of a race among several people, which set no record on this machine.
export function createLapTimer(bus, kept = true) {
  const stored = () => {
    if (!kept) return 0;
    try {
      return Number(localStorage.getItem(recordKey('bestLap'))) || 0;
    } catch {
      return 0; // no storage: the best lap lasts for this visit
    }
  };

  const t = {
    lapTime: 0, lastLap: 0, bestLap: stored(), wrongWay: false, running: false,
    lap: 0, // laps finished since the start
    rewound: false, // this lap was driven with the rewind: it sets no record
  };
  let last = null, gate = 0, clean = false, wrong = 0;

  // s: arc length now. along: speed along the track direction, m/s.
  // facing: cosine between the nose and the track direction.
  t.update = (dt, s, length, along, facing) => {
    if (t.running) t.lapTime += dt;
    wrong = Math.max(0, Math.min(1.5, wrong + (along < -2 && (facing < 0 || along < -9) ? dt : -2 * dt)));
    if (wrong >= 1.2) t.wrongWay = true;
    else if (wrong <= 0.3) t.wrongWay = false;

    if (last === null) {
      last = s;
      return;
    }
    const move = mod(s - last + length / 2, length) - length / 2;
    const before = last;
    last = s;
    if (Math.abs(move) > 60) {
      // A jump along the track is a reset or a short cut; the gates decide.
      return;
    }
    if (move > 0 && s < before) {
      const late = along > 1 ? Math.min(dt, s / along) : 0; // time since the line itself
      if (t.running && clean && gate >= GATES - 1) {
        t.lastLap = t.lapTime - late;
        t.lap++;
        if (!t.rewound && (!t.bestLap || t.lastLap < t.bestLap)) {
          t.bestLap = t.lastLap;
          if (kept) try {
            localStorage.setItem(recordKey('bestLap'), String(t.bestLap));
          } catch { /* as above */ }
        }
        bus.emit('lap', { time: t.lastLap, best: t.bestLap, rewound: t.rewound });
      }
      t.running = clean = true;
      t.rewound = false;
      t.lapTime = late;
      gate = 0;
    } else if (move < 0 && s > before) {
      // Backwards over the line: this lap no longer counts.
      clean = false;
      gate = 0;
    } else if (clean && Math.floor((s / length) * GATES) === gate + 1) {
      gate++;
    }
  };

  // After a reset the car may sit a little further back, but time keeps running.
  t.moved = (s) => {
    last = s;
    wrong = 0;
    t.wrongWay = false;
  };
  // For the rewind: the clock and the gates go back with the car.
  t.save = (to, i) => {
    to[i] = t.lapTime;
    to[i + 1] = t.lastLap;
    to[i + 2] = t.lap;
    to[i + 3] = (t.running ? 1 : 0) + (clean ? 2 : 0);
    to[i + 4] = gate;
    to[i + 5] = last ?? -1;
  };
  t.load = (from, i) => {
    t.lapTime = from[i];
    t.lastLap = from[i + 1];
    t.lap = from[i + 2];
    t.running = (from[i + 3] & 1) > 0;
    clean = (from[i + 3] & 2) > 0;
    gate = from[i + 4];
    t.moved(from[i + 5] < 0 ? null : from[i + 5]);
  };
  t.wear = () => { t.bestLap = stored(); };
  // Back on the grid: nothing counts until the line is crossed again. The best lap stays.
  t.clear = () => {
    t.lapTime = t.lastLap = t.lap = 0;
    t.running = clean = t.rewound = false;
    gate = 0;
  };
  return t;
}
