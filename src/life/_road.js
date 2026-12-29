// Runs traffic for a long time and looks for overlaps, pile-ups and lane leaving.
import * as THREE from 'three';
const { V, D, life } = T, tr = __game.ctx.track, cam = __game.ctx.camera;
const corners = (v) => { const s = Math.sin(v.yaw), c = Math.cos(v.yaw); return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [v.x + c * a * v.hx + s * b * v.hz, v.z - s * a * v.hx + c * b * v.hz]); };
export const overlap = (a, b) => {
  if (Math.hypot(a.x - b.x, a.z - b.z) > a.hz + b.hz + 1.5) return false;
  const A = corners(a), B = corners(b);
  for (const v of [a, b]) for (const [ax, az] of [[Math.sin(v.yaw), Math.cos(v.yaw)], [Math.cos(v.yaw), -Math.sin(v.yaw)]]) {
    const p = A.map(([x, z]) => x * ax + z * az), q = B.map(([x, z]) => x * ax + z * az);
    if (Math.max(...p) < Math.min(...q) || Math.max(...q) < Math.min(...p)) return false;
  }
  return true;
};
// player(t) -> {s, l, v} or null for a camera only.
const snap = (list) => list.map((v) => `${v.type}${v.dir} s${v.s.toFixed(1)} l${v.l.toFixed(2)}/${v.lr.toFixed(2)} v${v.v.toFixed(2)} ${v.pass ? 'PASS' + v.passL.toFixed(1) + (v.pass.type ?? 'player') : ''}${v.back ? 'BACK' : ''}${v.retreat ? 'RET' : ''}${v.squeeze ? 'SQ' : ''} g${v.gap > 999 ? '-' : v.gap.toFixed(1)}${v.ahead ? '>' + (v.ahead.type ?? 'player') : ''} st${v.state}`).join(' | ');
export async function soak(minutes, player, dt = 1 / 30) {
  __game.loop.stop();
  const r = { minutes, overlaps: 0, pairs: {}, out: 0, outWho: {}, worstDrift: 0, longestStop: 0, stopWho: '', minNear: 1e9, person: 1e9, personWho: '', hits: D.traffic.stats.hits, jump: 0, states: {}, withPlayer: 0, ms: 0, worst: 0, frames: 0, active: 0, minCars: 99, vMax: 0, brakeMax: 0 };
  const boxes = V.map((v) => ({ v, x: 0, z: 0, yaw: 0, hx: v.half, hz: v.hz, on: false, px: 0, pz: 0, was: 0, stop: 0 })), st = T.fake(0, 0, 0, 0, 0), pb = { x: 0, z: 0, yaw: 0, hx: 0.995, hz: 2.36 };
  const up = new THREE.Vector3(0, 1, 0), hist = [];
  let s = 0, v0 = 0;
  for (let i = 0; i < (minutes * 60) / dt; i++) {
    const t = i * dt, p = player?.(t, s, dt);
    if (p) {
      s = p.s; const a = tr.sample(p.s), yaw = Math.atan2(a.tangent.x, a.tangent.z);
      st.position.set(a.pos.x - a.right.x * p.l, a.pos.y - a.right.y * p.l, a.pos.z - a.right.z * p.l); st.quaternion.setFromAxisAngle(up, yaw + (p.turn ?? 0)); st.velocity.copy(a.tangent).multiplyScalar(p.v); st.speed = p.v; st.trackS = ((p.s % tr.length) + tr.length) % tr.length;
      cam.position.copy(st.position).addScaledVector(a.tangent, -6); cam.position.y += 2; cam.quaternion.setFromEuler(new THREE.Euler(-0.1, yaw + Math.PI, 0, 'YXZ')); cam.updateMatrixWorld();
      Object.assign(pb, { x: st.position.x + Math.sin(yaw) * 0.1, z: st.position.z + Math.cos(yaw) * 0.1, yaw });
      T.state = st;
    }
    const m0 = performance.now(); life.update(dt, p ? st : undefined); const ms = performance.now() - m0; r.ms += ms; r.worst = Math.max(r.worst, ms); r.frames++;
    let active = 0;
    for (const b of boxes) {
      const v = b.v, on = v.state !== 4 && v.vis > 0.3;
      if (on) {
        active++;
        if (b.on) { const j = Math.hypot(v.x - b.x, v.z - b.z) / dt; if (j > v.v + 3) r.jump = Math.max(r.jump, j); r.brakeMax = Math.max(r.brakeMax, (b.was - v.v) / dt); }
        const hw = tr.widthAt(v.s) / 2, drift = Math.abs(v.l) + v.half - hw;
        r.worstDrift = Math.max(r.worstDrift, Math.abs(v.l - D.traffic.home(v, v.s)));
        if (drift > 0.05 && v.type !== 'bicycle') { r.out++; r.outWho[`${v.type}${v.dir}@${Math.round(v.s / 20) * 20}`] = drift.toFixed(2); }
        if (v.dir * v.l - v.half < -0.05 && !v.pass) { r.wrong = (r.wrong ?? 0) + 1; }
        b.stop = v.v < 0.1 ? b.stop + dt : 0;
        if (b.stop > r.longestStop) { r.longestStop = b.stop; r.stopWho = `${v.type} ${v.dir} s${v.s.toFixed(0)} t${t.toFixed(0)} gap${v.gap.toFixed(1)}`; }
        r.vMax = Math.max(r.vMax, v.v);
      } else b.stop = 0;
      b.on = on; b.x = v.x; b.z = v.z; b.yaw = v.yaw; b.was = v.v;
    }
    { const near = V.filter((v) => v.state !== 4 && !v.two && p && Math.abs(v.s - p.s) < 60); hist.push(t.toFixed(1) + ' ' + snap(near)); if (hist.length > 200) hist.shift(); }
    r.active += active; if (i > 60) r.minCars = Math.min(r.minCars, active);
    for (const q of T.P) if (q.vis > 0.02) for (const b of boxes) if (b.on && Math.abs(b.x - q.x) < 9 && Math.abs(b.z - q.z) < 9) { const c = Math.cos(b.yaw), n = Math.sin(b.yaw), dx = q.x - b.x, dz = q.z - b.z, g = Math.hypot(Math.max(0, Math.abs(dx * c - dz * n) - b.hx), Math.max(0, Math.abs(dx * n + dz * c) - b.hz)); if (g < r.person) { r.person = +g.toFixed(2); r.personWho = `${b.v.type} v${b.v.v.toFixed(1)} s${b.v.s.toFixed(0)} l${b.v.l.toFixed(1)} / ${q.role} ${q.showing} mode${q.mode} v${Math.hypot(q.vx, q.vz).toFixed(1)} l${tr.locate(q.x, q.z, b.v.s).l.toFixed(1)} s${tr.locate(q.x, q.z, b.v.s).s.toFixed(1)} t${t.toFixed(0)} yield${b.v.yields} vis${q.vis.toFixed(2)} party${!!(q.party || q.group)} near${q.near.toFixed(0)} cross${!!q.crossing}`; } }
    for (let a = 0; a < boxes.length; a++) if (boxes[a].on) {
      for (let b = a + 1; b < boxes.length; b++) if (boxes[b].on && overlap(boxes[a], boxes[b])) { r.overlaps++; if (!r.first) r.first = [+t.toFixed(1), ...hist.filter((_, i) => i % 9 === 0).slice(-14), snap([boxes[a].v, boxes[b].v])]; const k = `${boxes[a].v.type}${boxes[a].v.dir}/${boxes[b].v.type}${boxes[b].v.dir}@${Math.round(boxes[a].v.s / 10) * 10}`; r.pairs[k] = (r.pairs[k] ?? 0) + 1; }
      if (p && overlap(boxes[a], pb)) { r.withPlayer++; if (!r.met) r.met = [+t.toFixed(1), `player s${p.s.toFixed(1)} l${p.l.toFixed(2)}`, ...hist.filter((_, i) => i % 15 === 0).slice(-9), snap([boxes[a].v])]; r.pairs['player/' + boxes[a].v.type + '@' + Math.round(s)] = 1; }
    }
    if (i % 60 === 0) await new Promise((q) => setTimeout(q, 0));
  }
  T.state = undefined; r.last = hist.filter((_, i) => i % 40 === 0);
  r.ms = +(r.ms / r.frames).toFixed(3); r.active = +(r.active / r.frames).toFixed(1); r.hits = D.traffic.stats.hits - r.hits;
  for (const v of V) { const k = ['drive', 'loose', 'rejoin', 'stuck', 'off'][v.state]; r.states[k] = (r.states[k] ?? 0) + 1; }
  r.pairs = Object.entries(r.pairs).slice(0, 14).map((q) => q.join(':')).join(' '); r.outWho = Object.entries(r.outWho).slice(0, 12).map((q) => q.join(':')).join(' ');
  return r;
}
T.soak = soak;
T.parked = (s0, l) => () => ({ s: s0, l, v: 0 });
// Drives the lap at a steady speed.
T.cruise = (v, l) => { let s = 0; return (t, q, dt) => { s += v * dt; return { s, l, v }; }; };
// Bangs into vehicles and follows them until all is calm again.
T.bang = async (n = 12, seed = 3) => {
  __game.loop.stop(); let q = seed; const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647), out = [];
  const boxes = V.map((v) => ({ v, hx: v.half, hz: v.hz }));
  T.at(350, 0, 1.6, 20).run(5);
  for (let i = 0; i < n; i++) {
    const v = V.filter((o) => o.state === 0 && !o.two && o.near < 260)[Math.floor(rnd() * V.filter((o) => o.state === 0 && !o.two && o.near < 260).length)];
    if (!v) { T.run(2); continue; }
    const m = v.spec.mass, dv = 2 + rnd() * 14, a = rnd() * 6.28, off = (rnd() - 0.5) * v.hz * 1.6;
    v.body.hit(Math.sin(a) * dv * m, 0, Math.cos(a) * dv * m, v.x + Math.sin(v.yaw) * off, v.y + 0.5, v.z + Math.cos(v.yaw) * off);
    const x0 = v.x, z0 = v.z; let far = 0, rest = 0, over = 0, bad = 0, low = 1e9, back = 0, spin = 0, t = 0, water = 0, mate = '', since = 0, until = 0;
    for (; t < 45; t += 1 / 60) {
      life.update(1 / 60, undefined);
      if (!Number.isFinite(v.x + v.z + v.yaw + v.y)) { bad++; break; }
      if (v.state === 4) break;
      far = Math.max(far, Math.hypot(v.x - x0, v.z - z0)); spin = Math.max(spin, Math.abs(v.w)); low = Math.min(low, v.y);
      const g = __game.ctx.world.ground(v.x, v.z, v.y + 0.5); if (g.surface === 'water') water++;
      if (v.state !== 1 && !rest) rest = t;
      for (const b of boxes) if (b.v.state !== 4 && b.v !== v) { Object.assign(b, { x: b.v.x, z: b.v.z, yaw: b.v.yaw }); if (overlap(b, { x: v.x, z: v.z, yaw: v.yaw, hx: v.half - 0.05, hz: v.hz - 0.05 })) { over++; mate = `${b.v.type}st${b.v.state}`; since ||= t; until = t; } }
      if (v.state === 0 && t > 1) { back = t; break; }
      if (Math.round(t * 60) % 120 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    out.push(`${v.type}${v.dir} dv${dv.toFixed(0)} slid${far.toFixed(1)} spin${spin.toFixed(1)} rest${rest.toFixed(1)} back${back.toFixed(1)} end:${['drive', 'loose', 'rejoin', 'stuck', 'off'][v.state]}@${t.toFixed(0)} over${over}${mate && `(${mate} ${since.toFixed(1)}-${until.toFixed(1)})`} water${water}${bad ? ' NAN' : ''} s${v.s.toFixed(0)} l${v.l.toFixed(1)}`);
  }
  return out;
};
// Where the time of one update goes, in milliseconds.
T.cost = (s = 300, n = 400) => {
  T.at(s, 0, 1.6, 20).run(3); cam.updateMatrixWorld();
  const eye = cam.position.clone(), look = new THREE.Vector3(), c = [0, 0, 0, 0], worst = [0, 0, 0, 0]; cam.getWorldDirection(look);
  const tr2 = D.traffic, st = T.fake(0, 0, 0, 0, 20), a = tr.sample(s); st.position.copy(a.pos);
  const lap = (i, f) => { const t = performance.now(); f(); const d = performance.now() - t; c[i] += d; worst[i] = Math.max(worst[i], d); };
  let player;
  for (let i = 0; i < n; i++) {
    lap(0, () => { player = tr2.update(1 / 60, st, eye, look, 1); });
    lap(1, () => D.people.update(1 / 60, eye, look, 1, tr2.cars, player, tr2.player, tr2.crossing));
    lap(2, () => D.creatures.update(1 / 60, eye, 1, tr2.cars));
    lap(3, () => D.kit.blobs?.update?.(eye, 1, D.people.people, tr2.list, D.creatures.cats));
  }
  return { traffic: +(c[0] / n).toFixed(3), people: +(c[1] / n).toFixed(3), animals: +(c[2] / n).toFixed(3), total: +((c[0] + c[1] + c[2] + c[3]) / n).toFixed(3), worst: worst.map((x) => +x.toFixed(2)), posed: T.P.filter((p) => p.shown).length, near: T.P.filter((p) => p.near < 45).length };
};
// Calls and triangles of the life batches in one frame, over all passes.
T.load = () => {
  const { kit } = D, r = __game.ctx.renderer, out = {}, gl = r.getContext(), undo = [];
  for (const [n, m] of [['people', kit.skinned], ['things', kit.things], ['glass', kit.glass]]) {
    out[n] = { calls: 0, tris: 0, parts: 0 };
    const add = () => { let t = 0; for (let i = 0; i < m._multiDrawCount; i++) t += m._multiDrawCounts[i] / 3; out[n].calls++; out[n].tris += t; out[n].parts += m._multiDrawCount; };
    for (const k of ['onBeforeRender', 'onBeforeShadow']) { const f = m[k]; m[k] = function (...a) { f.apply(this, a); if (this._multiDrawCount) add(k); }; undo.push(() => { delete m[k]; }); }
  }
  T.draw(1); undo.forEach((f) => f()); void gl;
  out.total = Object.values(out).reduce((a, b) => ({ calls: a.calls + b.calls, tris: a.tris + b.tris }), { calls: 0, tris: 0 });
  out.all = [r.info.render.calls, r.info.render.triangles];
  return out;
};
// A car snaking down the street: nobody can tell where it will be.
T.snake = (s0, len, mid, wide, wave) => (d) => { if (d > len) return null; const a = tr.sample(s0 + d), l = mid + wide * Math.sin((d / wave) * 6.283), dl = (wide * 6.283 / wave) * Math.cos((d / wave) * 6.283); return { x: a.pos.x - a.right.x * l, y: a.pos.y, z: a.pos.z - a.right.z * l, yaw: Math.atan2(a.tangent.x, a.tangent.z) + Math.atan(dl) }; };
T.hard = async () => {
  const o = {};
  for (const [k, kmh, dt] of [['snake40', 40, 1 / 60], ['snake100', 100, 1 / 60], ['snake250', 250, 1 / 60], ['snake100at30', 100, 1 / 30], ['snake250at30', 250, 1 / 30]]) {
    T.at(300, 0, 1.6, 20).run(6);
    const r = T.drive(T.snake(20, 1150, 3, 6, kmh > 200 ? 190 : 90), kmh / 3.6, dt); o[k] = [r.min, r.who, 'fled ' + r.fled, 'fades ' + r.fades, 'near ' + r.near]; T.state = undefined; await new Promise((q) => setTimeout(q, 0));
  }
  for (const [kmh, n] of [[15, 20], [40, 40], [100, 40], [250, 40]]) { const r = await T.aim(kmh, n, 77); o['aim' + kmh] = [r.min, r.who, 'fled ' + r.fled, 'fades ' + r.fades]; }
  return o;
};

T.blocks = async (n = 12, minutes = 1.5) => {
  const spots = [[350, 2], [1000, 2], [100, -2], [420, -2.4], [560, 2.3], [880, -1.8], [250, 1.2], [700, 2.2]], out = [];
  for (let i = 0; i < n; i++) {
    await T.soak(0.5, T.cruise(20 + 6 * (i % 4), 9));
    const [s, l] = spots[i % spots.length], r = await T.soak(minutes, T.parked(s, l));
    out.push([s, l, 'over ' + r.overlaps, 'player ' + r.withPlayer, r.pairs, 'out ' + r.out, 'stop ' + r.longestStop.toFixed(0), r.first ?? '']);
  }
  return out;
};

// Leaves the player's car right in front of somebody's bumper and waits for them to get round it.
T.nose = async (n = 10) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    T.at(350, 0, 1.6, 20).run(4);
    let L = []; for (let k = 0; k < 200 && !L.length; k++) { await T.soak(0.02, T.parked(350, 9)); L = V.filter((o) => o.state === 0 && !o.two && o.near < 300); }
    const v = L[(i * 5) % L.length], s0 = v.s + v.dir * (v.hz + 2.36 + 0.35), l0 = v.l;
    v.v = 0; const r = await T.soak(1.6, T.parked(s0, l0));
    out.push([`${v.type}${v.dir} s${s0.toFixed(0)}`, 'over ' + r.overlaps, 'player ' + r.withPlayer, 'stop ' + r.longestStop.toFixed(0), 'now ' + (v.dir * (v.s - s0)).toFixed(0), r.first ?? '', r.met ?? '', r.longestStop > 45 ? r.last : '']);
  }
  return out;
};
T.after = async (n = 9) => { const out = []; for (let i = 0; i < n; i++) { await T.soak(1.2, T.cruise([12, 45, 30][i % 3], 2.4)); const r = await T.soak(3, T.parked([350, 420, 1000][Math.floor(i / 3) % 3], 2)); out.push([i, 'over ' + r.overlaps, 'stop ' + r.longestStop.toFixed(0), r.stopWho, r.pairs, r.first ?? '']); } return out; };

