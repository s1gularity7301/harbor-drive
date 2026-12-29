// Everything dark under the skin: wheel wells, floor, sills, splitter, what lies deep behind
// mouth and hip intake, and the tail: a carbon hull like that of a boat, set into the paint,
// with a ribbed wall standing in it.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { box, loft, place, rectSection, skin } from '../../exterior/mesher.js';
import { pt } from '../../exterior/shape.js';
import { FLOOR, floorPan, wheelWell } from '../../exterior/under.js';
import { ARCH, edgeY, F, glowY, hipZ, hollowAt, MOUTH } from './body.js';
import { SHELF, turned } from './details.js';
import { arcEnd, arcOf, beltAt, beltV, NV, onSkin, shape, sideX, topY, vOfArc } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

// Bar that lies on the skin along places [s, height, depth]; section is [outward, across].
// scale(t): how much of its size it has there.
export function skinBar(part, path, rear, section, { scale = () => 1, ...opts } = {}) {
  const m = path.length - 1, pts = path.map(([s, y, depth]) => ({ ...onSkin(Math.max(s, 0), y, rear, depth) }));
  const frames = pts.map((p, k) => {
    const a = pts[Math.min(k + 1, m)], b = pts[Math.max(k - 1, 0)], t = V(a.x - b.x, a.y - b.y, a.z - b.z).normalize(), x = V(p.nx, p.ny, p.nz), f = scale(k / m);
    if (p.x < 1e-3) { x.x = 0; t.set(Math.sign(t.x), 0, 0); }
    x.addScaledVector(t, -x.dot(t)).normalize();
    return { o: V(p.x, p.y, p.z), x, y: V().crossVectors(t, x), sx: Array.isArray(f) ? f[0] : f, sy: Array.isArray(f) ? f[1] : f };
  });
  return loft(part, section, frames, opts);
}

// Rows of places round the car under the sill: each row a list of [inwards, height], by
// the station v; inwards from the edge of the paint.
const wide = pt();
const edgeAt = (v) => { // of the paint, with its direction outwards seen from above
  const e = beltAt(10, v, pt()), mid = v < 1e-6 || v > NV - 1 - 1e-6;
  beltAt(7, v, wide);
  const nx = mid ? 0 : wide.nx, l = Math.hypot(nx, wide.nz) || 1;
  return { x: e.x, y: e.y, z: e.z, nx: nx / l, nz: wide.nz / l };
};
export const inside = (e, d, y) => [Math.max(e.x - e.nx * d, 0), y, e.z - e.nz * d];
const under = (part, vs, row, opts) => skin(part, vs.map((v) => { const e = edgeAt(v); return row(e, v).map(([d, y]) => inside(e, d, y)); }), { closed: false, caps: false, ...opts });
// Open skin that turns its face towards `to`, whichever way round its rows are written
const face = (part, rows, to, opts) => {
  const r = rows.length >> 1, k = rows[0].length >> 1, at = (i, j) => V(...rows[clamp(i, 0, rows.length - 1)][clamp(j, 0, rows[0].length - 1)]);
  const n = at(r, k + 1).sub(at(r, k - 1)).cross(at(r + 1, k).sub(at(r - 1, k)));
  return skin(part, n.dot(V(...to)) < 0 ? rows.map((w) => [...w].reverse()) : rows, { closed: false, caps: false, ...opts });
};

