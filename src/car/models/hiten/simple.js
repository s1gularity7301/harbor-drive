// The Hiten for weak machines: cut from the same surfaces, with small things painted
// (picture.js). The nets look for the creases themselves, so they follow the shape of the car.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { buildCabin, buildDriver } from '../../exterior/cabin.js';
import { bag, Sheet, skin } from '../../exterior/mesher.js';
import { HEX, PLATE } from '../../exterior/picture.js';
import { buildMirrors } from '../../exterior/pieces.js';
import { BONE } from '../../exterior/rig.js';
import { pt, WHITE } from '../../exterior/shape.js';
import { ARCH, bladeLoop, canopyFields as C, edgeAt, F, frame, hollowAt, onSide, range } from './body.js';
import { buildFin, buildWing, FIN, finLoop, flapAt, MIRROR, NECK, PLATE_AT, WING, wingAt } from './details.js';
import { BRAKE, brow, EYES, FEATHERS, feather, hookAt, lid, LINE, onFace, REVERSE, talonLoop, TURN, TURN_REAR } from './lamps.js';
import { DOOR_END, frontUv, rearUv } from './picture.js';
import { buildDiffuser, buildFloor, buildPipe, buildSplitter, buildTail, floorX, foot, lip, LIP_END, PIPE, RAIN, skirtY, TAIL_X, tailLip, under } from './structure.js';
import { beltAt, canopyAt, NU, NV, REAR, rearAt, RIB, ROW, shape } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Where the lines of a net go. at(t, k) is the point at t on the k-th of a few lines over the
// skin; each new stop is put where the straight pieces so far miss them by most: in place, in
// direction, or in the pace at which t runs along, which would bend what is painted. So they
// gather along creases and leave flat ground alone. marks: first and
// last, and between them what has to have a line of its own.
function stops(at, marks, n, lines) {
  const from = marks[0], M = Math.round((marks.at(-1) - from) * 8), T = range(from, marks.at(-1), M), P = lines.map((k) => T.map((t) => ({ ...at(t, k, pt()) })));
  const miss = (a, b) => {
    let worst = 0, where = (a + b) >> 1;
    for (const L of P) {
      const p = L[a], q = L[b], ex = q.x - p.x, ey = q.y - p.y, ez = q.z - p.z, l2 = ex * ex + ey * ey + ez * ez || 1;
      for (let i = a + 1; i < b; i++) {
        const o = L[i], f = (i - a) / (b - a), t = clamp(((o.x - p.x) * ex + (o.y - p.y) * ey + (o.z - p.z) * ez) / l2, 0, 1);
        const away = Math.hypot(o.x - p.x - ex * t, o.y - p.y - ey * t, o.z - p.z - ez * t);
        const turned = Math.hypot(o.nx - lerp(p.nx, q.nx, t), o.ny - lerp(p.ny, q.ny, t), o.nz - lerp(p.nz, q.nz, t));
        const slid = Math.hypot(o.x - p.x - ex * f, o.y - p.y - ey * f, o.z - p.z - ez * f);
        const m = away + 0.012 * turned + 0.25 * slid + 0.03 * Math.sqrt(l2) * Math.min(f, 1 - f);
        if (m > worst) { worst = m; where = i; }
      }
    }
    return { a, b, worst, where };
  };
  const own = marks.map((m) => Math.round((m - from) * 8)), parts = own.slice(1).map((b, k) => miss(own[k], b));
  while (parts.length < n) {
    const k = parts.reduce((best, p, i) => (p.worst > parts[best].worst ? i : best), 0), { a, b, where } = parts[k];
    if (b - a < 2) break;
    parts.splice(k, 1, miss(a, where), miss(where, b));
  }
  return [from, ...parts.sort((p, q) => p.a - q.a).map((p) => T[p.b])];
}
export const beltRows = (n) => stops((u, v, p) => beltAt(u, v, p), [0, ROW.fold, ROW.crease, ROW.mouth, NU - 1], n, range(1, 27, 9));
export const beltLines = (n) => stops((v, u, p) => beltAt(u, v, p), [0, DOOR_END], n, range(2, NU - 2, 8));
export const rearRows = (n) => stops((u, v, p) => rearAt(u, v, p), [0, RIB.crease, REAR.U], n, range(0, REAR.V, 6));
export const rearLines = (n) => stops((v, u, p) => rearAt(u, v, p), [0, REAR.V], n, range(1, REAR.U, 6));
export const canopyRows = (n) => stops((u, z, p) => canopyAt(u, z, p), [0, 7], n, [1, 0.5, 0, -0.5, -1, -1.5]);

