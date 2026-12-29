// The cockpit for medium and high. All pieces that share a material are one mesh; the
// vertex shader moves wheel, hands, pedals and lever (pose.js). Only drawn from inside:
// the exterior has a plain stand-in for everyone looking in (exterior/cabin.js).
import * as THREE from 'three';
import { damp } from '../../core/math.js';
import { assemble } from './assemble.js';
import { Baker } from './bake.js';
import { bladeMatrix, CLUSTER, clusterMatrix, PASSENGER, screenPart } from './dash.js';
import { createDisplays } from './display.js';
import { join, toGeometry } from './geo.js';
import { createShiftLights } from './leds.js';
import { createMaterials, HARD, LED } from './materials.js';
import { EYE } from './layout.js';
import { createMirrorView } from './mirror.js';
import { boneOf, createPose, FLIP } from './pose.js';

const ARM = /hand|fore|upper/, PLAIN = new Set(['legend', 'strip']);

// Shift lights: small domes on the crown of the rim, as [part, number]
function lights(leds) {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), squash = new THREE.Vector3(1, 1, 0.55);
  return leds.map(({ p, angle }) => {
    const g = new THREE.CapsuleGeometry(0.00155, 0.0036, 1, 7);
    g.applyMatrix4(m.compose(new THREE.Vector3(...p), q.setFromEuler(e.set(0, 0, angle + Math.PI / 2)), squash).premultiply(FLIP));
    return g;
  });
}

// Of the fixed parts only what faces the driver is kept: the rest is never drawn anyway,
// and costs as much to turn away as to draw. The eye moves a little with the car.
const EYES = [[0, 0, 0], [0.10, 0.05, -0.08], [-0.10, 0.05, -0.08], [0, -0.08, 0.08]].map(([x, y, z]) => [EYE.x + x, EYE.y + y, EYE.z + z]);
function faceOnly(part) {
  const { pos, idx } = part, keep = [];
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3, x = pos[a], y = pos[a + 1], z = pos[a + 2];
    const ux = pos[b] - x, uy = pos[b + 1] - y, uz = pos[b + 2] - z, vx = pos[c] - x, vy = pos[c + 1] - y, vz = pos[c + 2] - z;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (EYES.some((e) => nx * (e[0] - x) + ny * (e[1] - y) + nz * (e[2] - z) > 0)) keep.push(idx[k], idx[k + 1], idx[k + 2]);
  }
  part.idx = new Uint32Array(keep);
}

