// The whole game with real physics: drives the player's car into traffic.
import * as THREE from 'three';
const G = window.__game, { ctx, modules, state, loop } = G, life = modules.life, D = life.debug, V = D.traffic.list, veh = modules.vehicle;
const F = window.F = {};
const nap = () => new Promise((r) => setTimeout(r, 0));
// One frame as the game does it: two steps of physics, then life.
F.frame = () => { veh.step(1 / 120); veh.step(1 / 120); veh.interpolate?.(1); life.update(1 / 60, state); };
F.crash = async (gap = 45, slow = 0, type = null, seconds = 9, off = 0) => {
  loop.stop();
  window.__pilot.to(300); for (let i = 0; i < 30; i++) life.update(1 / 60, state);
  const v = V.filter((o) => !o.two && o.dir > 0 && (!type || o.type === type))[0], s = state.trackS + gap;
  for (const o of V) if (o !== v && Math.abs(o.s - s) < 40) o.state = 4;
  D.traffic.spawnAt(v, s); v.v = slow;
  const h0 = D.traffic.stats.hits, v0 = state.speed; let first = null, dead = 0, low = 1e9, slid = 0; const x0 = v.x, z0 = v.z;
  // Somebody who does not lift: full throttle straight on.
  for (let i = 0; i < seconds * 60; i++) {
    if (v.state === 0) { v.v = slow; v.l = v.lr = modules.guide.lateralAt(v.s) + off; }
    F.frame();
    if (!Number.isFinite(state.position.x + v.x + v.yaw)) dead++;
    if (!first && D.traffic.stats.hits > h0) first = { t: +(i / 60).toFixed(2), before: Math.round(v0 * 3.6), after: Math.round(state.speed * 3.6), dv: +Math.hypot(v.vx, v.vz).toFixed(1), spin: +v.w.toFixed(2) };
    low = Math.min(low, v.y); slid = Math.hypot(v.x - x0, v.z - z0);
    if (i % 60 === 0) await nap();
  }
  return { type: v.type, hits: D.traffic.stats.hits - h0, first, slid: +slid.toFixed(1), state: ['drive', 'loose', 'rejoin', 'stuck', 'off'][v.state], hazard: v.hazard, player: Math.round(state.speed * 3.6), dead, faults: Object.keys(G.faults ?? {}).length };
};
F.look = (v, d = 9, a = 2.4, h = 2.6) => { const c = ctx.camera, y = v.yaw + a; c.position.set(v.x + Math.sin(y) * d, v.y + h, v.z + Math.cos(y) * d); c.lookAt(v.x, v.y + 0.6, v.z); c.updateMatrixWorld(); };
export { THREE };
F.keys = async () => {
  const out = {}, n = () => V.filter((v) => v.state !== 4 && v.vis > 0.05).length, act = () => ctx.dynamics.filter((b) => b.active).length;
  loop.stop(); window.__pilot.to(300); for (let i = 0; i < 60; i++) F.frame();
  out.before = [n(), act(), life.traffic];
  const press = () => { for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: 'KeyT', key: 't', bubbles: true })); };
  press(); for (let i = 0; i < 180; i++) life.update(1 / 60, state); out.off = [n(), act(), life.traffic];
  press(); for (let i = 0; i < 180; i++) life.update(1 / 60, state); out.on = [n(), act(), life.traffic];
  life.setTraffic(false); for (let i = 0; i < 180; i++) life.update(1 / 60, state); out.setOff = [n(), act(), life.traffic];
  life.setTraffic(true); for (let i = 0; i < 180; i++) life.update(1 / 60, state); out.setOn = [n(), act(), life.traffic];
  const snap = () => JSON.stringify([V.map((v) => [v.x, v.z, v.yaw, v.vis]), D.people.people.map((p) => [p.x, p.z, p.yaw, p.vis, p.mode]), D.creatures.birds.map((b) => [b.x, b.y, b.z])]);
  const a = snap(); for (let i = 0; i < 120; i++) life.update(0, state); out.pausedStill = a === snap(); out.nan = /null/.test(a);
  return out;
};
