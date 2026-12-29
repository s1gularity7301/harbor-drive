// The GT-H for weak machines: cut from the same surfaces, with small things painted
// (picture.js).
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { buildCabin, buildDriver } from '../../exterior/cabin.js';
import { buildLouvres } from '../../exterior/engine.js';
import { bag, ngon, Sheet, skin } from '../../exterior/mesher.js';
import { HEX, LOGO, PLATE, WINDOW } from '../../exterior/picture.js';
import { buildMirrors } from '../../exterior/pieces.js';
import { BONE } from '../../exterior/rig.js';
import { pt, WHITE } from '../../exterior/shape.js';
import { buildButtress, canopyFields as C, fields as F, LAMP_ROW, TAIL_ROW, windowHalf } from './body.js';
import { buildExhaust, buildWing, MIRROR } from './details.js';
import { bladeA, BRAKE, REVERSE, TAIL_END } from './lamps.js';
import { SPEC as CAR } from './spec.js';
import { diffuser, splitter } from './structure.js';
import { arcEnd, arcOf, beltAt, beltPoint, beltUv, beltV, canopyAt, NV, shape, topAt } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

const ribbon = (part, row, at, n, lift = 0.0015) => { // light strip lying on the skin; at(t) -> [s, a0, a1]
  let last;
  for (let k = 0; k <= n; k++) {
    const [s, a0, a1] = at(k / n), ids = [a0, a1].map((a) => { const p = beltPoint(row, s, a, -lift); return part.vert(p.x, p.y, p.z, p.nx, p.ny, p.nz); });
    if (last) part.quad(last[0], last[1], ids[1], ids[0]);
    last = ids;
  }
};

