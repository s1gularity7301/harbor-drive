// The Oroshi for weak machines: cut from the same surfaces and by the same fields, with small
// things painted (picture.js).
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { buildCabin, buildDriver } from '../../exterior/cabin.js';
import { bag, loft, Sheet, skin } from '../../exterior/mesher.js';
import { HEX, PLATE } from '../../exterior/picture.js';
import { superellipse } from '../../exterior/pieces.js';
import { BONE } from '../../exterior/rig.js';
import { pt, WHITE } from '../../exterior/shape.js';
import { ARCH, born, canopyFields as C, edgeY, F, GLOW_END, glowY, hipZ, hollowAt, hollowShade, START } from './body.js';
import { buildMirror, buildTail, EXHAUST, flapField, MIRROR, PLATE_AT, SURROUND } from './details.js';
import { EYES, guideOf, inLeaf, TAIL_END } from './lamps.js';
import { fishUv, ribUv } from './picture.js';
import { atBack, BRIDGE, bridgeY, buildFloor, buildHollow, buildHull, buildIntake, flowOf, inside, LAST, lip, STRAKES, TURN, wallAt } from './structure.js';
import { arcEnd, beltAt, beltUv, beltV, canopyAt, NU, NV, onSkin, shape, sideX, topY, vOfArc } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

// Lines round the car, n of them, closer together round the corners of nose and tail and
// across the narrow air curtain
function stations(n) {
  const p = pt(), N = 600, sum = [0];
  for (let k = 1; k <= N; k++) {
    const v = vOfArc(((k - 0.5) / N) * arcEnd), slim = F.curtain(beltAt(8.7, v, p)) > -0.02;
    beltAt(7, v, p); sum.push(sum[k - 1] + (slim ? 3.5 : p.x > 0.4 && (p.z > 1.6 || p.z < -2.2) ? 2 : 1));
  }
  return range(0, 1, n).map((f) => { let k = 1; while (k < N && sum[k] < f * sum[N]) k++; return vOfArc(((k - 1 + (f * sum[N] - sum[k - 1]) / (sum[k] - sum[k - 1])) / N) * arcEnd); });
}

// Open skin through rows of places, turned towards `to`; uv(row, place), both from 0 to 1
function facing(part, rows, to, { ao = 1, uv } = {}) {
  const at = (i, j) => V(...rows[clamp(i, 0, rows.length - 1)][clamp(j, 0, rows[0].length - 1)]), i = rows.length >> 1, j = rows[0].length >> 1, n = rows[0].length;
  const flip = at(i, j + 1).sub(at(i, j - 1)).cross(at(i + 1, j).sub(at(i - 1, j))).dot(V(...to)) < 0, first = part.count;
  skin(part, flip ? rows.map((r) => [...r].reverse()) : rows, { closed: false, caps: false, ao });
  if (uv) for (let k = 0; k < rows.length * n; k++) { const c = (k % n) / (n - 1); [part.t[(first + k) * 2], part.t[(first + k) * 2 + 1]] = uv(Math.floor(k / n) / (rows.length - 1), flip ? 1 - c : c); }
}

// A band of light along places on the skin, h(t) to either side of them and a little proud
function band(part, places, h, lift) {
  const m = places.length - 1;
  let last;
  places.forEach((p, k) => {
    const a = places[Math.max(k - 1, 0)], b = places[Math.min(k + 1, m)], n = V(p.nx, p.ny, p.nz), w = V(b.x - a.x, b.y - a.y, b.z - a.z).cross(n).normalize().multiplyScalar(h(k / m));
    const ids = [1, -1].map((s) => part.vert(p.x + n.x * lift + s * w.x, p.y + n.y * lift + s * w.y, p.z + n.z * lift + s * w.z, p.nx, p.ny, p.nz));
    if (last) part.quad(last[0], ids[0], ids[1], last[1]);
    last = ids;
  });
}

