// The skin of the Raimei: a wedge folded like paper. One long fold runs from the leading edge
// round the lamp, over the door and the hip to the sharp corners of the tail. Above it lies
// one surface from nose to tail, below it hang three: nose, flank and hip. Every section is a
// chain of slightly crowned faces with narrow bends between them, so a crease stays a crease.
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { createShape } from '../../exterior/shape.js';

// ---------------------------------------------------------------- lines
// Smooth curve through [t, value] pairs, straight on past its ends (natural cubic spline)
export function curve(points) {
  const P = [...points].sort((a, b) => a[0] - b[0]), n = P.length, M = new Float64Array(n), C = new Float64Array(n), D = new Float64Array(n);
  for (let k = 1; k < n - 1; k++) {
    const a = P[k][0] - P[k - 1][0], b = P[k + 1][0] - P[k][0], w = 2 * (a + b) - a * C[k - 1];
    C[k] = b / w;
    D[k] = (6 * ((P[k + 1][1] - P[k][1]) / b - (P[k][1] - P[k - 1][1]) / a) - a * D[k - 1]) / w;
  }
  for (let k = n - 2; k > 0; k--) M[k] = D[k] - C[k] * M[k + 1];
  const T = Float64Array.from(P, (p) => p[0]), Y = Float64Array.from(P, (p) => p[1]);
  let k = 0; // from where the last call was: this is asked for millions of times
  return (t) => {
    while (k < n - 2 && t > T[k + 1]) k++;
    while (k > 0 && t <= T[k]) k--;
    const a = T[k], b = T[k + 1], A = Y[k], B = Y[k + 1], h = b - a;
    if (t < a) return A + (t - a) * ((B - A) / h - (h * M[k + 1]) / 6);
    if (t > b) return B + (t - b) * ((B - A) / h + (h * M[k]) / 6);
    const p = (b - t) / h, q = (t - a) / h;
    return p * A + q * B + ((p * p * p - p) * M[k] + (q * q * q - q) * M[k + 1]) * h * h / 6;
  };
}
// Straight from point to point
export function track(points) {
  const P = [...points].sort((a, b) => a[0] - b[0]);
  return (t) => {
    let k = 0;
    while (k < P.length - 2 && t > P[k + 1][0]) k++;
    return lerp(P[k][1], P[k + 1][1], clamp((t - P[k][0]) / (P[k + 1][0] - P[k][0]), 0, 1));
  };
}
const solve = (f, lo, hi) => { // f falls from + to - between lo and hi
  for (let k = 0; k < 34; k++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
};

// Straight runs with a bend at every corner in between; a fourth value is how far the bend reaches
const bent = (P) => P.flatMap(([z, x, y, reach], k) => {
  if (!reach) return [[z, x, y]];
  const p = [z, x, y], end = (q) => { const d = q.slice(0, 3).map((c, i) => c - p[i]), l = Math.hypot(...d); return p.map((c, i) => c + (d[i] / l) * reach); }, A = end(P[k - 1]), B = end(P[k + 1]);
  return [0, 0.25, 0.5, 0.75, 1].map((w) => p.map((c, i) => (1 - w) ** 2 * A[i] + 2 * w * (1 - w) * c + w * w * B[i]));
});
// The fold: [z, x, y] from the middle of the nose to the point of the tail. In plan the nose
// is an arrow: a short flat tip, one straight edge, a tight corner ahead of the wheel.
const FOLD = [
  ...bent([[2.335, 0, 0.452], [2.335, 0.080, 0.452, 0.045], [2.030, 0.876, 0.547, 0.11], [1.800, 0.962, 0.606]]), [1.360, 0.986, 0.660], [0.980, 0.968, 0.686],
  [0.700, 0.912, 0.698], [0.300, 0.884, 0.716], [-0.150, 0.902, 0.752], [-0.600, 0.956, 0.808], [-1.000, 0.982, 0.858], [-1.360, 0.986, 0.896], [-1.750, 0.972, 0.926], [-2.100, 0.935, 0.947], [-2.300, 0.900, 0.955],
];
let run = 0;
const stations = FOLD.map(([z, x], k) => (run += k ? Math.hypot(z - FOLD[k - 1][0], x - FOLD[k - 1][1]) : 0));
// Mirrored over the middle, so that the nose has no ridge
const along = (c, sign) => curve([...FOLD.slice(1, 14).map((p, k) => [-stations[k + 1], sign * p[c]]), ...FOLD.map((p, k) => [stations[k], p[c]])]);
const foldZ = along(0, 1), foldX = along(1, -1), foldY = along(2, 1);
export const FOLD_END = stations.at(-1);
export const foldAt = (s) => [foldX(s), foldY(s), foldZ(s)];
// Station of the fold at z: looked up, then two steps of Newton
const LOOK = Array.from({ length: 401 }, (_, k) => solve((s) => foldZ(s) - lerp(FOLD[0][0], FOLD.at(-1)[0], k / 400), 0, FOLD_END));
export const foldS = (z) => {
  const f = clamp((FOLD[0][0] - z) / (FOLD[0][0] - FOLD.at(-1)[0]), 0, 1) * 400, k = Math.min(Math.floor(f), 399);
  let s = lerp(LOOK[k], LOOK[k + 1], f - k);
  if (k > 8) for (let i = 0; i < 2; i++) s -= (foldZ(s) - z) / ((foldZ(s + 1e-3) - foldZ(s - 1e-3)) / 2e-3);
  return s;
};
const frontS = (x) => solve((s) => x - foldX(s), 0, foldS(1.8));
const CORNER = frontS(0.66), CORNER_Z = foldZ(CORNER); // where the crest of the wing leaves the leading edge
export const FOLD_R = 0.004;

// ---------------------------------------------------------------- folded sections
// P: corners [x, y]; q: how far each face bulges outwards; r: size of the bend at each
// corner. u runs 0, 1, 2... from corner to corner, and the bend takes BEND on both sides.
export const BEND = 0.06;
const MIDDLE = 'middle'; // the face across the middle of the car: no ridge down it
const face = (P, q, i, f) => {
  const [a, b] = P[i], [c, d] = P[i + 1];
  if (q[i] === MIDDLE) return [a + (c - a) * f, b + (d - b) * f * f];
  const k = 4 * f * (1 - f) * q[i], l = Math.hypot(c - a, d - b) || 1;
  return [a + (c - a) * f - ((d - b) / l) * k, b + (d - b) * f + ((c - a) / l) * k];
};
function folded(P, q, r, u) {
  const last = P.length - 2, i = clamp(Math.floor(u), 0, last), t = u - i;
  const cut = (j, k) => Math.min((r[k] ?? 0) / (Math.hypot(P[j + 1][0] - P[j][0], P[j + 1][1] - P[j][1]) || 1), 0.42);
  const bend = (k, w) => {
    const A = face(P, q, k - 1, 1 - cut(k - 1, k)), B = face(P, q, k, cut(k, k)), s = 1 - w;
    return [0, 1].map((c) => s * s * A[c] + 2 * s * w * P[k][c] + w * w * B[c]);
  };
  const a = i > 0 ? BEND : 0, b = i < last || r[i + 1] ? BEND : 0; // an outer corner with a radius is left open for the fold
  if (i > 0 && t < a) return bend(i, 0.5 + (0.5 * t) / a);
  if (i < last && t > 1 - b) return bend(i + 1, (0.5 * (t - 1 + b)) / b);
  const end = i < last || r[i + 1] ? 1 - cut(i, i + 1) : 1;
  return face(P, q, i, lerp(cut(i, i), end, (t - a) / (1 - a - b)));
}
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
const minus = (a, b) => a.map((c, k) => c - b[k]), mix = (a, b, t) => a.map((c, k) => lerp(c, b[k], t));
const step = (p, d, l) => p.map((c, k) => c + d[k] * l);
const bend3 = (A, P, B, w) => mix(mix(A, P, w), mix(P, B, w), w);

// A surface for the mesher out of a position function (u, v) => [x, y, z]
const surface = (at) => (u, v, out) => {
  const p = at(u, v), n = [0, 0, 0];
  for (const h of [2e-4, 4e-3]) { // the wider step only where a face runs out into a point
    const a = minus(at(u + h, v), at(u - h, v)), b = minus(at(u, v + h), at(u, v - h));
    n[0] = a[1] * b[2] - a[2] * b[1]; n[1] = a[2] * b[0] - a[0] * b[2]; n[2] = a[0] * b[1] - a[1] * b[0];
    if (Math.hypot(...n) > 1e-13) break;
  }
  [out.x, out.y, out.z] = p; [out.nx, out.ny, out.nz] = unit(n); out.u = u; out.v = v;
  return out;
};

// ---------------------------------------------------------------- above the fold
// Corners of a section: 0 middle, 1 foot of the bonnet crease, 2 its ridge, 3 crest of the wing,
// 4 fold, 5 the hidden edge that tucks in behind the face below
export const CREST = 3, EDGE = 4;
const middle = curve([[2.335, 0.452], [1.92, 0.582], [1.52, 0.686], [1.10, 0.768], [0.60, 0.790], [0, 0.815], [-0.70, 0.880], [-1.20, 0.925], [-1.60, 0.937], [-2.00, 0.940], [-2.30, 0.940]]);
export const ridgeX = track([[2.335, 0.085], [1.08, 0.580], [0.60, 0.62], [0, 0.60], [-0.70, 0.45], [-1.20, 0.32], [-2.30, 0.25]]);
const ridgeUp = curve([[2.335, 0.001], [2.20, 0.009], [2.00, 0.018], [1.70, 0.025], [1.35, 0.025], [1.10, 0.020], [0.60, 0.004], [0.0, 0], [-1.0, 0], [-2.3, 0]]);
export const LEDGE = 0.024;
const crestX = curve([[2.115, 0.660], [1.92, 0.728], [1.62, 0.792], [1.36, 0.818], [1.10, 0.818], [0.80, 0.802], [0.30, 0.790], [-0.20, 0.788], [-0.70, 0.792], [-1.20, 0.800], [-1.60, 0.812], [-2.00, 0.835], [-2.30, 0.868]]);
const crestY = curve([[2.115, 0.521], [2.06, 0.547], [2.00, 0.583], [1.92, 0.638], [1.62, 0.760], [1.36, 0.804], [1.10, 0.808], [0.80, 0.807], [0.30, 0.819], [-0.20, 0.849], [-0.70, 0.905], [-1.20, 0.957], [-1.60, 0.971], [-2.00, 0.966], [-2.30, 0.956]]);
const crestR = track([[2.16, 0.02], [1.9, 0.055], [1.36, 0.06], [0.7, 0.03], [-0.5, 0.03], [-1.2, 0.055], [-1.8, 0.05], [-2.3, 0.01]]);
const wingBulge = track([[2.2, 0.002], [1.8, 0.010], [1.1, 0.006], [-0.5, -0.004], [-1.3, -0.010], [-2.3, 0]]);
const slopeBulge = track([[2.16, 0], [1.9, 0.008], [1.36, 0.012], [0.7, 0.005], [-0.5, 0.005], [-1.4, 0.007], [-2.3, 0]]);
export const TAIL = (x) => -2.17 - 0.13 * (x / 0.9) ** 2; // the rear edge of the deck

function section(z) {
  const x1 = ridgeX(z), m = middle(z), xc = crestX(z), yc = crestY(z), foot = x1 - LEDGE;
  // Behind the cabin there is no crease: the middle runs up into the hips in one hollow
  const deck = smoothstep(0.4, -0.7, z), hollow = (yc - m) / (2 * x1 * (xc - x1) + x1 * x1);
  const P = [[0, m], [foot, m + lerp(-0.004, hollow * foot * foot, deck)], [x1, m + lerp(ridgeUp(z), hollow * x1 * x1, deck)], [xc, yc]];
  if (z > CORNER_Z - 0.001) P.push([...P[3]]); // ahead of the corner there is no slope yet
  else { const [x, y] = foldAt(foldS(z)); P.push([x, y]); }
  return { P, q: [MIDDLE, 0, wingBulge(z), slopeBulge(z)], r: [0, 0.005, 0.004, crestR(z), FOLD_R] };
}
const inSection = (u, z) => {
  const { P, q, r } = section(z);
  return folded(P, q, r, Math.min(u, EDGE - BEND));
};
// Over the fold: from A on the upper face round the edge E, then down along the direction d of
// the face below and in behind it. w: 0 to 1 is the bend, 1 to 2 the hidden part
const overFold = (A, E, d, w) => {
  const B = step(E, d, FOLD_R);
  if (w < 1) return bend3(A, E, B, w);
  return step(step(B, d, (w - 1) * 0.010), unit(minus(A, E)), (w - 1) ** 2 * 0.003);
};

// Lines of constant u start on the leading edge and end on the rear edge
const ends = new Map();
function lineEnds(u) {
  const key = Math.round(u * 1e7);
  let e = ends.get(key);
  if (!e) {
    let z0 = CORNER_Z, z1 = FOLD.at(-1)[0], s = CORNER;
    if (u < CREST) for (let k = 0; k < 9; k++) z0 = foldZ(s = frontS(inSection(u, z0)[0]));
    if (u < EDGE) for (let k = 0; k < 9; k++) z1 = TAIL(inSection(u, z1)[0]);
    e = { z0, z1, s, up: u < CREST ? foldY(s) - inSection(u, z0)[1] : 0 };
    if (u >= CREST && u < EDGE) { // both fade over the slope, or there is a step along the crest
      const c = lineEnds(CREST - 1e-6), w = u - CREST;
      e.z0 = lerp(c.z0, z0, w); e.up = lerp(c.up, 0, w);
    }
    ends.set(key, e);
  }
  return e;
}
const lineAt = (u, z) => {
  const e = lineEnds(u), [x, y] = inSection(u, z), p = [x, y + e.up * Math.exp((z - e.z0) / 0.11), z], w = u - EDGE + BEND;
  if (w <= 0) return p;
  return overFold(p, foldAt(foldS(z)), belowDir(z), w < 2 * BEND ? w / (2 * BEND) : 1 + (w - 2 * BEND) / (1 - BEND));
};
// The frame of the tail: from the rear edge down to its inner edge
export const FRAME = { corner: [0.858, 0.908, -2.272], drop: 0.034 };
const frameTop = (x) => { const f = x / 0.9; return [x * FRAME.corner[0] / 0.9, lerp(lineAt(0, -2.17)[1] - FRAME.drop, FRAME.corner[1], f ** 3), TAIL(x) + lerp(0.012, 0.028, f ** 3)]; };
function upperPoint(u, v) {
  if (v < 0) { // round the leading edge and in behind the nose
    if (u >= EDGE) return upperPoint(Math.max(u, EDGE - v), 0);
    if (u >= CREST) return mix(upperPoint(CREST - 1e-6, v), upperPoint(EDGE - v, 0), u - CREST);
    const { s, z0 } = lineEnds(u), E = foldAt(s);
    return overFold(lineAt(u, z0 - FOLD_R), E, unit(minus(noseAt(0.02, s), E)), -2 * v);
  }
  if (v > 1) { // over the rear edge and down the frame
    const a = Math.min(u, EDGE), w = v - 1, { z1 } = lineEnds(a), A = lineAt(a, z1 + FOLD_R), E = lineAt(a, z1), I = a >= EDGE ? FRAME.corner : frameTop(E[0]), B = step(E, unit(minus(I, E)), FOLD_R);
    return w < 0.3 ? bend3(A, E, B, w / 0.3) : mix(B, I, (w - 0.3) / 0.7);
  }
  const { z0, z1 } = lineEnds(Math.min(u, EDGE));
  return lineAt(u, lerp(z0 - FOLD_R, z1 + FOLD_R, v));
}
const upperSkin = surface(upperPoint);
export const upperAt = (u, v, out) => {
  // The slope of the wing begins in a point, which has no normal: take the one just behind it
  if (u <= CREST - BEND || u >= EDGE || v < -0.01 || v >= 0.003) return upperSkin(u, v, out);
  const { nx, ny, nz } = upperSkin(u, 0.003, out);
  return Object.assign(upperSkin(u, v, out), { nx, ny, nz });
};
// Height of the bonnet and the deck, out of a table made when it is first asked for
const GX = 84, GZ = 230, SPAN = [2.3, -2.3];
let heights = null;
function buildHeights() {
  heights = new Float32Array((GX + 1) * (GZ + 1));
  for (let j = 0; j <= GZ; j++) {
    const row = Array.from({ length: 81 }, (_, k) => inSection((k / 80) * EDGE, lerp(...SPAN, j / GZ)));
    for (let i = 0, k = 0; i <= GX; i++) {
      const x = i * 0.012;
      while (k < 79 && row[k + 1][0] < x) k++;
      const [a, b] = [row[k], row[k + 1]];
      heights[j * (GX + 1) + i] = lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0] || 1), 0, 1));
    }
  }
}
export const topY = (x, z) => {
  if (!heights) buildHeights();
  const fx = clamp(Math.abs(x) / 0.012, 0, GX - 1e-6), fz = clamp((SPAN[0] - z) / (SPAN[0] - SPAN[1]), 0, 1 - 1e-9) * GZ, i = Math.floor(fx), j = Math.floor(fz), o = j * (GX + 1) + i;
  return lerp(lerp(heights[o], heights[o + 1], fx - i), lerp(heights[o + GX + 1], heights[o + GX + 2], fx - i), fz - j);
};