// ---------------------------------------------------------------- the hull under the tail
// It begins flat behind the seats and runs up to a lip that goes round the tail inside the
// paint; at the corners the lip sweeps up under the points of the paint. Its surface is
// told by lines that flow like water from the floor (u 0) to the lip (u 1), s round the
// tail from its middle; the strakes stand along the same lines.
const D0 = -1.10, LIP = 0.385;
export const LAST = 1.485; // how far round the tail it goes
const softMin = (a, b) => -Math.log(Math.exp(-40 * a) + Math.exp(-40 * b)) / 40;
export const atBack = (s) => edgeAt(s < 1e-6 ? NV - 1 : vOfArc(arcEnd - s));
export const lipIn = (s) => 0.095 - 0.030 * smoothstep(0.45, 0.90, s) + 0.22 * smoothstep(1.02, 1.62, s) ** 1.4;
export const lipY = (e, s) => lerp(LIP, softMin(e.y - 0.060, 0.505), smoothstep(0.50, 0.92, s));
export const lip = (s) => { const e = atBack(s); return inside(e, lipIn(s), lipY(e, s)); };
const ramp = (z) => { const t = clamp((D0 - z) / 1.33, 0, 1); return FLOOR + (LIP - FLOOR) * (0.30 * t * t + 0.70 * t ** 3 * (4 - 3 * t)); };
export const TURN = 0.95; // up to here the lines begin across the floor; round the corner they begin behind the tyre
const bezier = (P, A, B, E) => (u) => { const w = 1 - u; return [0, 1, 2].map((k) => w ** 3 * P.getComponent(k) + 3 * w * w * u * A.getComponent(k) + 3 * w * u * u * B.getComponent(k) + u ** 3 * E.getComponent(k)); };
const fromFloor = (s) => {
  const E = V(...lip(s)), side = smoothstep(0.45, 1.0, s), P = V(0.465 * (s / TURN), FLOOR, D0), far = Math.abs(E.z - P.z);
  const T = V(0.20 * Math.min(s, 0.6), 0.34, -0.94).lerp(V(0.45, 0.85, -0.28), side).normalize();
  return [P, P.clone().setZ(P.z - 0.46 * far), E.clone().addScaledVector(T, -lerp(0.40 * far, 0.12, side)), E];
};
// The last of those lines from where it leaves the wheel behind, and the edge from there to the end of the lip
const corner = (() => {
  const [P, A, B, E] = fromFloor(TURN), whole = bezier(P, A, B, E), mix = (a, b, f) => a.clone().lerp(b, f);
  let lo = 0, hi = 1;
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (whole(m)[2] > -1.70) lo = m; else hi = m; }
  const ab = mix(A, B, lo), be = mix(B, E, lo), start = V(...whole(lo)), end = V(...lip(LAST)).add(V(-0.012, -0.045, 0.004));
  return { u: lo, start, out: mix(ab, be, lo).sub(start), back: be.sub(E), edge: bezier(start, V(0.530, start.y + 0.004, -1.725), V(0.625, lerp(start.y, end.y, 0.35), -1.765), end) };
})();
export const flowOf = (s) => {
  if (s <= TURN) return bezier(...fromFloor(s));
  const b = (s - TURN) / (LAST - TURN), P = V(...corner.edge(b)), E = V(...lip(s)), way = E.clone().sub(P);
  return bezier(P, P.clone().addScaledVector(corner.out, 1 - b).addScaledVector(way, 0.33 * b), E.clone().addScaledVector(corner.back, 1 - b).addScaledVector(way, -0.33 * b), E);
};
export const STRAKES = [0.205, 0.390, 0.565];
export const WALL = 0.070; // how far inside the lip the ribbed wall stands