// ---------------------------------------------------------------- lamps
function buildLamps({ drl, low, indicator, tail, tailEnd, brake, reverse }, full) {
  // Wider than on the full car, or they would fall between pixels
  const wide = full ? 1 : 2, up = full ? 0.002 : 0.007, some = (n) => (full ? n : Math.ceil(n * 0.35));
  const guide = guideOf(some(16), some(8)), inner = some(16) / (guide.length - 1);
  band(drl, guide, (t) => 0.0036 * wide * lerp(0.45, 1, smoothstep(0, 0.15, t)) * lerp(1, 0.4, smoothstep(inner, 1, t)), up);
  for (const k of EYES) {
    const p = inLeaf(k, 0.62), n = V(p.nx, p.ny, p.nz), a = V(0, 1, 0).cross(n).normalize(), b = V().crossVectors(n, a), m = full ? 8 : 5, r = full ? 0.0105 : 0.016;
    const at = (i, j) => { const o = V(p.x, p.y, p.z).addScaledVector(n, up).addScaledVector(a, i * r).addScaledVector(b, j * r); return low.vert(o.x, o.y, o.z, p.nx, p.ny, p.nz); };
    const mid = at(0, 0), ring = range(0, 1, m).slice(1).map((t) => at(Math.cos(t * Math.PI * 2), Math.sin(t * Math.PI * 2)));
    ring.forEach((v, i) => low.tri(mid, v, ring[(i + 1) % m]));
  }
  band(indicator, range(20.4, 24.4, some(4)).map((k) => inLeaf(k, 0.62)), () => 0.0035 * wide, up);

  const on = (s, dy) => onSkin(s, glowY(s) + dy, true, 0, pt()), row = (part, s0, s1, n, dy, h) => band(part, range(s0, s1, some(n)).map((s) => on(s, dy)), h, up);
  row(tail, 0, TAIL_END, 18, 0.0050, () => 0.0036 * wide);
  row(tailEnd, TAIL_END, GLOW_END - 0.02, 8, 0.0050, (t) => 0.0036 * wide * lerp(1, 0.4, smoothstep(0.4, 1, t)));
  // Under it the row of slanting blades; in lite they run together
  if (!full) { for (const [part, s0, s1, n] of [[brake, 0, 0.64, 10], [reverse, 0.655, 0.71, 1], [indicator, 0.84, 1.14, 6]]) row(part, s0, s1, n, -0.0070, () => 0.005); return; }
  for (let s = 0.004; s < 1.16; s += 0.0262) {
    const part = s > 0.65 && s < 0.70 ? reverse : s < 0.84 ? brake : indicator;
    part.quad(...[[s, 0.0010], [s + 0.0205, 0.0010], [s + 0.0250, -0.0095], [s + 0.0045, -0.0095]].map(([a, dy]) => { const p = on(a, dy); return part.vert(p.x + p.nx * up, p.y + p.ny * up, p.z + p.nz * up, p.nx, p.ny, p.nz); }));
  }
}