// A strip from pairs of points, each with the way it faces: { a, b, n }
function strip(part, pairs, ao = 1) {
  let last;
  for (const { a, b, n } of pairs) {
    const ids = [a, b].map((p) => part.vert(p.x, p.y, p.z, n.x, n.y, n.z, ...WHITE, ao));
    if (last) {
      const out = V().crossVectors(V().subVectors(b, a), V().subVectors(a, last.a)).dot(n) < 0;
      if (out) part.quad(last.ids[0], ids[0], ids[1], last.ids[1]); else part.quad(last.ids[0], last.ids[1], ids[1], ids[0]);
    }
    last = { ids, a };
  }
}

// Point beside the lower edge of the nose: s outwards from there, at height y; e: from lip()
const beside = (e, s, y) => [e.x + e.nx * s, y, e.z + e.nz * s];

// Dark walls round the floor, seen past the wheels: under the skirt where it climbs, at both
// ends of the sill, and outside the tunnels
function closeFloor(well) {
  const wall = (rows) => skin(well, rows, { closed: false, caps: false, ao: 0.4 }), end = (z, ...xs) => wall(xs.map((x) => [[x, 0.20, z], [x, 0.093, z]]));
  wall([-0.50, -0.70, -0.85, -0.975].map((z) => [[floorX(z) - 0.012, skirtY(z) - 0.012, z], [floorX(z) - 0.03, 0.093, z]]));
  end(1.025, 0.62, 0.89); end(-0.970, 0.94, 0.62);
  // Below the paint ahead of the front wheel and behind it
  for (const vs of [[12, LIP_END, 13.1], [16.9, 17.8]]) wall(vs.map((v) => { const p = beltAt(NU - 1, v, pt()); return [[p.x - 0.02, p.y + 0.012, p.z], [p.x - 0.03, 0.115, p.z]]; }));
  const tunnel = [-0.96, -1.45, -1.80, -2.10].map((z) => [[0.625, under(z) + 0.01, z], [0.625, foot(z), z]]);
  wall(tunnel); wall(tunnel.reverse());
}