// How many people a driver has in view while going through town at a given speed.
T.crowd = async (kmh, l = 2) => {
  const out = []; let s = 0; const v = kmh / 3.6;
  await T.soak(0.1, T.parked(1500, 2));
  for (const stop of [60, 200, 350, 500, 650, 800, 950, 1100, 1250]) {
    if (s === 0) await T.soak(0.2, T.parked(1, 2));
    const from = s; let q = from; await T.soak((stop - from) / v / 60, (t, _, dt) => ({ s: (q += v * dt), l, v })); s = stop;
    let a = 0, b = 0, side = 0; for (const p of T.P) { if (p.vis < 0.3) continue; const e = tr.locate(p.x, p.z, stop), d = e.s - s; if (d > 0 && d < 60) a++; if (d > 0 && d < 150) { b++; if (Math.abs(e.l) < 13) side++; } }
    out.push(`s${stop} 60m:${a} 150m:${b} kerb:${side}`);
  }
  return out;
};
// The zebra crossing with someone on it, from the driver's seat of a car that has stopped.
T.zebra = (g = 1, seconds = 90, want = 2) => {
  const gate = D.ways.crossings[g], a = tr.sample(gate.s0 - 16); let best = 0;
  T.at(gate.s0 - 13, 1.5, 1.5, 12).run(0.1);
  for (let t = 0; t < seconds; t += 1 / 30) { life.update(1 / 30, undefined); if (gate.walking >= want) { best = gate.walking; if (t > 4) break; } }
  void a; return { walking: gate.walking, waiting: gate.waiting, best };
};
T.gates = (seconds = 90) => [0, 1, 2, 3].map((g) => {
  const G = D.ways.crossings[g]; T.at(G.s0 - 16, 1.5, 1.5, 12).run(3);
  let w = 0, q = 0, starts = 0, last = 0, stop = 0, longest = 0, held = 0; const n = 30 * seconds;
  for (let i = 0; i < n; i++) {
    life.update(1 / 30, undefined);
    if (G.walking) w++; if (G.waiting) { q++; held += 1 / 30; longest = Math.max(longest, held); } else held = 0;
    if (G.walking && !last) starts++; last = G.walking;
    if (V.some((v) => v.yields && v.v < 0.5 && Math.abs(v.s - G.s0) < 20)) stop++;
  }
  return [Math.round(G.s0), `walking ${(w / n).toFixed(2)}`, `waiting ${(q / n).toFixed(2)}`, `crossings ${starts}`, `longest wait ${longest.toFixed(0)}`, `cars held ${(stop / n).toFixed(2)}`];
});
// The player comes up fast from behind: what the car ahead does, seen from the player's seat.
T.behind = (type = 'sedan', kmh = 150, n = 4, gap = 95) => {
  T.at(300, 0, 1.6, 20).run(2);
  const v = V.filter((o) => o.type === type && o.dir > 0)[0] ?? V.filter((o) => o.state === 0 && o.dir > 0 && !o.two)[0], s0 = 250;
  for (const o of V) if (o !== v && Math.abs(o.s - 380) < 190 && o.dir > 0) o.state = 4;
  D.traffic.spawnAt(v, s0 + gap);
  let s = s0, t = 0; const k = kmh / 3.6, st = T.fake(0, 0, 0, 0, k); T.state = st;
  const adv = (dt) => { s += k * dt; t += dt; const a = tr.sample(s), l = 0.4; st.position.set(a.pos.x - a.right.x * l, a.pos.y, a.pos.z - a.right.z * l); st.velocity.copy(a.tangent).multiplyScalar(k); st.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(a.tangent.x, a.tangent.z)); st.trackS = s; T.at(s, l, 1.5, 20); cam.position.set(st.position.x, st.position.y + 1.5, st.position.z); life.update(dt, st); };
  const end = gap / Math.max(5, k - v.v) * 0.8;
  const r = T.sheet(2, Array.from({ length: n }, () => () => { for (let q = 0; q < end / n; q += 1 / 60) adv(1 / 60); T.draw(2); return `${t.toFixed(1)}s gap ${(v.s - s).toFixed(0)} l ${v.l.toFixed(2)} v ${(v.v * 3.6).toFixed(0)} side ${v.side.toFixed(1)}`; }));
  T.state = undefined; return r;
};
// After a bang: thrown aside, hazard lights on.
T.wreck = (type = 'hatch') => {
  T.at(330, 0, 1.6, 20).run(2); const v = V.filter((o) => o.type === type && o.state === 0)[0]; D.traffic.spawnAt(v, 345); life.update(1 / 60, undefined);
  const m = v.spec.mass, a = v.yaw + 0.5; v.body.hit(Math.sin(a) * 9 * m, 0, Math.cos(a) * 9 * m, v.x - Math.sin(v.yaw) * 1.5, v.y + 0.5, v.z - Math.cos(v.yaw) * 1.5);
  T.run(4.5); while ((v.clock * 1.45) % 1 > 0.4) life.update(1 / 60, undefined);
  T.car(v, 8.5, 2.6, 2.3).run(0.001).draw(6); return `${v.type} ${v.state} hazard ${v.hazard}`;
};
// People reacting as the car goes by at a moderate speed.
T.wave = (cols = 3) => {
  T.at(330, 0, 1.6, 20).run(4);
  const st = T.fake(0, 0, 0, 0, 14); T.state = st; let s = 300; const shots = [];
  const adv = (dt) => { s += 14 * dt; const a = tr.sample(s), l = 1.5; st.position.set(a.pos.x - a.right.x * l, a.pos.y, a.pos.z - a.right.z * l); st.velocity.copy(a.tangent).multiplyScalar(14); st.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(a.tangent.x, a.tangent.z)); st.trackS = s; cam.position.set(st.position.x, st.position.y + 1.6, st.position.z); cam.updateMatrixWorld(); life.update(dt, st); };
  for (let i = 0; i < 60 * 40 && shots.length < 6; i++) { adv(1 / 60); const p = T.P.find((q) => q.fun > 0 && q.fun < 1.9 && q.near < 26 && !shots.includes(q.id)); if (p) { shots.push(p.id); T.found = p; break; } }
  return { s: s.toFixed(0), n: shots.length, who: T.found && `${T.found.role} ${T.found.showing} fun ${T.found.fun.toFixed(1)}`, looking: T.P.filter((p) => p.gaze > 0.5).length, adv };
};
T.waves = () => { const w = T.wave(); const p = T.found; return T.sheet(3, [0, 1, 2].map((k) => () => { for (let i = 0; i < 12; i++) w.adv(1 / 60); T.face(p, 3.2, k ? 0.5 : -0.4, 1.4); T.draw(3); return `${p.role} ${p.showing} ${p.fun.toFixed(1)}`; })); };
// Someone on the zebra is caught by a car that is suddenly there, which then leaves: does traffic get going again?
T.caught = async (gates = [1, 0, 1, 2]) => {
  const tr = __game.ctx.track, out = [];
  for (const i of gates) {
    const g = T.D.ways.crossings[i]; T.at(g.s0 - 60, 0, 1.6, 20).run(4);
    let p = null;
    for (let k = 0; k < 400 && !p; k++) { await T.soak(0.01, T.parked(g.s0 - 60, 9)); p = T.D.people.people.find((q) => q.crossing === g && q.mode === 1 && q.vis > 0.9 && Math.abs(tr.locate(q.x, q.z, g.s).l) < 2.5); }
    if (!p) { out.push([g.s0, 'nobody crossed']); continue; }
    const L = tr.locate(p.x, p.z, g.s); await T.soak(0.05, T.parked(L.s, L.l));
    const then = `mode${p.mode} vis${p.vis.toFixed(2)}`, r = await T.soak(3, T.parked(g.s0 - 60, 9));
    out.push([g.s0, then, 'stop ' + r.longestStop.toFixed(0), `walking ${g.walking} waiting ${g.waiting}`, `now mode${p.mode} vis${p.vis.toFixed(2)} age${p.age.toFixed(0)} road ${__game.ctx.world.isRoad(p.x, p.z, 0.1)}`]);
  }
  return out;
};
// Everything that jammed before, in one go.
T.jam = async () => {
  const o = {}; o.caught = await T.caught([1, 3, 2, 0, 2, 3, 2, 1]);
  o.zebra = []; for (const [s, l] of [[512, -2.64], [510, 2.64], [216, -2.64], [212, 2.64], [905, -1.9], [1110, 1.9]]) { T.at(s - 60, 0, 1.6, 20).run(4); const t = await T.soak(3, T.parked(s, l)); o.zebra.push([s, 'over ' + t.overlaps, 'player ' + t.withPlayer, 'stop ' + t.longestStop.toFixed(0), t.stopWho]); }
  return o;
};
// The player blocks somebody who is halfway round them, head on in the other lane, and stays there.
T.cut = async (n = 8) => {
  const out = [], spots = [[350, 3], [420, 3], [1000, 2.2], [300, -3], [240, 3], [560, -3], [960, -2.2], [640, 3], [1050, 2.2], [940, 2.2], [1010, -2.2], [380, -3]];
  for (let i = 0; i < n; i++) {
    const [s, l] = spots[i % spots.length]; T.at(s - 60, 0, 1.6, 20).run(4);
    let v = null; for (let k = 0; k < 300 && !v; k++) { await T.soak(0.01, T.parked(s, l)); v = V.find((o) => o.state === 0 && !o.two && o.pass && !o.pass.type && Math.abs(o.l - D.traffic.home(o, o.s)) > 1.8 && o.dir * (s - o.s) > 2); }
    if (!v) { out.push([s, 'nobody came round']); continue; }
    const S = v.s + v.dir * (v.hz + 2.36 + 1.2), L = v.l, r = await T.soak(2.5, T.parked(S, L));
    out.push([`${v.type}${v.dir} s${S.toFixed(0)} l${L.toFixed(1)}`, 'over ' + r.overlaps, 'player ' + r.withPlayer, 'stop ' + r.longestStop.toFixed(0), 'now ' + (v.dir * (v.s - S)).toFixed(0), r.first ?? '', r.longestStop > 45 || r.withPlayer ? r.last.slice(0, 4).concat(r.last.slice(-1)) : '']);
  }
  return out;
};
// The player stands anywhere across the road, for good.
T.across = async () => {
  const out = [];
  for (const [s, l] of [[1000, 0], [960, 0.6], [1050, -0.6], [350, 0], [420, 1.2], [300, -1.2], [1000, 1.2], [620, -3.5]]) { T.at(s - 60, 0, 1.6, 20).run(4); const r = await T.soak(3, T.parked(s, l)); out.push([s, l, 'over ' + r.overlaps, 'player ' + r.withPlayer, 'stop ' + r.longestStop.toFixed(0), r.stopWho, r.met ?? '', r.longestStop > 60 ? r.last.slice(-1) : '']); }
  return out;
};
T.regress = async (o) => {
  o.across = (await T.across()).map((r) => r.slice(0, 5).join(' ') + (r[6] ? ' FIRST t' + r[6][0] + ' ' + r[6][r[6].length - 1] : '')); { T.at(903, 0, 1.6, 20).run(4); const r = await T.soak(4, T.parked(963, 0.2)); o.bus = [r.overlaps, r.withPlayer, +r.longestStop.toFixed(0), r.stopWho]; }
  o.cut = (await T.cut(12)).map((r) => r.slice(0, 5).join(' ')); o.jam = await T.jam(); o.jam.zebra = o.jam.zebra.map((r) => r.join(' ')); o.jam.caught = o.jam.caught.map((r) => r.join(' '));
  const all = await T.nose(24), bad = all.filter((r) => +r[3].slice(5) > 45 || r[1] !== 'over 0' || r[2] !== 'player 0'); o.nose = [all.length,  'max stop ' + Math.max(...all.map((r) => +r[3].slice(5))), bad.map((r) => r.slice(0, 7))];
  const t = await T.soak(10, T.parked(400, 9)); o.soak = [t.overlaps, t.out, +t.longestStop.toFixed(1), t.stopWho, t.person, t.personWho, t.active, t.minCars, t.ms];
  const t2 = await T.soak(6, T.parked(1000, 7)); o.village = [t2.overlaps, t2.out, +t2.longestStop.toFixed(1), t2.person, t2.personWho];
  o.after = (await T.after(6)).map((r) => r.slice(1, 3).join(' '));
  for (const v of [40, 100, 250]) { const r = await T.suite(v); o['s' + v] = Object.entries(r).map(([k, q]) => `${k} ${q.min} fades${q.fades}`); }
  o.hard = Object.entries(await T.hard()).map(([k, q]) => `${k} ${q[0]} ${q.find((x) => /fades/.test(x))}`);
  const b = await T.bang(24, 33); o.bang = [b.length, b.filter((x) => !/over0/.test(x)), b.filter((x) => /end:drive/.test(x)).length, b.filter((x) => /NAN/i.test(x) || !/water0/.test(x))];
  o.done = true; return o;
};
// Keep trying until somebody is held up for long, then say who and why.
T.hunt = async (cases, rounds = 4, limit = 40) => {
  const tr = __game.ctx.track, out = [];
  for (let k = 0; k < rounds; k++) for (const [s, l] of cases) {
    T.at(s - 60, 0, 1.6, 20).run(4);
    for (let j = 0; j < 9; j++) {
      const r = await T.soak(0.35, T.parked(s, l)); const held = V.filter((v) => v.state === 0 && v.still > limit && v.near < 200);
      if (!held.length) continue;
      out.push({ s, l, j, held: snap(held.slice(0, 4)), yields: held.map((v) => v.yields), gates: T.D.ways.crossings.filter((g) => Math.abs(g.s - s) < 90).map((g) => `${g.s0} walk${g.walking} wait${g.waiting} rest${g.rest.toFixed(1)}`),
        who: T.D.people.people.filter((p) => p.crossing && Math.abs(tr.locate(p.x, p.z, p.crossing.s).s - s) < 40).map((p) => { const L = tr.locate(p.x, p.z, p.crossing.s); return `${p.id} ${p.role} mode${p.mode} back${p.back} vis${p.vis.toFixed(2)} v${Math.hypot(p.vx, p.vz).toFixed(2)} s${L.s.toFixed(1)} l${L.l.toFixed(2)} along${(+p.along).toFixed(1)}/${p.link?.length?.toFixed(1)} gate${!!p.link?.gate} lost${p.lost.toFixed(1)} age${p.age.toFixed(0)} hold${p.hold.toFixed(0)} pause${p.q.pause} road${__game.ctx.world.isRoad(p.x, p.z, 0.1)} lead${p.group ? p.group.lead.id + ':mode' + p.group.lead.mode : '-'}`; }),
        near: V.filter((v) => v.state !== 4 && Math.abs(v.s - s) < 45).map((v) => snap([v])) });
      break;
    }
  }
  return out;
};