export function buildHull({ carbon, satin, darkMetal, black, gloss, brake }, q) {
  const some = (n) => Math.max(3, Math.round(n * q)), S = [...range(0, 0.45, some(8)), ...range(0.45, TURN, some(16)).slice(1)], bend = range(TURN, LAST, some(14)), dim = (p) => lerp(0.30, 1, Math.max(smoothstep(-1.9, -2.40, p[2]), smoothstep(0.62, 0.78, p[0])));
  const after = range(corner.u, 1, some(14)), along = [...range(0, corner.u, some(6)).slice(0, -1), ...after]; // the two patches share their points
  face(carbon, S.map((s) => along.map(flowOf(s))), [0, -1, 0], { ao: dim });
  face(carbon, bend.map((s) => s > TURN ? range(0, 1, some(14)).map(flowOf(s)) : after.map(flowOf(s))), [0.5, -1, 0], { ao: dim });
  // Its lip, as thick as a finger, with a line of bare metal below, and the deck behind it
  const round = (list) => [...S, ...bend.slice(1)].map((s) => { const e = atBack(s), d = lipIn(s), y = lipY(e, s), side = smoothstep(0.5, 0.95, s); return list(side).map(([a, b]) => inside(e, d + a, y + b)); });
  face(darkMetal, round(() => [[0, 0], [-0.0014, 0.0032]]), [0, 0, -1]);
  face(satin, round(() => [[-0.0014, 0.0032], [-0.0004, 0.0070], [0.003, 0.0088], [0.009, 0.0085]]), [0, 0.5, -1], { ao: SHELF });
  turned(satin, 1, () => face(satin, round((side) => [[0.009, 0.0085], [0.016, lerp(0.007, 0, side)], [0.034, lerp(0.006, -0.028, side)], [WALL + 0.028, lerp(0.010, -0.040, side)]]), [0, 1, 0], { ao: (p, t, k) => SHELF * lerp(1, 0.6, k) }));
  // Its sides beside the wheel and behind it, up to where the wheel well ends
  const beside = range(-0.99, D0, 2).slice(0, -1).map((z) => [0.465, FLOOR, z]).concat(range(0, corner.u, some(8)).map(flowOf(TURN)));
  face(black, [beside, beside.map((p) => [p[0] + 0.002, 0.40, p[2]])], [1, 0, 0], { ao: 0.2 });
  const behind = range(0, 1, some(12)).map(corner.edge);
  face(black, [behind, behind.map((p) => [p[0] + 0.002, 0.42, p[2] + 0.004])], [0, 0, 1], { ao: 0.3 });

  // Strakes: thick where they leave the hull, sharp behind, cut in a curve
  const strake = (part, s, thick, drop, u0 = 0.16, cut = 0.10) => {
    const line = flowOf(s), side = range(0, 1, some(7)).map((g) => [g, Math.min(1, Math.sqrt(1 - (1 - Math.min(g / 0.07, 1)) ** 2) + 0.02)]); // from its lower edge up
    const rows = range(0, 1, some(18)).map((f) => {
      const roof = line(lerp(u0, 0.985, f))[1], foot = Math.min(roof - 0.002, lerp(FLOOR - 0.010, LIP - drop, Math.max((f - 0.25) / 0.75, 0) ** 1.35)), t = thick * lerp(1, 0.32, smoothstep(0.80, 1, f)) * smoothstep(-0.05, 0.12, f);
      // Its lower part ends earlier, but stays on the same line of the flow
      const at = (g, w) => {
        const u = lerp(u0, 0.985, f * (1 - cut * f ** 3 * (1 - g) ** 1.6)), [x, , z] = line(u), a = line(u - 0.012), b = line(u + 0.012), l = Math.hypot(b[0] - a[0], b[2] - a[2]);
        return [x - ((b[2] - a[2]) / l) * w * t / 2, lerp(foot, roof + 0.004, g), z + ((b[0] - a[0]) / l) * w * t / 2];
      };
      return [...side.map(([g, w]) => at(g, w)).reverse(), ...side.slice(1).map(([g, w]) => at(g, -w))];
    });
    const n = rows[0].length, last = rows.at(-1), half = (n - 1) / 2;
    // One skin for its outer side, one for its inner
    face(part, rows.map((r) => r.slice(0, half + 1)), [1, 0, 0], { ao: (p) => 0.45 + 0.55 * smoothstep(-1.7, -2.35, p[2]) });
    face(part, rows.map((r) => r.slice(half)), [-1, 0, 0], { ao: (p) => 0.35 + 0.50 * smoothstep(-1.7, -2.35, p[2]) });
    if (q > 0.4) face(darkMetal, range(0, half, half).map((k) => [last[k], last[n - 1 - k]]), [0, 0, -1]);
  };
  for (const s of STRAKES) strake(carbon, s, 0.011, 0.150);
  // Keel, with the rain light in its end
  const tall = (z) => lerp(0.118, 0.232, smoothstep(-1.75, -2.42, z)), half = (z) => 0.037 * smoothstep(-1.55, -2.15, z) + 0.002, centre = flowOf(0);
  const roof = (z) => { let lo = 0, hi = 1; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (centre(m)[2] > z) lo = m; else hi = m; } return centre(lo)[1]; };
  const END = lip(0)[2] + 0.022, keel = range(-1.58, END, some(10)).map((z) => { const w = half(z), y1 = roof(z) + 0.004, y0 = Math.min(tall(z), y1 - 0.004); return [[w, y1, z], [w, lerp(y0, y1, 0.5), z], [w, y0 + 0.010, z], [w - Math.min(0.008, w * 0.6), y0 + 0.001, z], [0, y0, z]]; });
  face(satin, keel, [1, 0, 0], { ao: 0.8 });
  const y0 = tall(END), y1 = roof(END), W = half(END), H = (y1 - y0) / 2, oval = (w, h, z) => range(0, Math.PI, some(12)).map((a) => [Math.abs(Math.sin(a)) ** 0.6 * w, (y0 + y1) / 2 + Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.6 * h, z]);
  face(gloss, [oval(W, H, END), oval(W - 0.003, H - 0.003, END - 0.0035), oval(W - 0.010, H - 0.012, END - 0.0035), oval(W - 0.011, H - 0.013, END + 0.006), oval(0, 0.001, END + 0.006)], [0, 0, -1]);
  const cells = q > 0.4 ? 5 : 1, tallCell = (2 * (H - 0.020)) / cells;
  for (let k = 0; k < cells; k++) box(brake, 2 * (W - 0.015), tallCell * 0.66, 0.008, place(0, y0 + 0.020 + tallCell * (k + 0.5), END + 0.002), 0.002);
}

