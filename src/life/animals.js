// Cats on the quay, gulls on bollards and over the boats, crows on the wires and a
// black kite high up. All share the skinned batch of the people.
import * as THREE from 'three';
import { approach, clamp, lerp, rng, smoothstep, wrapAngle } from '../core/math.js';
import { Geo } from './mesh.js';
import { R } from './regions.js';
import { Field } from './sdf.js';
import { begin, createPose, mixPose, turn, writeBones } from './rig.js';
import { closest, gapToCar } from './threats.js';

const skeleton = (joints) => { const rest = new Float64Array(24 * 3); joints.forEach((j, i) => rest.set(j, i * 3)); return { rest, rig: { rest } }; };

// ---- Birds: +z ahead, wings along x. Bones: body, inner and outer wing each side, head.
const SPECIES = {
  gull: { body: 0.21, girth: 0.062, span: 0.62, chord: 0.16, tail: 0.1, bill: 0.045, fork: 0, back: '#8f979d', belly: '#f1f1ee', tip: '#1b1c1e', speed: 9.5, beat: 2.7 },
  crow: { body: 0.22, girth: 0.066, span: 0.48, chord: 0.2, tail: 0.15, bill: 0.06, fork: 0, back: '#15161a', belly: '#17181c', tip: '#0e0f12', speed: 9, beat: 3.4 },
  kite: { body: 0.27, girth: 0.08, span: 0.8, chord: 0.24, tail: 0.24, bill: 0.03, fork: 0.35, back: '#4b3525', belly: '#6b4c33', tip: '#1d1511', speed: 8.5, beat: 1.8 },
};
const WING = [0, 0.05, 0.42]; // body, shoulder, wrist as share of the span

function birdRig(s) {
  const x1 = 0.045, x2 = WING[2] * s.span, y = 0.02;
  return skeleton([[0, 0, 0], [x1, y, 0.03], [x2, y, 0.03], [-x1, y, 0.03], [-x2, y, 0.03], [0, 0.03, s.body * 0.8]]).rig;
}
const BIRD_PARENTS = [0, 0, 1, 0, 3, 0];

