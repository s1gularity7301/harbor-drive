// A lap on the keys by a driver with human limits, to judge how the car feels rather
// than how well a robot can follow a line.
//   node src/physics/test/lap.js [arcade|sport|sim] [project folder] [pace]
//
// The driver looks 0.8 to 1.5 s ahead, acts on what was seen 180 to 250 ms ago, presses
// for at least 50 ms and three times a second at most, judges distances a little wrong and
// misses the moment by a few hundredths. After some practice people know what a press will
// do, so the driver knows the key logic of the car at hand and that the car follows the
// hands a moment later, and picks the press that should bring the car to the line with the
// least work. Everything it sees is late, and nothing about the physics is told.
import { DT, openRig, wrap } from './rig.js';

const G = 9.81;

export async function openTrack(rig) {
  const [{ createTrack }, { createLine }, { rng }] = await Promise.all(
    ['src/world/track.js', 'src/guide/line.js', 'src/core/math.js'].map(rig.load),
  );
  const track = createTrack();
  const line = createLine(track);
  return { track, line, rng, practise: await hands(rig) };
}

// The key logic of the car, as the driver has come to know it: u after a step of h seconds.
const LAG = 0.07; // s, the car behind the hands
async function hands(rig) {
  const [{ PRESETS }, keys] = await Promise.all([rig.load('src/physics/config.js'), rig.load('src/physics/keys.js').catch(() => null)]);
  if (keys) {
    return (preset) => {
      const set = PRESETS[preset].keyboard;
      return {
        make: () => ({ ...keys.createHands(), out: 0 }),
        turn(k, key, v, h) {
          keys.turnHands(k, key, set, v, false, h);
          k.out += (k.u - k.out) * (1 - Math.exp(-set.round * h));
          return k.out;
        },
      };
    };
  }
  // Until December 2026: a critically damped move, the same in and out.
  return (preset) => {
    const { quickLow, quickHigh } = PRESETS[preset].keyboard;
    return {
      make: () => ({ u: 0, du: 0 }),
      turn(k, key, v, h) {
        const w = quickLow + (quickHigh - quickLow) * Math.min(1, v / 60);
        const e = k.u - key, m = (k.du + w * e) * h, fade = Math.exp(-w * h);
        k.du = (k.du - w * m) * fade;
        k.u = key + (e + m) * fade;
        return k.u;
      },
    };
  };
}

// The road surface itself, with grass beside it.
function roadWorld(track, hint) {
  const at = {}, on = { s: 0, lateral: 0, distance: 0 };
  return {
    track,
    colliders: { query: () => 0 },
    ground(x, z, y, out) {
      track.project({ x, y, z }, hint.s, on);
      track.sample(on.s, at);
      out.height = at.pos.y + Math.tan(at.bank) * on.lateral;
      out.normal.copy(at.up);
      out.surface = Math.abs(on.lateral) > at.width / 2 ? 'grass' : 'asphalt';
      return out;
    },
  };
}

// First key, for how long, and the key after it.
const PLANS = [[0, 9, 0]];
for (const first of [0, 1, -1]) for (const time of [0.1, 0.2, 0.35, 0.55, 0.8]) for (const then of [0, 1, -1]) {
  if (then !== first) PLANS.push([first, time, then]);
}
PLANS.push([1, 9, 1], [-1, 9, -1]);