// ---------------------------------------------------------------- the ribbed wall and the hollow round it
export const BRIDGE = 0.935; // where the blade meets the points of the paint
export const bridgeY = (s) => 0.578 + 0.014 * smoothstep(0.35, BRIDGE, s);
// An aerofoil `deep` long and `thick` high, its sharp end at 0, the round one inwards
const foil = (deep, thick, n) => {
  const up = range(0, 1, n).map((f) => { const a = (1 - Math.cos(f * Math.PI)) / 2, r = Math.min((1 - a) / 0.3, 1); return [-a * deep, (thick / 2) * Math.sqrt(r * (2 - r)) * lerp(0.36, 1, smoothstep(0, 0.6, a))]; });
  return [...up, ...up.slice(0, -1).map(([a, b]) => [a, -b * 0.8]).reverse()];
};
// The wall the ribs stand on: s round the tail from its middle, w from its foot (0) to its top (1)
const foot = (e, s) => lipY(e, s) + lerp(0.010, -0.040, smoothstep(0.5, 0.95, s));
// Under the light close to it, further round a hand higher than the edge of the paint, but never through the deck
const top = (e, s) => { const [x, , z] = inside(e, 0.10, 0); return Math.min((s < 1 ? Math.max(e.y, glowY(s) + 0.010) : e.y) + 0.105 * smoothstep(0.80, 1.05, s), topY(x, z) - 0.034); };
export const wallAt = (s, w, deep = 0) => { const e = atBack(s); return inside(e, lipIn(s) + WALL + 0.022 * Math.sin(Math.PI * w) + deep, lerp(foot(e, s), top(e, s) - 0.002, w)); };
export function buildHollow({ black, satin, louvre, carbon, darkMetal }, q) {
  const some = (n) => Math.max(2, Math.round(n * q)), stations = (n) => range(0, LAST, some(n));
  // Behind the ribs, and the ceiling from the edge of the paint to them
  face(black, stations(44).map((s) => range(0, 1, 4).map((w) => wallAt(s, w, q > 0.4 ? 0.026 : 0))), [0, 0, -1], { ao: 0.16 });
  face(black, stations(60).map((s) => {
    const e = atBack(s), y = top(e, s), free = smoothstep(0.78, 0.98, s), wall = lipIn(s) + WALL + 0.030;
    const p = onSkin(s, glowY(s) - 0.0142, true, 0.030); // on the sill that closes the lamp
    return [[p.x, Math.min(p.y, y - 0.004), p.z], inside(e, 0.022, lerp(y - 0.006, y - 0.030, free)), inside(e, lerp(0.070, 0.050, free), y + 0.004), inside(e, wall, y)];
  }), [0, -1, -0.5], { ao: 0.42 });
  if (q <= 0.4) return;
  // Ribs that lean outwards more and more, as the points of the paint do
  const up = q < 1 ? 2 : 4;
  for (let s = 0.0075; s < LAST - 0.115; s += 0.0155) {
    const path = range(0, 1, up).map((w) => V(...wallAt(s + 0.115 * smoothstep(0.05, 0.85, s) * (1 - w), w)));
    loft(louvre, [[0, -0.0011], [0, 0.0011], [-0.0022, 0.0024], [-0.026, 0.0024], [-0.026, -0.0024], [-0.0022, -0.0024]], path.map((o, k) => {
      const t = path[Math.min(k + 1, up)].clone().sub(path[Math.max(k - 1, 0)]).normalize(), e = atBack(s), N = V(e.nx, 0, e.nz);
      N.addScaledVector(t, -N.dot(t)).normalize();
      return { o, x: N, y: V().crossVectors(t, N) };
    }), { hard: true, caps: false, ao: 0.95 });
  }
  // Frames that carry the points of the paint, seen from behind and below
  for (const s of [0.99, 1.10, 1.21, 1.32, 1.43]) {
    const e = atBack(s), wall = lipIn(s) + WALL + 0.02, y = top(e, s), t = [-e.nz, 0, e.nx], n = some(8);
    const rows = [-0.0025, 0.0025].map((c) => range(0, 1, n).map((f) => { const d = lerp(0.016, wall, f); return [[d, y + 0.002], [d, lerp(e.y + 0.006, e.y - 0.030, f) + 0.055 * Math.sin(Math.PI * f)]].map(([a, h]) => { const p = inside(e, a, h); return [p[0] + t[0] * c, p[1], p[2] + t[2] * c]; }); }));
    face(satin, rows[0], [-t[0], 0, -t[2]], { ao: 0.7 });
    face(satin, rows[1], t, { ao: 0.7 });
    face(darkMetal, rows[0].map((r, k) => [r[1], rows[1][k][1]]), [0, -1, 0], { ao: 0.8 });
  }
  // One blade from point to point; the pipes lie on it, the plate hangs under it
  const wing = range(BRIDGE, 0, some(34)).map((s) => { const e = atBack(s), t = smoothstep(0.62, BRIDGE, s), a = Math.atan2(e.nx, -e.nz) * lerp(1, 0.55, t); return { o: V(...inside(e, lerp(0.052, 0.020, t), bridgeY(s) + 0.004 * t)), x: V(Math.sin(a), 0, -Math.cos(a)), y: V(0, 1, 0), sx: lerp(1, 0.55, t) }; });
  turned(satin, 1, () => loft(satin, foil(0.115, 0.0125, some(8)), wing, { caps: false, ao: SHELF }));
  loft(darkMetal, [[0.0016, -0.0016], [0.0016, 0.0016], [-0.002, 0.0024], [-0.002, -0.0024]], wing, { hard: true, caps: false });
}

