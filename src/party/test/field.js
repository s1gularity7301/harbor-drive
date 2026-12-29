// Several cars on the real track without a picture: do they stay out of each other's
// numbers, do blows between them balance, and are laps, places and gaps right?
//   node src/party/test/field.js
import { DT, openRig } from '../../physics/test/rig.js';
import { openTrack } from '../../physics/test/lap.js';

const rig = await openRig();
const [{ createBus }, { createVehicle }, { dress }, { createField }] = await Promise.all(
  ['src/core/bus.js', 'src/physics/vehicle.js', 'src/physics/dress.js', 'src/party/field.js'].map(rig.load),
);
const { track, line } = await openTrack(rig);
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok ' : 'BAD', name, more); };

function world(hint) {
  const at = {}, on = { s: 0, lateral: 0, distance: 0 };
  return {
    track, colliders: { query: () => 0 },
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
function racer(car, pace, side = 0) {
  dress(car);
  const bus = createBus(), hint = { s: track.length - 20 }, hands = { throttle: 0, brake: 0, steer: 0, handbrake: 0, lookX: 0, lookY: 0, analog: true, wheel: true };
  const ctx = { bus, input: hands, track, dynamics: [], world: world(hint), guest: true };
  const r = { car, bus, hands, vehicle: createVehicle(ctx), dynamics: ctx.dynamics, hits: 0, pace, resets: 0 };
  line.solve((v) => r.vehicle.limits(v));
  const speed = line.speed.slice(), at = {}, { state } = r.vehicle;
  bus.on('impact', () => { r.hits++; });
  bus.on('reset', ({ reason }) => { if (reason !== 'grid') r.resets++; });
  // Follows the driving line, a little to one side.
  r.drive = () => {
    hint.s = state.trackS;
    r.vehicle.interpolate(1);
    const v = Math.max(1, state.speed), s = state.trackS, look = 6 + v * 0.42;
    track.sample(s + look, at);
    const l = line.lateralAt(s + look) + side, q = state.quaternion;
    const x = at.pos.x - at.right.x * l - state.position.x, z = at.pos.z - at.right.z * l - state.position.z;
    const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    const want = (Math.atan2(fz * x - fx * z, fx * x + fz * z) * 2 * v) / look;
    const u = Math.max(-1, Math.min(1, (want + (want - state.angularVelocity.y) * 0.25) / (12 / v)));
    hands.steer = Math.sign(u) * Math.abs(u) ** 0.6;
    const ahead = (((s + v * 0.12) % track.length) + track.length) % track.length, goal = speed[Math.floor(ahead / line.ds) % line.count] * r.pace;
    hands.throttle = v < goal - 0.5 ? 1 : 0;
    hands.brake = v > goal + 0.8 ? 1 : 0;
  };
  return r;
}
const ids = ['gth', 'raimei', 'hiten', 'nowaki'];

// ---- 1. A car among others that it cannot touch drives exactly like a car alone.
{
  const run = (cars) => {
    const racers = cars.map((id, i) => racer(id, 0.9 - i * 0.02)), field = createField({ track, dynamics: [] }, racers);
    field.line({ laps: 1, contact: false });
    field.hold(false);
    const way = [];
    for (let i = 0; i < 120 * 40; i++) { for (const r of racers) r.drive(); field.step(DT); if (i % 60 === 0) way.push(racers.at(-1).vehicle.state.position.clone()); }
    return way;
  };
  // The last of the list is the same car in the same place both times.
  for (const id of ['gth', 'hiten']) {
    const seat = (n) => { const all = ids.filter((x) => x !== id).slice(0, n); return [...all, id]; };
    const crowd = run(seat(3)), few = run([ids.find((x) => x !== id), ids.filter((x) => x !== id)[1], ids.filter((x) => x !== id)[2], id]);
    check(`${id}: the same run twice`, crowd.every((p, i) => p.equals(few[i])));
    dress(id);
    const alone = racer(id, 0.9 - 3 * 0.02), field = createField({ track, dynamics: [] }, [alone]);
    field.line({ laps: 1, contact: false }, [alone]);
    alone.vehicle.toGrid(31.5, 2.2); alone.vehicle.hold(true); alone.vehicle.hold(false);
    const way = [];
    for (let i = 0; i < 120 * 40; i++) { alone.drive(); field.step(DT); if (i % 60 === 0) way.push(alone.vehicle.state.position.clone()); }
    const far = Math.max(...crowd.map((p, i) => p.distanceTo(way[i])));
    check(`${id}: other cars leave its numbers alone`, far < 1e-6, `${far.toExponential(1)} m apart after 40 s, ${(alone.vehicle.state.trackS).toFixed(0)} m down the road`);
  }
}

// ---- 2. Blows balance, whoever is higher up the list.
for (const [front, back] of [[0, 1], [1, 0]]) {
  const racers = [racer('gth', 1), racer('hiten', 1)], field = createField({ track, dynamics: [] }, racers);
  field.line({ laps: 1, contact: true });
  field.hold(false);
  const at = track.sample(120, {}), put = (r, along, v) => { dress(r.car); r.vehicle.place(at.pos.x + at.tangent.x * along, at.pos.y, at.pos.z + at.tangent.z * along, at.tangent.x, at.tangent.z, v); r.vehicle.outline(r.own); };
  const [a, b] = [racers[front], racers[back]];
  put(a, 12, 10); put(b, 0, 25);
  field.step(DT); // the bodies know where they are
  const m = (r) => r.own.mass, sum = () => m(a) * a.vehicle.state.speed + m(b) * b.vehicle.state.speed, before = sum();
  // The speed on show is the one from before the step, so look a moment later.
  for (let i = 0; i < 240 && !(a.hits && b.hits); i++) field.step(DT);
  for (let i = 0; i < 6; i++) field.step(DT);
  const after = sum();
  const va = a.vehicle.state.speed, vb = b.vehicle.state.speed;
  check(`run into from behind, ${front ? 'second' : 'first'} of the list in front`, a.hits && b.hits && va > 16 && vb < 21 && va >= vb - 0.5 && Math.abs(after - before) < 0.04 * before, `${va.toFixed(1)} and ${vb.toFixed(1)} m/s, momentum ${(100 * (after / before - 1)).toFixed(1)} %, blows ${a.hits}/${b.hits}`);
  for (let i = 0; i < 240; i++) field.step(DT);
  const gap = Math.hypot(a.own.cx - b.own.cx, a.own.cz - b.own.cz);
  check('and they come apart again', gap > (a.own.hz + b.own.hz) * 0.97, `${gap.toFixed(2)} m between the middles`);
}

// ---- 3. A whole race: laps, places, gaps, the end.
{
  const racers = [racer('nowaki', 0.72, 2.3), racer('gth', 0.86, 0), racer('raimei', 0.80, 0.4), racer('hiten', 0.45, -2.3)], news = [];
  let field; field = createField({ track, dynamics: [] }, racers, { say: (what, r) => news.push([what, r?.car, +field.clock.toFixed(2)]) });
  field.line({ laps: 2, contact: true });
  check('on the grid in the order of the list', racers.every((r, i) => r.place === i + 1), racers.map((r) => r.key.toFixed(1)).join(' '));
  for (let i = 0; i < 120; i++) field.step(DT);
  check('held until green', racers.every((r) => Math.abs(r.vehicle.state.speed) < 0.05) && field.clock === 0);
  field.hold(false);
  const t0 = performance.now(); let steps = 0, jumps = 0, seen = null;
  while (field.phase === 'race' && steps < 120 * 600) {
    for (const r of racers) r.drive();
    field.step(DT); steps++;
    if (steps === 120 * 60) seen = field.order.map((r) => `${r.car} ${r.key.toFixed(0)} m +${field.behind(r, field.order[0]).toFixed(2)} s`);
    for (const r of racers) if (r.key < (r.was ?? -99) - 30) jumps++; else r.was = r.key;
  }
  const us = ((performance.now() - t0) * 1000) / steps;
  console.log('    after a minute:', seen.join(', '));
  console.log('    result:', field.order.map((r) => `${r.place}. ${r.car} ${r.finished ? r.finished.time.toFixed(3) : '–'} laps ${r.times.map((t) => t.toFixed(2)).join('/')} points ${r.points} blows ${r.hits} resets ${r.resets}`).join(' | '));
  check('the fast one wins', field.order[0].car === 'gth' && field.order.at(-1).car === 'hiten');
  check('times add up', field.order.filter((r) => r.finished).every((r) => r.times.length === 2 && r.finished.time > r.times[0] + r.times[1] && r.finished.time < r.times[0] + r.times[1] + 8));
  check('gap to the winner is the difference of the times', Math.abs(field.behind(field.order[1], field.order[0]) - (field.order[1].finished.time - field.order[0].finished.time)) < 1e-9);
  check('the slow one is cut off a minute after the winner', !racers[3].finished && Math.abs(field.clock - field.order[0].finished.time - 60) < 0.1, `${(field.clock - field.order[0].finished.time).toFixed(1)} s`);
  check('nobody loses ground without a reset', jumps === 0, jumps);
  console.log(`    ${us.toFixed(0)} us a step for four cars, ${(us * 120 / 1e4).toFixed(1)} % of one core`);
  field.line({ laps: 1, contact: true }, [...field.order].reverse());
  check('a second race starts from nothing', field.order[0].car === 'hiten' && racers.every((r) => !r.finished && r.laps === 0 && r.times.length === 0) && field.phase === 'grid');
}
console.log('failed checks', bad);
process.exitCode = bad ? 1 : 0;