// Place on the upper skin seen from above
export const onUpper = (x, z, out) => {
  const v = (u) => { const { z0, z1 } = lineEnds(u); return (z0 - FOLD_R - z) / (z0 - z1 - 2 * FOLD_R); }, u = solve((k) => x - lineAt(k, z)[0], 0, EDGE - BEND);
  return upperAt(u, v(u), out);
};

// ---------------------------------------------------------------- below the fold: nose
// The face falls back under the leading edge and stands up as it turns into the flank.
const noseIn = curve([[2.335, 0.225], [2.20, 0.208], [2.04, 0.140], [1.92, 0.080], [1.80, 0.046], [1.36, 0.018]]);
const noseBulge = curve([[2.335, 0.004], [2.12, 0.006], [1.80, 0.012], [1.36, 0.014]]);
const FOOT = 0.150; // down to the splitter
export function noseAt(u, s) {
  // Back from the edge, but along the mean direction near the tip: there the offsets would cross
  const h = lerp(0.24, 0.03, smoothstep(0.30, 0.80, s)), [x, y, z] = foldAt(s), t = unit([foldX(s + h) - foldX(s - h), foldZ(s + h) - foldZ(s - h)]);
  const [d, yy] = folded([[0, y], [-noseIn(z), FOOT]], [noseBulge(z)], [FOLD_R], u);
  return [x - t[1] * d, yy, z + t[0] * d];
}
export const noseSkin = surface(noseAt);
// Place on the nose seen from the front
export const onNose = (x, y, out) => {
  let u = 0.5, s = 0;
  for (let k = 0; k < 7; k++) { s = solve((t) => x - noseAt(u, t)[0], 0, foldS(1.45)); u = solve((t) => noseAt(t, s)[1] - y, 0, 1); }
  return noseSkin(u, s, out);
};