// ---------------------------------------------------------------- the dark tail
function buildRear({ well, satin, carbon, rim, titanium, window }, one, full) {
  const S = range(0, LAST, full ? 22 : 8);
  if (!full) { // the hull along its own lines, thinner
    const [under, bend] = [range(0, TURN, 3), range(TURN + 1e-4, LAST, 3)].map((list) => list.map((s) => range(0, 1, 3).map(flowOf(s)))), dim = (p) => lerp(0.30, 1, Math.max(smoothstep(-1.9, -2.40, p[2]), smoothstep(0.62, 0.78, p[0])));
    facing(carbon, under, [0, -1, 0], { ao: dim });
    facing(carbon, bend, [0.5, -1, 0], { ao: dim });
    facing(well, bend.map(([p]) => [p, [p[0], 0.46, p[2]]]), [0, 0, 1]); // behind the wheel, and beside it
    facing(well, under.at(-1).map((p) => [p, [p[0], 0.46, p[2]]]), [1, 0, 0]);
    facing(rim, S.map((s) => { const p = lip(s); return [p, [p[0], p[1] + 0.011, p[2]]]; }), [0, 0, -1], { ao: 0.5 });
    for (const s of STRAKES) for (const side of [1, -1]) facing(carbon, [0.3, 0.80, 0.99].map((u, k) => { const p = flowOf(s)(u); return [p, [p[0], k < 2 ? 0.09 + 0.10 * k : p[1] - 0.012, p[2]]]; }), [side, 0, 0], { ao: 0.35 });
    facing(well, S.map((s) => { const e = atBack(s); return [[e.x, e.y - 0.003, e.z], wallAt(s, 1, 0.01)]; }), [0, -1, -0.5]);
    facing(well, S.map((s) => [lip(s), wallAt(s, 0, 0.01)]), [0, 1, 0]);
  }
  // Ribs, painted, just ahead of the dark wall
  facing(window, S.map((s) => range(0, 1, full ? 3 : 1).map((w) => wallAt(s, w, -0.002))), [0, 0, -1], { ao: (p, r) => 1 - 0.6 * smoothstep(0.6, 1, r), uv: ribUv });
  // The blade from point to point
  const wing = range(BRIDGE, 0, full ? 12 : 4).map((s) => { const e = atBack(s), t = smoothstep(0.62, BRIDGE, s), a = Math.atan2(e.nx, -e.nz) * lerp(1, 0.55, t); return { o: V(...inside(e, lerp(0.052, 0.020, t), bridgeY(s) + 0.004 * t)), x: V(Math.sin(a), 0, -Math.cos(a)), y: V(0, 1, 0), sx: lerp(1, 0.55, t) }; });
  const SHELF = 0.32; // as in structure.js: it must not flare up in the sun
  loft(satin, full ? [[0, -0.003], [0, 0.003], [-0.045, 0.0062], [-0.115, 0.002], [-0.115, -0.002], [-0.045, -0.005]] : [[0, -0.005], [0, 0.005], [-0.115, 0.004], [-0.115, -0.004]], wing, { hard: true, caps: false, ao: SHELF });
  if (full) facing(rim, wing.map(({ o, x }) => [0.0016, -0.0016].map((h) => [o.x + x.x * 0.001, o.y + h, o.z + x.z * 0.001])), [0, 0, -1]);

  // Two oval pipes in their surround
  const { x, y, z } = EXHAUST, oval = superellipse(full ? 16 : 8, 0.086, 0.034), at = (dz, s, r = s) => ({ o: V(x, y, z + dz), x: V(1, 0, 0), y: V(0, -1, 0), sx: s, sy: r });
  loft(titanium, oval, full ? [at(0.060, 0.98), at(0.002, 1), at(0, 0.965, 0.93), at(0.050, 0.93, 0.85)] : [at(0.060, 0.98), at(0, 1), at(0.002, 0.88, 0.80)], { caps: false });
  const disc = (part, dz, list) => { const mid = part.vert(x, y, z + dz, 0, 0, -1), ids = list.map(([a, b]) => part.vert(x + a, y + b, z + dz, 0, 0, -1)); ids.forEach((v, k) => part.tri(mid, ids[(k + 1) % ids.length], v)); };
  disc(well, full ? 0.045 : 0.003, oval.map(([a, b]) => [a * 0.94, b * 0.88]));
  const back = SURROUND.z - z, m = full ? 9 : 5, outline = range(-Math.PI / 2, Math.PI / 2, m).map((a) => [Math.abs(Math.cos(a)) ** 0.4 * SURROUND.w, Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.4 * SURROUND.h]);
  outline[0][0] = outline[m][0] = 0;
  disc(satin, back, outline.map(([a, b]) => [a - x, b]));
  facing(satin, outline.map(([a, b]) => [[a, y + b, z + back], [a, y + b, z + back + 0.06]]), [1, 0, 0]);
  if (full) facing(rim, outline.map(([a, b]) => [1, 0.985].map((f, k) => [a * f, y + b * (1 - 0.06 * k), z + back - 0.001])), [0, 0, -1]);

  // Number plate
  const { y: py, z: pz, tilt } = PLATE_AT;
  for (const [part, a, b, d, uv] of [[one.picture, 0.165, 0.0825, 0.006, PLATE], [one.black, 0.174, 0.0915, 0.002]]) {
    part.quad(...[[1, -1], [-1, -1], [-1, 1], [1, 1]].map(([i, j]) => part.vert(i * a, py + j * b, pz - d + j * b * tilt, 0, 0.06, -1, ...(uv ? uv((1 - i) / 2, (1 - j) / 2) : WHITE))));
  }
}

