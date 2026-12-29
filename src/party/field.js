// The race itself, without a picture: several cars on one track, who is ahead, and the end.
// A racer brings { car, vehicle, bus, hands }; the rest of what is written on it is made here.
import { mod } from '../core/math.js';
import { dress } from '../physics/dress.js';

// Metres before the line and to the right of the middle, front row first.
const GRID = [[15, -2.2], [19.5, 2.2], [27, -2.2], [31.5, 2.2]];
const POINTS = [10, 7, 5, 3];
const MARK = 25; // m between the places where everybody's time is noted
const WAIT = 60; // s that the others have once the first one is home
const GHOST = 2.5; // s without contact after a reset
const APART = 5.5; // m between two cars before a ghost is solid again

export function createField(ctx, racers, { props = ctx.dynamics, say = () => {} } = {}) {
  const { length } = ctx.track;
  let phase = 'grid', clock = 0, limit = Infinity, contact = true, laps = 3, struck = null;

  // ---- Cars meeting cars. Of every two the one further up the list works the contact out
  // for both; for the other one the first is a ghost, which only keeps a place taken.
  const pairs = [];
  for (const me of racers) {
    const list = [...props];
    for (const other of racers) {
      if (other === me) continue;
      const leads = racers.indexOf(me) < racers.indexOf(other);
      const body = {
        cx: 0, cy: 0, cz: 0, hx: 1, hy: 0.6, hz: 2.3, yaw: 0, vx: 0, vz: 0, yawRate: 0, mass: 1700, active: true, kind: 'vehicle', ghost: !leads,
        hit(jx, jy, jz, x, y, z) {
          other.vehicle.shove(jx, jz, x, z);
          struck = other;
        },
      };
      pairs.push({ me, other, body, leads });
      list.push(body);
    }
    // The one who is run into hears and feels it as well.
    me.bus.on('impact', (e) => {
      if (e.kind !== 'vehicle' || !struck) return;
      const to = struck;
      struck = null;
      to.bus.emit('impact', { ...e, point: e.point.clone(), normal: e.normal.clone().negate() });
    });
    me.bus.on('reset', ({ reason } = {}) => { if (reason !== 'grid') me.shy = GHOST; });
    me.dynamics.length = 0;
    me.dynamics.push(...list);
  }
  const lay = (racer) => { for (const p of pairs) if (p.other === racer) racer.vehicle.outline(p.body); };

  // Nobody is run into by a car that has just been put back, nor by one that is home.
  function haunt(dt) {
    for (const r of racers) {
      if (r.finished || !contact) { r.ghost = true; continue; }
      if (r.shy > 0) { r.shy -= dt; r.ghost = true; } else if (r.ghost) {
        r.ghost = pairs.some((p) => p.me === r && Math.hypot(p.body.cx - r.own.cx, p.body.cz - r.own.cz) < APART);
      }
    }
    for (const p of pairs) p.body.ghost = !p.leads || p.me.ghost || p.other.ghost;
  }

  // ---- Who is ahead.
  const order = [...racers];
  function track(r) {
    const { state } = r.vehicle;
    // The line counts from the first time over it; until then the car stands behind it.
    if (!r.away && state.trackS < length / 2) r.away = true;
    if (state.lap > r.laps) {
      r.laps = state.lap;
      r.times.push(state.lastLap);
      r.best = Math.min(r.best, state.lastLap);
      if (r.laps >= laps && !r.finished) finish(r, clock - state.lapTime);
      else say('lap', r);
    }
    if (r.finished) return;
    r.key = r.away ? state.lap * length + state.trackS : state.trackS - length;
    for (let i = r.marks.length, n = Math.floor(r.key / MARK); i <= n; i++) r.marks[i] = clock;
  }
  const compare = (a, b) => (a.finished && b.finished ? a.finished.time - b.finished.time : a.finished ? -1 : b.finished ? 1 : b.key - a.key);
  function sort() {
    order.sort(compare);
    order.forEach((r, i) => { r.place = i + 1; });
  }
  // Seconds behind another car: how long ago it was where this one is now.
  function behind(r, other) {
    if (r === other) return 0;
    if (r.finished && other.finished) return r.finished.time - other.finished.time;
    const at = other.marks[Math.max(0, Math.floor(r.key / MARK))];
    return at === undefined ? 0 : Math.max(0, clock - at);
  }
  function finish(r, time) {
    r.finished = { time };
    sort();
    if (limit === Infinity) limit = clock + WAIT;
    say('finish', r);
  }

  const field = {
    racers, order, behind,
    get phase() { return phase; },
    get clock() { return clock; },
    get laps() { return laps; },
    // Seconds the others still have, or null.
    get left() { return limit === Infinity || phase !== 'race' ? null : Math.max(0, limit - clock); },

    // Everybody on the grid, in the order given, held until `go`.
    line(rules, places = racers) {
      ({ laps, contact } = rules);
      phase = 'grid';
      clock = 0;
      limit = Infinity;
      places.forEach((r, i) => {
        Object.assign(r, { laps: 0, times: [], best: Infinity, away: false, key: 0, marks: [], finished: null, shy: 0, ghost: false, place: i + 1, points: 0 });
        dress(r.car);
        r.vehicle.toGrid(...GRID[i]);
        r.vehicle.hold(true);
        r.own = r.vehicle.outline(r.own ?? {});
        r.key = r.vehicle.state.trackS - length;
        lay(r);
      });
      haunt(0);
      sort();
    },
    hold(on) {
      for (const r of racers) r.vehicle.hold(on);
      if (!on && phase === 'grid') phase = 'race';
    },

    step(dt) {
      if (phase === 'race') clock += dt;
      for (const r of racers) {
        dress(r.car);
        struck = null;
        r.vehicle.update();
        r.vehicle.step(dt);
        r.vehicle.outline(r.own);
        lay(r);
        if (phase === 'race') track(r);
      }
      haunt(dt);
      if (phase !== 'race') return;
      sort();
      // Over when everybody is home, when the time is up, or when nobody drives any more.
      if (racers.every((r) => r.finished) || clock > limit || (limit < Infinity && racers.every((r) => r.finished || r.gone))) field.close();
    },
    close() {
      if (phase === 'done') return;
      phase = 'done';
      sort();
      order.forEach((r, i) => { r.points = r.finished ? POINTS[i] : 0; });
      say('end', null);
    },
    // Distance along the lap as a share, for the map.
    share: (r) => mod(r.vehicle.state.trackS, length) / length,
  };
  return field;
}