// ---------------------------------------------------------------- splitter, sills, floor
export function buildFloor({ black, satin, carbon, darkMetal, louvre }, q) {
  const some = (n) => Math.max(2, Math.round(n * q)), vz = (z) => beltV(10, { z }), chin = vz(ARCH[0].z + 0.345);
  const z0 = 0.985, z1 = -0.958, flank = range(z0, z1, some(40)).map(vz), nose = range(0, chin, some(40));
  // Floor, a hand inside the paint
  const inner = (u, v, o) => { const e = edgeAt(v), p = inside(e, 0.075, 0); beltAt(u, v, o); o.x = p[0]; o.z = p[2]; return o; };
  floorPan({ ...shape, beltAt: inner, beltV: (u, at) => beltV(10, at) }, black, ARCH, { end: D0, row: 10 });
  // Sill: a dark gap under the paint, then a hollow face that runs out into an edge. Near the
  // wheels it comes up to the paint and carries it.
  const free = (z) => lerp(0.35, 1, smoothstep(0, 0.16, z0 - z) * smoothstep(0, 0.16, z - z1)), low = 0.131;
  under(black, flank, (e) => { const k = free(e.z); return [[0.010, e.y + 0.018], [0.046 * k, e.y + 0.006], [0.056 * k, e.y - 0.016]]; }, { ao: (r, t, k) => 0.35 - 0.25 * k });
  under(satin, flank, (e) => { const k = free(e.z), y = e.y - 0.016; return [[0.056 * k, y], [0.061 * k, lerp(y, low, 0.30)], [0.060 * k, lerp(y, low, 0.58)], [0.050 * k, lerp(y, low, 0.82)], [0.034 * k, low + 0.004], [0.032 * k, low], [0.036 * k, low - 0.004], [0.078, FLOOR + 0.0005]]; }, { ao: (r, t, k) => lerp(0.45, 1, smoothstep(0.05, 0.6, k)) });
  // Blades along the ground, their outer edge turned up, with a thin line of light on it
  const line = (vs, at) => vs.map((v) => { const e = edgeAt(v), { d, y, w = 1 } = at(e, v); return { o: V(...inside(e, d, y)), x: V(e.nx, 0, e.nz), y: V(0, -1, 0), sx: w }; });
  const skirt = line(range(0.955, -0.925, some(44)).map(vz), (e) => { const ahead = smoothstep(0.80, 0.955, e.z), aft = smoothstep(-0.72, -0.925, e.z); return { d: 0.004 + 0.008 * ahead - 0.010 * aft, y: 0.112 + 0.052 * aft ** 1.8, w: 1 - 0.3 * aft }; });
  loft(satin, [[0, -0.0120], [0.0012, 0.0010], [-0.006, 0.0045], [-0.12, 0.0070], [-0.12, -0.0010], [-0.018, -0.0022], [-0.0036, -0.0120]], skirt, { hard: true });
  if (q > 0.4) loft(darkMetal, [[0.0004, -0.0136], [0.0004, -0.0116], [-0.0040, -0.0116], [-0.0040, -0.0136]], skirt, { hard: true });
  // The splitter shows a finger's breadth beyond the lower lip; under it, it falls to the floor
  const y = 0.146, lipOf = pt();
  const reach = (e, v) => { // how far inside the edge of the paint it begins: less than nothing
    beltAt(9.25, v, lipOf); beltAt(7, v, wide);
    const out = (p) => (p.x - e.x) * e.nx + (p.z - e.z) * e.nz;
    return -Math.min(out(lipOf) + 0.025, out(wide) - 0.016 * smoothstep(chin - 3, chin, v));
  };
  const heel = (e) => Math.min(0.008 + (e.y - y) * 0.75, 0.066); // where the chin meets it
  const rows = (part, list, opts) => turned(part, 1, () => under(part, nose, list, opts));
  rows(satin, (e, v) => { const r = reach(e, v); return [[heel(e) + 0.012, y + 0.0055], [r + 0.0035, y + 0.0030]]; }, { ao: (p, t, k) => lerp(0.45, 0.8, k) });
  rows(satin, (e, v) => { const r = reach(e, v); return [[r + 0.0035, y + 0.0030], [r, y + 0.0008], [r, y - 0.0026], [r + 0.005, y - 0.0055]]; });
  const belly = (e, v) => { const r = reach(e, v), k = smoothstep(chin - 2, chin, v); return [[r + 0.005, y - 0.0055], [r + lerp(0.030, 0.014, k), lerp(y - 0.0085, FLOOR - 0.0015, k)], [0.077, FLOOR + 0.0005 - 0.002 * k]]; }; // ahead of the tyre it hides the edge of the wheel well
  rows(satin, belly, { ao: 0.6 });
  // From the lip a chin in carbon leans back to it and closes the front
  rows(carbon, (e) => { const h = heel(e), top = e.y - 0.002; return [[0.004, e.y + 0.012], [0.008, top], [lerp(0.008, h, 0.42), lerp(top, y, 0.36)], [lerp(0.008, h, 0.78), lerp(top, y, 0.72)], [h, y + 0.004]]; }, { ao: (p, t, k) => lerp(0.5, 1, smoothstep(0.1, 0.6, k)) });
  // Its ends stand up as fences ahead of the wheels
  const ends = range(chin - 3.1, chin, some(12)), fence = line(ends, (e, v) => ({ d: reach(e, v) + 0.002, y: 0 }));
  fence.forEach((f, k) => { const room = edgeAt(ends[k]).y - 0.026 - y, h = 0.004 + Math.min(0.066, room) * smoothstep(0, 0.9, k / (fence.length - 1)) ** 1.5; f.o.y = y - 0.002 + h / 2; f.sy = h; });
  loft(satin, rectSection(0.0055, 1), fence, { hard: true });
  // and a wall behind them closes the corner towards the tyre
  { const e = edgeAt(chin), low = belly(e, chin), r = reach(e, chin), h = y + 0.002 + fence.at(-1).sy, plan = [[r + 0.001, y - 0.004, h], ...low.map(([d, f], k) => [d, f, lerp(h, e.y + 0.010, [0.1, 0.3, 1][k])])], wallOf = (dz) => [1, 2].map((k) => plan.map((p) => { const [a, b, c] = inside(e, p[0], p[k]); return [a, b, c + dz]; })); face(satin, wallOf(0.002), [0, 0, 1], { ao: 0.7 }); face(satin, wallOf(-0.002), [0, 0, -1], { ao: 0.45 }); }
  // Two fins a side stand between splitter and chin
  if (q > 0.4) for (const s of [0.52, 0.80]) {
    const v = vOfArc(s), e = edgeAt(v), r = reach(e, v) + 0.010, h = heel(e), toe = 0.10, l = e.nz - toe * e.nx, long = (h - r) / l + 0.004, F0 = inside(e, r, 0);
    const side = [-0.0022, 0.0022].map((c) => range(0, 1, some(9)).map((f) => { const d = r + f * long * l, high = Math.min(lerp(y + 0.010, e.y - 0.001, (1 - (1 - clamp((d - r) / (0.004 - r), 0, 1)) ** 2) ** 0.8), d > 0.008 ? lerp(e.y - 0.002, y + 0.004, (d - 0.008) / (h - 0.008)) + 0.004 : 1); return [y + 0.001, high].map((a) => [F0[0] + toe * f * long + c, a, F0[2] - f * long]); }));
    face(louvre, side[1], [1, 0, 0], { ao: 0.9 });
    face(louvre, side[0], [-1, 0, 0], { ao: 0.75 });
    face(louvre, side[0].map((p, k) => [p[1], side[1][k][1]]), [0, 1, 0.3]);
    face(louvre, [side[0][0], side[1][0]], [0, 0, 1]);
  }
}