function buildBird(s, flying, level) {
  const geo = new Geo(), n = level ? [7, 9] : [14, 20], L = s.body, G = s.girth;
  const tilt = flying ? 0 : -0.42;
  // One skin from tail to crown, measured outwards from a line through the bird.
  const hy = 0.045, hz = L * 1.02;
  const f = new Field(0.045).ellipsoid([0, 0, 0.01], [G, G * 0.96, L * 0.74]).ellipsoid([0, 0.004, -L * 0.62], [G * 0.62, G * 0.5, L * 0.55])
    .cone([0, 0.012, L * 0.5], [0, hy - 0.004, L * 0.95], G * 0.66, G * 0.46).ellipsoid([0, hy, hz], [G * 0.55, G * 0.53, G * 0.72], { k: 0.02 }).seal();
  const z0 = -L * 1.12, z1 = hz + G * 0.69, spine = (z) => 0.004 + (hy - 0.004) * smoothstep(L * 0.35, L * 0.95, z);
  geo.skin((x, y, z, out) => { const k = smoothstep(L * 0.5, L * 0.85, z); out[0] = 5; out[1] = k; out[2] = 0; out[3] = 1 - k; });
  geo.chart(f, { nu: n[0], nv: n[1], closed: true, region: R.INNER, ao: 0, uv: (x, y, z) => [x, z],
    ray(u, v, r) { const a = u * Math.PI * 2, e = 0.5 - 0.5 * Math.cos(v * Math.PI), z = lerp(z0, z1, lerp(v, e, 0.7)); r.ox = 0; r.oy = spine(z); r.oz = z; r.dx = Math.cos(a); r.dy = Math.sin(a); r.dz = 0; r.far = 0.2; } });
  geo.split(0, (x, y, z) => (z < L * 0.6 ? y - 0.014 : -1), R.TOP, undefined, R.INNER);
  geo.tube([[0, 0.04, L * 1.02 + G * 0.6], [0, 0.036, L * 1.02 + G * 0.6 + s.bill * 0.7], [0, 0.026, L * 1.02 + G * 0.6 + s.bill]], [0.011, 0.008, 0.002], 5, s === SPECIES.crow ? R.BLACK : R.BILL);
  if (!level) for (const d of [-1, 1]) geo.box([d * G * 0.5, 0.055, L * 1.02 + G * 0.3], [0.003, 0.0045, 0.0045], R.EYE);
  // Tail fan.
  geo.skin((x, y, z, out) => { out[0] = 0; out[1] = 1; });
  geo.grid((u, v) => { const a = (u - 0.5) * (flying ? 0.95 : 0.35), r = s.tail * (1 - s.fork * (1 - Math.abs(u - 0.5) * 2)) * v; return [Math.sin(a) * (r + 0.02) + (u - 0.5) * G * 0.7, 0.006, -L * 1.05 - Math.cos(a) * r]; }, { nu: 4, nv: 1, region: s === SPECIES.gull ? R.INNER : R.TOP, out: [0, -1, 0] });
  if (flying) {
    const t = (z) => z;
    for (const d of [1, -1]) {
      const b = d > 0 ? 1 : 3;
      geo.skin((x, y, z, out) => { const a = Math.abs(x), k = smoothstep(s.span * 0.36, s.span * 0.48, a), j = 1 - smoothstep(0.02, 0.07, a); out[0] = b + 1; out[1] = k; out[2] = b; out[3] = (1 - k) * (1 - j); out[4] = 0; out[5] = j; });
      const edge = (u) => 0.03 + s.chord * (0.36 + 0.24 * Math.sin(Math.min(1, u * 2.3) * Math.PI * 0.5) - 0.95 * Math.max(0, u - 0.42) ** 1.25); // leading edge
      const back = (u) => edge(u) - s.chord * (1.0 - 0.1 * u - 0.72 * Math.max(0, u - 0.55) * 1.6);
      const nu = level ? 5 : 11, nv = level ? 1 : 3;
      for (const side of [1, -1]) {
        geo.grid((u, v) => { const x = 0.02 + u * (s.span - 0.02), z0 = edge(u), z1 = Math.min(z0 - 0.012, back(u)); return [d * x, 0.02 + side * 0.012 * (1 - v) * (1 - u * 0.8) * Math.sin(Math.PI * Math.min(1, v + 0.25)) + 0.03 * Math.sin(u * Math.PI) * 0.5, t(lerp(z0, z1, v))]; },
          { nu, nv, region: (i, j) => (i / nu > 0.78 || (s !== SPECIES.gull && j === nv - 1 && nv > 1) ? R.HAIR : side > 0 ? R.TOP : R.INNER), out: [0, -side * 9, 0], uv: (u, v) => [u * 0.4, v * 0.1] });
      }
    }
  } else {
    // Folded wings along the back, and legs.
    const m = level ? [6, 5] : [10, 9];
    for (const d of [1, -1]) {
      const w = new Field(0.02).ellipsoid([d * G * 0.72, 0.012, -L * 0.25], [G * 0.42, G * 0.72, L * 0.85]).cone([d * G * 0.6, 0.02, -L * 0.6], [d * G * 0.22, 0.012, -L * 1.5], G * 0.3, 0.008);
      const from = geo.faces;
      geo.chart(w.seal(), { nu: m[0], nv: m[1], closed: true, region: R.TOP, ao: 0, uv: (x, y, z) => [x, z],
        ray(u, v, r) { const a = u * Math.PI * 2, e = lerp(-1.5706, 1.5706, v); r.ox = d * G * 0.7; r.oy = 0.012; r.oz = -L * 0.3; r.dx = Math.cos(a) * Math.cos(e); r.dy = Math.sin(a) * Math.cos(e); r.dz = Math.sin(e); r.far = L * 2; } });
      geo.split(from, (x, y, z) => -L * 1.02 - z, R.HAIR, undefined, R.TOP);
    }
    geo.transform(new THREE.Matrix4().makeRotationX(tilt).setPosition(0, 0.12 + G * 0.35, 0));
    for (const d of [1, -1]) {
      geo.tube([[d * 0.022, 0.13, -0.01], [d * 0.024, 0.006, 0.0]], 0.0045, 4, R.PINK);
      geo.box([d * 0.024, 0.004, 0.018], [0.016, 0.003, 0.022], R.PINK);
    }
  }
  return geo;
}

// ---- Cats: +z ahead, standing. Bones: pelvis, chest, head, four legs in two parts, tail in three.
const C = { hip: [0, 0.2, -0.13], chest: [0, 0.2, 0.09], neck: [0, 0.235, 0.17] };
export const CAT = skeleton([C.hip, C.chest, C.neck, [0.035, 0.17, 0.12], [0.035, 0.09, 0.115], [-0.035, 0.17, 0.12], [-0.035, 0.09, 0.115], [0.037, 0.175, -0.14], [0.037, 0.095, -0.165], [-0.037, 0.175, -0.14], [-0.037, 0.095, -0.165], [0, 0.225, -0.2], [0, 0.225, -0.3], [0, 0.225, -0.39]]).rig;
export const CAT_PARENTS = [0, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9, 0, 11, 12];