// Wheel wells: a half drum behind each wheel, with its inner wall
function buildWells(well, full) {
  for (const [{ y, z, r }, inner, front] of [[ARCH[0], 0.56, true], [ARCH[1], 0.47, false]]) {
    const n = full ? 14 : 7, t0 = -0.62, t1 = Math.PI - (front ? t0 : 0), R = r + (full ? 0.006 : 0.035); // straight pieces run inside the circle
    const rows = range(t0, t1, n).map((t) => { const cy = y + R * Math.sin(t), cz = z + R * Math.cos(t); return [[sideX(cz, Math.max(cy, 0.30)) - 0.012, cy, cz], [inner, Math.min(cy, front ? 0.62 : 0.78), cz]]; });
    skin(well, rows, { closed: false, caps: false });
    const mid = well.vert(inner, y, z, 1, 0, 0), rim = rows.map((o) => well.vert(...o[1], 1, 0, 0));
    for (let k = 0; k < n; k++) well.tri(mid, rim[k + 1], rim[k]);
  }
}

// ---------------------------------------------------------------- the car
// The hollow in the door goes a little way up behind its edge, where it curls back to the skin;
// less where it begins, as there it still lies in the skin itself
const behind = (p) => (p.u < 4 || p.z > 1.4 || p.z < -1.2 ? -1 : Math.min((edgeY(p.z) - p.y) * 0.85 + 0.002 + 0.010 * born(p.z), START - p.z + 0.006));
// Little light under the canopy's edge and where the skin turns in under the car
const light = (p) => { const g = F.gap(p); return (0.62 + 0.38 * smoothstep(0.16, 0.42, p.y)) * (g < 0.10 ? 0.72 + 0.28 * smoothstep(-0.01, 0.10, g) : 1) * (p.z > -1.7 ? 1 - 0.8 * smoothstep(9.6, 10.2, p.u) : 1); };
// Place on the floor of the hollow at a station and a height
const onHollow = (z, y) => { const v = beltV(7, { z }), o = pt(); let a = 4.2, b = 10; for (let k = 0; k < 16; k++) { const m = (a + b) / 2; if (hollowAt(m, v, o).y > y) a = m; else b = m; } return o.x; };

