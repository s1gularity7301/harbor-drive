// The rewind: the last half minute of driving, played backwards, and the drive goes on from
// where it is let go, with the speed, the gear and the lap time the car had there.
import { approach } from '../core/math.js';
import { createTape } from './tape.js';

const RATE = 30; // rows a second
const KEEP = 30; // s of driving on the tape
const STEP = 3; // s back for one press
const BEFORE = 2.5; // s before a crash, where a press takes the car after one
const RECENT = 5; // s, a crash longer ago than this is not what the press is about
const FASTEST = 6; // times life
const REST = 0.4; // s of standing picture before the car is let go: time for the hands
const JUMP = 6; // m between two rows: the car was put back on the road there
const BODY = ['px', 'py', 'pz', 'qx', 'qy', 'qz', 'qw', 'vx', 'vy', 'vz', 'wx', 'wy', 'wz'];
const WHEEL = ['spin', 'travel', 'spinVel', 'kappa', 'tanA', 'load'];
const ROW = { wheels: 13, power: 37, driver: 41, laps: 46, more: 52, bad: 64, width: 65 };
// Everything a picture between two rows is a mixture of; the rest comes from the nearer one.
const SMOOTH = [...Array(37).keys()].concat([ ROW.power + 1, ROW.power + 2, ROW.driver, ROW.driver + 1, ROW.driver + 2, ROW.laps, 52, 53, 54, 55]);

// `parts`: {body, wheels, power, driver, laps, more: {save(to, i), load(from, i)}, waiting(), held(), settle()}
// `more` is up to twelve numbers of the vehicle's own, the first four of them smooth.
export function createRewind(bus, parts) {
  const { body, wheels, power, driver, laps, more } = parts;
  const tape = createTape(ROW.width, RATE * KEEP), row = new Float64Array(ROW.width);
  let phase = '', age = 0, goal = 0, rate = 0, rest = 0, bad = false;

  function save(to, i) {
    for (let k = 0; k < 13; k++) to[i + k] = body[BODY[k]];
    for (let w = 0; w < 4; w++) for (let k = 0; k < 6; k++) to[i + ROW.wheels + w * 6 + k] = wheels[w][WHEEL[k]];
    power.keep(to, i + ROW.power);
    driver.save(to, i + ROW.driver);
    laps.save(to, i + ROW.laps);
    more.save(to, i + ROW.more);
    to[i + ROW.bad] = bad ? 1 : 0;
    bad = false;
  }

  // Puts the car where it was `at` rows ago; at 2.4 it is somewhere between two of them.
  function show(at) {
    const { data } = tape, near = Math.round(at), young = tape.at(Math.floor(at)), t = at - Math.floor(at);
    const old = tape.at(Math.min(tape.length - 1, Math.floor(at) + 1)), from = tape.at(near);
    for (let k = 0; k < ROW.width; k++) row[k] = data[from + k];
    const far = Math.abs(data[old] - data[young]) + Math.abs(data[old + 2] - data[young + 2]);
    if (far < JUMP) {
      for (const k of SMOOTH) row[k] = data[young + k] + (data[old + k] - data[young + k]) * t;
      // The same attitude can be written with both signs.
      const dot = data[young + 3] * data[old + 3] + data[young + 4] * data[old + 4] + data[young + 5] * data[old + 5] + data[young + 6] * data[old + 6];
      if (dot < 0) for (let k = 3; k < 7; k++) row[k] = data[young + k] - (data[old + k] + data[young + k]) * t;
      const n = 1 / Math.hypot(row[3], row[4], row[5], row[6]);
      for (let k = 3; k < 7; k++) row[k] *= n;
    }
    for (let k = 0; k < 13; k++) body[BODY[k]] = row[k];
    body.refresh();
    for (let w = 0; w < 4; w++) {
      for (let k = 0; k < 6; k++) wheels[w][WHEEL[k]] = row[ROW.wheels + w * 6 + k];
      wheels[w].fresh = true;
    }
    power.recall(row, ROW.power, Math.max(0, body.vx * body.dx + body.vz * body.dz));
    driver.load(row, ROW.driver);
    laps.load(row, ROW.laps);
    more.load(row, ROW.more);
  }

  // How many rows back a press goes: to just before a crash, if there was one a moment ago.
  function target() {
    let last = -1;
    for (let i = 0; i < tape.length; i++) {
      if (tape.data[tape.at(i) + ROW.bad]) last = i;
      else if (last < 0 ? i > RECENT * RATE : i - last > 1.5 * RATE) break;
    }
    return Math.max(STEP * RATE, last < 0 ? 0 : last + BEFORE * RATE);
  }

  // Ends it where it is; what came after that moment is forgotten.
  function finish() {
    const seconds = age / RATE;
    phase = '';
    rate = 0;
    tape.drop(Math.floor(age));
    laps.rewound = true;
    parts.settle();
    bus.emit('rewind', { on: false, seconds });
  }

  const offImpact = bus.on('impact', ({ impulse }) => { if (impulse > 4000) bad = true; });

  return {
    get busy() { return phase !== ''; },
    get rate() { return phase === 'back' ? rate : phase ? 0.01 : 0; },
    get left() { return Math.max(0, tape.length - 1 - age * (phase ? 1 : 0)) / RATE; },
    // Called thirty times a second while driving. off: the car is where it should not be.
    record(off) {
      bad ||= off;
      save(tape.data, tape.push());
    },
    trouble() { bad = true; },
    start() {
      if (parts.waiting() || tape.length < RATE) return false;
      if (phase) {
        goal = Math.max(goal, age) + STEP * RATE;
        phase = 'back';
        return true;
      }
      save(tape.data, tape.push());
      goal = target();
      age = 0;
      rate = 1;
      phase = 'back';
      bus.emit('rewind', { on: true });
      return true;
    },
    step(dt) {
      const oldest = tape.length - 1, held = parts.held() && age < oldest;
      if (held) phase = 'back';
      if (phase === 'back') {
        const to = held ? oldest : Math.min(oldest, Math.max(goal, age));
        rate = Math.min(approach(rate, FASTEST, 14 * dt), 0.6 + ((to - age) / RATE) * 5);
        age = Math.min(to, age + rate * dt * RATE);
        show(age);
        if (to - age < 0.01) {
          phase = 'rest';
          rest = REST;
          rate = 0;
        }
      } else if ((rest -= dt) <= 0) finish();
    },
    stop: finish,
    clear() {
      const was = phase;
      tape.clear();
      phase = '';
      age = rate = 0;
      bad = false;
      if (was) bus.emit('rewind', { on: false, seconds: 0 });
    },
    dispose() { offImpact?.(); },
  };
}