// ---------------------------------------------------------------- below the fold: flank
// The belt is one blade that comes out of the front wheel arch and rises into the intake of
// the hip. Under it lies a dark field with a fold of its own.
// Rows: 0 fold, 1 edge of the blade, 2 its underside, 3 fold of the field, 4 sill, 5 foot
const edgeY = track([[1.02, 0.440], [-0.50, 0.628], [-0.74, 0.800], [-1.1, 0.850]]);
const underX = curve([[1.02, 0.880], [0.70, 0.815], [0.35, 0.785], [-0.20, 0.785], [-0.60, 0.800], [-0.80, 0.770], [-1.1, 0.730]]);
const ridgeY = track([[1.02, 0.300], [-1.1, 0.470]]);
const sillY = curve([[1.02, 0.236], [0.55, 0.250], [-0.20, 0.280], [-0.95, 0.330]]), footY = curve([[1.02, 0.205], [0.55, 0.214], [-0.20, 0.236], [-0.95, 0.270]]);
export function flankAt(u, v) {
  const z = -v, [x, y] = foldAt(foldS(z)), m = Math.min(edgeY(z), y - 0.022), inn = underX(z);
  const P = [[x, y], [x - 0.020, m], [inn, m - 0.010], [lerp(inn, x, 0.55), ridgeY(z)], [x - 0.016, sillY(z)], [x - 0.034, footY(z)]];
  return [...folded(P, [0.005, 0, 0.003, 0.002, 0, 0], [FOLD_R, 0.004, 0.006, 0.006, 0.004, 0], u), z];
}
// The same skin, sunk by hollow(p): a soft edge round an opening. It goes along the normal, or
// along `way` where the skin has a bend of its own that would fold over
export const sunk = (skin, hollow, way) => {
  const p = {}, deeper = surface((u, v) => { skin(u, v, p); const h = hollow(p), [a, b, c] = way ?? [p.nx, p.ny, p.nz]; return [p.x - a * h, p.y - b * h, p.z - c * h]; });
  return (u, v, out) => (hollow(skin(u, v, out)) > 0 ? deeper(u, v, out) : out);
};
export const flankSkin = surface(flankAt);

