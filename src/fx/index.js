import * as THREE from 'three';
import { createExhaust } from './exhaust.js';
import { createLeaves } from './leaves.js';
import { createSkids } from './skids.js';
import { createSmoke } from './smoke.js';
import { createSparks } from './sparks.js';
import { createStreaks } from './streaks.js';
import { CAR, wheelLocal } from '../core/carSpec.js';
import { clamp, rng, saturate, smoothstep } from '../core/math.js';

// What a wall gives off when the car hits it or slides along it.
const SPARKS = { barrier: 1, pole: 1, rail: 1, vehicle: 0.6, wall: 0.10 };
const DUST = { wall: 1, concrete: 1, stone: 1 };
const HARD = { asphalt: 1, concrete: 1, paint: 1, metal: 0 };

const _side = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _slide = new THREE.Vector3();
const _p = new THREE.Vector3();

// Everything the car throws up, leaves behind or sets alight. With `shared`, the effects of
// the car that the game is built around, this is a further car: its smoke goes into the same
// cloud, which has to be sorted as one, and whoever draws the frame moves that cloud on.
export function createFx(ctx, shared = null) {
  const { bus, scene } = ctx;
  const random = rng(1234);
  let WHEELS = [0, 1, 2, 3].map(wheelLocal);
  // How much smoke and dust to make. The weak tiers keep only a few puffs, so each of
  // them has to stand for more.
  const share = [0.045, 0.15][ctx.quality.detail] ?? ctx.quality.smoke, weak = ctx.quality.detail < 2, dense = weak ? 1.5 : 1;
  const object3d = new THREE.Group();
  object3d.name = 'fx';

  const smoke = shared?.smoke ?? createSmoke(ctx);
  const skids = createSkids(ctx, ctx.quality.detail === 0 ? 700 : Math.round(3072 * Math.max(ctx.quality.smoke, 0.35)));
  const sparks = createSparks(ctx);
  const exhaust = createExhaust(ctx);
  const leaves = createLeaves(ctx);
  // Faint lines in the air at speed. Without the post chain they read as scratches.
  const streaks = ctx.quality.post && !shared ? createStreaks(ctx) : null;
  object3d.add(skids.mesh, sparks.mesh, exhaust.group, leaves.mesh);
  if (!shared) object3d.add(smoke.mesh);
  if (streaks) object3d.add(streaks.mesh);

  // The post chain takes the smoke and the heat out of the main scene and draws
  // them itself, smaller and against the finished depth.
  const airScene = new THREE.Scene();
  airScene.matrixWorldAutoUpdate = false;
  const hazeScene = new THREE.Scene();
  if (shared) { shared.air.hazeScene.add(exhaust.haze); shared.air.guests.add(exhaust); } else hazeScene.add(exhaust.haze);
  const air = {
    scene: airScene, hazeScene, smoke, exhaust,
    get active() { return smoke.live > 0; },
    guests: new Set(),
    get hazeActive() {
      if (exhaust.hazeActive) return true;
      for (const other of air.guests) if (other.hazeActive) return true;
      return false;
    },
    takeOver() { airScene.add(smoke.mesh); },
  };

  const wheels = WHEELS.map(() => ({ last: new THREE.Vector3(), known: false, debt: 0, heat: 0, clods: 0 }));
  // Reused for every puff, so emitting allocates nothing.
  const tyrePuff = { size: 0.3, grow: 2.6, seconds: 2.8, opacity: 0.5, type: 0, weight: 0 };
  const dustPuff = { size: 0.35, grow: 2.2, seconds: 1.9, opacity: 0.35, type: 1, weight: 0.5 };
  const hits = [];
  for (let i = 0; i < 8; i++) hits.push({ point: new THREE.Vector3(), normal: new THREE.Vector3(), impulse: 0, kind: 'wall' });
  let pending = 0, trickle = 0, grind = 0;
  let last = null;
  let warm = 0;

  // Draws one of everything out of sight in the first frames, so that no shader is
  // compiled in the middle of the first burnout.
  function warmUp() {
    const { x, y, z } = ctx.camera.position;
    smoke.emit(x, y, z, 0, 0, 0, { size: 0.1, grow: 0, seconds: 0.1, opacity: 0, type: 0, weight: 0 });
    sparks.chunk(x, y - 3, z, 0, 0, 0, 1);
    exhaust.fire(0.02, 1);
    leaves.warm(x, y, z);
  }

  bus.on('impact', (hit) => {
    // Only the blow itself; what follows along the wall comes from state.scrape.
    if (hit?.first === false || pending >= hits.length || !hit?.point) return;
    const h = hits[pending++];
    h.point.copy(hit.point);
    if (hit.normal) h.normal.copy(hit.normal); else h.normal.set(0, 1, 0);
    h.impulse = hit.impulse ?? 0;
    h.kind = hit.kind ?? 'barrier';
  });
  bus.on('backfire', (e) => exhaust.fire(clamp(e?.strength ?? 1, 0.4, 1.3), 1 + Math.floor(random() * 3)));
  bus.on('shift', ({ from, to }) => {
    if (last && to > from && from > 0 && (last.throttle ?? 0) > 0.75 && (last.rpm ?? 0) > 0.72 * CAR.engine.redline) exhaust.fire(0.55 + 0.3 * random(), 1);
  });
  const cut = () => { for (const w of wheels) w.known = false; exhaust.clear(); };
  bus.on('reset', cut);
  bus.on('car', () => { WHEELS = [0, 1, 2, 3].map(wheelLocal); exhaust.fit(); cut(); });
  bus.on('rewind', cut);

  function shower(point, normal, count, along, speed, floor) {
    if (along > 0.5) _slide.multiplyScalar(1 / along); else _slide.set(0, 0.4, 0);
    for (let i = 0; i < count; i++) {
      const out = 0.12 + 0.35 * random();
      sparks.spark(
        point.x + (random() - 0.5) * 0.12, point.y + (random() - 0.5) * 0.22, point.z + (random() - 0.5) * 0.12,
        _slide.x + normal.x * out, _slide.y + normal.y * out, _slide.z + normal.z * out, speed, floor,
      );
    }
  }

  // The burst of a hit.
  function strike({ point, normal, impulse, kind }, state) {
    const v = state?.velocity;
    // Along the wall, the way the car is scraping.
    _slide.set(0, 0, 0);
    if (v) _slide.copy(v).addScaledVector(normal, -v.dot(normal));
    const along = _slide.length();
    const kick = impulse / CAR.mass;
    const count = Math.round(clamp(along * 0.55 + kick * 5, 0, 26) * ctx.quality.smoke * (SPARKS[kind] ?? 0));
    if (count > 0) shower(point, normal, count, along, clamp(along * 0.6 + kick * 1.5, 2.5, 22), state ? state.position.y : point.y - 0.5);
    if (kick > 1.2) {
      dustPuff.type = 2; dustPuff.opacity = 0.22 * dense; dustPuff.size = 0.25; dustPuff.grow = 1.4; dustPuff.seconds = 1.4; dustPuff.weight = 0.2;
      for (let i = 0; i < 3; i++) smoke.emit(point.x, point.y, point.z, normal.x + random() - 0.5, 0.4, normal.z + random() - 0.5, dustPuff);
    }
  }

  // Sliding along something: steel throws sparks for as long as it lasts, concrete dust.
  function scrape({ level, kind, speed, point }, state, dt) {
    if (!(level > 0.01) || speed < 1.5) { trickle = grind = 0; return; }
    const hard = level ** 0.6;
    trickle += dt * hard * clamp(speed * 8, 0, 260) * ctx.quality.smoke * (SPARKS[kind] ?? 0);
    const count = Math.min(Math.floor(trickle), 8);
    trickle -= Math.floor(trickle);
    // The wall is on the far side of the contact, seen from the middle of the car.
    if (count > 0 || DUST[kind]) _side.set(state.position.x - point.x, 0, state.position.z - point.z).normalize();
    if (count > 0) {
      _slide.copy(state.velocity);
      const along = _slide.length();
      shower(point, _side, count, along, clamp(Math.min(speed, along) * 0.65, 2.5, 26), state.position.y);
    }
    if (!DUST[kind]) return;
    grind += dt * hard * (8 + 1.6 * clamp(speed, 0, 40)) * share;
    while (grind >= 1) {
      grind -= 1;
      dustPuff.type = 2; dustPuff.opacity = 0.13 * hard * dense; dustPuff.size = 0.16; dustPuff.grow = 1.7; dustPuff.seconds = 1.7; dustPuff.weight = 0.25;
      smoke.emit(point.x, point.y, point.z, state.velocity.x * 0.6 + _side.x * 0.8 + random() - 0.5, 0.2 + 0.5 * random(), state.velocity.z * 0.6 + _side.z * 0.8 + random() - 0.5, dustPuff);
    }
  }

  function wheelEffects(i, wheel, state, dt) {
    const w = wheels[i];
    const spec = WHEELS[i];
    if (!wheel.contact) { skids.lay(i, wheel.point, wheel.normal, 0, 0); w.known = false; return; }
    const { point, normal, surface } = wheel;
    const slip = Math.abs(wheel.slipSpeed ?? 0);
    const load = clamp((wheel.load ?? 4300) / 4300, 0, 2);
    if (!w.known) { w.last.copy(point); w.known = true; }
    _p.subVectors(point, w.last);
    if (_p.lengthSq() > 100) { w.last.copy(point); _p.set(0, 0, 0); }

    _fwd.set(0, 0, 1).applyQuaternion(state.quaternion);
    // Rubber thrown by a spinning tyre leaves backwards, by a locked one forwards.
    const spinSlip = clamp((wheel.slipRatio ?? 0) * Math.max(Math.abs(state.speed), 3), -14, 14);

    if (HARD[surface] !== undefined) {
      const hard = HARD[surface];
      // Tyres have to get hot before they smoke properly.
      w.heat = saturate(w.heat + dt * (smoothstep(3, 14, slip) * load * 2.6 - w.heat * 0.8));
      const amount = smoothstep(2.8, 13, slip) * clamp(load, 0.25, 1.5) * hard * (0.35 + 0.65 * w.heat);
      skids.lay(i, point, normal, spec.width * 0.46, hard * saturate(smoothstep(1.6, 8, slip) * (0.35 + 0.45 * load)) * 0.8);
      if (amount > 0.02 && dt > 0) {
        // Per second and per metre, so a fast slide leaves a trail and not a row of balls.
        w.debt += (dt * (5 + 27 * amount) + _p.length() * 1.5 * amount) * share;
        const total = Math.floor(w.debt);
        for (let k = 0; k < total; k++) {
          const f = (k + random()) / total;
          tyrePuff.size = 0.16 + 0.16 * amount;
          tyrePuff.grow = 1.4 + 2.1 * amount;
          tyrePuff.seconds = weak ? 1.5 + 2.5 * amount : 2.2 + 3.8 * amount;
          tyrePuff.opacity = weak ? (0.10 + 0.40 * Math.min(amount, 1.1)) * dense : 0.07 + 0.25 * Math.min(amount, 1.1);
          smoke.emit(
            w.last.x + _p.x * f + (random() - 0.5) * spec.width, w.last.y + _p.y * f + 0.06, w.last.z + _p.z * f + (random() - 0.5) * spec.width,
            state.velocity.x * 0.30 - _fwd.x * spinSlip * 0.42 + (random() - 0.5) * 1.6,
            0.25 + 0.9 * random() * amount + 0.05 * Math.abs(spinSlip),
            state.velocity.z * 0.30 - _fwd.z * spinSlip * 0.42 + (random() - 0.5) * 1.6,
            tyrePuff,
          );
        }
        w.debt -= total;
      }
    } else {
      skids.lay(i, point, normal, 0, 0);
      w.heat *= Math.exp(-dt * 2);
      const speed = state.velocity.length();
      const amount = saturate(speed / 26) * 0.5 + smoothstep(1, 9, slip) * 0.7;
      const grass = surface === 'grass';
      if (amount > 0.06 && dt > 0) {
        w.debt += dt * 62 * amount * share * (grass ? 0.45 : 1);
        while (w.debt >= 1) {
          w.debt -= 1;
          const f = random();
          dustPuff.type = grass ? 1 : 2;
          dustPuff.size = 0.4; dustPuff.grow = 1.3 + 1.6 * amount; dustPuff.weight = 0.35;
          dustPuff.seconds = weak ? 1.2 + 1.3 * amount : 2.2 + 1.8 * amount; dustPuff.opacity = (grass ? 0.16 : 0.30) * Math.min(amount, 1);
          smoke.emit(w.last.x + _p.x * f, w.last.y + _p.y * f + 0.08, w.last.z + _p.z * f,
            state.velocity.x * 0.25 + random() - 0.5, 0.5 + random(), state.velocity.z * 0.25 + random() - 0.5, dustPuff);
        }
        w.clods += dt * 60 * amount * (0.3 + smoothstep(1, 9, slip)) * ctx.quality.smoke;
        while (w.clods >= 1) {
          w.clods -= 1;
          _side.set(random() - 0.5, 0, random() - 0.5);
          sparks.chunk(point.x + _side.x * 0.3, point.y + 0.03, point.z + _side.z * 0.3,
            state.velocity.x * 0.35 - _fwd.x * spinSlip * 0.6 + _side.x * 4, 1.2 + 3.6 * random() * amount,
            state.velocity.z * 0.35 - _fwd.z * spinSlip * 0.6 + _side.z * 4, grass ? 1 : 2);
        }
      }
    }
    w.last.copy(point);
  }

  return {
    object3d,
    air,
    smoke, skids, sparks, exhaust, leaves, streaks,

    update(dt, state) {
      last = state;
      if (warm < 3) { warmUp(); warm++; }
      if (dt > 0 && state?.wheels) for (let i = 0; i < 4; i++) wheelEffects(i, state.wheels[i], state, dt);
      for (let i = 0; i < pending; i++) strike(hits[i], state);
      pending = 0;
      if (dt > 0 && state?.scrape) scrape(state.scrape, state, dt);
      if (!shared) smoke.update(dt);
      skids.update(dt);
      sparks.update(dt, state);
      leaves.update(dt, state);
      exhaust.update(dt, state);
      streaks?.update(state, ctx.modules.sky?.indoor ?? 0, warm < 3);
    },

    // The same moment from another camera; for the second and further views of a frame.
    look() { smoke.look(); },

    clear() { if (!shared) smoke.clear(); skids.clear(); sparks.clear(); exhaust.clear(); leaves.clear(); },
    dispose() {
      if (shared) { shared.air.hazeScene.remove(exhaust.haze); shared.air.guests.delete(exhaust); } else smoke.dispose();
      skids.dispose(); sparks.dispose(); exhaust.dispose(); leaves.dispose(); streaks?.dispose();
    },
  };
}
