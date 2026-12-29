// The V12 under the louvres: two long bronze plenums, six runners to each bank, a brace in the
// shape of an arrow, a silencer behind; the bay it lies in and the five blades above it.
import * as THREE from 'three';
import { lerp, smoothstep } from '../../../core/math.js';
import { box, lathe, loft, ngon, Part, place, rectSection, transformInto, tube } from '../../exterior/mesher.js';
import { coverHalf, ENGINE, range } from './body.js';
import { sheet } from './structure.js';
import { canopyAt } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const X = V(1, 0, 0), Y = V(0, 1, 0), upright = (o, sx = 1, sy = 1) => ({ o, x: X, y: Y, sx, sy });
const bolt = (part, x, y, z, r = 0.0055) => loft(part, ngon(6, r), [0, r * 0.9].map((h) => ({ o: V(x, y + h, z), x: V(0, 0, 1), y: X })), { flat: true });
const [Z0, Z1] = ENGINE;
// Height of the engine cover
const coverY = (x, z) => {
  const p = {};
  let lo = 0, hi = 4;
  for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (canopyAt(m, z, p).x < x) lo = m; else hi = m; }
  return p.y;
};

// ---------------------------------------------------------------- bay and louvres
const DECK = 0.62;
// Closed on all sides, so that nobody looks through the car from afar
export function buildBay({ black, satin }) {
  const wall = range(Z0 + 0.02, Z1 - 0.03, 8).map((z) => { const w = coverHalf(z) + 0.022; return [[w, coverY(w, z) - 0.010, z], [w - 0.030, coverY(w, z) - 0.090, z], [w - 0.030, DECK, z]]; });
  sheet(satin, wall, [-1, 0.2, 0], (p) => lerp(0.15, 0.65, smoothstep(DECK, 1.0, p[1])));
  sheet(black, [Z0 + 0.03, Z1 - 0.04].map((z) => [[0, DECK, z], [0.44, DECK, z]]), [0, 1, 0], 0.2);
  for (const [z, lean, side] of [[Z0 + 0.012, -0.20, -1], [Z1 - 0.022, 0.10, 1]]) {
    sheet(side < 0 ? satin : black, range(0, coverHalf(z) + 0.024, 5).map((x) => { const zz = z + lean * x; return [[x, coverY(x, zz) - 0.008, zz], [x, DECK, zz]]; }), [0, 0, side], (p) => lerp(0.15, 0.6, smoothstep(DECK, 1.1, p[1])));
  }
}

// Five blades, each an arrow that points ahead: [z in the middle]
const LOUVRES = range(0, 1, 4).map((t) => lerp(Z0 - 0.150, Z1 + 0.088, t));
export function buildLouvres({ carbon, darkMetal }, q = 1) {
  // Folded from one plate: flat top, thin edges; nearly level, so each stands a little above
  // the line of the cover at its rear end and one looks in between them
  const plate = [[0.058, -0.0005], [0.040, -0.0065], [-0.040, -0.0065], [-0.060, 0.0010], [-0.060, 0.0040], [-0.046, 0.0070], [0.036, 0.0070], [0.058, 0.0025]].reverse(), edge = [[-0.0594, 0.0010], [-0.0594, 0.0040], [-0.0612, 0.0036], [-0.0612, 0.0014]];
  for (const z0 of LOUVRES) {
    const n = Math.round(12 * q), w = coverHalf(z0 - 0.13) - 0.002; // from wall to wall of the opening
    const rows = range(0, 1, n).map((t) => { const x = w * t, z = z0 - 0.20 * x; return { o: V(x, coverY(x, z) - 0.006, z), x: V(0, 0.045, 0.999), y: V(0, 0.999, -0.045) }; });
    loft(carbon, plate, rows, { hard: true });
    loft(darkMetal, edge, rows, { hard: true, caps: false });
  }
}