// full: low; without it lite.
export function simple(full) {
  const half = bag(), one = bag(), g = 0.002;
  const us = full ? [1.3, 1.65, 2, 2.4, 2.8, 3.2, 3.7, 4.2, 4.8, 5.4, 5.8, 6.2, 6.6, 7, 7.4, 8, 8.7, 9.4, 10.2, 11, 11.6, 12.2, 12.7, 13] : [1.3, 2.1, 3, 3.9, 5, 6, 6.8, 7.7, 9, 10.4, 11.6, 12.6];
  const vs = range(0, NV - 1, full ? 100 : 38);
  const belt = new Sheet(beltAt, us, vs, beltUv);
  const gap = (p) => (p.z < -1.95 ? 1 : F.gap(p)); // the canopy's tail lies inside the body there
  const shell = [[F.bonnet, -1, 0], [F.deck, -1, 0], [F.archF, 1, 0], [F.archR, 1, 0], [gap, 1, 0]];
  const ao = (p) => (0.5 + 0.5 * smoothstep(0.12, 0.45, p.y)) * (1 - 0.35 * smoothstep(0.2, -0.9, p.ny)) * (p.ny > 0 ? 0.62 + 0.38 * smoothstep(-0.01, 0.16, gap(p)) : 1);
  if (full) {
    const near = (n) => (p) => F[n](p) > -0.012, holes = [[near('mouth'), 0.07], [near('mesh'), 0.05], [near('intake'), 0.09]];
    const depth = (p) => { for (const [f, d] of holes) if (f(p)) return d; return F.archF(p) < 0.012 || F.archR(p) < 0.012 ? 0.04 : 0; };
    belt.panel([...shell, [F.mouth, -1, 0], [F.mesh, -1, 0], [F.intake, -1, 0]], half.paint, { ao, wall: half.well, depth, floor: 0, plain: true });
    const grid = new Sheet(beltAt, us, vs, (p) => HEX(clamp((p.v < 10 ? arcOf(p.v) : arcEnd - arcOf(p.v)) / 0.9, 0, 1), clamp((p.y - (p.v < 10 ? 0.19 : 0.38)) / 0.495, 0, 1)));
    for (const [f, d] of [[F.mouth, 0.055], [F.mesh, 0.035]]) grid.panel([[f, 1, -0.01]], half.window, { offset: -d, edges: false, ao: 0.6 });
    belt.panel([[F.intake, 1, -0.03]], half.well, { offset: -0.09, edges: false });
  } else belt.panel(shell, half.paint, { ao, edges: false });

  // Bonnet and rear deck run a little way under the wings, so no slit opens
  const top = new Sheet(topAt, range(0, 0.78, full ? 12 : 5), range(2.36, 0.62, full ? 26 : 10));
  top.panel([[F.bonnet, 1, -0.012], [F.cowl, 1, full ? 0.02 : -0.02]], half.shell, { offset: full ? -0.0006 : -0.002, edges: false, ao });
  const deck = new Sheet(topAt, range(0, 0.78, full ? 12 : 5), range(-0.7, -2.2, full ? 20 : 8));
  deck.panel([[F.deck, 1, -0.012], [F.gap, 1, 0]], half.shell, { offset: full ? 0.0024 : 0.001, edges: false, ao });
  const slot = [[0, 1.952], [0.19, 1.943], [0.232, 1.878], [0.12, 1.864], [0, 1.864]].map(([x, z]) => topAt(x, z, pt()));
  const ids = slot.map((p) => half.well.vert(p.x, p.y + 0.004, p.z, p.nx, p.ny, p.nz));
  for (let k = 1; k < ids.length - 1; k++) half.well.tri(ids[0], ids[k + 1], ids[k]);

  // Canopy: painted band, black roof, glass, engine window with its picture
  const can = new Sheet(canopyAt, full ? [0, 0.7, 1.3, 1.8, 2.2, 2.6, 2.9, 3.15, 3.5, 4, 5, 6, 7] : [0, 1.2, 2.2, 2.9, 3.4, 4.6, 7], range(1.30, -2.06, full ? 44 : 20));
  const S = { edges: false };
  can.panel([[C.in, -1, 0], [C.out, -1, 0], [C.butt, 1, 0], [C.hidden, 1, 0]], half.shell, S);
  can.panel([[C.in, 1, 0], [C.head, 1, 0], [C.hidden, 1, 0]], half.glass, S);
  can.panel([[C.out, 1, 0], [C.rearSide, -1, 0], [C.hidden, 1, 0], [C.body, 1, 0]], half.glass, S);
  can.panel([[C.in, 1, 0], [C.head, -1, 0], [C.roofEnd, 1, 0]], half.gloss, S);
  can.panel([[C.out, 1, 0], [C.rearSide, 1, 0], [C.butt, 1, 0], [C.hidden, 1, 0], [C.body, 1, 0]], half.gloss, S);
  can.panel([[C.roofEnd, -1, 0], [C.window, -1, 0], [C.hidden, 1, 0], [C.butt, -1, 0]], half.gloss, S);
  new Sheet(canopyAt, full ? [0, 0.7, 1.3, 1.8, 2.2, 2.6] : [0, 1.2, 2.2, 2.9], range(-0.4, -1.75, full ? 20 : 8), (p) => WINDOW(clamp(p.x / 0.40, 0, 1), clamp((-p.z - 0.53) / 1.12, 0, 1)))
    .panel([[C.window, 1, -0.006]], half.window, { offset: -0.004, edges: false });
  if (full) buildLouvres(half.gloss, 4, shape, windowHalf);
  buildButtress(half.shell, full ? 12 : 5, full ? 4 : 1);

  // Mirrors, wing, tail pipes, floor furniture
  const M = bag();
  buildMirrors(M, full ? 1 : 0, MIRROR);
  half.shell.add(M.paint); half.satin.add(M.carbon);
  half.mirror.add(M.mirror);
  if (full) half.gloss.add(M.gloss);
  const wing = bag(), flap = bag();
  buildWing(wing.satin, flap.shell, full ? [14, 4] : [4, 2]);
  const { satin, well } = half;
  diffuser(satin, well, full ? 6 : 3, full);
  splitter(satin, full ? 0.4 : 0.2);
  // Wheel wells: a half drum behind each wheel, with its inner wall
  for (const [z, y, r, inner, front] of [[CAR.frontAxleZ, 0.347, 0.374, 0.50, true], [CAR.rearAxleZ, 0.353, 0.380, 0.47, false]]) {
    const n = full ? 14 : 7, rows = [], t0 = -0.62, t1 = Math.PI - (front ? t0 : 0);
    for (let k = 0; k <= n; k++) { const t = lerp(t0, t1, k / n), c = V(0, y + r * Math.sin(t), z + r * Math.cos(t)); rows.push([[0.955, c.y, c.z], [inner, c.y, c.z]]); }
    skin(well, rows, { closed: false, caps: false });
    const mid = well.vert(inner, y, z, 1, 0, 0), rim = rows.map((o) => well.vert(...o[1], 1, 0, 0));
    for (let k = 0; k < n; k++) well.tri(mid, rim[k + 1], rim[k]);
  }
  const quad = (part, pts, nrm, uv) => part.quad(...pts.map((p, k) => part.vert(...p, ...nrm, ...(uv ? uv[k] : WHITE))));
  quad(well, [[0, 0.118, 2.3], [0, 0.118, -1.6], [0.62, 0.118, -1.6], [0.62, 0.118, 2.3]], [0, -1, 0]);
  quad(well, [[0.62, 0.118, 0.95], [0.62, 0.118, -0.95], [0.93, 0.118, -0.95], [0.93, 0.118, 0.95]], [0, -1, 0]);

  // Tail pipes in a carbon plate, number plate, lettering
  if (full) {
    const E = bag();
    buildExhaust(E, one.satin, false);
    half.titanium.add(E.titanium); half.well.add(E.black);
  } else {
    const hex = ngon(6, 0.050);
    quad(satin, [[0, 0.755, -2.222], [0.172, 0.752, -2.222], [0.200, 0.618, -2.222], [0, 0.618, -2.222]], [0, 0, -1]);
    for (const [r, part, d] of [[1, half.titanium, 0], [0.8, well, 0.002]]) {
      const c = part.vert(0.082, 0.684, -2.228 - d, 0, 0, -1), e = hex.map(([a, b]) => part.vert(0.082 + a * r, 0.684 + b * r, -2.228 - d, 0, 0, -1));
      e.forEach((v, k) => part.tri(c, e[(k + 1) % 6], v));
    }
  }
  const sign = (x0, x1, y0, y1, z, uv, part, up = 0) => quad(part, [[x1, y0, z], [x0, y0, z], [x0, y1, z + up], [x1, y1, z + up]], [0, up, -1], [uv(0, 1), uv(1, 1), uv(1, 0), uv(0, 0)]);
  // The plate stands in a recess, which the light car does not have
  const back = full ? 0 : 0.038;
  quad(one.well, [[0.172, 0.394, -2.196 - back], [-0.172, 0.394, -2.196 - back], [-0.172, 0.574, -2.186 - back / 2], [0.172, 0.574, -2.186 - back / 2]], [0, 0, -1]);
  sign(-0.165, 0.165, 0.402, 0.566, -2.206 - back, PLATE, one.picture, full ? 0.010 : 0.022);
  if (full) {
    const n = 8, o = pt();
    let last;
    for (let k = 0; k <= n; k++) {
      const x = lerp(0.150, -0.150, k / n), pair = [0.889, 0.860].map((y, j) => {
        const v = beltV(5.4, { rearX: Math.abs(x) });
        let lo = 3.5, hi = 7;
        for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (beltAt(m, v, o).y > y) lo = m; else hi = m; }
        const s = x < 0 ? -1 : 1;
        return one.paint.vert(s * (o.x + o.nx * 0.0015), o.y + o.ny * 0.0015, o.z + o.nz * 0.0015, s * o.nx, o.ny, o.nz, ...LOGO(k / n, j));
      });
      if (last) one.paint.quad(last[0], pair[0], pair[1], last[1]);
      last = pair;
    }
  }

  // Lamps: strips a little wider than on the full car, or they would fall between pixels
  const n = full ? 1 : 0.4, proud = full ? 0.0015 : 0.010, steps = (k) => Math.max(3, Math.round(k * n)), E = arcEnd;
  const blade = (i, a, b, h) => ribbon(half.drl, LAMP_ROW, (t) => { const s = lerp(a, b, t), m = bladeA[i](s); return [s, m - h, m + h]; }, steps(16), proud);
  blade(0, 0.50, 1.215, full ? 0.0055 : 0.010);
  if (full) blade(1, 0.62, 1.12, 0.0050);
  for (const s of [0.715, 0.815, 0.915]) ribbon(half.low, LAMP_ROW, (t) => { const c = s + (t - 0.5) * 0.030, m = (bladeA[0](c) + bladeA[1](c)) / 2; return [c, m - 0.007, m + 0.007]; }, 1);
  ribbon(half.indicator, LAMP_ROW, (t) => { const m = 0.0605 - 0.010 * smoothstep(0.3, 1, t); return [lerp(0.88, 1.12, t), m - 0.004, m + 0.004]; }, steps(8));
  const bar = (part, s0, s1, a0, a1, k) => ribbon(part, TAIL_ROW, (t) => [lerp(E - s1, E - s0, t), a0, a1], steps(k), proud);
  bar(half.tail, 0, TAIL_END, 0.001, 0.0355, 20);
  bar(half.tailEnd, TAIL_END, 1.0, 0.001, 0.0355, 6);
  ribbon(half.brake, TAIL_ROW, (t) => { const s = lerp(BRAKE.s1, BRAKE.s0, t), a = BRAKE.a(s); return [E - s, a - 0.008, a + 0.008]; }, steps(8), proud);
  ribbon(half.reverse, TAIL_ROW, (t) => { const s = lerp(0.66, 0.47, t), a = REVERSE(s); return [E - s, a - 0.005, a + 0.005]; }, 4, proud);
  quad(half.brake, [[0, 0.986, -1.644], [0.10, 0.985, -1.642], [0.10, 0.995, -1.638], [0, 0.996, -1.640]], [0, 0.2, -1]);

  // Seats, dash and driver as seen through the glass; from the seat there is a real cockpit
  const cabin = bag(), driver = bag(), { wheel: steering } = buildCabin(cabin, driver, full ? 1 : 0, shape, C);
  buildDriver(driver, full);
  return { half, one, moving: [[BONE.wing, wing], [BONE.flap, flap]], cabin, driver, steering };
}
