// Drives a stand-in car along, beside and at people and measures how close it gets.
import * as THREE from 'three';
import { gapToCar } from './threats.js';
const { P, life, D } = T, tr = T.tr = __game.ctx.track, cam = __game.ctx.camera;
const exact = { x: 0, z: 0, yaw: 0, hx: 0.995, hz: 2.36 };
export function drive(path, v, dt = 1 / 60, chase = true) {
  // path(d) -> {x,y,z,yaw}; v in m/s
  __game.loop.stop();
  const st = T.fake(0, 0, 0, 0, v), r = { min: 1e9, who: '', fled: 0, hidden: 0, maxSpeed: 0, frames: 0, jump: 0, fades: 0, near: 0, ms: 0, worst: 0 };
  const f0 = D.people.stats.fled, g0 = D.people.stats.vanished, last = P.map((p) => [p.x, p.z]), seen = new Set();
  T.state = st;
  for (let d = 0; ; d += v * dt) {
    const a = path(d);
    if (!a) break;
    st.position.set(a.x, a.y, a.z); st.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a.yaw);
    st.velocity.set(Math.sin(a.yaw) * v, 0, Math.cos(a.yaw) * v); st.angularVelocity.set(0, 0, 0); st.trackS = tr.locate(a.x, a.z, -1).s;
    if (chase) { cam.position.set(a.x - Math.sin(a.yaw) * 6, a.y + 2, a.z - Math.cos(a.yaw) * 6); cam.lookAt = cam.lookAt; cam.quaternion.setFromEuler(new THREE.Euler(-0.1, a.yaw + Math.PI, 0, 'YXZ')); cam.updateMatrixWorld(); }
    const t = performance.now();
    life.update(dt, st);
    const ms = performance.now() - t; r.ms += ms; r.worst = Math.max(r.worst, ms); r.frames++;
    Object.assign(exact, { x: a.x + Math.sin(a.yaw) * 0.1, z: a.z + Math.cos(a.yaw) * 0.1, yaw: a.yaw });
    for (let i = 0; i < P.length; i++) {
      const p = P[i], dx = p.x - a.x, dz = p.z - a.z;
      if (dx * dx + dz * dz < 40000 && dx * dx + dz * dz > 9) { const sp = Math.hypot(p.x - last[i][0], p.z - last[i][1]) / dt; if (sp < 100) r.maxSpeed = Math.max(r.maxSpeed, sp); }
      last[i][0] = p.x; last[i][1] = p.z;
      if (dx * dx + dz * dz < 9) seen.add(i);
      if (p.vis < 0.02) continue;
      const g = gapToCar(exact, p.x, p.z).gap;
      if (g < r.min) { r.min = g; r.who = `${p.id} ${p.role} ${p.showing} vis${p.vis.toFixed(2)} mode${p.mode}`; }
    }
  }
  r.ms /= r.frames; r.fled = D.people.stats.fled - f0; r.fades = D.people.stats.vanished - g0; r.near = seen.size;
  for (const k of ['min', 'maxSpeed', 'ms', 'worst']) r[k] = +r[k].toFixed(3);
  return r;
}
export const road = (s0, len, l) => (d) => { if (d > len) return null; const a = tr.sample(s0 + d), y = Math.atan2(a.tangent.x, a.tangent.z); return { x: a.pos.x - a.right.x * l, y: a.pos.y, z: a.pos.z - a.right.z * l, yaw: y }; };
export const line = (x0, z0, yaw, len, y = 2.92) => (d) => (d > len ? null : { x: x0 + Math.sin(yaw) * d, y, z: z0 + Math.cos(yaw) * d, yaw });
export function suite(kmh) {
  const v = kmh / 3.6, out = {};
  T.at(300, 0, 1.6, 20).run(8);
  out.lane = drive(road(20, 700, 2.6), v); 
  out.edge = drive(road(20, 700, 4.6), v);
  out.walk = drive(road(20, 700, 7.75), v);
  out.quay = drive(line(-480, 629.4, Math.PI / 2, 780), v);
  out.quay2 = drive(line(-480, 610, Math.PI / 2, 780), v);
  out.village = drive(road(800, 380, 5), v);
  return out;
}
// Straight at someone from any side, in turn.
export async function aim(kmh, n = 40, seed = 1) {
  const v = kmh / 3.6; let q = seed, min = 1e9, who = '', fades = 0, fled = 0;
  const bad = [];
  const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const p = P[Math.floor(rnd() * P.length)], a = rnd() * 6.283, run = Math.max(25, v * 2.8), d0 = run + 15;
    T.see([p.x + 20, p.y + 6, p.z + 5], [p.x, p.y, p.z]).run(1.5);
    const r = drive(line(p.x - Math.sin(a) * run, p.z - Math.cos(a) * run, a, d0, p.y), v, 1 / 60, false);
    if (r.min < min) { min = r.min; who = `#${i} ${r.who}`; }
    fades += r.fades; fled += r.fled;
    T.state = undefined;
    if (r.min < 0.4 || r.fades) bad.push(`#${i} ${r.min} f${r.fades} ${r.who}`);
    await new Promise((q) => setTimeout(q, 0));
  }
  return { kmh, n, min, who, fades, fled, bad };
}
T.later = (f) => { T.result = 'running'; f().then((r) => { T.result = r; }, (e) => { T.result = String(e.stack); }); return 'started'; };
Object.assign(T, { drive, road, line, suite, aim });
// How far planted feet slide: world speed of the sole while it is on the ground.
T.feet = (p, FOOT, seconds = 3) => {
  const d = D.kit.bones.data, r = p.rig.rest, dt = 1 / 60, prev = [null, null], out = [], all = [];
  let sum = 0, n = 0, worst = 0;
  for (let i = 0; i < seconds / dt; i++) {
    cam.position.set(p.x + 4, p.y + 1.5, p.z + 4); cam.updateMatrixWorld();
    life.update(dt, undefined);
    const w = p.look.wide * p.look.tall, h = p.look.tall, s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    [0, 4].forEach((side, k) => {
      const o = (p.row * 24 + FOOT + side) * 12, j = (FOOT + side) * 3;
      const at = (x, y, z) => { const X = d[o] * x + d[o + 1] * y + d[o + 2] * z + d[o + 3], Y = d[o + 4] * x + d[o + 5] * y + d[o + 6] * z + d[o + 7], Z = d[o + 8] * x + d[o + 9] * y + d[o + 10] * z + d[o + 11]; return [p.x + (X * c + Z * s) * w, Y * h, p.z + (Z * c - X * s) * w]; };
      const ball = at(r[j], 0.01, r[j + 2] + 0.11), q = prev[k];
      if (q && ball[1] < 0.03 && q[1] < 0.03) { const v = Math.hypot(ball[0] - q[0], ball[2] - q[2]) / dt; sum += v; n++; worst = Math.max(worst, v); all.push(v); }
      prev[k] = ball; out.push(+ball[1].toFixed(3));
    });
  }
  all.sort((a, b) => a - b); const at2 = (f) => +all[Math.floor(all.length * f)].toFixed(3);
  return { role: p.role, half: at2(0.5), most: at2(0.75), top: at2(0.9), v: +Math.hypot(p.vx, p.vz).toFixed(2), mean: +(sum / n).toFixed(3), worst: +worst.toFixed(2), share: +(n / (seconds / dt) / 2).toFixed(2), low: Math.min(...out), high: Math.max(...out) };
};
// Several pictures on one sheet: each step prepares a view and draws it.
T.sheet = (cols, steps, crop = 1) => {
  document.getElementById('sheet')?.remove();
  const view = document.getElementById('view'), rows = Math.ceil(steps.length / cols), c = document.createElement('canvas'), W = 1500, H = 850;
  c.id = 'sheet'; c.width = W; c.height = H; c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:9;background:#111';
  const x = c.getContext('2d'), w = W / cols, h = H / rows, notes = [];
  steps.forEach((f, i) => {
    const note = f(); notes.push(note);
    const sw = view.width * crop, sh = Math.min(view.height, (sw * h) / w), sw2 = (sh * w) / h;
    x.drawImage(view, (view.width - sw2) / 2, (view.height - sh) / 2, sw2, sh, (i % cols) * w + 1, Math.floor(i / cols) * h + 1, w - 2, h - 2);
    x.fillStyle = '#fff'; x.font = '14px sans-serif'; if (note && typeof note !== 'object') x.fillText(String(note), (i % cols) * w + 8, Math.floor(i / cols) * h + 18);
  });
  document.body.append(c);
  return notes.filter((n) => typeof n !== 'object');
};
T.clear = () => document.getElementById('sheet')?.remove();
// Frames of somebody walking, seen from the side at a fixed spot.
T.strideSheet = (p, step = 0.12, n = 8) => { const sx = Math.cos(p.yaw), sz = -Math.sin(p.yaw), v = Math.hypot(p.vx, p.vz), mx = p.x + p.vx * step * n * 0.5, mz = p.z + p.vz * step * n * 0.5; void v;
  return T.sheet(4, Array.from({ length: n }, () => () => { T.see([mx + sx * 3.2, p.y + 1.1, mz + sz * 3.2], [mx, p.y + 0.85, mz], 45).run(step).draw(1); return ''; })); };
