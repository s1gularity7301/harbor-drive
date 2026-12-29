// Lamps drawn as one stroke of lightning: along the leading edge and with a step back over
// the front wheel, and again as two stepped lines at each corner of the tail, made of slanted
// prisms before a thin continuous one.
import * as THREE from 'three';
import { lerp } from '../../../core/math.js';
import { framesAlong, lathe, loft, Part, rectSection, transformInto } from '../../exterior/mesher.js';
import { BADGE, buildBadge } from '../../exterior/pieces.js';
import { F } from './body.js';
import { canopyAt, onNose, onUpper } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Rear lines as [x, y, z]; the upper one runs on round the corner into the flank
export const UPPER = [[0.300, 0.800, -2.128], [0.560, 0.800, -2.152], [0.700, 0.868, -2.196], [0.893, 0.892, -2.262], [0.900, 0.8945, -2.225], [0.9155, 0.8965, -2.050]];
// The reversing lamp is the inner end of the lower one
export const REVERSE = [[0.418, 0.742, -2.106], [0.500, 0.742, -2.1155]];
export const LOWER = [[0.520, 0.742, -2.118], [0.660, 0.742, -2.138], [0.752, 0.790, -2.160], [0.862, 0.798, -2.196]];
// Light guide in front, seen from above as [x, z], and the projectors under it as [x, z, radius]
export const GUIDE = [[0.505, 2.1300], [0.8005, 2.0165], [0.8285, 1.850], [0.8995, 1.6555]];
export const PROJECTORS = [[0.8335, 1.957, 0.0135], [0.8425, 1.903, 0.0125], [0.8515, 1.852, 0.0112]];
export const TURN = [[0.8485, 1.945], [0.8605, 1.875], [0.8680, 1.795]]; // indicator

// A point `deep` metres under the skin at this place
const under = (x, z, deep) => { const p = onUpper(x, z, {}); return { o: V(p.x - p.nx * deep, p.y - p.ny * deep, p.z - p.nz * deep), n: V(p.nx, p.ny, p.nz) }; };
// Bar along points under the skin, `h` across it; its corners stay sharp
function guide(part, points, w, h, deep) {
  const fine = points.flatMap((p, k) => (k ? [0.02, 0.35, 0.65, 0.98].map((f) => p.map((c, i) => lerp(points[k - 1][i], c, f))) : [])), at = fine.map(([x, z]) => under(x, z, deep));
  loft(part, rectSection(h, w, 0.001, 1), at.map(({ o, n }, k) => {
    const t = V().subVectors(at[Math.min(k + 1, at.length - 1)].o, at[Math.max(k - 1, 0)].o).normalize();
    return { o, x: n, y: V().crossVectors(t, n).normalize() };
  }), { hard: true });
}

function headlamp({ gloss, drl, low, chrome, darkMetal, indicator, lens }, sheets) {
  sheets.upper.panel([[F.lamp, 1, -0.006]], gloss, { offset: -0.046, edges: false, ao: 0.6 });
  sheets.upper.panel([[F.lamp, 1, 0.0012]], lens, { offset: -0.002, edges: false });
  guide(drl, GUIDE, 0.0085, 0.010, 0.0085);
  // The ledge that carries it, down to the floor
  guide(gloss, GUIDE.map(([x, z]) => [x + 0.001, z + 0.001]), 0.0135, 0.028, 0.034);
  guide(indicator, TURN, 0.004, 0.006, 0.026);
  // Three projectors in barrels, one behind the other
  for (const [x, z, r] of PROJECTORS) {
    const { o } = under(x, z, 0.036), barrel = new Part(), ring = new Part(), dome = new Part(), m = new THREE.Matrix4().makeBasis(V(0.16, 0.10, 0.982).normalize(), V(0, 1, 0), V(-0.987, 0, 0.16).normalize()).setPosition(o);
    lathe(barrel, [[-0.030, r * 1.32], [0.012, r * 1.32], [0.0135, r * 1.26], [0.012, r * 1.12], [0.004, r * 1.02]], 24, { ao: 0.8 });
    lathe(ring, [[0.0125, r * 1.20], [0.0142, r * 1.17], [0.0142, r * 1.09], [0.0115, r * 1.05]], 24);
    lathe(dome, [[-0.002, r * 1.05], [0.003, r * 0.92], [0.0065, r * 0.65], [0.0085, r * 0.30], [0.009, r * 0.02]], 24);
    transformInto(darkMetal, barrel, m); transformInto(chrome, ring, m); transformInto(low, dome, m);
  }
}