// What hangs under the car and stands on it, in single faces, for lite. deep: rear edge of the
// painted tail, from where the dark goes on
function flat({ satin, well, gloss, stripe, titanium }, one, wing, neck, deep) {
  const open = { closed: false, caps: false }, both = (part, rows) => { skin(part, rows, open); skin(part, rows.map((r) => r.slice().reverse()), open); };
  // Chin and splitter, sill and skirt, each with its painted line
  const nose = [0, 3.5, 7, 9.5, 11.3, LIP_END].map(lip);
  skin(satin, nose.map((e) => [beside(e, -0.03, e.y + 0.01), beside(e, -0.03, e.up), beside(e, e.s, e.up)]), open);
  skin(stripe, nose.map((e) => [beside(e, e.s, e.up), beside(e, e.s, e.up - 0.014)]), open);
  const side = [1.03, 0.92, 0, -0.56, -0.80, -0.97];
  skin(satin, side.map((z) => [[0.79, 0.215, z], [Math.min(0.93, floorX(z) - 0.02), 0.19, z], [Math.min(0.925, floorX(z) - 0.02), skirtY(z), z], [floorX(z), skirtY(z), z]]), open);
  skin(stripe, side.map((z) => [[floorX(z), skirtY(z), z], [floorX(z), skirtY(z) - 0.012, z]]), open);
  skin(well, [1.75, 1.03, 1.02, -0.20, -0.95, -0.96, -1.45, -2.10].map((z) => { const e = z < 1.025 && z > -0.955 ? floorX(z) - 0.03 : 0.62; return [[e, lerp(under(z), foot(z), smoothstep(-0.2, -0.9, z)), z], [e - 0.03, under(z), z], [0, under(z), z]]; }), open);
  // Back wall, the ramp down to the lip of the diffuser, fences below it
  const hub = satin.vert(0, 0.62, -2.05, 0, 0, -1, ...WHITE, 0.6), rim = deep.map((p) => satin.vert(...p, 0, 0, -1, ...WHITE, 0.5));
  for (let k = 1; k < rim.length; k++) satin.tri(hub, rim[k - 1], rim[k]);
  skin(satin, [0, 0.35, 0.65, TAIL_X].map((x) => { const [y, z] = tailLip(x); const f = smoothstep(0.62, 0.86, x); return [[x, 0.70 - 0.12 * f, -1.96], [x, 0.62 - 0.12 * f, -2.045 + 0.05 * f], [x, y, z], [x, y - 0.02, z + 0.004], [x, under(-1.9), -1.9]]; }).reverse(), open);
  for (const x of [0.200, 0.412, 0.618, 0.860]) both(satin, [0.42, 0.004].map((d) => { const [y, z] = tailLip(x); return [[x, y - 0.01, z + d], [x, d > 0.1 ? y - 0.06 : foot(z), z + d]]; }));
  both(satin, [[TAIL_X, 0.58, -1.96, 0.364, -1.90], [TAIL_X, 0.37, -2.13, 0.35, -2.126]].map(([x, y, z, y1, z1]) => [[x, y, z], [x, y1, z1]])); // side of the ramp
  both(satin, [[0.085, 0.36], [0.085, 0.235]].map(([x, y]) => [[x, y, RAIN.z + 0.004], [0, y, RAIN.z + 0.004]]));
  // Pipe, half of it
  const turn = range(0, Math.PI, 5), ring = (r, z) => turn.map((t) => [PIPE.r * r * Math.sin(t), PIPE.y + PIPE.r * r * Math.cos(t), z]);
  skin(titanium, [ring(1, PIPE.z), ring(1, PIPE.z + 0.15)], open);
  skin(titanium, [ring(0.86, PIPE.z), ring(1, PIPE.z)], open);
  skin(titanium, [ring(0.86, PIPE.z + 0.10), ring(0.86, PIPE.z)], open);
  skin(well, [ring(0, PIPE.z + 0.10), ring(0.86, PIPE.z + 0.10)], open);
  // Scoop and fin: foot, shoulder and crown on both sides
  const loop = (z) => { const e = finLoop(z, 1), n = e.length, low = ([x, y, w]) => [x, y - (z > -2 ? 0.03 : 0), w]; return [low(e[0]), e[1], e[(n - 1) / 2], e[n - 2], low(e[n - 1])]; }; // (foot sunk: the net is coarse)
  skin(one.shell, [...[FIN.z0, -0.32, -0.75, -1.25, -1.70, FIN.z1].map(loop), loop(FIN.z1).map(([, y, z]) => [0, y, z - 0.004])].reverse(), open);
  const [a, b, c, d, e] = loop(FIN.z0 - 0.004).map((p) => one.well.vert(...p, 0, 0, 1));
  one.well.tri(a, b, c); one.well.tri(a, c, e); one.well.tri(c, d, e);
  // Wing: main plane and flap in one, end plates, necks
  const span = [-1, -0.55, 0, 0.55, 1], at = (f, thick) => { const [w, q] = [wingAt(Math.abs(f)), flapAt(Math.abs(f))]; return [w.le, [w.te[0] + thick, w.te[1]], q.te].map(([y, z]) => [f * WING.half, y - WING.y, z - WING.z]); };
  skin(wing.satin, span.map((f) => at(f, 0.014)), open);
  skin(wing.satin, span.map((f) => at(f, -0.012).reverse()), open);
  both(wing.stripe, span.map((f) => { const [, , [x, y, z]] = at(f, 0); return [[x, y + 0.010, z - 0.001], [x, y - 0.002, z - 0.001]]; }));
  for (const s of [-1, 1]) {
    both(wing.satin, [[[1.232, -1.775], [1.216, -1.775]], [[1.258, -2.03], [1.184, -2.03]], [[1.296, -2.29], [1.166, -2.27]]].map((r) => r.map(([y, z]) => [s * (WING.half + 0.004), y - WING.y, z - WING.z])));
    both(neck.gloss, NECK.map(([y, z, w], k) => {
      const [a, b] = [NECK[Math.max(0, k - 1)], NECK[Math.min(NECK.length - 1, k + 1)]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) * 2 / w, dy = (b[1] - a[1]) / l, dz = (b[0] - a[0]) / l;
      return [[s * WING.x, y + dy, z - dz], [s * WING.x, y - dy, z + dz]];
    }));
  }
}