function buildCat(level, asleep = false) {
  const geo = new Geo(), q = level ? 0.55 : 1, n = (a) => Math.max(4, Math.round(a * q));
  const chart = (f, c, axis, [nu, nv], region, far, rule) => {
    geo.skin(rule);
    geo.chart(f.seal(), { nu: n(nu), nv: n(nv), closed: true, region, ao: 0.02, uv: (x, y, z) => [x + y, z],
      ray(u, v, r) { const a = u * Math.PI * 2, e = lerp(-1.5706, 1.5706, v), k = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)]; [r.ox, r.oy, r.oz] = c; r.dx = axis === 'x' ? k[2] : k[0]; r.dy = axis === 'y' ? k[2] : k[1]; r.dz = axis === 'z' ? k[2] : axis === 'x' ? k[0] : k[1]; r.far = far; } });
  };
  const body = new Field(0.05).cone([0, 0.205, -0.13], [0, 0.198, 0.1], 0.056, 0.054, { sx: 0.9 }).ellipsoid([0, 0.185, -0.02], [0.05, 0.058, 0.11]).ellipsoid([0, 0.2, -0.14], [0.052, 0.062, 0.06]).cone([0, 0.21, 0.1], [0, 0.25, 0.19], 0.045, 0.034);
  chart(body, [0, 0.2, -0.02], 'z', [18, 20], R.TOP, 0.4, (x, y, z, out) => { const c = smoothstep(-0.09, 0.06, z), h = smoothstep(0.14, 0.2, z + (y - 0.2) * 0.6); out[0] = 0; out[1] = (1 - c); out[2] = 1; out[3] = c * (1 - h); out[4] = 2; out[5] = c * h; });
  geo.split(0, (x, y) => 0.168 - y, R.INNER, undefined, R.TOP);
  const mark = geo.faces;
  const head = new Field(0.018).ellipsoid([0, 0.272, 0.215], [0.043, 0.039, 0.042]).ellipsoid([0, 0.26, 0.248], [0.021, 0.016, 0.019]);
  chart(head, [0, 0.272, 0.215], 'z', [18, 15], R.TOP, 0.09, (x, y, z, out) => { out[0] = 2; out[1] = 1; });
  geo.split(mark, (x, y, z) => Math.min(0.272 - y, z - 0.225), R.INNER, undefined, R.TOP);
  // Ears: a hollow leaf each, dark at the back and light inside.
  for (const d of [1, -1]) {
    const tip = [d * 0.034, 0.339, 0.2], base = (a) => [d * (0.0245 + 0.0165 * Math.cos(a)), 0.298 - 0.007 * Math.cos(a), 0.207 + 0.013 * Math.sin(a)];
    geo.grid((u, v) => { const b = base(lerp(-0.35, Math.PI + 0.35, 1 - u) + Math.PI); return b.map((c, i) => lerp(c, tip[i], v ** 0.85)); }, { nu: n(8), nv: n(4), region: R.TOP, out: [0, 0.3, 1] });
    geo.grid((u, v) => { const b = base(lerp(-0.35, Math.PI + 0.35, u) + Math.PI); b[2] += 0.004; return b.map((c, i) => lerp(c, tip[i], v ** 0.85)); }, { nu: n(8), nv: n(4), region: R.PINK, out: [0, 0.3, -1] });
  }
  if (!level) {
    for (const d of [1, -1]) {
      if (asleep) { geo.box([d * 0.0175, 0.2745, 0.2512], [0.0064, 0.0009, 0.003], R.EYE); continue; }
      geo.box([d * 0.0175, 0.277, 0.2505], [0.0062, 0.0055, 0.003], R.BILL, { bevel: 0.002 }); geo.box([d * 0.0178, 0.277, 0.2535], [0.0018, 0.0048, 0.001], R.EYE);
    }
    geo.box([0, 0.2655, 0.2665], [0.0035, 0.0025, 0.002], R.PINK);
  }
  for (const [d, z, b, hind] of [[1, 0.115, 3, 0], [-1, 0.115, 5, 0], [1, -0.15, 7, 1], [-1, -0.15, 9, 1]]) {
    const x = d * 0.036, leg = new Field(0.02);
    if (hind) leg.cone([x, 0.18, z], [x, 0.1, z + 0.005], 0.038, 0.022, { sx: 0.75 }).cone([x, 0.1, z - 0.015], [x, 0.03, z - 0.02], 0.018, 0.0125).ellipsoid([x, 0.013, z + 0.004], [0.0155, 0.0125, 0.026]);
    else leg.cone([x, 0.17, z], [x, 0.09, z], 0.026, 0.0175).cone([x, 0.09, z], [x, 0.02, z + 0.002], 0.016, 0.0125).ellipsoid([x, 0.013, z + 0.01], [0.0155, 0.0125, 0.021]);
    geo.skin((px, y, pz, out) => { const k = smoothstep(0.115, 0.075, y); out[0] = b + 1; out[1] = k; out[2] = b; out[3] = 1 - k; });
    const f = leg.seal();
    geo.chart(f, { nu: n(8), nv: n(9), closed: true, region: (i, j) => (j < n(9) * 0.2 ? R.INNER : R.TOP), ao: 0.015, uv: (px, y, pz) => [px + pz, y], ray(u, v, r) { const a = u * Math.PI * 2, y = lerp(0.001, 0.19, v); r.ox = x; r.oy = y; r.oz = lerp(hind ? z - 0.018 : z + 0.002, z, v); r.dx = Math.cos(a); r.dy = 0; r.dz = Math.sin(a); r.far = 0.06; } });
  }
  geo.skin((x, y, z, out) => { const a = smoothstep(-0.27, -0.33, z), b = smoothstep(-0.36, -0.42, z), r = smoothstep(-0.17, -0.21, z); out[0] = 13; out[1] = b; out[2] = 12; out[3] = a * (1 - b); out[4] = 11; out[5] = (1 - a) * r; out[6] = 0; out[7] = (1 - a) * (1 - r); });
  geo.tube([-0.17, -0.22, -0.27, -0.32, -0.37, -0.42, -0.47].slice(0).map((z) => [0, 0.225, z]), [0.018, 0.016, 0.015, 0.0145, 0.014, 0.0135, 0.007], n(8), R.TOP);
  return geo;
}