export function lap(rig, { track, line, rng, practise }, options = {}) {
  const {
    preset = 'arcade', pace = 1, seed = 1, look = 1.1, delay = 0.21, effort = 0.12,
    world, from = 0, length = track.length + 60, log,
  } = options;
  const hint = { s: from };
  const c = rig.car({ preset, track, world: world ?? roadWorld(track, hint) });
  const { vehicle, state, input } = c;
  let resets = 0, hits = 0;
  c.bus.on('reset', () => { resets++; });
  c.bus.on('impact', (e) => { if (e.first !== false) hits++; });
  line.solve((v) => vehicle.limits(v));
  vehicle.placeOnTrack(from, from ? line.speedAt(from) * pace : 0);
  const random = rng(seed), noise = () => random.range(-1, 1);
  const at = {}, on = {};
  const around = (s) => ((s % track.length) + track.length) % track.length;
  const curve = (s) => line.curvature[Math.round(around(s) / line.ds) % line.count];

  // What the eyes saw and the hands did, one entry per step.
  const seen = [], { make, turn } = practise(preset), mind = make(), trial = make();
  let react = Math.round(delay / DT), key = 0, since = 1, held = 0, think = 0, gas = 0, stop = 0, pedalWait = 0;
  let far = 0, last = null, t = 0, bends = 0, bending = false;
  const n = { presses: 0, reversals: 0, changes: 0, time: 0, off: 0, max: 0, over: 0, jerk: 0, hard: 0 };
  let lastKey = 0, lastSide = 0, smooth = 0, before = 0;
  const where = new Map();

  // How good is a plan: off the line, off its direction, and the trouble of pressing.
  function judge(plan, v, limit, s0, e0, a0, share0) {
    Object.assign(trial, mind);
    const h = 0.04, [first, time, then] = plan;
    let s = s0, e = e0, a = a0, share = share0, cost = 0, miss = 0;
    if (first !== key) cost += effort;
    if (then !== first) cost += effort * 0.6;
    for (let time0 = 0; time0 < look; time0 += h) {
      const u = turn(trial, time0 < time ? first : then, v, h);
      share += (u - share) * (1 - Math.exp(-h / LAG));
      a += ((share * limit) / v - curve(s) * v) * h;
      e += v * a * h;
      s += v * h;
      miss = Math.max(0, Math.abs(e) - 0.25) ** 2 + (a * v * 0.45) ** 2;
      cost += h * miss;
    }
    return cost + 0.4 * miss;
  }

  while (t < 260) {
    const s = state.trackS, v = Math.max(3, state.speed);
    hint.s = s;
    track.project(state.position, s, on);
    track.sample(s, at);
    const course = v > 4 ? Math.atan2(state.velocity.x, state.velocity.z) : c.heading();
    const limit = vehicle.limits(v).lateral;
    const now0 = {
      s, v, limit: limit * (1 - 0.3 * input.brake), aside: on.lateral - line.lateralAt(s), share: (state.angularVelocity.y * v) / limit,
      angle: wrap(course - Math.atan2(at.tangent.x, at.tangent.z)) - (line.lateralAt(s + 4) - line.lateralAt(s - 4)) / 8,
    };
    now0.u = turn(mind, key, v, DT);
    seen.push(now0);
    if (seen.length > 40) seen.shift();

    // Steering, thought over some ten times a second.
    since += DT;
    held += DT;
    think -= DT;
    if (think <= 0) {
      think = 0.07 + 0.05 * random();
      // From what was seen, and the keys pressed since, to where the car must be by now.
      const old = seen[Math.max(0, seen.length - 1 - react)];
      let { s: s1, aside, angle, share } = old;
      aside += 0.1 * noise();
      for (let j = Math.max(0, seen.length - react); j < seen.length; j++) {
        share += ((seen[j].u - share) * DT) / LAG;
        angle += ((share * old.limit) / old.v - curve(s1) * old.v) * DT;
        aside += old.v * angle * DT;
        s1 += old.v * DT;
      }
      let best = Infinity, next = key;
      for (const plan of PLANS) {
        const [first] = plan;
        if (first !== key && (first !== 0 ? since < 0.32 : held < 0.05)) continue;
        const cost = judge(plan, old.v, old.limit, s1, aside, angle, share);
        if (cost < best) {
          best = cost;
          next = first;
        }
      }
      if (next !== key) {
        if (next !== 0) since = noise() * 0.03; // about three presses a second at most
        key = next;
        held = 0;
        react = Math.round((delay + noise() * 0.035) / DT);
      }
    }
    input.steer = key;

    // Pedals, through the same key ramps as the game. Speed changes slowly enough to be known
    // without delay; the feet decide five or six times a second. Running wide means lifting.
    pedalWait -= DT;
    if (pedalWait <= 0) {
      const ahead = s + v * 0.3, bend = curve(ahead), lost = Math.abs(now0.aside);
      const goal = line.speedAt(ahead) * pace * (1 - 0.3 * Math.max(0, Math.min(1, (lost - 1.5) / 4)));
      const wide = now0.aside * Math.sign(bend) < -0.6 && Math.abs(bend) * v * v > 4;
      const wantGas = v < goal - 0.4 && !wide ? 1 : 0, wantStop = v > goal + 0.8 ? 1 : 0;
      if (wantGas !== gas || wantStop !== stop) pedalWait = 0.15 + 0.05 * random();
      gas = wantGas;
      stop = wantStop;
    }
    const ramp = (a, b, up, down) => (a < b ? Math.min(b, a + up * DT) : Math.max(b, a - down * DT));
    input.throttle = ramp(input.throttle, gas, 5, 9);
    input.brake = ramp(input.brake, stop, 6, 12);

    c.step();
    t += DT;
    const now = state.trackS;
    if (last !== null) far += (((now - last + track.length * 1.5) % track.length) - track.length / 2);
    last = now;

    // Score, once under way.
    if (key !== lastKey) {
      n.changes++;
      if (key) {
        n.presses++;
        if (lastSide && key !== lastSide) n.reversals++;
        lastSide = key;
      }
      lastKey = key;
    }
    if (far > 60 || from) {
      track.project(state.position, now, on);
      const e = Math.abs(on.lateral - line.lateralAt(now));
      n.time += DT;
      n.off += e * DT;
      n.max = Math.max(n.max, e);
      if (Math.abs(on.lateral) + 0.95 > track.widthAt(now) / 2) {
        n.over += DT;
        const name = track.sectionAt(now);
        where.set(name, (where.get(name) ?? 0) + DT);
      }
      const k = Math.abs(line.curvature[Math.round(now / line.ds) % line.count]) * v * v;
      if (!bending && k > 4) {
        bends++;
        bending = true;
      } else if (bending && k < 2) bending = false;
      // Lateral g as the body feels it, over 60 ms, and how fast that changes.
      smooth += (c.lateral / G - smooth) * (1 - Math.exp(-DT / 0.03));
      const j = Math.abs(smooth - before) / DT;
      before = smooth;
      n.jerk += j * j * DT;
      n.hard += j > 4 ? DT : 0;
    }
    log?.({ t, s: now, v, key, line: line.speedAt(now), need: curve(s) * v * v / limit, have: now0.share, off: on.lateral - line.lateralAt(now), state, c });
    if (far >= length) break;
  }
  return {
    time: t, bends, resets, hits, max: n.max, over: n.over, off: n.off / n.time,
    presses: n.presses / Math.max(1, bends), reversals: n.reversals, changes: n.changes / t,
    jerk: Math.sqrt(n.jerk / n.time), hard: (n.hard / n.time) * 100, where: [...where].map(([k, x]) => `${k} ${x.toFixed(1)}`).join(', '),
  };
}