// A car coming at somebody: the camera stays beside them.
T.dodgeSheet = (p, kmh, from = 0, lead = 1.6, n = 8, step = 0.3, wide = 9) => {
  const v = kmh / 3.6, a = from, x0 = p.x, z0 = p.z, y = p.y; let t = -lead;
  const st = T.fake(x0, y, z0, a, v); T.state = st;
  const eye = [x0 + Math.cos(a) * wide + Math.sin(a) * 2, y + 2.4, z0 - Math.sin(a) * wide + Math.cos(a) * 2];
  if (!T.box) { T.box = new THREE.Mesh(new THREE.BoxGeometry(1.99, 1.0, 4.72), new THREE.MeshStandardMaterial({ color: 0xaa2211 })); __game.ctx.scene.add(T.box); }
  const adv = (dt) => { t += dt; st.position.set(x0 + Math.sin(a) * v * t, y, z0 + Math.cos(a) * v * t); st.trackS = tr.locate(st.position.x, st.position.z, -1).s; T.box.position.set(st.position.x + Math.sin(a) * 0.1, y + 0.62, st.position.z + Math.cos(a) * 0.1); T.box.rotation.y = a; T.box.updateMatrixWorld(); };
  T.see(eye, [x0, y + 0.8, z0], 50); __game.loop.stop();
  cam.position.set(...eye); cam.updateMatrixWorld();
  const r = T.sheet(4, Array.from({ length: n }, () => () => { for (let q = 0; q < step; q += 1 / 60) { adv(1 / 60); cam.position.set(...eye); life.update(1 / 60, st); } T.draw(1); return `${t.toFixed(2)}s ${['stay', 'walk', 'wait', 'flee', 'shock', 'back', 'gone'][p.mode]} gap ${gapToCar({ x: T.box.position.x, z: T.box.position.z, yaw: a, hx: 0.995, hz: 2.36 }, p.x, p.z).gap.toFixed(2)}`; }));
  T.state = undefined; return r;
};