// full: low; without it lite.
export function simple(full) {
  const half = bag(), one = bag(), { paint, well, satin, gloss, glass, window } = half, none = { edges: false };
  // Materials of the full car that the light ones do not have
  const AS = { black: 'well', mesh: 'well', darkMetal: 'rim' }, known = new Proxy({}, { get: (_, name) => half[AS[name] ?? name] });
  // One row lies on the brow between the lamps, 6.5
  const us = full ? [0, 1, 1.8, 2.4, 2.8, 3.2, 3.7, 4.2, 4.7, 5.2, 5.8, 6.5, 7, 7.4, 7.9, 8.2, 8.5, 8.8, 9.2, 9.6, 10, 11] : [0, 1.4, 2.5, 3.2, 4.2, 5.2, 6.5, 7, 7.9, 9, 10, 11], vs = stations(full ? 92 : 40);
  const belt = new Sheet(beltAt, us, vs, beltUv), z7 = vs.map((v) => beltAt(7, v, pt()).z);

  const near = (n) => (p) => F[n](p) > -0.012, deep = [[near('mouth'), 0.08], [near('curtain'), 0.06], [(p) => F.archF(p) < 0.012 || F.archR(p) < 0.012, 0.04], [(p) => Math.abs(p.z - hipZ(p.y)) < 0.012 && p.y < edgeY(p.z), 0.05]];
  const depth = (p) => { for (const [is, d] of deep) if (is(p)) return d; return 0; }, holes = full ? { wall: well, depth, floor: 0, plain: true } : none;
  belt.panel([[F.archF, 1, 0], [F.archR, 1, 0], [F.gap, 1, full ? -0.004 : -0.012], [(p) => F.scoop(p) + (full ? 0 : 0.004 * born(p.z)), -1, 0], ...(full ? [[F.mouth, -1, 0], [F.curtain, -1, -0.008], [flapField, -1, 0]] : [])], paint, { ...holes, ao: light });
  // The hollow, painted as far as the intake. In lite it needs more rows than the skin, or what
  // it mirrors runs in zigzags.
  const rows = full ? us.filter((u) => u >= 4) : [4.2, 4.8, 5.3, 5.8, 6.3, 6.8, 7.3, 7.9, 8.5, 9.2, 10, 11];
  const hollow = new Sheet(hollowAt, rows, vs.filter((_, k) => z7[k] < 1.25 && z7[k] > -1.20), beltUv), dim = (p) => light(p) * hollowShade(p) * lerp(1, 0.55, smoothstep(0.10, 0.36, F.duct(p)));
  const hip = (p) => p.z - hipZ(p.y); // behind it the picture belongs to the outside of the hip
  hollow.panel([[behind, 1, 0], [F.archF, 1, 0], [hip, 1, 0]], paint, { ...holes, depth: (p) => (F.archF(p) < 0.012 ? 0.04 : 0), ao: dim });
  hollow.panel([[behind, 1, 0], [F.archR, 1, 0], [hip, -1, 0]], well, none);
  const rough = new Sheet(beltAt, range(4, NU - 1, full ? 8 : 4), range(beltV(7, { z: -0.74 }), beltV(7, { z: -1.04 }), full ? 6 : 3), () => WHITE);
  buildIntake(known, rough, 0.1);
  // The upright vane in the intake follows the edge of the hip
  const vane = range(0.300, 0.755, full ? 6 : 2).map((y) => { const z = hipZ(y) + 0.070, at = (f, back) => [lerp(onHollow(z - back, y), sideX(z - back, y) - 0.026, f), y, z - back]; return [at(0.36, 0), at(0.62, 0.105)]; });
  facing(satin, vane, [1, 0, 0.3]);
  if (full) facing(half.rim, vane.map(([[x, y, z]]) => [[x - 0.003, y, z], [x + 0.003, y, z]]), [0, 0, 1]);
  // The inner side of the paint round the open tail, seen across it from the other corner
  new Sheet(beltAt, range(4.6, NU - 1, full ? 5 : 3), range(beltV(7, { z: -1.76 }), NV - 1, full ? 13 : 7), () => WHITE).panel([], well, { ...none, offset: -0.016, flip: true });
  if (full) { // what one sees in mouth and air curtain
    const inwards = (s, y, d) => { const p = onSkin(s, 0.293, false, 0, pt()), l = Math.hypot(p.nx, p.nz); return [Math.max(p.x - (p.nx / l) * d, 0), y, p.z - (p.nz / l) * d]; }, S = range(0, 0.93, 12);
    facing(window, S.map((s) => [0.225, 0.375].map((y) => inwards(s, y, 0.070))), [0, 0, 1], { ao: 0.8, uv: (a, b) => HEX(a * 0.744, b * 0.218) });
    for (const [part, d0, y0, d1, y1] of [[half.rim, 0.034, 0.2955, 0.034, 0.2905], [satin, 0.068, 0.2985, 0.034, 0.2955]]) facing(part, S.slice(0, -1).map((s) => [inwards(s, y0, d0), inwards(s, y1, d1)]), [0, 0.5, 1]);
    new Sheet(beltAt, range(6, NU - 1, 10), vs.filter((_, k) => z7[k] > 1.5), () => WHITE).panel([[F.curtain, 1, -0.012]], well, { ...none, offset: -0.055 });
  }

  // Canopy: one black drop with glass let into it, the window over the engine painted
  // The field of the door glass begins with a jump at row 2.9: two rows close to it, and the
  // glass itself a row further up, or a slit stays open
  const can = new Sheet(canopyAt, full ? [0, 0.7, 1.3, 1.8, 2.2, 2.6, 2.89, 2.91, 3.4, 4, 4.8, 5.8, 7] : [0, 1.2, 2.2, 2.89, 2.91, 3.6, 4.8, 5.8, 7], range(1.34, -2.4, full ? 50 : 24), fishUv);
  const skins = [[C.hidden, 1, 0], [C.body, 1, 0]], pane = (p) => Math.max(Math.min(C.in(p), C.head(p)), C.side(p));
  can.panel([...skins, [pane, -1, 0], [C.window, -1, 0]], gloss, none);
  can.panel([...skins, [C.window, 1, 0]], window, none);
  // The glass reaches under its frame: each is cut along straight pieces of its own, and
  // daylight would come in between them
  const under = { ...none, offset: -0.002 }, lap = full ? -0.012 : -0.040;
  can.panel([[C.in, 1, lap], [C.head, 1, lap], [C.hidden, 1, 0]], glass, under);
  can.panel([...skins, [(p) => (p.u > 2.8 ? C.side({ u: 3, y: p.y, z: p.z }) : -1), 1, lap]], glass, under);

  // Under the foot of the windscreen and on along the door glass, or the driver looks past the
  // dash into the empty nose
  const foot = range(0, 3, full ? 10 : 4).map((u) => { const p = pt(); let z = 0.6; while (z < 1.34 && canopyAt(u, z, p).y > topY(p.x, z) + 0.010) z += 0.01; return p; });
  const sill = range(foot.at(-1).z, 0.30, full ? 6 : 3).slice(1).map((z) => { const p = pt(), v = beltV(7, { z }); let u = 0; while (u < 6 && F.gap(beltAt(u, v, p)) < 0) u += 0.05; return p; });
  facing(well, [...foot, ...sill].map(({ x, y, z }) => [[x - 0.004, y - 0.004, z - 0.006], [x - 0.01, y - 0.15, z - 0.02]]), [0, 0, -1]);

  // Under the skin and behind it
  buildWells(well, full);
  buildFloor(known, full ? 0.2 : 0.05);
  if (full) { buildHull(known, 0.2); buildHollow(known, 0.2); }
  buildRear(half, one, full);
  buildLamps(half, full);
  const wing = bag();
  if (full) { buildTail(known, wing, { belt }, 0.34); buildMirror(half, 0.2); } else {
    // A drop with a flat back, on a blade
    const { inner, outer, y, z } = MIRROR, drop = [[inner, 0.4], [lerp(inner, outer, 0.5), 1], [outer, 0.35]].map(([x, f]) => [[x, y - 0.034 * f, z], [x, y - 0.006, z + 0.080 * f], [x, y + 0.036 * f, z]]);
    facing(gloss, drop, [0, 0, 1]);
    for (const [part, f, back, ao] of [[gloss, 1, 0, 1], [half.mirror, 0.8, 0.002, (p) => clamp((p[1] - y) / 0.06 + 0.5, 0, 1)]]) facing(part, drop.map(([a, , b]) => [a, b].map((p) => [lerp((inner + outer) / 2, p[0], lerp(1, f, 0.4)), y + (p[1] - y) * f, z - back])), [0, 0, -1], { ao });
    for (const side of [1, -1]) facing(gloss, [[0.772, 0.74], [inner + 0.03, y - 0.015]].map(([x, h]) => [[x, h, z + 0.045], [x, h, z - 0.012]]), [side, 0, 0]);
  }

  // Seats, dash and driver as seen through the glass; from the seat there is a real cockpit
  const cabin = bag(), driver = bag(), { wheel: steering } = buildCabin(cabin, driver, full ? 1 : 0, shape, C);
  // The far edge of the dash lies 3 mm under the skin; between corners this far apart it would come through
  const { p } = cabin.dash;
  for (let k = 0; k < p.length; k += 3) if (p[k + 2] > 0.93) p[k + 1] = Math.min(p[k + 1], topY(p[k], p[k + 2]) - 0.020);
  buildDriver(driver, full);
  return { half, one, moving: [[BONE.wing, wing]], cabin, driver, steering };
}
