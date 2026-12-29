// How the car answers the steering keys: taps, a long hold, release and reversal.
//   node src/physics/test/feel.js [arcade|sport|sim] [project folder] [stick|wheel]
import { DT, openRig, wrap } from './rig.js';

const DEG = 180 / Math.PI, G = 9.81;
const SPEEDS = [40, 80, 120, 180, 250];
const TAPS = [0.06, 0.12, 0.25, 0.5];

const mean = (a, i, j) => a.slice(i, j).reduce((x, y) => x + y, 0) / Math.max(1, j - i);
// Jerk as a body feels it: change of the lateral g averaged over 50 ms.
function jerk(g) {
  let most = 0;
  for (let i = 12; i < g.length; i++) most = Math.max(most, Math.abs(mean(g, i - 6, i) - mean(g, i - 12, i - 6)) / 0.05);
  return most;
}
const reach = (a, level) => {
  const i = a.findIndex((x) => x >= level);
  return i < 0 ? NaN : (i + 1) * DT;
};
const settle = (a, level) => {
  let i = a.length;
  while (i > 0 && Math.abs(a[i - 1]) < level) i--;
  return i * DT;
};

export function response(rig, { preset = 'arcade', kmh = 120, analog = false } = {}) {
  const v = kmh / 3.6;
  const start = () => {
    const c = rig.car({ preset, analog });
    c.vehicle.place(0, 0, 0, 0, 1, v);
    c.run = (seconds, steer, log) => {
      for (let i = Math.round(seconds / DT); i > 0; i--) {
        c.input.steer = steer;
        c.cruise(v);
        c.step();
        log?.g.push(c.lateral / G);
        log?.yaw.push(c.state.angularVelocity.y);
        log?.roll.push(c.roll() * DEG);
        if (log) {
          const pic = c.picture();
          log.turn.push(pic.yaw * DEG);
          log.x.push(pic.x);
          log.seen.push(pic.roll * DEG);
        }
      }
    };
    c.run(0.6, 0);
    return c;
  };
  const log = () => ({ g: [], yaw: [], roll: [], turn: [], x: [], seen: [] });

  const taps = TAPS.map((seconds) => {
    const c = start(), l = log(), from = c.heading();
    c.run(seconds, 1, l);
    c.run(2, 0, l);
    return { ms: seconds * 1000, heading: wrap(c.heading() - from) * DEG, g: Math.max(...l.g), jerk: jerk(l.g), quiet: settle(l.g, 0.03) - seconds };
  });

  const c = start(), on = log(), off = log();
  c.run(2.5, 1, on);
  const n = on.g.length, g = mean(on.g, n - 60, n), yaw = mean(on.yaw, n - 60, n), roll = mean(on.roll, n - 60, n);
  const slip = c.state.slip * DEG;
  c.run(2, 0, off);

  const r = start(), swap = log();
  r.run(1.5, 1);
  r.run(2, -1, swap);
  const other = swap.g.map((x) => -x), otherG = mean(other, 180, 240);

  return {
    kmh, taps,
    hold: {
      g, slip, g50: reach(on.g, 0.5 * g), g90: reach(on.g, 0.9 * g), yaw50: reach(on.yaw, 0.5 * yaw), yaw90: reach(on.yaw, 0.9 * yaw),
      over: (Math.max(...on.yaw) / yaw - 1) * 100, jerk: jerk(on.g),
      roll, roll90: reach(on.roll, 0.9 * roll),
      turnMost: Math.max(...on.turn.map(Math.abs)), turnEnd: on.turn[n - 1], xMost: Math.max(...on.x.map(Math.abs)), rollSeen: mean(on.seen, n - 60, n),
    },
    release: { g10: settle(off.g, 0.1 * g), yaw10: settle(off.yaw, 0.1 * yaw), jerk: jerk(off.g), back: (-Math.min(...off.yaw) / yaw) * 100 },
    swap: { zero: reach(other, 0), g90: reach(other, 0.9 * otherG), jerk: jerk(swap.g), over: (Math.max(...swap.yaw.map((x) => -x)) / mean(swap.yaw.map((x) => -x), 180, 240) - 1) * 100 },
  };
}

// What other games do with a held key: share of full steering after t seconds, and the
// time back to the centre. Sources: docs/research/keyboard-steering.md. These are the
// key filters alone; the car behind them adds its own delay.
export const OTHERS = {
  'Trackmania (Stadium)': { out: (t) => t / 0.05, back: 0.05 },
  'SuperTuxKart': { out: (t) => (t < 0.085 ? t / 0.17 : 0.5 + (t - 0.085) / 0.28), back: 0.1 },
  VDrift: { out: (t) => 5 * t, back: 0.2 },
  'Assetto Corsa, one config': { out: (t) => 1.15 * t, back: 1 / 1.8 },
  'BeamNG, empty road': { out: (t) => 1.6 * t, back: 1 / 2.2 },
  'BeamNG, 1 g': { out: (t) => 1.6 * 0.3 * t, back: 1 / 2.2 },
};

const f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '-');
export function print(rows) {
  console.log('km/h | tap 60/120/250/500 ms: heading deg   | peak g               | jerk g/s      || hold: g   g50  g90  yaw50 yaw90 over% jerk | roll seen 90%  | in frame most/end  x    | slip');
  for (const { kmh, taps, hold: h } of rows) {
    console.log(`${String(kmh).padStart(4)} | ${taps.map((t) => f(t.heading)).join(' / ').padEnd(37)} | ${taps.map((t) => f(t.g)).join(' ')} | ${taps.map((t) => f(t.jerk, 0)).join(' ').padEnd(13)} || ${f(h.g).padStart(9)} ${f(h.g50)} ${f(h.g90)} ${f(h.yaw50)}  ${f(h.yaw90)}  ${f(h.over, 0).padStart(4)} ${f(h.jerk, 1).padStart(5)} | ${f(h.roll, 1)}° ${f(h.rollSeen, 1)}° ${f(h.roll90)} | ${f(h.turnMost, 1)}° / ${f(h.turnEnd, 1)}°  ${f(h.xMost)} | ${f(h.slip, 1)}°`);
  }
  console.log('km/h | release: g to 10 %, yaw to 10 %, jerk, swing back | left to right: through 0, to 90 %, jerk, overshoot | tap 250 ms is over after');
  for (const { kmh, taps, release: r, swap: s } of rows) {
    console.log(`${String(kmh).padStart(4)} | ${f(r.g10)} s, ${f(r.yaw10)} s, ${f(r.jerk, 1)} g/s, ${f(r.back, 0)} % | ${f(s.zero)} s, ${f(s.g90)} s, ${f(s.jerk, 1)} g/s, ${f(s.over, 0)} % | ${f(taps[2].quiet)} s`);
  }
}

if (process.argv[1]?.endsWith('feel.js')) {
  const [preset = 'arcade', root, device] = process.argv.slice(2);
  const rig = await openRig(root || undefined);
  console.log(`${preset}, ${device === 'stick' ? 'full stick' : 'key'}, ${rig.root}`);
  print(SPEEDS.map((kmh) => response(rig, { preset, kmh, analog: device === 'wheel' ? 'wheel' : device === 'stick' })));
  if (!device) {
    console.log('\nOther games, share of full steering after 60/120/250/500 ms and seconds back to the centre:');
    for (const [name, o] of Object.entries(OTHERS)) console.log(`  ${name.padEnd(28)} ${TAPS.map((t) => f(Math.min(1, o.out(t)))).join(' / ')}   ${f(o.back)}`);
  }
}