// ---------------------------------------------------------------- engine
const CYL = 6, PITCH = 0.107, FRONT = -0.790, cyl = (k) => FRONT - k * PITCH; // where the cylinders stand
const crown = (z) => coverY(0, z) - 0.090; // top of the plenums
export function buildEngine({ satin, carbon, wrinkle, cast, brushed, darkMetal, anodised, rubber, cable, gloss, titanium, bronze }, q = 1) {
  const fine = q === 1, seg = (n) => Math.max(6, Math.round(n * (fine ? 1 : 0.6)));
  // Block and one bank: head, crackle-finished cover, six coils, fixings
  const mid = (cyl(0) + cyl(CYL - 1)) / 2, long = PITCH * CYL + 0.03, at = place(0.246, 0.872, mid, 0.030, 0, -0.50);
  box(cast, 0.20, 0.26, long + 0.04, place(0.10, 0.72, mid), 0.012, 0.45);
  const lay = (part, make) => { const g = new Part(); make(g); transformInto(part, g, at); };
  lay(cast, (g) => box(g, 0.150, 0.10, long, place(0, -0.050, 0), 0.010, 0.6));
  lay(wrinkle, (g) => {
    const e = long / 2;
    loft(g, rectSection(0.142, 0.056, 0.022, fine ? 4 : 1), [-e, 0.008 - e, e - 0.008, e].map((z, k) => upright(V(0, 0.022, z), k % 3 ? 1 : 0.94, k % 3 ? 1 : 0.86)));
    for (const x of [-0.046, 0.046]) loft(g, rectSection(0.018, 0.012, 0.005, 1), [-e + 0.03, e - 0.03].map((z) => upright(V(x, 0.052, z))));
  });
  for (let k = 0; k < CYL; k++) {
    const z = cyl(k) - mid;
    lay(rubber, (g) => loft(g, rectSection(0.028, 0.036, 0.007, 1), [0.045, 0.076].map((y) => ({ o: V(0, y, z), x: V(0, 0, 1), y: X }))));
    if (fine) lay(darkMetal, (g) => { for (const x of [-0.064, 0.064]) bolt(g, x, 0.045, z + 0.045); });
  }

  // Plenum of each bank: long and slim, folded, with a carbon spine and a machined nose
  const z0 = FRONT + 0.070, z1 = cyl(CYL - 1) - 0.045, body = [[0.056, -0.030], [0.056, 0.010], [0.026, 0.044], [-0.040, 0.044], [-0.056, 0.024], [-0.056, -0.030], [-0.036, -0.046], [0.036, -0.046]];
  loft(bronze, body, range(0, 1, fine ? 14 : 7).map((t) => {
    const end = Math.min(1, 0.55 + 0.45 * smoothstep(0, 0.06, t), 0.62 + 0.38 * smoothstep(1, 0.93, t)), z = lerp(z0, z1, t);
    return upright(V(0.083, crown(z) - 0.046, z), end * lerp(1, 0.88, t), end);
  }), { hard: true });
  loft(carbon, rectSection(0.040, 0.008, 0.003, 1), range(z0 - 0.05, z1 + 0.05, 4).map((z) => upright(V(0.075, crown(z) + 0.001, z))));
  for (let k = 0; k < CYL; k++) {
    const z = cyl(k), y = crown(z);
    if (fine) bolt(darkMetal, 0.075, y + 0.004, z);
    // Runner from the plenum down into the head, with its hose and clamp
    tube(cast, [V(0.112, y - 0.060, z), V(0.150, y - 0.070, z), V(0.184, y - 0.095, z), V(0.200, y - 0.130, z)], 0.0205, seg(12), { ao: 0.85 });
    tube(rubber, [V(0.137, y - 0.066, z), V(0.152, y - 0.071, z)], 0.0240, seg(12));
  }
  // Fuel rail and loom in the valley between them
  tube(anodised, [V(0.013, crown(z0) - 0.014, z0 - 0.03), V(0.013, crown(z1) - 0.014, z1 + 0.04)], 0.0060, seg(10));
  tube(cable, [V(0.310, 0.965, -0.72), V(0.318, 0.955, -0.95), V(0.304, 0.930, -1.28), V(0.255, 0.880, -1.42)], 0.0055, 6);

  // Throttle body of each bank with a red ring, and its hose from the flank
  tube(brushed, [V(0.083, crown(z1) - 0.046, z1 + 0.004), V(0.088, crown(z1) - 0.052, z1 - 0.042)], 0.034, seg(18));
  tube(anodised, [V(0.086, crown(z1) - 0.049, z1 - 0.022), V(0.087, crown(z1) - 0.050, z1 - 0.034)], 0.0375, seg(18));
  tube(rubber, [V(0.088, crown(z1) - 0.052, z1 - 0.042), V(0.110, 0.880, -1.490), V(0.170, 0.850, -1.500), V(0.262, 0.790, -1.430)], 0.033, seg(14));

  // Silencer across the back in two dark straps, and a pipe into each end
  const drum = new Part(), straps = new Part(), lie = place(0, 0.822, -1.640);
  lathe(drum, [[0, 0.092], [0.208, 0.092], [0.222, 0.084], [0.228, 0.060], [0.228, 0.001]], seg(34), { crease: 0.9 });
  for (const x of [0.060, 0.150]) lathe(straps, [[x, 0.090], [x, 0.0955], [x + 0.016, 0.0955], [x + 0.016, 0.090]], seg(34));
  transformInto(titanium, drum, lie); transformInto(darkMetal, straps, lie);
  tube(titanium, [V(0.270, 0.74, -1.36), V(0.300, 0.815, -1.44), V(0.262, 0.850, -1.53), V(0.185, 0.850, -1.590)], 0.030, seg(14), { ao: 0.85 });

  // Brace: carbon tubes that make an arrow from the bulkhead to the rear towers
  const nose = V(0.020, coverY(0, -0.680) - 0.050, -0.680), foot = V(0.322, coverY(0.322, -1.140) - 0.060, -1.140);
  tube(carbon, [nose, foot], 0.0125, seg(12));
  tube(cast, [foot.clone().lerp(nose, 0.09), foot], 0.0155, seg(12));
  tube(cast, [nose, nose.clone().lerp(foot, 0.09)], 0.0155, seg(12));
  box(anodised, 0.050, 0.012, 0.050, place(0.020, nose.y, -0.672), 0.004);
  const tower = new Part(), cap = new Part();
  lathe(tower, [[-0.06, 0.046], [0.0, 0.046], [0.006, 0.042], [0.008, 0.024], [0.020, 0.022], [0.022, 0.002]], seg(24));
  transformInto(anodised, tower, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(foot.x + 0.006, foot.y - 0.030, foot.z - 0.010));
  lathe(cap, [[0, 0.022], [0.012, 0.022], [0.015, 0.018], [0.015, 0.001]], seg(18));
  transformInto(gloss, cap, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0.325, coverY(0.325, -0.76) - 0.085, -0.76));
  box(satin, 0.070, 0.10, 0.110, place(0.330, coverY(0.33, -0.76) - 0.138, -0.76), 0.012, 0.8);
}