// full: low; without it lite.
export function simple(full) {
  const half = bag(), one = bag(), { paint, shell, satin, well, gloss } = half;
  // Dark parts of the full car, by the names that this tier knows
  const plain = (set) => new Proxy({}, { get: (_, k) => set[{ carbon: 'satin', darkMetal: 'gloss', black: 'well', mesh: 'well' }[k] ?? k] });
  const S = { edges: false };

  // ---- nose, wings and doors. The picture paints every opening to its exact edge, the skin
  // is cut a little inside it
  const belt = new Sheet(beltAt, beltRows(full ? 22 : 10), beltLines(full ? 70 : 27), frontUv), IN = 0.008;
  const shade = (gap) => (p) => (0.5 + 0.5 * smoothstep(0.14, 0.46, p.y)) * (gap(p) < 0.5 ? 0.55 + 0.45 * smoothstep(-0.005, 0.07, gap(p)) : 1);
  const all = [[F.gap, 1, -0.010], [F.arch, 1, 0]];
  if (full) {
    const depth = (p) => (Math.abs(F.face(p) + IN) < 0.005 ? 0.07 : Math.abs(F.hollow(p) - IN) < 0.005 ? 0.04 : Math.abs(F.arch(p)) < 0.005 ? 0.03 : 0);
    belt.panel([...all, [F.face, 1, -IN], [F.hollow, -1, -IN]], paint, { ao: shade(F.gap), wall: well, depth, floor: 0, plain: true });
    const mesh = (p) => HEX(clamp(p.x / 0.95, 0, 1), clamp((p.y - 0.20) / 0.52, 0, 1));
    new Sheet(beltAt, range(NU - 9, NU - 1, 6), range(0, 13, 14), mesh).panel([[F.mouth, 1, -0.03]], half.window, { offset: -0.066, edges: false, ao: 0.6 });
    // Talons, their two faces meeting in a ridge; a little proud, for the skin under them is coarse
    const claw = range(0, 1, 14).map((t) => talonLoop(t).map(([x, y, z]) => [x, y, z + 0.005]));
    for (const [i, j] of [[1, 4], [4, 7]]) skin(shell, claw.map((e) => [e[i], e[j]]), { closed: false, caps: false });
    // The hollow of the door, and the painted blade that runs through it
    skin(shell, range(1, 0, 9).map((t) => bladeLoop(t).filter((_, k) => k % 2)), { caps: false });
    const rows = range(1.02, -0.80, 13).map(hollowAt);
    skin(satin, rows, { closed: false, caps: false, ao: (p) => (0.45 + 0.55 * smoothstep(0.70, 0.88, p[0])) * (1 - 0.6 * smoothstep(0.62, 0.95, p[2])) * (1 - 0.7 * smoothstep(-0.35, -0.70, p[2])) });
    for (const [r, s] of [[rows[0], 1], [rows.at(-1), -1]]) {
      const mid = well.vert(0.95, 0.45, r[0][2], 0, 0, -s), ids = r.map((p) => well.vert(...p, 0, 0, -s));
      for (let k = 1; k < ids.length; k++) well.tri(...(s > 0 ? [mid, ids[k], ids[k - 1]] : [mid, ids[k - 1], ids[k]]));
    }
  } else {
    belt.panel(all, paint, { ...S, ao: shade(F.gap) });
    skin(shell, range(0, 1, 5).map((t) => { const e = bladeLoop(t); return [8, 5].map((k) => [e[k][0] + 0.012, e[k][1], e[k][2]]); }), { closed: false, caps: false });
  }

  // ---- rear body with its proud leading edge
  const us = rearRows(full ? 17 : 9), depth = (p) => (Math.abs(F.rearArch(p)) < 0.005 ? 0.03 : 0);
  new Sheet(rearAt, us, rearLines(full ? 28 : 11), rearUv).panel([[F.rearGap, 1, -0.010], [F.rearArch, 1, 0]], paint, { ao: shade(F.rearGap), wall: well, depth, floor: 0, plain: true, edges: full });
  const nose = us.filter((u) => u > 3).map((u) => edgeAt(u, 0)), at = ({ p, n, t }, a, b) => V().copy(p).addScaledVector(t, a).addScaledVector(n, -b).toArray();
  skin(shell, [[0.006, 0.014], [0, 0]].map(([a, b]) => nose.map((e) => at(e, a, b))), { closed: false, caps: false });
  skin(well, [[-0.05, full ? 0.06 : 0.10], [0.006, 0.014]].map(([a, b]) => nose.map((e) => at(e, a, b))), { closed: false, caps: false });
  // Tail: a painted frame, inside it all is dark; in low the ring reaches in behind the back wall
  const inner = us.map((u) => frame(u)), deep = inner.map((p) => [p.x * 0.96, lerp(0.60, p.y, 0.96), p.z + (full ? 0.17 : 0.085)]);
  skin(shell, [us.map((u) => edgeAt(u, 1).p.toArray()), inner.map((p) => p.toArray())], { closed: false, caps: false });
  skin(well, [inner.map((p) => p.toArray()), deep], { closed: false, caps: false });

  // ---- wheel wells: a half drum in each, closed inside
  for (const [k, a] of ARCH.entries()) {
    const n = full ? 14 : 11, xi = k ? 0.600 : 0.655, R = a.r + 0.004;
    const rows = range(-0.70, Math.PI + 0.70, n).map((t) => {
      const y = a.y + R * Math.sin(t), z = a.z + R * Math.cos(t), p = k ? onSide(rearAt, z, y, 11, 8, [6, REAR.U], REAR.V) : onSide(beltAt, z, y, NU - 5, 14, [NU - 9, NU - 1], NV - 1);
      return [[p.x - 0.015, y, z], [xi, y, z]];
    });
    skin(well, rows, { closed: false, caps: false });
    const hub = well.vert(xi, a.y, a.z, 1, 0, 0), rim = rows.map((r) => well.vert(...r[1], 1, 0, 0));
    for (let i = 1; i < rim.length; i++) well.tri(hub, rim[i], rim[i - 1]);
  }

  // ---- canopy: one black drop with its glass
  const can = new Sheet(canopyAt, canopyRows(full ? 13 : 7), range(1.24, -2.02, full ? 40 : 18));
  can.panel([[C.in, 1, 0], [C.head, 1, 0], [C.hidden, 1, 0]], half.glass, S);
  can.panel([[C.out, 1, 0], [C.rearSide, -1, 0], [C.cover, -1, 0], [C.hidden, 1, 0]], half.glass, S);
  can.panel([[C.in, -1, 0], [C.out, -1, 0], [C.hidden, 1, 0]], gloss, S);
  can.panel([[C.in, 1, 0], [C.head, -1, 0]], gloss, S);
  can.panel([[C.out, 1, 0], [C.rearSide, 1, 0]], gloss, S);
  can.panel([[C.out, 1, 0], [C.rearSide, -1, 0], [C.cover, 1, 0]], gloss, S);

  // ---- what stands on it and hangs under it
  const wing = bag(), neck = bag(), M = bag();
  buildMirrors(M, full ? 1 : 0, MIRROR);
  gloss.add(M.paint).add(M.gloss); satin.add(M.carbon); half.mirror.add(M.mirror);
  if (full) {
    const Q = 0.25, H = plain(half);
    for (const build of [buildSplitter, buildFloor, buildDiffuser, buildTail, buildPipe]) build(H, Q);
    // The coarse splitter starts below the nose: this closes the slit over it
    skin(satin, range(0, LIP_END, 16).map(lip).map((e) => [beside(e, -0.012, e.y + 0.012), beside(e, -0.034, lerp(e.y, e.up, 0.42))]), { closed: false, caps: false, ao: 0.4 });
    // and its corners rise off the floor
    skin(well, range(6, LIP_END, 7).map(lip).map((e) => [beside(e, 0, e.up), beside(e, -0.01, 0.090)]), { closed: false, caps: false, ao: 0.4 });
    buildFin(plain(one), Q);
    buildWing(plain(wing), Q, plain(neck));
  } else flat(half, one, wing, neck, deep);

  closeFloor(well);

  // ---- number plate
  const quad = (part, pts, nrm, uv) => part.quad(...pts.map((p, k) => part.vert(...p, ...nrm, ...(uv ? uv[k] : WHITE))));
  const { y } = PLATE_AT, z = PLATE_AT.z - (full ? 0 : 0.020), uv = [PLATE(0, 1), PLATE(1, 1), PLATE(1, 0), PLATE(0, 0)];
  quad(one.picture, [[0.165, y - 0.082, z], [-0.165, y - 0.082, z], [-0.165, y + 0.082, z], [0.165, y + 0.082, z]], [0, full ? 0.05 : 0.25, -1], uv); // (turned up a little: lite has only the sky to light it)

  // ---- lamps: strips a little wider than on the full car, or they fall between pixels
  const n = (k) => Math.max(3, Math.round(k * (full ? 1 : 0.4))), wide = full ? 1 : 1.8, up = full ? 0.003 : 0.010, back = V(0, 0, -1);
  const proud = full ? 0.003 : 0.020; // (the coarse skin of lite bulges over the lamp)
  const onNose = (x, y0, h) => { const p = onFace(x, y0), out = V().subVectors(onFace(x, y0, -0.01), p).normalize(); return { a: onFace(x, y0 - h, -proud), b: onFace(x, y0 + h, -proud), n: out }; };
  strip(half.drl, range(...LINE, n(16)).map((x) => onNose(x, brow(x) - 0.0095, 0.0050 * wide)));
  for (const x of EYES) strip(half.low, [-0.013, 0.013].map((d) => onNose(x + d, lerp(brow(x + d), lid(x + d), 0.60), 0.0075 * (full ? 1 : 1.3))));
  strip(half.indicator, range(...TURN, n(6)).map((x) => onNose(x, lid(x) + 0.0085, 0.0035 * wide)));
  // The hook astern, the short strokes inside it, and the bars; h: half its width
  const line = (part, pts, h, lift = 0.008 + up) => strip(part, pts.map((p, k) => {
    const t = V().subVectors(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]).setZ(0).normalize(), side = V(-t.y, t.x, 0).multiplyScalar(h), o = V().copy(p).addScaledVector(back, lift);
    return { a: V().addVectors(o, side), b: V().subVectors(o, side), n: back };
  }));
  line(half.tailEnd, range(0, 1, n(20)).map(hookAt), 0.0062 * wide);
  if (full) for (let k = 0; k < FEATHERS; k++) line(half.tail, feather(k), 0.0028, 0.005);
  for (const [part, bar] of [[half.brake, BRAKE], [half.reverse, REVERSE], [half.indicator, TURN_REAR]]) line(part, bar.map((p) => V(...p)), 0.0050 * wide);
  line(one.tail, [V(-0.056, RAIN.y, RAIN.z), V(0.056, RAIN.y, RAIN.z)], 0.007);

  // Seats, dash and driver as seen through the glass; from the seat there is a real cockpit
  const cabin = bag(), driver = bag(), { wheel: steering } = buildCabin(cabin, driver, full ? 1 : 0, shape, C);
  buildDriver(driver, full);
  return { half, one, moving: [[BONE.wing, wing], [BONE.extra, neck]], cabin, driver, steering };
}
