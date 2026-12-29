// Everything dark below and behind the paint: splitter, sills, floor, diffuser, the layers of
// the tail, what stands deep in the openings, wheel wells with their suspension. All of it is
// folded from flat sheets like the skin above, so the edges stay sharp and catch the light.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { box, framesAlong, loft, ngon, place, rectSection, Sheet, skin, tube } from '../../exterior/mesher.js';
import { FLOOR } from '../../exterior/under.js';
import { ARCH, F, range } from './body.js';
import { LOWER, UPPER } from './lamps.js';
import { flankAt, foldAt, foldS, hipAt, noseAt, noseSkin, topY, track, upperAt } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const halfWidth = (z) => foldAt(foldS(z))[0];

// ---------------------------------------------------------------- folded sheets
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const middle = (ps) => [0, 1, 2].map((c) => ps.reduce((s, p) => s + p[c], 0) / ps.length);
const between = (a, b, t) => a.map((c, k) => lerp(c, b[k], t));

// Flat faces between rows of corners [x, y, z]. Which way they look comes out of the shape:
// away from its middle, or for an open sheet towards `side` (a direction or a function)
function faces(part, rows, closed, ao, side) {
  const n = rows[0].length, list = [];
  let along = 0, sum = 0;
  for (let r = 0; r + 1 < rows.length; r++) {
    const A = rows[r], B = rows[r + 1], c = closed && middle([...A, ...B]), step = Math.hypot(...minus(B[0], A[0]));
    let across = 0;
    for (let k = 0; k < (closed ? n : n - 1); k++) {
      const q = [A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], N = cross(minus(q[2], q[0]), minus(q[3], q[1])), w = Math.hypot(...minus(q[1], q[0]));
      sum += dot(N, closed ? minus(middle(q), c) : side.call ? side(q[0]) : side);
      if (Math.hypot(...N) > 1e-9) list.push([q, N, [[across, along], [across + w, along], [across + w, along + step], [across, along + step]]]);
      across += w;
    }
    along += step;
  }
  const s = sum < 0 ? -1 : 1;
  for (const [q, N, uv] of list) {
    const l = Math.hypot(...N) * s, ids = q.map((p, k) => part.vert(...p, N[0] / l, N[1] / l, N[2] / l, ...uv[k], ao.call ? ao(p) : ao));
    part.quad(...(s > 0 ? ids : ids.reverse()));
  }
}
export const sheet = (part, rows, side, ao = 1) => faces(part, rows, false, ao, side);
export function solid(part, loops, { caps = true, ao = 1 } = {}) {
  faces(part, loops, true, ao);
  if (caps) for (const [L, next] of [[loops[0], loops[1]], [loops.at(-1), loops.at(-2)]]) {
    const c = middle(L), a = minus(c, middle(next)), l = Math.hypot(...a) || 1, N = a.map((x) => x / l);
    const turn = L.reduce((t, p, k) => t + dot(cross(minus(p, c), minus(L[(k + 1) % L.length], c)), a), 0) > 0;
    const put = (p) => part.vert(...p, ...N, p[0], p[1], ao.call ? ao(p) : ao), mid = put(c), ring = L.map(put);
    ring.forEach((id, k) => { const next = ring[(k + 1) % ring.length]; if (turn) part.tri(mid, id, next); else part.tri(mid, next, id); });
  }
}
// Level direction away from the car at each corner of a path seen from above, long enough
// that a strip keeps its width round the corners. A path that starts in the middle is mirrored.
const outward = (path) => path.map((p, k) => {
  const way = (a, b) => { const x = b[0] - a[0], z = b[2] - a[2], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
  let a = k ? way(path[k - 1], p) : null, b = k < path.length - 1 ? way(p, path[k + 1]) : null;
  const other = ([x, z]) => (Math.abs(p[0]) < 1e-6 ? [x, -z] : [x, z]);
  a ??= other(b); b ??= other(a);
  const t = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(...t), c = (t[0] * a[0] + t[1] * a[1]) / l, s = Math.sign(t[1] * p[0] - t[0] * p[2]) / (l * c);
  return [t[1] * s, -t[0] * s];
});
// Bar along a path of corners; section: [outwards, up]
export function bar(part, section, path, opts) {
  const n = outward(path);
  solid(part, path.map((p, k) => (section.call ? section(k) : section).map(([a, b]) => [p[0] + n[k][0] * a, p[1] + b, p[2] + n[k][1] * a])), opts);
}
const moved = (path, out, up = 0) => { const n = outward(path); return path.map((p, k) => [p[0] + n[k][0] * out, p[1] + up, p[2] + n[k][1] * out]); };
const lineOf = (path, a, c) => track(path.map((p) => [p[a], p[c]]));

export function buildStructure(half, sheets, q = 1) {
  const some = (n) => Math.max(2, Math.round(n * q));
  for (const [a, inner, front] of [[ARCH[0], 0.56, true], [ARCH[1], 0.47, false]]) wheelWell(half, a, inner, front, q);
  const row = (z, x) => [[x, FLOOR, z], [0, FLOOR, z]], wide = (z) => halfWidth(z) - 0.10;
  sheet(half.well, [...[2.12, 1.95, 1.80, 1.74].map((z) => row(z, wide(z) - 0.04)), row(1.735, 0.56), row(0.985, 0.56), ...[0.98, 0.5, 0, -0.5, -0.96].map((z) => row(z, wide(z))), row(-0.965, 0.47), row(-1.47, 0.47)], [0, -1, 0], 0.35);
  buildNose(half, some);
  buildSides(half, some);
  buildTail(half, some);
  buildDiffuser(half);
}

// ---------------------------------------------------------------- nose
// The splitter repeats the V of the leading edge: [station on the fold, how far from the foot
// of the nose to its leading edge]
const LIP = [[0, 0.90], [foldS(2.12), 0.90], [foldS(2.035), 0.93], [foldS(1.80), 1.16], [foldS(1.715), 1.20]];
const TOP = 0.146; // of the plate; the fangs of the nose end on it
export const SPLITTER = LIP.map(([s, f]) => { const a = noseAt(1, s), b = foldAt(s); return [Math.max(0, lerp(a[0], b[0], f)), TOP, lerp(a[2], b[2], f)]; });

function buildNose({ satin, carbon, black, mesh, cast, darkMetal }, some) {
  // 23 mm thick, with a bright sliver along the edge and a flat top that is the floor of the ducts
  bar(carbon, [[-0.0010, -0.013], [0, -0.0105], [0, -0.0065], [-0.014, 0], [-0.075, 0], [-0.075, -0.023], [-0.012, -0.020]], SPLITTER, { ao: 0.95 });
  bar(darkMetal, [[0.0010, -0.0105], [0.0010, -0.0078], [-0.002, -0.0070], [-0.002, -0.0110]], SPLITTER);
  sheet(satin, [moved(SPLITTER, -0.074, -0.0004), SPLITTER.map(([x], k) => [x * 0.94, TOP - 0.0004, 1.72 - 0.004 * k])], [0, 1, 0], (p) => lerp(0.35, 0.9, smoothstep(1.78, 2.05, p[2] + 0.2 * p[0])));
  // Fence at each end: a dark tooth that meets the outer fang from below
  const at = lineOf(SPLITTER.slice(2), 2, 0), tooth = (z, y, w) => { const x = at(z) - 0.012, l = 0.10 * (y - TOP); return [[x + w - l, y, z], [x + w, TOP - 0.004, z], [x - w, TOP - 0.004, z], [x - w - l, y, z]]; };
  solid(carbon, [[1.905, TOP + 0.001, 0.0015], [1.835, 0.196, 0.003], [1.790, 0.212, 0.0035], [1.745, 0.196, 0.0035], [1.722, TOP + 0.004, 0.003]].map((a) => tooth(...a)), { ao: 0.9 });

  // Mesh behind the openings, a radiator with its rows of tubes behind that
  // both keep clear of the bonnet, which is thin at the leading edge
  const S1 = foldS(1.70), low = (x, y, z) => Math.min(y, topY(x, z) - 0.024), o = {};
  const deep = (d) => new Sheet((u, v, p) => { noseSkin(u, v, p); p.x = Math.max(0, p.x - p.nx * d); p.z -= p.nz * d; p.y = low(p.x, p.y - p.ny * d, p.z); }, range(0, 1, some(12)), range(0, S1, some(46)), (p) => [p.x, p.y]);
  const skinned = (field) => (p) => field(noseSkin(p.u, p.v, o)), bare = { edges: false }, arch = [skinned(F.archF), 1, 0.02], net = deep(0.112);
  for (const field of [F.mouth, F.duct]) net.panel([[skinned(field), 1, -0.014], arch], mesh, { ...bare, ao: 0.8 });
  deep(0.150).panel([arch], black, { ...bare, ao: 0.12 });
  const inside = (s, y, d) => {
    let a = 0, b = 1;
    for (let k = 0; k < 18; k++) { const m = (a + b) / 2; if (noseAt(m, s)[1] > y) a = m; else b = m; }
    const p = noseSkin(a, s, {});
    const x = Math.max(0, p.x - p.nx * d), z = p.z - p.nz * d;
    return [x, low(x, p.y - p.ny * d, z), z];
  };
  for (const y of range(0.165, 0.435, some(14))) {
    bar(cast, [[0, -0.0022], [0, 0.0022], [-0.010, 0.0022], [-0.010, -0.0022]], range(0, S1 * 0.96, 7).map((s) => inside(s, y, 0.134)), { caps: false, ao: 0.42 });
  }
  sheet(black, range(0, S1, some(12)).map((s) => { const p = inside(s, 0.150, 0.148); return [[p[0], p[1] + 0.012, p[2]], [p[0], FLOOR, p[2] - 0.01]]; }), [0, 0, 1], 0.1);
  // From the plate up to the foot of the mesh
  sheet(satin, range(0, S1, some(12)).map((s) => { const a = noseAt(1, s), b = inside(s, 0.150, 0.116); return [[a[0], TOP, a[2]], b]; }), [0, 1, 0.3], (p) => (p[1] < 0.15 ? 0.7 : 0.25));
}

// ---------------------------------------------------------------- sides
// Skirt, from the front: it follows the waist in three straight runs
export const SKIRT = [[0.962, 0.132, 0.945], [0.946, 0.126, 0.800], [0.914, 0.122, 0.280], [0.958, 0.124, -0.600], [0.984, 0.168, -0.945]];
function buildSides({ satin, carbon, darkMetal, mesh, black, cast }, some) {
  // Folded in under the foot of the flank, out again to the blade
  const blade = lineOf(SKIRT, 2, 0), up = lineOf(SKIRT, 2, 1);
  sheet(satin, [0.970, 0.780, 0.530, 0.280, 0, -0.300, -0.600, -0.780, -0.958].map((z) => {
    const [x, y] = flankAt(5, -z), y1 = up(z);
    return [[x + 0.001, y + 0.006, z], [x - 0.012, y - 0.004, z], [x - 0.050, lerp(y1, y, 0.50), z], [Math.min(x - 0.030, blade(z) - 0.075), y1 + 0.008, z]];
  }), [1, 0.1, 0], (p) => 0.5 + 0.45 * smoothstep(0.13, 0.24, p[1]));
  bar(carbon, (k) => [[0, -0.004], [0, 0.001], [-0.020, 0.0065], [-0.150, 0.0085], [-0.150, -0.0085], [-0.016, -0.0085]].map(([a, b]) => (k ? [a, b] : [a * 0.6 - 0.060, b * 0.7])), SKIRT);
  bar(darkMetal, (k) => [[0.0010, -0.0035], [0.0010, 0.0005], [-0.002, 0.0010], [-0.002, -0.0040]].map(([a, b]) => [a - (k ? 0 : 0.060), b]), SKIRT);
  // Its rear end stands up before the wheel and carries the line on into the hip
  solid(carbon, [[-0.640, 0.004], [-0.800, 0.062], [-0.925, 0.146], [-0.950, 0.150]].map(([z, h], k) => {
    const x = blade(z) - 0.016, y = up(z), w = [0.0015, 0.0035, 0.0035, 0.002][k];
    return [[x + w - 0.10 * h, y + h, z], [x + w, y - 0.002, z], [x - w, y - 0.002, z], [x - w - 0.10 * h, y + h, z]];
  }), { ao: 0.9 });
  // End of the side intake: mesh, and the cooler behind it, leaning with the wheel well
  const back = (d) => range(0.38, 0.86, some(8)).map((y) => range(0.965, 0.70, some(6)).map((x) => [x, y, lerp(-0.945, -1.035, smoothstep(0.38, 0.66, y)) + 0.10 * (0.965 - x) - d]));
  skin(mesh, back(0), { closed: false, caps: false, ao: 0.8 });
  sheet(black, back(0.035), [0, 0, 1], 0.10);
  sheet(black, [-0.84, -1.04].map((z) => [[0.62, 0.900, z], [0.62, 0.780, z]]), [1, 0, 0], 0.10); // else the engine shows through the upper corner
  for (const y of range(0.40, 0.84, some(20))) box(cast, 0.27, 0.0045, 0.010, place(0.832, y, lerp(-0.945, -1.035, smoothstep(0.38, 0.66, y)) - 0.012, 0, 0.36, 0), 0.0005, 0.35);
}

// ---------------------------------------------------------------- tail
// Inner edge of the paint: over the top from the middle to the corner, then down to the tip of
// the claw, and on along the claw's lower edge to the wheel arch
const at = (skin, u, v) => { const p = skin(u, v, {}); return Array.isArray(p) ? p : [p.x, p.y, p.z]; };
export const LID = range(0, 4, 16).map((u) => at(upperAt, u, 2)), SIDE = range(0, 1, 10).map((u) => hipAt(u, 2)), CLAW = [1, 1.1, 1.2, 1.5, 1.8, 2].map((u) => hipAt(u, 2));
const rimX = lineOf(SIDE, 1, 0), rimZ = lineOf(SIDE, 1, 2), TIP = CLAW[0];
// How the light lines run in depth, and behind them the back of the recess
const lamps = UPPER.filter((p, k) => !k || p[2] < UPPER[k - 1][2]);
const lineZ = track([[0, lamps[0][2] + 0.020], ...lamps.map((p) => [p[0], p[2]])]);
const back = (x, y) => Math.max(lineZ(x) + 0.080, rimZ(y) + 0.050 - 0.4 * Math.max(0, rimX(y) - x));

// Blade from claw to claw, with the step of the lamps in it: [x, y, z] of its rear edge
export const BLADE = [[0, 0.584, -2.126], [0.300, 0.584, -2.138], [0.415, 0.610, -2.140], [TIP[0] + 0.030, TIP[1] + 0.002, TIP[2] - 0.008]];
// Upper edge of the diffuser: it closes the tail below and runs forward to the wheel arch
const RIM = [[0, 0.386, -2.118], [0.560, 0.386, -2.164], [0.800, 0.374, -2.088], [0.922, 0.356, -1.870], [0.938, 0.348, -1.795]];
const rimAt = track([...RIM.slice(0, 3).map((p) => [p[0], p[2]]), [0.94, -1.90]]);

function buildTail({ louvre, black, mesh, satin, carbon, darkMetal }, some) {
  // Recess: walls behind the paint, mesh across, dark behind it
  const inX = (p) => [-p[0], 0.75 - p[1], -0.1];
  sheet(louvre, LID.map((p) => [p, [p[0], p[1] + 0.003, Math.min(p[2] + 0.02, back(p[0], 0.90))], [p[0], p[1] + 0.003, back(p[0], 0.90) + 0.034]]), inX, (p) => 0.15 + 0.4 * smoothstep(-2.10, -2.2, p[2]));
  sheet(louvre, SIDE.map((p) => [p, [p[0] + 0.004, p[1], p[2] + 0.02], [p[0] + 0.004, p[1], back(p[0], p[1]) + 0.034]]), inX, (p) => 0.15 + 0.4 * smoothstep(-2.10, -2.2, p[2]));
  const grid = (d, ny, nx, side = 0.006) => range(0.602, 0.912, ny).map((y) => range(0, 1, nx).map((f) => { const x = f * (rimX(clamp(y, TIP[1], 0.908)) + side); return [x, y, back(x, y) + d]; }).reverse());
  skin(mesh, grid(0.010, some(12), some(18)), { closed: false, caps: false, ao: 0.75 });
  // At the corner one would look out through the slot of the lamp, inside the light line
  sheet(black, [0.850, 0.889].map((x) => [[x, topY(x, -2.225) - 0.010, -2.225], [x, 0.845, -2.225]]), [0, 0, -1], 0.10);
  skin(black, grid(0.030, some(5), some(8), 0.035), { closed: false, caps: false, ao: 0.08 });
  // Ribs before the mesh: each repeats the step of the two light lines, further out the lower it lies
  const [U0, U1, L0, L1] = [UPPER[1], UPPER[2], LOWER[1], LOWER[2]], d = (U0[1] - L0[1]) / 2;
  for (let k = 3; k >= -7; k--) {
    const f = -k / 2, y0 = U0[1] + k * d, x0 = lerp(U0[0], L0[0], f), x1 = lerp(U1[0], L1[0], f), y1 = lerp(U1[1], L1[1], f);
    if (y0 < 0.60) break;
    const line = track([[0, y0], [x0, y0], [x1, y1], [1.1, y1 + 0.10 * (1.1 - x1)]]), path = [];
    const roof = y1 > 0.905 ? lerp(x0, x1, (0.905 - y0) / (y1 - y0)) : 1; // those near the lid run into it
    for (const x of [...new Set([0, 0.15, x0 / 2 + 0.075, x0 - 0.05, x0, Math.min(x1, roof), (x1 + 0.87) / 2, 0.80, 0.84, 0.88, ...(k < -3 ? [0.50, 0.62, 0.70, 0.75] : [])])].sort((a, b) => a - b)) {
      const y = line(x);
      if (x > roof || x > rimX(clamp(y, TIP[1], 0.908)) + 0.02) break;
      path.push([x, y, back(x, y) - 0.043]);
    }
    if (path.length < 2) continue;
    bar(louvre, [[0, -0.0022], [0, 0.0012], [-0.034, 0.0075], [-0.034, 0.0040]], path, { ao: 0.9 });
    bar(darkMetal, [[0.0008, -0.0020], [0.0008, 0.0008], [-0.002, 0.0012], [-0.002, -0.0022]], path);
  }
  // Posts that hold them
  const onBlade = lineOf(BLADE, 0, 1);
  for (const x of [0.360, 0.600]) solid(louvre, range(onBlade(x) + 0.004, x < 0.5 ? 0.905 : 0.780, 4).map((y) => { const z = back(x, y) - 0.036; return [[x - 0.0025, y, z], [x + 0.0025, y, z], [x + 0.0025, y, z + 0.034], [x - 0.0025, y, z + 0.034]]; }), { caps: false, ao: 0.6 });

  // Blade, and the shelf that closes the gap between it and the recess
  bar(carbon, [[0, -0.0020], [0, 0.0020], [-0.013, 0.0070], [-0.085, 0.0105], [-0.085, -0.0070], [-0.012, -0.0070]], BLADE);
  bar(darkMetal, [[0.0010, -0.0018], [0.0010, 0.0018], [-0.002, 0.0026], [-0.002, -0.0026]], BLADE);
  bar(louvre, [[0, 0], [0, 0.0170], [-0.010, 0.0200], [-0.010, 0]], [0, 0.300, 0.415, 0.640, rimX(TIP[1]) + 0.004].map((x) => [x, onBlade(x), back(x, onBlade(x) + 0.012) - 0.003]), { ao: 0.7 }); // the mesh stands in it
  sheet(black, [moved(BLADE, -0.08), BLADE.map(([x]) => [x, 0.604, back(x, 0.61) + 0.045])], [0, 1, 0], 0.2);

  // Below it the board that carries the plate; its sides fold away into the channels
  const top = [[0, 0.598, -2.098], [0.235, 0.598, -2.104], [0.400, 0.600, -2.030], [0.500, 0.600, -1.930], [0.535, 0.600, -1.795]];
  const low = [[0, 0.380, -2.110], [0.250, 0.380, -2.116], [0.430, 0.380, -2.048], [0.520, 0.366, -1.945], [0.545, 0.342, -1.795]];
  sheet(satin, top.map((p, k) => [p, between(p, low[k], 0.36), low[k]]), [0.2, 0, -1], (p) => 0.25 + 0.65 * smoothstep(-1.80, -2.10, p[2]));
  // Folded cheeks hold the plate between them
  solid(carbon, [[0.392, 0.204], [0.436, 0.180], [0.542, 0.180], [0.582, 0.200]].map(([y, x]) => [[x, y, -2.095], [x, y, -2.119], [x + 0.020, y, -2.129], [x + 0.074, y, -2.100]]), { ao: 0.9 });
  // Air that leaves behind the rear wheels: roof under the claw and a little up behind it, floor
  // on the diffuser, and through a mesh one sees the tyre
  sheet(louvre, [[[0.400, 0.600, -2.066], [TIP[0], TIP[1] + 0.003, -2.066], [TIP[0], TIP[1] + 0.023, -2.054]], ...[2, 3, 4].map((k) => { const [x, y, z] = CLAW[k - 2]; return [top[k], [x, y, z], [x, y + 0.020, z + 0.012]]; })], [0, -1, 0], 0.35);
  sheet(satin, [moved(RIM, -0.030, 0.008), [low[0], low[1], low[2], low[4], [0.930, 0.344, -1.790]]], [0, 1, 0], (p) => 0.25 + 0.6 * smoothstep(-1.80, -2.06, p[2]));
  skin(mesh, range(0, 1, some(5)).map((t) => { const a = between(top[4], low[4], t), b = hipAt(lerp(1.2, 2, t), 2); return range(0, 1, some(6)).map((f) => between(a, b, f)); }), { closed: false, caps: false, ao: 0.7 });
  sheet(black, [0, 0.760].map((x) => [[x, 0.610, -1.762], [x, 0.335, -1.762]]), [0, 0, -1], 0.12); // beside the tyre it is dark
  // Seen from the wheel's side the channel is closed (this sheet has no back)
  sheet(black, [[0, 0.610], [0.700, 0.610], [0.880, 0.500], [0.930, 0.344]].map(([x, y]) => [[x, y, -1.788], [x, 0.340, -1.788]]), [0, 0, 1], 0.12);
  // Two vanes in each: they lean like the edge of the claw and bend where the air turns
  for (const [x, roof] of [[0.590, 0.598], [0.690, 0.588]]) {
    solid(carbon, [[0, -2.086, 0.395, 0.0015], [0, -2.045, 0.384, 0.004], [-0.004, -1.945, 0.364, 0.0045], [-0.035, -1.830, 0.345, 0.0025]].map(([dx, z, y0, w], k) => {
      const y1 = roof - 0.035 * (k ? k - 1 : 0) * (x > 0.6 ? 1 : 0), ym = lerp(y0, y1, 0.45), at = (y, t) => x + dx + t + 0.50 * (roof - y) - (y > ym ? 0 : 0.22 * (ym - y)), zz = (y) => z + (k ? 0 : 0.030 * Math.abs(y - ym) / 0.1);
      return [[at(y0, -w), y0, zz(y0)], [at(y0, w), y0, zz(y0)], [at(ym, w), ym, zz(ym)], [at(y1, w), y1, zz(y1)], [at(y1, -w), y1, zz(y1)], [at(ym, -w), ym, zz(ym)]];
    }), { ao: 0.8 });
  }
}

// ---------------------------------------------------------------- diffuser
// It rises in three flat runs: [z, y]; the last ends under the rim
const RAMP = [[-1.46, FLOOR], [-1.66, 0.140], [-1.84, 0.208]], under = lineOf(RIM.slice(0, 3), 0, 1), endY = (x) => under(x) - 0.0115;
const STRAKES = [0.140, 0.360, 0.585];
export const DIFFUSER = { z: RIM[1][2], half: 0.80, y: endY(0) };
const roofY = (x, z) => track([...RAMP, [rimAt(x) + 0.012, endY(x)]])(z);
function buildDiffuser({ satin, carbon, darkMetal, gloss, brake, black }) {
  bar(carbon, [[0, -0.006], [0, 0.004], [-0.008, 0.0105], [-0.045, 0.0120], [-0.045, -0.0120], [-0.010, -0.0120]], RIM);
  bar(darkMetal, [[0.0010, -0.0055], [0.0010, 0.0035], [-0.002, 0.0045], [-0.002, -0.0065]], RIM);
  // Tunnels between the strakes: their roof folds down to each strake
  const cols = [[0, 0], [0.105, 0], [0.140, 1], [0.175, 0], [0.325, 0], [0.360, 1], [0.395, 0], [0.550, 0], [0.585, 1], [0.602, 1]], drop = 0.022;
  const rows = [0, 1, 2, 3].map((k) => cols.map(([x, f]) => { const z = RAMP[k]?.[0] ?? rimAt(x) + 0.012; return [x, roofY(x, z) - drop * f * [0, 0.5, 1, 0][k], z]; }));
  sheet(satin, rows, [0, -1, -0.4], (p) => 0.30 + 0.60 * smoothstep(-1.60, -2.10, p[2]));
  // The outer ones start behind the tyres
  const side = lineOf(RIM.slice(2), 2, 0), high = lineOf(RIM.slice(2), 2, 1);
  sheet(satin, [[-1.790, 0.190], [-1.880, 0.235], [null, 0]].map(([z, y]) => [0, 0.2, 0.8, 1].map((f) => {
    const x = lerp(0.600, z ? side(z) - 0.014 : 0.786, f);
    return z ? [x, y - (f % 1 ? 0 : 0.016), z] : [x, endY(x), rimAt(x) + 0.012];
  })), [0, -1, -0.4], (p) => 0.30 + 0.55 * smoothstep(-1.80, -2.08, p[2]));
  sheet(black, [[0, 0.195], [0.544, 0.195], [0.545, 0.115], [0.600, 0.175], [0.930, 0.185]].map(([x, y]) => [[x, y, -1.786], [x, 0.346, -1.786]]), [0, 0, 1], 0.2);

  // Strakes end ahead of the rim, so that it covers them from above; below their fold they lean out
  for (const x of STRAKES) {
    const end = rimAt(x) + 0.020, w = [0.0065, 0.0055, 0.0030];
    solid(carbon, [[0.540, null], [0.470, 0.121], [0.250, 0.119], [0.150, 0.158], [0.055, 0.262], [0.004, null]].map(([d, y]) => {
      const z = end + d, y1 = roofY(x, z) + (x > 0.5 ? (d > 0.05 ? 0.028 : 0.009) : 0), y0 = Math.min(y ?? 1, y1 - 0.004), m = Math.max(y0 + 0.002, y0 + 0.42 * (y1 - y0)), lean = 0.13 * (m - y0) + 0.04 * (x / 0.36) * (m - y0);
      return [[x + w[0], y1, z], [x + w[1], m, z], [x + w[2] + lean, y0, z], [x - w[2] + lean, y0, z], [x - w[1], m, z], [x - w[0], y1, z]];
    }), { ao: (p) => 0.55 + 0.4 * smoothstep(-1.7, -2.1, p[2]) });
  }
  // End plate below the outer run of the rim, its lower edge folded in
  solid(carbon, [[-2.072, 0.358], [-2.030, 0.262], [-1.950, 0.202], [-1.870, 0.190], [-1.784, 0.222]].map(([z, y0]) => {
    const x = side(z) - 0.012, y1 = high(z) - 0.010, m = lerp(y0, y1, 0.45), lean = 0.22 * (m - y0);
    return [[x, y1, z], [x + 0.001, m, z], [x - lean, y0, z], [x - lean - 0.005, y0, z], [x - 0.008, m, z], [x - 0.010, y1, z]];
  }), { ao: 0.9 });

  // Rain light in the middle tunnel, an arrow in a dark housing
  const z = rimAt(0), wedge = (part, d, grow, y0, y1) => solid(part, [z + 0.05, z + d].map((zz) => [[0, y0 + 0.010 - grow], [0.052 + grow, y0 + 0.024 - grow], [0.070 + grow, y1 + grow], [0, y1 - 0.010 + grow]].map(([x, y]) => [x, y, zz])), { ao: 0.9 });
  wedge(gloss, 0.012, 0.006, 0.292, 0.350);
  for (const y of [0.306, 0.324, 0.342]) bar(brake, [[0, -0.0035], [0, 0.0035], [-0.008, 0.0035], [-0.008, -0.0035]], [[0, y - 0.008, z + 0.0085], [0.046 + 0.4 * (y - 0.306), y + 0.004, z + 0.0085]]);
}

// ---------------------------------------------------------------- wheel wells
// Liner round the tyre and the suspension in front of it. The rear one ends high behind the
// wheel: there the channels of the tail begin. inner: how far in it goes
function wheelWell({ well, cast, darkMetal, anodised, rubber, brushed }, a, inner, front, q) {
  const low = -Math.asin(((a.y - (front ? FLOOR : 0.200)) * 0.62) / a.r), end = Math.PI - (front ? low : Math.asin(0.52)), n = Math.round(48 * q), roof = front ? [0.70, 0.77] : [0.80, 0.80];
  const rows = range(low, end, n).map((t, k) => {
    // Ribbed like a moulded liner
    const c = Math.cos(t), d = Math.sin(t), R = a.r + (q === 1 && k % 4 > 1 ? 0.010 : 0.004), z = a.z + R * c, y = a.y + (d > 0 ? R * d : (R * d) / 0.62);
    let xo = halfWidth(z) - 0.034;
    while (xo > 0.72 && topY(xo, z) < y + 0.030) xo -= 0.004;
    if (Math.abs(z) < 1.03) { const [x, foot] = flankAt(5, -z); if (y < foot) xo = Math.min(xo, x - 0.026 - 0.55 * (foot - y)); } // below the flank it stays behind the sill
    return [0, 0.25, 0.5, 0.75, 1].map((f) => { const x = lerp(xo, inner, f); return [x, Math.min(y + 0.012 * f, lerp(roof[0], roof[1], clamp((x - 0.5) / 0.24, 0, 1))), z + 0.01 * f * c]; });
  });
  skin(well, rows.map((r) => [r[4], r[2], r[0]]), { closed: false, caps: false, ao: 0.15 });
  skin(well, rows, { closed: false, caps: false, ao: (p) => 0.18 + 0.5 * smoothstep(0.72, 0.99, p[0]) });
  const rim = rows.map((r) => r[4]);
  for (const s of [1, -1]) {
    const mid = well.vert(inner, a.y, a.z, s, 0, 0, 0, 0, 0.25), ids = rim.map((p) => well.vert(p[0], p[1], p[2], s, 0, 0, 0, 0, 0.14));
    for (let k = 0; k <= n; k++) { const b = ids[(k + 1) % (n + 1)]; if (s > 0) well.tri(mid, b, ids[k]); else well.tri(mid, ids[k], b); }
  }

  // Forged wishbones, each two legs to one ball joint, a track rod, the upright, a coil-over
  const hub = front ? 0.742 : 0.700, S = a.z > 0 ? 1 : -1, m = q === 1 ? 3 : 1;
  const leg = (part, p, w0, w1, h) => { const f = framesAlong(p.map((c) => V(...c))); loft(part, rectSection(1, 1, 0.24, m), f.map((g, k) => ({ ...g, sx: lerp(w0, w1, k / (f.length - 1)), sy: h })), { ao: 0.75 }); };
  for (const [y, spread, tip, back] of [[0.215, 0.185, 0.200, 0], [0.500, 0.140, 0.520, 0.012]]) {
    for (const s of [-1, 1]) leg(cast, [[inner + 0.004, y + 0.012, a.z + s * spread], [lerp(inner, hub, 0.55), lerp(y, tip, 0.5) + 0.010, a.z + s * spread * 0.42 - back], [hub, tip, a.z - back]], 0.034, 0.024, 0.017);
    tube(darkMetal, [V(hub, tip - 0.022, a.z - back), V(hub, tip + 0.024, a.z - back)], 0.0185, 6 * m, { up: V(0, 0, 1), ao: 0.8 });
    for (const s of [-1, 1]) tube(rubber, [V(inner + 0.004, y + 0.012, a.z + s * spread - 0.024), V(inner + 0.004, y + 0.012, a.z + s * spread + 0.024)], 0.019, 4 * m, { ao: 0.6 });
  }
  leg(cast, [[hub + 0.006, 0.205, a.z], [hub + 0.022, a.y, a.z], [hub + 0.004, 0.520, a.z - 0.010]], 0.050, 0.036, 0.030);
  tube(darkMetal, [V(inner, 0.292, a.z - S * 0.135), V(hub + 0.010, 0.300, a.z - S * 0.125)], 0.0095, 4 * m, { ao: 0.8 });
  if (!front) tube(rubber, [V(inner, a.y - 0.01, a.z), V(hub, a.y, a.z)], (t) => (t < 0.35 || t > 0.8 ? 0.036 : 0.019), 6 * m, { ao: 0.7 });
  const foot = V(hub - 0.055, 0.225, a.z + 0.052), head = V(inner + 0.022, 0.640, a.z + 0.060), on = (t) => foot.clone().lerp(head, t);
  tube(brushed, [on(0), on(0.55)], 0.0195, 6 * m, { ao: 0.8 });
  tube(darkMetal, [on(0.5), on(1)], 0.0120, 4 * m, { ao: 0.8 });
  for (const t of [0.20, 0.93]) loft(darkMetal, ngon(8 * m, 0.041), framesAlong([on(t), on(t + 0.018)]), { ao: 0.8 });
  const turns = 7, N = q === 1 ? 84 : 35, [f] = framesAlong([foot, head]);
  tube(anodised, range(0, 1, N).map((u) => on(lerp(0.215, 0.93, u)).addScaledVector(f.x, Math.cos(u * turns * 2 * Math.PI) * 0.034).addScaledVector(f.y, Math.sin(u * turns * 2 * Math.PI) * 0.034)), 0.0058, q === 1 ? 5 : 3, { ao: 0.85 });
}