// ---------------------------------------------------------------- below the fold: hip
const rearZ = track([[0.955, -2.300], [0.800, -2.232], [0.600, -2.120], [0.500, -1.870], [0.360, -1.800]]);
const hipIn = curve([[-0.80, -0.006], [-1.36, -0.010], [-1.80, -0.004], [-2.10, 0.004], [-2.30, 0.006]]);
const hipSection = (u, z) => {
  const [x, y] = foldAt(foldS(z)), d = hipIn(z);
  return folded([[x, y], [x - d, 0.600], [x - d - 0.016, 0.350]], [0.007, 0.004], [FOLD_R, 0.10, 0], u);
};
// The paint wraps round onto the tail: a rim above, a broad claw below
const claw = track([[0.36, 0.034], [0.50, 0.105], [0.60, 0.165], [0.85, 0.036]]);
const HIP0 = -0.80, hipEnds = new Map();
const hipEnd = (u) => {
  const key = Math.round(u * 1e7);
  let z = hipEnds.get(key);
  if (z === undefined) {
    z = -2.2;
    for (let k = 0; k < 9; k++) z = rearZ(u <= 0 ? 0.955 : hipSection(u, z)[1]);
    hipEnds.set(key, z);
  }
  return z;
};
export function hipAt(u, v) {
  const z1 = hipEnd(u);
  if (v <= 1) { const z = lerp(HIP0, z1 + FOLD_R, v); return [...hipSection(u, z), z]; }
  const at = (z) => [...hipSection(u, z), z], A = at(z1 + FOLD_R), E = at(z1), w = v - 1;
  const top = smoothstep(0.86, 0.955, E[1]), wide = claw(E[1]), I = mix([E[0] - wide, E[1], E[2] + 0.45 * wide], FRAME.corner, top), B = step(E, unit(minus(I, E)), FOLD_R);
  return w < 0.3 ? bend3(A, E, B, w / 0.3) : mix(B, I, (w - 0.3) / 0.7);
}
export const hipSkin = surface(hipAt);