// Flat face a, b, c, d
function facet(part, ...q) {
  const n = V().crossVectors(V().subVectors(q[2], q[0]), V().subVectors(q[3], q[1])).normalize();
  part.quad(...q.map((p) => part.vert(p.x, p.y, p.z, n.x, n.y, n.z)));
}
// Slanted prisms along a line, a whole number of them on every straight run: red glass with a
// glowing face, `h` high and `deep` from back to face
function prisms(face, glass, points, { h, pitch, deep = 0.014, gap = 0.0042, lean = 0.62 }) {
  for (let k = 1; k < points.length; k++) {
    const a = V(...points[k - 1]), b = V(...points[k]), run = V().subVectors(b, a), long = run.length(), out = V(run.z, 0, -run.x).normalize(), n = Math.max(1, Math.round(long / pitch));
    for (let i = 0; i < n; i++) {
      // Corners as one looks at the face: near and far end below, far and near end above
      const at = (inset, d) => [[0, -1], [1, -1], [1, 1], [0, 1]].map(([e, s]) => {
        const t = (i + e) / n + ((e ? -1 : 1) * (gap / 2 + inset) + (s * lean * h) / 2) / long;
        return V().copy(a).addScaledVector(run, t).addScaledVector(out, d).add(V(0, s * (h / 2 - inset), 0));
      }), back = at(0, 0), front = at(0.0012, deep);
      facet(face, front[3], front[2], front[1], front[0]);
      for (let c = 0; c < 4; c++) facet(glass, front[c], front[(c + 1) % 4], back[(c + 1) % 4], back[c]);
    }
  }
}

function taillamp({ tail, tailEnd, brake, reverse, reflector, gloss, darkMetal }) {
  const line = (part, pts, w, h, out, dy) => loft(part, rectSection(w, h, 0.0008, 1), framesAlong(pts.map((p) => V(...p))).map((f) => ({ ...f, o: f.o.clone().addScaledVector(f.x, out).add(V(0, dy, 0)) })), { hard: true });
  // Upper line: the outer runs, round the corner into the flank, double as indicators
  prisms(tail, reflector, UPPER.slice(0, 3), { h: 0.0135, pitch: 0.031 });
  prisms(tailEnd, reflector, UPPER.slice(2), { h: 0.0135, pitch: 0.031 });
  line(tail, UPPER, 0.006, 0.0032, 0.006, -0.0112);
  line(gloss, UPPER.slice(0, 4), 0.022, 0.030, -0.0115, -0.002);
  line(darkMetal, UPPER.slice(0, 4), 0.034, 0.0018, 0.001, 0.0118); // a thin brow over it
  prisms(brake, reflector, LOWER, { h: 0.0095, pitch: 0.024, deep: 0.011 });
  prisms(reverse, gloss, REVERSE, { h: 0.0095, pitch: 0.024, deep: 0.011 });
  line(gloss, [REVERSE[0], ...LOWER], 0.018, 0.019, -0.0095, 0);
}

export function buildLamps(half, sheets) {
  headlamp(half, sheets);
  taillamp(half);
}

// The sign on the face of the nose, the name on the black end of the engine cover
export function buildBadges({ badge }) {
  buildBadge(badge, [6, 6], (a, b) => { const x = lerp(-0.024, 0.024, a), p = onNose(Math.abs(x), lerp(0.389, 0.433, b), {}); return { ...p, x, nx: x < 0 ? -p.nx : p.nx }; }, BADGE.mark);
  buildBadge(badge, [16, 2], (a, b) => {
    const x = lerp(0.088, -0.088, a), z = lerp(-1.985, -1.950, b), p = {};
    let lo = 0, hi = 3;
    for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (canopyAt(m, z, p).x < Math.abs(x)) lo = m; else hi = m; }
    return { ...p, x, nx: x < 0 ? -p.nx : p.nx };
  }, BADGE.model(6));
}