export function createFullInterior(ctx) {
  const started = performance.now(), rich = ctx.quality.detail > 2;
  const object3d = new THREE.Group();
  object3d.name = 'interior';
  const pose = createPose(ctx), mats = createMaterials(ctx, pose.matrices), displays = createDisplays(ctx), view = createMirrorView(ctx);
  const jobs = [], make = assemble(mats.legends, (name, kit) => jobs.push({ name, kit }), { fine: true, hand: rich ? 0.0046 : 0.0058 });
  let step = make.next();
  while (!step.done) step = make.next();
  const { lamps, leds, dial, pivots } = step.value;
  pose.seat({ dial, pivots });

  const baker = new Baker();
  for (const { name, kit } of jobs) {
    if (ARM.test(name)) continue;
    for (const parts of kit.groups.values()) for (const p of parts) if (!p.thin) baker.occupy(p, pose.matrices[boneOf(name)]);
  }
  for (const { name, kit } of jobs) if (name === 'cabin') for (const parts of kit.groups.values()) parts.forEach(faceOnly);
  // Same material, same mesh: gather, then bake the light into each piece
  const heaps = new Map();
  for (const { name, kit } of jobs) for (const [material, parts] of kit.groups) {
    const home = HARD[material] ? 'hard' : material;
    if (!heaps.has(home)) heaps.set(home, []);
    for (const part of parts) heaps.get(home).push({ part, bone: boneOf(name), look: HARD[material] ?? 0, still: PLAIN.has(material) });
  }
  const domes = lights(leds).map((g, i) => ({ g, look: LED + i }));
  const add = (mesh, name) => { mesh.name = name; mesh.frustumCulled = false; object3d.add(mesh); return mesh; };
  for (const [name, list] of heaps) {
    const whole = join(list.map((e) => e.part)), bake = new Uint8Array(whole.count * 4), geometry = toGeometry(whole, { bake: new THREE.BufferAttribute(bake, 4, true) });
    let first = 0;
    for (const { part, bone, look, still } of list) {
      if (!still) baker.light(part, pose.matrices[bone], lamps, geometry.attributes.tint.array, bake, first);
      for (let k = first; k < first + part.count; k++) { bake[k * 4 + 2] = bone; bake[k * 4 + 3] = look; }
      first += part.count;
    }
    const mesh = add(new THREE.Mesh(name === 'hard' ? withDomes(geometry, domes) : geometry, mats.all[name]), `cabin-${name}`);
    mesh.receiveShadow = false;
    if (name === 'legend') mesh.renderOrder = 2;
  }
  const panel = (part, material, m) => add(new THREE.Mesh(toGeometry(part.apply(m)), material), 'display');
  panel(screenPart(CLUSTER.w, CLUSTER.h, 0.009, -0.0008, true, 28), displays.mainMat, clusterMatrix());
  panel(screenPart(PASSENGER.w, PASSENGER.h, 0.006, 0.0034, false, 2), displays.sideMat, bladeMatrix(PASSENGER.x, 0.5));
  object3d.add(view.mesh);

  const shift = createShiftLights((i, c) => mats.uniforms.uLeds.value[i].copy(c));
  let mode = 'chase', night = 0, nightOn = (ctx.daytime?.lamps ?? 0) > 0;
  const off = ctx.bus.on('action', (name) => { if (name === 'lights') nightOn = !nightOn; });
  object3d.visible = false;
  const buildMs = performance.now() - started;
  console.info(`[interior] built in ${buildMs.toFixed(0)} ms`);

  return {
    object3d,
    buildMs,
    displays,
    ready: true,
    setView(m) {
      mode = m;
      object3d.visible = m === 'cockpit';
    },
    update(dt, state) {
      if (mode !== 'cockpit') return;
      night = damp(night, nightOn ? 1 : 0, 3.5, dt);
      object3d.updateWorldMatrix(true, false);
      mats.update(object3d, night);
      displays.update(dt, state, night);
      pose.update(dt, state);
      shift.update(dt, state?.rpm ?? 0, !!state?.limiter);
      view.update(dt, object3d);
    },
    dispose() {
      off?.();
      pose.dispose();
      object3d.traverse((o) => { o.geometry?.dispose(); });
      mats.dispose();
      displays.dispose();
      view.dispose();
    },
  };
}

// The shift lights join the mesh of the hard parts, on the bone of the steering wheel.
function withDomes(g, domes) {
  const { position: p, normal: n, uv, tint, bake } = g.attributes, extra = domes.reduce((s, d) => s + d.g.attributes.position.count, 0), more = domes.reduce((s, d) => s + d.g.index.count, 0);
  const grow = (a, w) => { const out = new a.array.constructor((a.count + extra) * w); out.set(a.array); return out; };
  const P = grow(p, 3), N = grow(n, 3), U = grow(uv, 2), T = grow(tint, 4), B = grow(bake, 4), I = new Uint32Array(g.index.count + more), wheel = boneOf('wheel');
  I.set(g.index.array);
  let at = p.count, i = g.index.count;
  for (const { g: d, look } of domes) {
    const count = d.attributes.position.count;
    P.set(d.attributes.position.array, at * 3); N.set(d.attributes.normal.array, at * 3);
    for (let k = 0; k < count; k++) { T.fill(255, (at + k) * 4, (at + k) * 4 + 4); B.set([0, 0, wheel, look], (at + k) * 4); }
    for (let k = 0; k < d.index.count; k++) I[i++] = d.index.array[k] + at;
    at += count;
    d.dispose();
  }
  const out = new THREE.BufferGeometry(), set = (name, a, w, norm) => out.setAttribute(name, new THREE.BufferAttribute(a, w, norm));
  set('position', P, 3); set('normal', N, 3); set('uv', U, 2); set('tint', T, 4, true); set('bake', B, 4, true);
  out.setIndex(new THREE.BufferAttribute(I, 1));
  return out;
}