// Direction in which the skin leaves the fold downwards
function belowDir(z) {
  const s = foldS(z), p = z > 1.36 ? noseAt(0.02, s) : z > -0.93 ? flankAt(0.02, -z) : [...hipSection(0.02, z), z];
  return unit(minus(p, foldAt(s)));
}

// ---------------------------------------------------------------- canopy
// A plain belt goes with it: the shared parts measure places round the car along that.
const ROUND = [...FOLD.map(([z, x, y]) => [x, z, y]), [0.60, -2.225, 0.945], [0.30, -2.185, 0.940], [0, -2.17, 0.940]];
const base = createShape({
  top: { z0: 2.4, dz: 0.4, dx: 0.3, rows: Array.from({ length: 5 }, (_, i) => Array.from({ length: 13 }, (_, k) => middle(clamp(2.4 - k * 0.4, -2.3, 2.32)) + i * 0.001)) },
  out: ROUND.map(([x, z]) => [x, z]), inner: ROUND.map(([x, z]) => [x * 0.3, z * 0.9]),
  rows: [[0.10, 0.03], [0.05, 0.015], [0, 0], [0.002, -0.12], [0.008, -0.24], [0.016, -0.36], [0.03, -0.46], [0.05, -0.54]].map(([d, y]) => ({ d: ROUND.map(() => d), y: ROUND.map((p) => Math.max(p[2] + y, 0.2)) })),
  fit: [1, 0, 0, 0], line: 3, flank: [3, 15], nose: 4, tail: 15,
  canopy: { z0: 1.65, dz: 0.3, // 1.65 1.35 1.05 .75 .45 .15 -.15 -.45 -.75 -1.05 -1.35 -1.65 -1.95 -2.25
    top: [0.520, 0.640, 0.775, 0.912, 1.045, 1.143, 1.188, 1.184, 1.152, 1.107, 1.054, 1.004, 0.950, 0.860],
    railX: [0.690, 0.722, 0.734, 0.720, 0.675, 0.616, 0.566, 0.516, 0.460, 0.405, 0.350, 0.300, 0.255, 0.215],
    railY: [0.480, 0.598, 0.730, 0.856, 0.974, 1.062, 1.106, 1.106, 1.078, 1.036, 0.995, 0.955, 0.905, 0.820],
    baseX: [0.700, 0.745, 0.770, 0.785, 0.788, 0.787, 0.778, 0.750, 0.705, 0.640, 0.565, 0.490, 0.420, 0.355],
    baseY: [0.430, 0.540, 0.660, 0.725, 0.742, 0.745, 0.748, 0.756, 0.780, 0.810, 0.825, 0.825, 0.800, 0.740] },
});
export const { canopyAt, canopyGap } = base;
const topAt = (x, z, out) => {
  const h = 1e-3, a = (topY(x + h, z) - topY(x - h, z)) / (2 * h), b = (topY(x, z + h) - topY(x, z - h)) / (2 * h);
  out.x = x; out.y = topY(x, z); out.z = z;
  [out.nx, out.ny, out.nz] = unit([-a, 1, -b]);
  return out;
};
export const shape = { ...base, topY, topAt };