export const CAT_POSES = {
  loaf(p, t, q) {
    p[0] = 0; p[1] = 0.072 + 0.0025 * Math.sin(t * 1.7); p[2] = -0.1;
    turn(0, 0.06, q.bend * 0.25); turn(1, 0.02, q.bend * 0.5);
    turn(2, 0.42 * q.sleep, q.bend * 0.9, q.sleep * 0.15);
    for (const b of [3, 5]) { turn(b, -1.35); turn(b + 1, 1.55); }
    for (const b of [7, 9]) { turn(b, 1.2); turn(b + 1, -1.5); }
    turn(11, -0.75, 1.0 * q.side); turn(12, -0.1, 2.1 * q.side); turn(13, 0, 2.9 * q.side);
  },
  sit(p, t, q) {
    p[0] = 0; p[1] = 0.05; p[2] = -0.1;
    turn(0, -0.76); turn(1, -0.7, 0, 0); turn(2, 0.0 + 0.05 * Math.sin(t * 0.7), 0.7 * Math.sin(t * 0.31 + q.seed));
    for (const b of [3, 5]) { turn(b, 0.1); turn(b + 1, -0.03); }
    for (const b of [7, 9]) { turn(b, 1.25); turn(b + 1, -1.5); }
    turn(11, 0.1, 0.8 * q.side); turn(12, 0, 1.7 * q.side); turn(13, 0, 2.5 * q.side + 0.4 * Math.sin(t * 1.3));
  },
  // Licking a paw and drawing it over the ear.
  wash(p, t, q) {
    CAT_POSES.sit(p, t, q);
    const s = Math.sin(t * 5.2), up = 0.5 + 0.5 * Math.sin(t * 0.9);
    turn(2, 0.5 - 0.35 * up + 0.1 * s, 0.28, 0.22);
    turn(3, -1.35 - 0.35 * up); turn(4, -2.1 - 0.5 * up + 0.22 * s);
  },
  go(p, t, q) {
    const w = q.phase * Math.PI * 2, a = 0.46 * q.gait;
    p[0] = 0; p[1] = 0.196 + 0.006 * Math.cos(2 * w); p[2] = -0.13;
    turn(0, 0.02, 0.07 * Math.sin(w), 0); turn(1, 0.02, -0.07 * Math.sin(w)); turn(2, 0.12, 0);
    const leg = (b, f, hind) => { const s = Math.sin(w + f), lift = Math.max(0, Math.cos(w + f)); turn(b, -a * s - (hind ? 0.1 : 0.05)); turn(b + 1, -a * s + (hind ? 0.95 : 0.95) * lift * q.gait); };
    leg(3, 0); leg(9, 0.35, true); leg(5, Math.PI); leg(7, Math.PI + 0.35, true);
    turn(11, -0.75, 0.12 * Math.sin(w)); turn(12, -0.95, 0.2 * Math.sin(w - 0.6)); turn(13, -0.6, 0.3 * Math.sin(w - 1.2));
  },
};
const COATS = [['#c9772f', '#efe2cf', 1], ['#23211f', '#26231f', 0], ['#8b8378', '#e4ded2', 1], ['#e9e4d9', '#f0ece4', 0], ['#6f5a45', '#d9cbb6', 1], ['#3a3836', '#e9e6df', 0], ['#d9a15c', '#f1e6d6', 0], ['#a39a8e', '#ddd6ca', 1]];

export function animalGeometry() {
  const birds = {};
  for (const [name, s] of Object.entries(SPECIES)) birds[name] = { rig: birdRig(s), fly: [0, 1].map((l) => buildBird(s, true, l).build()), sit: name === 'kite' ? null : [0, 1].map((l) => buildBird(s, false, l).build()) };
  return { birds, cat: [buildCat(0).build(), buildCat(1).build(), buildCat(0, true).build()] };
}