// ---------------------------------------------------------------- the hip intake
// Between the hollow of the door and the inside of the hip: one strong upright vane that
// follows the edge of the hip, behind it a mesh and the edge of a radiator.
export function buildIntake({ black, mesh, carbon, darkMetal }, rough, q) {
  const some = (n) => Math.max(2, Math.round(n * q)), o = pt();
  rough.panel([[(p) => edgeY(Math.max(p.z, -0.86)) + 0.02 - p.y, 1, 0], [(p) => -0.80 - p.z, 1, 0], [(p) => p.z + 1.0, 1, 0], [(p) => p.u - 4, 1, 0], [F.scoop, -1, -0.004]], black, { offset: -0.030, flip: true, edges: false, ao: 0.15 });
  const bed = (z, y) => { const v = beltV(7, { z }); let lo = 4.2, hi = 10; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (hollowAt(m, v, o).y > y) lo = m; else hi = m; } return o.x; };
  const across = (z, y, f) => lerp(bed(z, y), sideX(z, y) - 0.026, f), up = range(0.325, 0.765, some(16));
  const grid = (z, dz) => up.map((y) => range(0, 1, 2).map((f) => [across(z, y, f), y, z + dz]));
  face(mesh, grid(-0.955, 0), [0, 0, 1], { ao: 0.55 });
  face(black, grid(-0.955, -0.028), [0, 0, 1], { ao: 0.08 });
  if (q <= 0.4) return;
  for (const y of range(0.335, 0.735, some(18))) loft(darkMetal, rectSection(0.004, 0.018), [0, 1].map((f) => ({ o: V(across(-0.955, y, f), y, -0.972), x: V(0, 1, 0), y: V(0, 0, 1) })), { hard: true, caps: false, ao: 0.4 });
  const loops = range(0.322, 0.762, some(17)).map((y) => {
    const nose = hipZ(y) + 0.070, chord = 0.105, side = range(0, 1, some(7)).map((f) => (1 - Math.cos(f * Math.PI)) / 2), thick = (a) => 0.0052 * Math.sqrt(Math.min(a / 0.22, 1) * (2 - Math.min(a / 0.22, 1))) * (1 - 0.8 * smoothstep(0.3, 1, a)) + 0.0004;
    const top = smoothstep(0.66, 0.762, y), x0 = across(nose, y, lerp(0.40, 0.30, top)), x1 = across(nose - chord, y, lerp(0.68, 0.50, top)), at = (a, w) => [lerp(x0, x1, a ** 1.3) + w * thick(a), y, nose - chord * a];
    return [...side.map((a) => at(a, 1)), ...side.slice(1, -1).reverse().map((a) => at(a, -1))];
  });
  const out = loops.map((l) => l.slice(0, some(7) + 1)), back = loops.map((l) => [...l.slice(some(7)), l[0]]);
  face(carbon, out, [1, 0, 0.3]);
  face(carbon, back, [-1, 0, 0], { ao: 0.5 });
  loft(darkMetal, rectSection(0.004, 0.0035), loops.map((l) => ({ o: V(l[0][0], l[0][1], l[0][2] + 0.0012), x: V(0, 0, 1), y: V(1, 0, 0) })), { hard: true, caps: false });
}