const median = (a) => a.toSorted((x, y) => x - y)[a.length >> 1];
// Everybody has their own habits: the median over looks, delays and seeds.
export function people(rig, on, options = {}) {
  const runs = [];
  let seed = 1;
  for (const look of [0.8, 1.1, 1.5]) for (const delay of [0.18, 0.215, 0.25]) for (const effort of [0.08, 0.2]) {
    runs.push({ look, delay, effort, ...lap(rig, on, { look, delay, effort, seed: seed++, ...options }) });
  }
  const sum = { runs, finished: runs.filter((r) => !r.resets).length, clean: runs.filter((r) => r.over < 0.05 && !r.resets).length };
  for (const k of ['time', 'off', 'max', 'over', 'presses', 'reversals', 'changes', 'jerk', 'hard']) sum[k] = median(runs.map((r) => r[k]));
  return sum;
}

export const show = (r) => `${r.time.toFixed(1)} s, presses per bend ${r.presses.toFixed(1)}, reversals ${r.reversals}, changes ${r.changes.toFixed(1)}/s, jerk ${r.jerk.toFixed(2)} g/s (over 4 g/s ${r.hard.toFixed(1)} % of the time), off the line ${r.off.toFixed(2)} m (max ${r.max.toFixed(1)}), wheels off ${r.over.toFixed(1)} s`;

if (process.argv[1]?.endsWith('lap.js')) {
  const [preset = 'arcade', root, pace = 1] = process.argv.slice(2);
  const rig = await openRig(root || undefined);
  const on = await openTrack(rig);
  const r = people(rig, on, { preset, pace: Number(pace) });
  console.log(`${preset} at pace ${pace}, ${rig.root}\n  median of ${r.runs.length} drivers: ${show(r)}\n  without a reset ${r.finished}, clean ${r.clean}`);
  const [good] = r.runs.toSorted((a, b) => a.resets - b.resets || a.over + a.off - b.over - b.off);
  console.log(`  best (looks ${good.look} s, ${good.delay * 1000} ms late): ${show(good)} ${good.where}`);
}
