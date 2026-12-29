// Helpers for judging the running game by hand; not part of the game.
import * as THREE from 'three';
const g = window.__game, { ctx, modules } = g, life = modules.life, D = life.debug, cam = ctx.camera, tr = ctx.track;
let view = null;
const lookAt = cam.lookAt.bind(cam);
cam.lookAt = (t) => { if (view) { cam.position.set(...view.eye); lookAt(...view.look); } else lookAt(t); };
export const T = window.T = {
  g, life, D, P: D.people.people, V: D.traffic.list, state: undefined, skipMain: false,
  // Moves the camera, then runs life for `t` seconds at `dt` and draws once.
  see(eye, look, fov = 60) { view = { eye, look }; cam.fov = fov; cam.updateProjectionMatrix(); return T; },
  at(s, l = 0, h = 1.4, ds = 10, dl = 0, dh = 0, fov = 60) { const a = tr.sample(s), b = tr.sample(s + ds); return T.see([a.pos.x - a.right.x * l, a.pos.y + h, a.pos.z - a.right.z * l], [b.pos.x - b.right.x * (l + dl), b.pos.y + h + dh, b.pos.z - b.right.z * (l + dl)], fov); },
  draw(n = 2) { g.loop.stop(); for (let i = 0; i < n; i++) { cam.updateMatrixWorld(); g.loop.draw(0.0001); } return T; },
  run(t, dt = 1 / 60) { g.loop.stop(); if (view) { cam.position.set(...view.eye); lookAt(...view.look); cam.updateMatrixWorld(); } for (let i = 0; i < t / dt; i++) life.update(dt, T.state); return T; },
  // In front of (or round) a person.
  face(p, d = 3, a = 0.35, h = 1.35, fov = 45, look = 0.95) { const y = p.yaw + a; return T.see([p.x + Math.sin(y) * d, p.y + h, p.z + Math.cos(y) * d], [p.x, p.y + look * p.look.tall, p.z], fov); },
  car(v, d = 7, a = 0.6, h = 1.7, fov = 45) { const y = v.yaw + a; return T.see([v.x + Math.sin(y) * d, v.y + h, v.z + Math.cos(y) * d], [v.x, v.y + 0.7, v.z], fov); },
  fake(x, y, z, yaw, v, spin = 0) { const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw); return { position: new THREE.Vector3(x, y, z), quaternion: q, velocity: new THREE.Vector3(Math.sin(yaw) * v, 0, Math.cos(yaw) * v), angularVelocity: new THREE.Vector3(0, spin, 0), speed: v, trackS: tr.locate(x, z, -1).s }; },
  modes() { const k = {}; for (const p of T.P) { const n = ['stay', 'walk', 'wait', 'flee', 'shock', 'back', 'gone'][p.mode]; k[n] = (k[n] || 0) + 1; } return k; },
  cars() { return T.V.map((v) => `${v.type} ${v.dir} ${['drive', 'loose', 'rejoin', 'stuck', 'off'][v.state]} s${v.s.toFixed(0)} l${v.l.toFixed(1)} v${v.v.toFixed(1)} near${v.near.toFixed(0)}`); },
  shown() { return T.P.filter((p) => p.shown).length; },
};
document.getElementById('boot')?.remove();
// People near a point, closest first, as short lines.
T.list = (n = 14) => T.P.filter((p) => p.shown).sort((a, b) => a.near - b.near).slice(0, n).map((p) => `${p.id} ${p.role} ${p.showing} ${p.look.headName} near${p.near.toFixed(0)} v${Math.hypot(p.vx, p.vz).toFixed(2)}`);
T.who = (clip, k = 0) => T.P.filter((p) => p.clip === clip || p.load === clip || p.role === clip).sort((a, b) => a.near - b.near)[k];
T.pic = (clip, k = 0, d = 3.2, a = 0.5, h = 1.35, fov = 45) => { const p = T.who(clip, k); T.face(p, d, a, h, fov, p.clip === 'sit' || p.clip === 'mend' ? 0.6 : 0.95).run(0.05).draw(); return `${p.id} ${p.role} ${p.showing}`; };
T.cat = (i = 0, d = 1.1, a = 0.7, h = 0.45) => { const c = D.creatures.cats.slice().sort((p, q) => p.near - q.near)[i], y = c.yaw + a; T.see([c.x + Math.sin(y) * d, c.y + h, c.z + Math.cos(y) * d], [c.x, c.y + 0.14, c.z], 40).run(0.05).draw(); return `${c.clip} ${c.state}`; };
T.bird = (kind, state, d = 1.2, a = 0.8, h = 0.3, k = 0) => { const b = D.creatures.birds.filter((q) => q.kind === kind && (!state || q.state === state)).sort((p, q) => p.near - q.near)[k]; if (!b) return 'none'; const y = b.yaw + a; T.see([b.x + Math.sin(y) * d, b.y + h, b.z + Math.cos(y) * d], [b.x, b.y + (state === 'perch' ? 0.14 : 0), b.z], 40).run(0.017).draw(); return `${b.state} ${b.flap.toFixed(2)}`; };
T.ride = (type, k = 0, d = 6.5, a = 0.6, h = 1.7, fov = 45) => { const v = T.V.filter((q) => q.type === type && q.state !== 4)[k]; if (!v) return 'none'; T.car(v, d, a, h, fov).run(0.02).draw(); return `${v.type} s${v.s.toFixed(0)} v${v.v.toFixed(1)} l${v.l.toFixed(2)}`; };