export function createAnimals(ctx, { kit, ways, density = 1 }) {
  const { skinned: batch, info, bones, animals: shapes } = kit, { world } = ctx, random = rng(5150), ground = { height: 0, normal: new THREE.Vector3(), surface: '' };
  const pose = createPose(), birds = [], cats = [], m = new THREE.Matrix4(), e = new THREE.Euler(), col = (h) => new THREE.Color(h);
  const spots = ctx.placement?.spots ?? [];

  const perches = spots.filter((s) => s.kind === 'perch').map((s) => ({ x: s.x, y: s.y, z: s.z, yaw: s.yaw || random() * 6.28, high: s.y - world.terrainHeight(s.x, s.z) > 5.2 && s.z < 600, taken: null }));
  // Crows take the very top of the pole, above its cross arm.
  for (const p of perches) if (p.high) p.y += 0.3;
  if (perches.length < 12) {
    // On the quay's edge and the parapet until there is something better to sit on.
    const { edgeZ, deckY, x0, x1 } = world.quay;
    for (let i = 0; i < 16; i++) perches.push({ x: lerp(x0 + 20, x1 - 20, (i + random() * 0.6) / 16), y: deckY + 0.02, z: edgeZ - 0.5, yaw: random() * 6.28, high: false, taken: null });
  }
  const sea = perches.filter((p) => !p.high), wires = perches.filter((p) => p.high);

  function bird(kind, o) {
    const s = SPECIES[kind], slot = batch.slot(), row = kit.row();
    info.set(slot, 0, 1, row, 0, 0.5);
    info.palette(slot, [null, [col(s.tip), 0.7], [col(s.back), 0.75], null, null, null, [col(s.belly), 0.8], null]);
    const b = { kind, s, slot, row, x: 0, y: 0, z: 0, yaw: random() * 6.28, pitch: 0, roll: 0, state: 'circle', perch: null, clock: random() * 20, beat: random() * 6, flap: 1, turn: 0, climb: 0, until: 0, seed: random() * 10, cx: 0, cz: 0, cy: 0, r: 20, spin: random.chance(0.5) ? 1 : -1, near: 1e9, size: random.range(0.94, 1.08), ...o };
    if (b.perch) { b.perch.taken = b; b.state = 'perch'; b.x = b.perch.x; b.y = b.perch.y; b.z = b.perch.z; b.yaw = b.perch.yaw; } else { const a = random() * 6.28; b.x = b.cx + Math.cos(a) * b.r; b.z = b.cz + Math.sin(a) * b.r; b.y = b.cy; b.yaw = Math.atan2(-Math.sin(a), Math.cos(a)) + (b.spin < 0 ? Math.PI : 0); }
    birds.push(b);
  }
  const pick = (list, k) => { for (let i = 0; i < 12; i++) { const p = list[random.int(0, list.length - 1)]; if (p && !p.taken && Math.hypot(p.x - k.x, p.z - k.z) > 25) return p; } return null; };
  const quayMid = [(world.quay.x0 + world.quay.x1) / 2, world.quay.edgeZ + 26];
  for (let i = 0; i < Math.round(13 * density); i++) { const p = pick(sea, { x: 1e6, z: 1e6 }); if (p) bird('gull', { perch: p }); }
  for (let i = 0; i < Math.round(9 * density); i++) bird('gull', { cx: quayMid[0] + random.range(-330, 330), cz: quayMid[1] + random.range(-14, 40), cy: random.range(9, 21), r: random.range(14, 34) });
  for (let i = 0; i < Math.round(6 * density) && wires.length; i++) { const p = pick(wires, { x: 1e6, z: 1e6 }); if (p) bird('crow', { perch: p }); }
  if (!wires.length) for (let i = 0; i < 2; i++) bird('crow', { cx: random.range(-200, 200), cz: 560, cy: 24, r: 40 });
  bird('kite', { cx: -60, cz: 520, cy: 62, r: 62 });
  bird('kite', { cx: 420, cz: 470, cy: 78, r: 75 });

  function fly(b, dt, tx, ty, tz) {
    const s = b.s, want = Math.atan2(tx - b.x, tz - b.z), diff = wrapAngle(want - b.yaw), rate = b.kind === 'kite' ? 0.35 : 1.5;
    b.turn = lerp(b.turn, clamp(diff * 1.6, -rate, rate), Math.min(1, dt * 3));
    b.yaw = wrapAngle(b.yaw + b.turn * dt);
    b.climb = lerp(b.climb, clamp((ty - b.y) * 0.6, -3, 4), Math.min(1, dt * 2));
    const v = s.speed * (b.boost ?? 1);
    b.x += Math.sin(b.yaw) * v * dt; b.z += Math.cos(b.yaw) * v * dt; b.y += b.climb * dt;
    b.roll = lerp(b.roll, clamp(-b.turn * 0.55, -0.75, 0.75), Math.min(1, dt * 4));
    b.pitch = lerp(b.pitch, clamp(-b.climb * 0.09, -0.45, 0.35), Math.min(1, dt * 4));
    // Beats when climbing, glides otherwise with a few strokes now and then.
    const strokes = b.kind === 'kite' ? Math.max(0, Math.sin(b.clock * 0.23 + b.seed) - 0.93) * 10 : smoothstep(0.1, 0.5, Math.sin(b.clock * 0.55 + b.seed));
    b.flap = lerp(b.flap, clamp(Math.max(strokes, b.climb * 0.6, (b.boost ?? 1) - 0.6), 0, 1), Math.min(1, dt * 3));
  }

  function birdStep(b, dt, cars, eye) {
    b.clock += dt;
    b.beat += dt * b.s.beat * Math.PI * 2 * (0.8 + 0.3 * b.flap);
    if (b.state === 'perch') {
      let scare = false;
      for (const c of cars) { const d = Math.hypot(c.x - b.x, c.z - b.z); if (c.speed > 3 && d < 9 + c.speed * 0.55 && d < 34) scare = true; }
      if (Math.hypot(eye.x - b.x, eye.y - b.y, eye.z - b.z) < 3.2) scare = true;
      if (scare || b.clock > b.until + 60) {
        b.wait = (b.wait ?? random.range(0, 0.45)) - dt;
        if (b.wait < 0) { b.state = 'rise'; b.perch.taken = null; b.perch = null; b.clock = 0; b.wait = undefined; b.boost = 1.0; b.climb = 2.4; let ax = 0, az = 1; if (cars[0]) { ax = b.x - cars[0].x; az = b.z - cars[0].z; } b.yaw = Math.atan2(ax, az) + random.range(-0.6, 0.6); b.cx = b.x + random.range(-30, 30); b.cz = Math.max(b.z, 640) + random.range(0, 30); if (b.kind === 'crow') b.cz = b.z + random.range(-30, 30); b.cy = b.y + random.range(8, 16); b.r = random.range(14, 26); b.until = random.range(14, 45); }
      }
    } else if (b.state === 'land') {
      const p = b.perch, k = clamp(b.clock / b.glide, 0, 1), s = 1 - (1 - k) ** 2;
      b.x = lerp(b.fx, p.x, s); b.z = lerp(b.fz, p.z, s); b.y = lerp(b.fy, p.y, k * k * (3 - 2 * k)) + 0.5 * Math.sin(Math.PI * k);
      b.yaw = wrapAngle(Math.atan2(p.x - b.fx, p.z - b.fz)); b.roll *= 1 - Math.min(1, dt * 4); b.pitch = -0.5 * smoothstep(0.4, 0.95, k); b.flap = 1;
      if (k >= 1) { b.state = 'perch'; b.clock = 0; b.until = random.range(20, 160); b.pitch = b.roll = 0; b.x = p.x; b.y = p.y; b.z = p.z; p.yaw = b.yaw; }
    } else {
      // Round and round, drifting; the target runs ahead on the circle.
      const a = Math.atan2(b.z - b.cz, b.x - b.cx) + b.spin * 0.6, r = b.r * (1 + 0.15 * Math.sin(b.clock * 0.2 + b.seed));
      fly(b, dt, b.cx + Math.cos(a) * r, b.cy + 1.5 * Math.sin(b.clock * 0.31 + b.seed), b.cz + Math.sin(a) * r);
      if (b.state === 'rise') {
        b.boost = Math.max(1, 1.25 - b.clock * 0.05);
        if (b.clock > b.until) {
          const list = b.kind === 'crow' && wires.length ? wires : sea, p = list[random.int(0, list.length - 1)];
          let quiet = p && !p.taken;
          for (const c of cars) if (quiet && Math.hypot(c.x - p.x, c.z - p.z) < 45) quiet = false;
          if (quiet) { const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < 60) { b.perch = p; p.taken = b; b.state = 'land'; b.clock = 0; b.fx = b.x; b.fy = b.y; b.fz = b.z; b.glide = Math.max(1.2, d / 8); } else { b.cx = lerp(b.cx, p.x, 0.3); b.cz = lerp(b.cz, p.z, 0.3); b.until += 2; } } else b.until += 1;
        }
      }
    }
  }

  function birdShow(b, zoom) {
    const sitting = b.state === 'perch', d = b.near / zoom, reach = b.kind === 'kite' ? 700 : 260;
    if (d > reach) { batch.mesh[b.slot] = -1; return; }
    const set = shapes.birds[b.kind];
    batch.mesh[b.slot] = batch.meshOf((sitting ? set.sit : set.fly)[d < 22 ? 0 : 1]);
    begin(pose, set.rig);
    pose[0] = pose[1] = pose[2] = 0;
    turn(0, 0);
    if (!sitting) {
      const f = b.flap, c = Math.cos(b.beat), g = 0.13 + 0.03 * Math.sin(b.clock * 1.9), a = lerp(g, 0.12 + 0.62 * c, f), o = lerp(-0.02 + g * 0.2, 0.02 + 0.85 * Math.cos(b.beat - 0.75), f), tw = f * 0.25 * Math.sin(b.beat);
      turn(1, tw, 0, a); turn(2, tw * 1.4, -0.1, o); turn(3, tw, 0, -a); turn(4, tw * 1.4, 0.1, -o);
      turn(5, 0, 0.25 * Math.sin(b.clock * 0.7 + b.seed));
    } else {
      for (let i = 1; i < 5; i++) turn(i, 0);
      // Heads turn in quick steps.
      const k = b.clock * 0.9 + b.seed, n = Math.floor(k), q = (i) => 1.1 * Math.sin(i * 12.9898 + b.seed * 7), s = smoothstep(0, 0.12, k - n);
      turn(5, 0.1 * q(n + 3), lerp(q(n), q(n + 1), s));
    }
    if (sitting) { // the head bone sits where the tilted body puts it
      const r = set.rig.rest, x = r[15], y = r[16], z = r[17], a = -0.42; void x; r[16] = 0.12 + b.s.girth * 0.35 + y * Math.cos(a) - z * Math.sin(a); r[17] = y * Math.sin(a) + z * Math.cos(a);
      writeBones(pose, set.rig, bones.data, b.row, 6, BIRD_PARENTS); r[16] = y; r[17] = z;
    } else writeBones(pose, set.rig, bones.data, b.row, 6, BIRD_PARENTS);
    kit.bonesMoved();
    m.makeRotationFromEuler(e.set(b.pitch, b.yaw, -b.roll * -1, 'YXZ')).scale(kit.scale.setScalar(b.size)).setPosition(b.x, b.y, b.z);
    batch.matrices.set(m.elements, b.slot * 16);
    const o = b.slot * 4; batch.ball[o] = b.x; batch.ball[o + 1] = b.y; batch.ball[o + 2] = b.z; batch.ball[o + 3] = 0.9;
    batch.moved = true;
  }

  // ---- Cats.
  function cat(x, y, z, yaw, i) {
    const slot = batch.slot(), row = kit.row(), [back, belly, stripes] = COATS[i % COATS.length];
    info.set(slot, 0, 1, row, 0, 0.5);
    info.set(slot, 2, stripes ? 5 : 0, 27, 0);
    info.palette(slot, [null, [col(belly), 0.9], [col(back), 0.9], null, null, null, [col(belly), 0.9], null]);
    cats.push({ slot, row, x, y, z, yaw, hx: x, hy: y, hz: z, hyaw: yaw, clip: ['loaf', 'wash', 'sit', 'loaf'][i % 4], was: '', q: { bend: random.chance(0.5) ? 0.6 : -0.6, sleep: i % 4 === 0 || random.chance(0.5) ? 1 : 0.1, side: random.chance(0.5) ? 1 : -1, seed: random() * 9, phase: 0, gait: 1 }, v: 0, clock: random() * 9, until: random.range(15, 60), state: 'rest', tx: x, tz: z, vis: 1, pose: createPose(), from: createPose(), mix: 1, near: 1e9, size: random.range(0.92, 1.12) });
  }
  const homes = spots.filter((s) => s.kind === 'cat').map((s) => [s.x, s.y, s.z, s.yaw || 0]), wanted = Math.round(10 * density);
  while (homes.length > wanted) homes.splice(random.int(0, homes.length - 1), 1);
  for (let k = 0; homes.length < Math.min(6, wanted) && k < 60 && ways.open.length; k++) {
    const n = random.pick(ways.open), l = n.links[0], s = random.chance(0.5) ? 1 : -1, x = n.x + ((l.to.z - n.z) / l.length) * s * (n.room + 0.3), z = n.z - ((l.to.x - n.x) / l.length) * s * (n.room + 0.3);
    if (!n.gate && !world.isRoad(x, z, 0.7) && !ways.solid(x, n.y, z, 0.25)) homes.push([x, ways.heightAt(x, z, n.y + 0.3), z, random() * 6]);
  }
  homes.forEach(([x, y, z, yaw], i) => cat(x, y, z, yaw, i));
  const swap = createPose();

  function catStep(c, dt, cars) {
    c.clock += dt;
    let fear = null;
    for (const k of cars) {
      if (k.speed < 1.2 || Math.abs(k.x - c.x) > 45 || Math.abs(k.z - c.z) > 45) continue;
      const h = closest(k, c.x, c.z);
      if (h.gap < 1.6 && h.t < 1.9 || Math.hypot(k.x - c.x, k.z - c.z) < 5.5) fear = k;
    }
    if (fear && (c.state === 'rest' || c.state === 'home')) {
      const h = closest(fear, c.x, c.z);
      let best = -1, bx = 0, bz = 0;
      for (let i = 0; i < 7; i++) {
        const a = (i >> 1) * 0.6 * (i & 1 ? 1 : -1), co = Math.cos(a), si = Math.sin(a), dx = h.nx * co + h.nz * si, dz = h.nz * co - h.nx * si;
        let free = 0;
        for (let d = 1; d <= 6; d++) { const x = c.x + dx * d, z = c.z + dz * d, g = world.ground(x, z, c.y + 0.3, ground); if (g.surface === 'water' || Math.abs(g.height - c.y) > 0.5 || ways.solid(x, g.height, z, 0.12) || world.isRoad(x, z, 0.1)) break; free = d; }
        if (free - Math.abs(a) > best) { best = free - Math.abs(a); bx = dx * free; bz = dz * free; }
      }
      c.tx = c.x + bx; c.tz = c.z + bz; c.state = 'run'; c.clock = 0;
    }
    const go = (speed) => {
      const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz);
      c.v = approach(c.v, d < 0.12 ? 0 : Math.min(speed, d * 3 + 0.2), dt * 9);
      if (d > 0.05) c.yaw = wrapAngle(c.yaw + clamp(wrapAngle(Math.atan2(dx, dz) - c.yaw), -9 * dt, 9 * dt));
      const k = Math.min(1, (c.v * dt) / Math.max(d, 1e-3));
      c.x += dx * k; c.z += dz * k;
      c.q.phase += (c.v * dt) / (0.34 + 0.17 * c.v); c.q.gait = clamp(0.5 + c.v * 0.22, 0.4, 1.35);
      const g = world.ground(c.x, c.z, c.y + 0.3, ground);
      if (Math.abs(g.height - c.y) < 0.6 && g.surface !== 'water') c.y = lerp(c.y, g.height, Math.min(1, dt * 12));
      return d < 0.14;
    };
    if (c.state === 'run') { c.clip = 'go'; if (go(4.6)) { c.state = 'watch'; c.clock = 0; c.until = random.range(6, 14); c.v = 0; } } else if (c.state === 'watch') { c.clip = 'sit'; if (c.clock > c.until) { c.state = 'home'; c.tx = c.hx; c.tz = c.hz; } } else if (c.state === 'home') { c.clip = 'go'; if (go(0.75)) { c.state = 'rest'; c.clock = 0; c.v = 0; c.until = random.range(20, 70); c.clip = 'sit'; } } else {
      c.yaw = wrapAngle(c.yaw + clamp(wrapAngle(c.hyaw - c.yaw), -2 * dt, 2 * dt));
      if (c.clock > c.until) { c.clock = 0; c.until = random.range(20, 70); c.clip = random.pick(['loaf', 'loaf', 'sit', 'wash']); c.q.sleep = random.chance(0.6) ? 1 : 0.1; }
    }
    let show = 1;
    for (const k of cars) {
      if (Math.abs(k.x - c.x) > 40 || Math.abs(k.z - c.z) > 40) continue;
      const g = gapToCar(k, c.x, c.z);
      if (g.gap < 0.3 + k.speed * dt * 1.3) { c.vis = 0; show = 0; c.x = c.hx; c.z = c.hz; c.y = c.hy; c.state = 'rest'; } else if (g.gap < 0.4 + k.speed * 0.2 && closest(k, c.x, c.z).gap < 0.25) show = 0;
    }
    if (show && c.vis < 1) for (const k of cars) if (Math.hypot(k.x - c.x, k.z - c.z) < 8) show = 0;
    c.vis = clamp(c.vis + (show ? 1.2 : -8) * dt, 0, 1);
  }

  function catShow(c, dt, zoom) {
    const d = c.near / zoom;
    if (d > 110 || c.vis < 0.02) { batch.mesh[c.slot] = -1; return; }
    batch.mesh[c.slot] = batch.meshOf(shapes.cat[d >= 14 ? 1 : c.clip === 'loaf' ? 2 : 0]);
    info.put(c.slot, 0, 0, c.vis);
    if (c.clip !== c.was) { c.from.set(c.pose); c.mix = c.was ? 0 : 1; c.was = c.clip; }
    const target = c.mix < 1 ? swap : c.pose;
    begin(target, CAT);
    CAT_POSES[c.clip](target, c.clock, c.q);
    if (c.mix < 1) { c.mix = Math.min(1, c.mix + dt / 0.35); mixPose(c.pose, c.from, swap, smoothstep(0, 1, c.mix)); }
    writeBones(c.pose, CAT, bones.data, c.row, 14, CAT_PARENTS);
    kit.bonesMoved();
    m.makeRotationY(c.yaw).scale(kit.scale.setScalar(c.size)).setPosition(c.x, c.y, c.z);
    batch.matrices.set(m.elements, c.slot * 16);
    const o = c.slot * 4; batch.ball[o] = c.x; batch.ball[o + 1] = c.y + 0.15; batch.ball[o + 2] = c.z; batch.ball[o + 3] = 0.6;
    batch.moved = true;
  }

  let frame = 0;
  return {
    birds, cats,
    update(dt, eye, zoom, cars) {
      frame++;
      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        b.near = Math.hypot(b.x - eye.x, b.y - eye.y, b.z - eye.z);
        const every = b.near < 90 * zoom ? 1 : b.near < 260 * zoom ? 2 : 6;
        b.due = (b.due ?? 0) + dt;
        if ((frame + i) % every) continue;
        if (dt > 0) { birdStep(b, Math.min(b.due, 0.2), cars, eye); b.due = 0; }
        birdShow(b, zoom);
      }
      for (let i = 0; i < cats.length; i++) {
        const c = cats[i];
        c.near = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
        let close = c.near < 70;
        for (const k of cars) if (Math.hypot(k.x - c.x, k.z - c.z) < k.reach + 5) close = true;
        c.due = (c.due ?? 0) + dt;
        if (!close && (frame + i) % 8) continue;
        const step = dt > 0 ? Math.min(c.due, 0.2) : 0;
        if (dt > 0) { c.due = 0; catStep(c, step, cars); }
        catShow(c, step, zoom);
      }
    },
  };
}