export function buildStructure(half, { rough }, q = 1) {
  const some = (n) => Math.max(2, Math.round(n * q)), { black, mesh, darkMetal } = half;
  wheelWell(shape, black, darkMetal, ARCH[0], 0.60, true, q);
  wheelWell(shape, black, darkMetal, ARCH[1], 0.47, false, q);
  buildFloor(half, q);
  buildIntake(half, rough, q);
  buildHull(half, q);
  buildHollow(half, q);

  // ---- deep behind the mouth, where its walls end: a mesh, then a radiator
  const ys = MOUTH.map((m) => m[1]), y0 = Math.min(...ys) - 0.015, y1 = Math.max(...ys) + 0.055, p = pt();
  const level = (s, y, d) => { onSkin(s, (y0 + y1) / 2 - 0.02, false, 0, p); const l = s < 1e-6 ? p.nz : Math.hypot(p.nx, p.nz), nx = s < 1e-6 ? 0 : p.nx / l; return { o: V(Math.max(p.x - nx * d, 0), y, p.z - (p.nz / l) * d), x: V(nx, 0, p.nz / l), y: V(0, -1, 0) }; };
  const wall = (part, d, ao) => face(part, range(0, 0.93, some(24)).map((s) => [y0, y1].map((y) => level(s, y, d).o.toArray())), [0, 0, 1], { ao });
  wall(mesh, 0.098, 1);
  wall(black, 0.160, 0.10);
  if (q > 0.4) for (const y of range(y0 + 0.016, y1 - 0.016, 6)) loft(darkMetal, rectSection(0.016, 0.0055), range(0, 0.92, some(11)).map((s) => level(s, y, 0.134)), { hard: true, caps: false, ao: 0.4 });
}
