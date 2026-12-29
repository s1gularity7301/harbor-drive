import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/math.js';
import { add, curve, Kit, norm, plate, rectPath, roundBox, roundPath, skin, stitches, sub, sweep, tube } from './geo.js';
import { button, INK, legend, ring, screw, vent, sewn } from './parts.js';
import { WHEEL } from './layout.js';
import { t } from '../../core/lang.js';

// Natural-looking interpolation of a table [[x, a, b, ...], ...] (monotone x).
export function spline(rows) {
  const n = rows.length, m = rows[0].length;
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > rows[i + 1][0]) i++;
    const a = rows[Math.max(0, i - 1)], b = rows[i], c = rows[i + 1], d = rows[Math.min(n - 1, i + 2)];
    const h = c[0] - b[0], t = clamp((x - b[0]) / h, 0, 1), out = [];
    for (let k = 1; k < m; k++) {
      const s0 = (c[k] - a[k]) / (c[0] - a[0]) * h, s1 = (d[k] - b[k]) / (d[0] - b[0]) * h, t2 = t * t, t3 = t2 * t;
      out.push((2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * s0 + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * s1);
    }
    return out;
  };
}

// Dash plan and height by x: nose z, nose y, crown y, knee-pad setback.
const FORM = spline([
  [-0.735, 0.600, 0.728, 0.742, 0.0],
  [-0.62, 0.628, 0.736, 0.756, 0.0],
  [-0.40, 0.650, 0.742, 0.764, 0.0],
  [-0.16, 0.640, 0.746, 0.768, 0.0],
  [0.00, 0.612, 0.748, 0.770, 0.01],
  [0.12, 0.612, 0.748, 0.771, 0.03],
  [0.205, 0.632, 0.744, 0.766, 0.045],
  [0.285, 0.672, 0.705, 0.716, 0.03],
  [0.37, 0.685, 0.697, 0.706, 0.025],
  [0.455, 0.672, 0.705, 0.716, 0.03],
  [0.535, 0.640, 0.740, 0.758, 0.035],
  [0.62, 0.622, 0.744, 0.762, 0.03],
  [0.735, 0.592, 0.734, 0.748, 0.0],
]);

// Narrows the far end of the dash to follow the windscreen pillars.
const taper = (p) => { p[0] *= 1 - 0.115 * smoothstep(0.7, 1.08, p[2]); };

const BLADE_TOP = 0.03, BLADE_H = 0.078;
export function bladePoint(x, f) { // f: 0 top edge .. 1 bottom edge
  const [zn, yn] = FORM(x);
  return [x, yn - BLADE_TOP - BLADE_H * f, zn + 0.046 - 0.026 * f + 0.010 * Math.sin(f * Math.PI)];
}

export function bladeMatrix(x, f, proud = 0) { // face space on the blade
  const p = bladePoint(x, f), dx = sub(bladePoint(x - 0.01, f), bladePoint(x + 0.01, f)), dy = sub(bladePoint(x, f - 0.1), bladePoint(x, f + 0.1));
  const X = norm(dx), Y = norm(add(dy, X, -(dy[0] * X[0] + dy[1] * X[1] + dy[2] * X[2]))), Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
  const o = add(p, Z, proud);
  return new THREE.Matrix4().set(X[0], Y[0], Z[0], o[0], X[1], Y[1], Z[1], o[1], X[2], Y[2], Z[2], o[2], 0, 0, 0, 1);
}

export const VENTS = [
  { x: 0.622, w: 0.108, h: 0.046 }, { x: 0.155, w: 0.104, h: 0.046 }, { x: 0.012, w: 0.104, h: 0.046 }, { x: -0.622, w: 0.108, h: 0.046 },
];
export const PASSENGER = { x: -0.335, w: 0.29, h: 0.044 };

export function buildDash(legends, fine, lamps) {
  const kit = new Kit(), nx = fine ? 68 : 26, rs = fine ? 4 : 2;
  const xs = Array.from({ length: nx + 1 }, (_, i) => lerp(0.735, -0.735, i / nx));

  // Upper pad: windscreen edge, crown, rolled nose, return.
  const top = xs.map((x) => {
    const [zn, yn, yc] = FORM(x), e = Math.abs(x) / 0.735;
    const far = 1.085 - 0.10 * e ** 2.4, low = 0.700 + 0.026 * e ** 2;
    return roundPath([[far, low], [0.93, lerp(low, yc, 0.72), 0.2], [zn + 0.085, yc, 0.12], [zn, yn + 0.004, 0.018], [zn + 0.008, yn - 0.026, 0.009], [zn + 0.06, yn - 0.032]], rs).map(([z, y]) => [x, y, z]);
  });
  kit.add('leather', skin(top, { flip: true }).warp(taper));

  // Seams: a twin line behind the nose and one across the crown.
  if (fine) {
    const seam = (dz, dy) => {
      const pts = [], ups = [];
      for (let i = 0; i <= 260; i++) {
        const x = lerp(0.70, -0.70, i / 260), [zn, yn, yc] = FORM(x), s = (yc - yn - 0.004) / 0.085;
        pts.push([x, yn + 0.004 + s * dz + dy, zn + dz]);
        ups.push(norm([0, 0.085, -(yc - yn)]));
      }
      return stitches(pts, ups, { len: 0.0072, gap: 0.0036, r: 0.00075 });
    };
    kit.add('matte', seam(0.030, 0.0006), INK.thread).thin = true;
    kit.add('matte', seam(0.0385, 0.0006), INK.thread).thin = true;
    const groove = [];
    for (let i = 0; i <= 120; i++) { const x = lerp(0.715, -0.715, i / 120), [zn, yn, yc] = FORM(x); groove.push([x, yn + 0.004 + ((yc - yn - 0.004) / 0.085) * 0.0343 - 0.0004, zn + 0.0343]); }
    kit.add('matte', tube(groove, 0.0012, 5), INK.dark).thin = true;
  }

  // Carbon blade with real openings for the vents and the passenger display.
  const holes = [...VENTS.map((v) => ({ ...v, w: v.w + 0.012, h: v.h + 0.012 })), { ...PASSENGER, w: PASSENGER.w + 0.004, h: PASSENGER.h + 0.004 }];
  const bx = new Set(Array.from({ length: (fine ? 72 : 26) + 1 }, (_, i) => +lerp(0.735, -0.735, i / (fine ? 72 : 26)).toFixed(4)));
  for (const h of holes) { bx.add(+(h.x - h.w / 2).toFixed(4)); bx.add(+(h.x + h.w / 2).toFixed(4)); }
  const bxs = [...bx].sort((a, b) => b - a), nf = fine ? 26 : 8;
  const rows = bxs.map((x) => Array.from({ length: nf + 1 }, (_, i) => bladePoint(x, i / nf)));
  kit.add('carbon', skin(rows, { flip: true, skip: (x, y, z, i) => holes.some((h) => Math.abs(x - h.x) < h.w / 2 && Math.abs((i + 0.5) / nf - 0.5) * BLADE_H < h.h / 2) }));

  for (const v of VENTS) vent(kit, { w: v.w, h: v.h, r: 0.013, louvres: 5, tilt: 0.3, matrix: bladeMatrix(v.x, 0.5), fine, accent: true });

  // Passenger display frame; the panel itself is a live mesh.
  {
    const m = bladeMatrix(PASSENGER.x, 0.5);
    kit.add('gloss', plate(rectPath(PASSENGER.w + 0.012, PASSENGER.h + 0.012, 0.009, fine ? 5 : 2), -0.006, 0.003, 0.0014, 2, { cap: 'front', maxEdge: 0.03 }).apply(m), INK.black);
  }

  // Machined blade edge, light line and lower pad.
  const line = (f, dy, dz, n = nx) => Array.from({ length: n + 1 }, (_, i) => { const p = bladePoint(lerp(0.73, -0.73, i / n), f); return [p[0], p[1] + dy, p[2] + dz]; });
  kit.add('alu', sweep(line(1, 0.0005, -0.001), () => roundPath([[-0.0035, -0.010, 0.001], [-0.0035, 0.004, 0.002], [0.003, 0.0065, 0.002], [0.003, -0.010, 0.001]], fine ? 3 : 1, true), { up: [0, 1, 0] }));
  kit.add('strip', tube(line(1, -0.0062, 0.0035, fine ? 60 : 20), 0.0014, fine ? 5 : 4), [1, 1, 1]).thin = true;
  for (let i = 0; i <= 26; i++) { const p = bladePoint(lerp(0.72, -0.72, i / 26), 1); lamps.push([p[0], p[1] - 0.012, p[2] - 0.012, 0.0015, 0]); }

  const glove = { x0: -0.60, x1: -0.20, d: 0.005 };
  const gx = [...Array.from({ length: (fine ? 48 : 26) + 1 }, (_, i, n = fine ? 48 : 26) => lerp(0.735, -0.735, i / n)), ...(fine ? [glove.x0 - 0.0014, glove.x0 + 0.0014, glove.x1 - 0.0014, glove.x1 + 0.0014, glove.x0 - 0.0045, glove.x0 + 0.0045, glove.x1 - 0.0045, glove.x1 + 0.0045] : [])].sort((a, b) => b - a);
  const low = gx.map((x) => {
    const [zn, yn, , back] = FORM(x), y0 = yn - BLADE_TOP - BLADE_H - 0.0085, z = zn + back;
    const inG = x > glove.x0 && x < glove.x1 ? 1 : 0;
    const edge = fine && (Math.abs(x - glove.x0) < 0.002 || Math.abs(x - glove.x1) < 0.002);
    const g = fine && (inG || edge) ? glove.d : 0;
    const a = [z + 0.004, y0 - 0.045], b = [z + 0.036, y0 - 0.172];
    const at = (t, d) => [lerp(a[0], b[0], t) + d, lerp(a[1], b[1], t)];
    const path = [[zn + 0.05, y0 + 0.002], [z + 0.010, y0 - 0.001, 0.012], [z - 0.002, y0 - 0.020, 0.014], [...a, 0.02],
      at(0.08, 0), at(0.095, 0), at(0.105, g), at(0.120, g), at(0.13, 0), at(0.145, 0), at(0.5, -0.003), at(0.80, 0), at(0.815, 0), at(0.825, g), at(0.84, g), at(0.85, 0), at(0.865, 0),
      [...b, 0.03], [z + 0.085, y0 - 0.208, 0.03], [z + 0.24, y0 - 0.215]];
    const pts = roundPath(path.map((p) => (p.length > 2 ? p : [...p, 0.0008, 1])), fine ? 4 : 1);
    if (edge) return pts.map(([zz, y], i) => { const t = (y - a[1]) / (b[1] - a[1]); return [x, y, zz + (t > 0.1 && t < 0.84 && i > 10 ? glove.d : 0)]; });
    return pts.map(([zz, y]) => [x, y, zz]);
  });
  kit.add('leather', skin(low, { flip: true }));
  if (fine) {
    const pts = [], ups = [];
    for (let i = 0; i <= 220; i++) { const x = lerp(0.70, -0.70, i / 220), [zn, yn, , back] = FORM(x); pts.push([x, yn - BLADE_TOP - BLADE_H - 0.0385, zn + back + 0.0001]); ups.push([0, 0.12, -0.99]); }
    sewn(kit, pts, ups);
    // Glovebox pull.
    const [zn, yn] = FORM(-0.4);
    kit.add('alu', roundBox(0.062, 0.012, 0.008, 0.0035, 2).place(-0.4, yn - BLADE_TOP - BLADE_H - 0.082, zn + 0.008, -0.2));
  }

  buildCluster(kit, fine, lamps);
  return kit;
}

// ---------------------------------------------------------------- instrument cluster
export const CLUSTER = { x: WHEEL.x, y: 0.774, z: 0.748, w: 0.31, h: 0.108, radius: 0.62, tilt: -0.2 };
export const clusterMatrix = () => new THREE.Matrix4().makeTranslation(CLUSTER.x, CLUSTER.y, CLUSTER.z)
  .multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(new THREE.Matrix4().makeRotationX(CLUSTER.tilt));
const bow = (p) => { p[2] += CLUSTER.radius - Math.sqrt(CLUSTER.radius ** 2 - p[0] ** 2); };

// Curved glass panel in face space with 0..1 UVs for the live canvas.
export function screenPart(w, h, r, z, curved, n = 28, m = 6) {
  const rows = [];
  for (let j = 0; j <= m; j++) rows.push(Array.from({ length: n + 1 }, (_, i) => [lerp(-w / 2, w / 2, i / n), lerp(-h / 2, h / 2, j / m), z]));
  const p = skin(rows, { flip: true });
  for (let i = 0; i < p.count; i++) { p.uv[i * 2] = p.pos[i * 3] / w + 0.5; p.uv[i * 2 + 1] = p.pos[i * 3 + 1] / h + 0.5; }
  return curved ? p.warp(bow) : p;
}

function buildCluster(kit, fine, lamps) {
  const { w, h } = CLUSTER, m = clusterMatrix(), s = fine ? 6 : 2;
  const put = (mat, part, tint) => kit.add(mat, part.warp(bow).apply(m), tint);
  // Black glass surround, slim body behind it.
  put('gloss', plate(rectPath(w + 0.016, h + 0.016, 0.016, s), -0.006, 0.002, 0.0012, 2, { holes: [rectPath(w, h, 0.009, s)], cap: 'front', maxEdge: 0.02 }), INK.black);
  const shell = [[0.0165, 0.0165, 0.001], [0.020, 0.020, -0.001], [0.021, 0.021, -0.008], [0.018, 0.018, -0.024], [-0.02, -0.01, -0.044], [-0.10, -0.03, -0.052]]
    .map(([a, b, z]) => rectPath(w + a, h + b, 0.018, s).flatMap(([x, y], i, o) => { const q = o[(i + 1) % o.length]; return Math.abs(q[0] - x) > 0.05 ? Array.from({ length: 8 }, (_, k) => [lerp(x, q[0], k / 8), lerp(y, q[1], k / 8), z]) : [[x, y, z]]; }));
  put('matte', skin(shell, { closeU: true, capEnd: true }), INK.soft);
  put('alu', plate(rectPath(w + 0.0215, h + 0.0215, 0.019, s), -0.0065, -0.0035, 0.0008, 1, { holes: [rectPath(w + 0.0165, h + 0.0165, 0.016, s)], maxEdge: 0.02 }));

  // Hood: a suede brow that shades the glass, deepest over the centre.
  const path = [], half = w / 2 + 0.013, yt = h / 2 + 0.0125, yb = -h / 2 + 0.004;
  const arch = roundPath([[-half, yb], [-half, yt, 0.04], [half, yt, 0.04], [half, yb]], fine ? 12 : 4);
  for (let i = 0; i < arch.length - 1; i++) {
    const a = arch[i], b = arch[i + 1], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (fine ? 0.011 : 0.04)));
    for (let j = 0; j < k; j++) path.push([lerp(a[0], b[0], j / k), lerp(a[1], b[1], j / k)]);
  }
  path.push(arch[arch.length - 1]);
  const n = path.length, rows = [], seam = [], seamUp = [];
  path.forEach((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    const up = smoothstep(yb, yt, p[1]), crown = 0.0065 * (1 - (p[0] / half) ** 2) * up;
    const lip = lerp(0.004, 0.056, up ** 1.5) - 0.012 * (p[0] / half) ** 2 * up, th = lerp(0.006, 0.0115, up);
    const sec = roundPath([[0, -0.03, 0.002], [0, lip * 0.5 - 0.01], [0.0005, lip, 0.0022], [th * 0.72, lip + 0.0015, 0.0045], [th, lip * 0.45, 0.03], [th * 0.35, -0.034, 0.012]], fine ? 3 : 2, true);
    rows.push(sec.map(([o, z]) => [p[0] + nx * o, p[1] + ny * o + crown, z]));
    if (up > 0.5) { const o = th * 0.93, z = lip - 0.014; seam.push([p[0] + nx * o, p[1] + ny * o + crown + 0.0003, z]); seamUp.push(norm([nx, ny, 0.12])); }
  });
  put('suede', skin(rows, { closeU: true, capStart: true, capEnd: true }));
  if (fine) {
    const st = stitches(seam, seamUp, { len: 0.0058, gap: 0.003, r: 0.0007 });
    st.thin = true;
    put('matte', st, INK.thread).thin = true;
    for (const x of [-1, 1]) put('alu', screw(0.0028).move(x * (half - 0.003), yb - 0.004, 0.002));
  }
  // Neck into the pad.
  kit.add('leather', roundBox(0.17, 0.12, 0.046, 0.02, 2).place(CLUSTER.x, 0.690, 0.772, 0.1));
  for (const x of [-0.1, 0, 0.1]) lamps.push([CLUSTER.x + x, CLUSTER.y + 0.01, CLUSTER.z - 0.03, 0.0011, 1]);
}

// ---------------------------------------------------------------- centre console
const TUNNEL = spline([ // z: top y, half width, shoulder radius
  [-0.62, 0.462, 0.128, 0.03], [-0.30, 0.466, 0.128, 0.03], [-0.02, 0.458, 0.126, 0.028], [0.10, 0.452, 0.124, 0.02], [0.32, 0.462, 0.124, 0.016],
  [0.44, 0.503, 0.126, 0.016], [0.56, 0.578, 0.130, 0.016], [0.66, 0.640, 0.134, 0.016],
]);
export const tunnelTop = (z) => TUNNEL(z)[0];

// Face-space frame lying on the tunnel top, text reading towards the driver.
export function tunnelMatrix(x, z, lift = 0) {
  const a = Math.atan2(tunnelTop(z + 0.02) - tunnelTop(z - 0.02), 0.04);
  return new THREE.Matrix4().makeTranslation(x, tunnelTop(z) + 0.002 + lift, z).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2 + a));
}

export function buildConsole(legends, fine, lamps) {
  const kit = new Kit(), nz = fine ? 46 : 20;
  const zs = Array.from({ length: nz + 1 }, (_, i) => lerp(-0.62, 0.66, i / nz));
  // Leather body.
  kit.add('leather', skin(zs.map((z) => {
    const [y, w, r] = TUNNEL(z);
    return roundPath([[0.185, 0.15], [0.158, 0.30, 0.1], [w, y - 0.03, 0.05], [w - 0.004, y, r], [-w + 0.004, y, r], [-w, y - 0.03, 0.05], [-0.158, 0.30, 0.1], [-0.185, 0.15]], fine ? 5 : 2).map(([x, yy]) => [x, yy, z]);
  }), { flip: true }));
  // Carbon deck from the dash to the arm rest.
  const deck = zs.filter((z) => z > -0.03 && z < 0.65);
  kit.add('carbon', skin(deck.map((z) => {
    const [y, w] = TUNNEL(z);
    return roundPath([[w - 0.014, y - 0.002], [w - 0.0145, y + 0.0022, 0.0015], [-w + 0.0145, y + 0.0022, 0.0015], [-w + 0.014, y - 0.002]], 2).map(([x, yy]) => [x, yy, z]);
  }), { flip: true }));
  for (const s of [-1, 1]) {
    const edge = deck.map((z) => { const [y, w] = TUNNEL(z); return [s * (w - 0.0125), y + 0.0012, z]; });
    kit.add('alu', sweep(edge, () => roundPath([[-0.003, -0.0022, 0.0008], [0.0022, -0.0022, 0.0012], [0.0022, 0.0022, 0.0012], [-0.003, 0.0022, 0.0008]], 2, true), { up: [0, 1, 0] }));
    const glow = zs.filter((z) => z > -0.45 && z < 0.5).map((z) => { const [y, w] = TUNNEL(z); return [s * (w + 0.0015), y - 0.034, z]; });
    kit.add('strip', tube(glow, 0.0013, fine ? 6 : 4), [0.8, 0.8, 0.8]).thin = true;
    for (let i = 0; i < glow.length; i += fine ? 3 : 2) lamps.push([glow[i][0] + s * 0.014, glow[i][1] - 0.012, glow[i][2], 0.0014, 0]);
  }
  // Arm rest with a stitched spine.
  const arm = Array.from({ length: (fine ? 24 : 10) + 1 }, (_, i) => {
    const t = i / (fine ? 24 : 10), z = lerp(-0.5, -0.025, t), e = Math.min(1, Math.min(t, 1 - t) * 9), h = 0.026 * Math.sqrt(1 - (1 - e) ** 2) + 0.001, y = tunnelTop(z) - 0.004;
    const w = 0.100 - 0.012 * (1 - e) ** 2;
    return roundPath([[w, y, 0], [w, y + h, 0.02], [-w, y + h, 0.02], [-w, y, 0]], fine ? 6 : 2).map(([x, yy]) => [x, yy + 0.004 * (1 - (x / w) ** 2) * e, z]);
  });
  kit.add('leather', skin(arm, { flip: true }));
  if (fine) for (const x of [-0.055, 0.055]) {
    const pts = Array.from({ length: 60 }, (_, i) => { const z = lerp(-0.46, -0.06, i / 59); return [x, tunnelTop(z) + 0.0252 + 0.004 * (1 - (x / 0.1) ** 2), z]; });
    sewn(kit, pts, [0, 1, 0]);
  }

  buildSelector(kit, legends, fine);
  buildSwitches(kit, legends, fine);
  buildFin(kit, fine, lamps);
  return kit;
}

// Gated selector: a wave-shaped slot milled in an aluminium plate.
const SLOT = [[0.012, 0.040], [0.012, 0.016], [-0.012, 0.006], [-0.012, -0.034]];
export const GATE = { x: 0.012, z: 0.175 };
export function selectorMatrix() { return tunnelMatrix(GATE.x, GATE.z, 0.0025); }
function buildSelector(kit, legends, fine) {
  const m = selectorMatrix(), put = (mat, p, t) => kit.add(mat, p.apply(m), t);
  const sub2 = (r) => { // outline of the slot path thickened by r
    const c = curve(SLOT.map(([x, y]) => [x, y, 0]), fine ? 26 : 10), L = [], R = [];
    c.forEach((p, i) => { const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; L.push([p[0] + nx * r, p[1] + ny * r]); R.push([p[0] - nx * r, p[1] - ny * r]); });
    return [...R, ...L.reverse()];
  };
  const plateLine = rectPath(0.078, 0.128, 0.018, fine ? 7 : 3);
  put('gloss', plate(rectPath(0.084, 0.134, 0.021, fine ? 7 : 3), -0.004, 0.0016, 0.001, 2, { cap: 'front' }), INK.black);
  put('alu', plate(plateLine, 0.0005, 0.0042, 0.0012, 2, { holes: [sub2(0.0065)], cap: 'front' }), [0.30, 0.30, 0.32]);
  put('matte', plate(sub2(0.0075), 0, 0.0012, 0.0003, 1, { cap: 'front' }), INK.dark);
  if (fine) {
    for (const [x, y] of [[-0.031, 0.055], [0.031, 0.055], [-0.031, -0.055], [0.031, -0.055]]) put('alu', screw(0.0032).move(x, y, 0.004));
    for (const [t, x, y] of [['R', 0.030, 0.040], ['N', 0.030, 0.016], ['D', -0.030, 0.006], ['M', -0.030, -0.034]]) legend(kit, legends, t, x, y, 0.0044, 0.0115, t === 'R' ? [1, 0.16, 0.1] : [0.9, 0.92, 0.95]).apply(m);
  }
}

// The lever is a live part so that it can follow the gear.
export function buildLever(fine) {
  const kit = new Kit(), n = fine ? 28 : 10;
  const prof = [[0.0001, 0.074], [0.008, 0.0735], [0.0135, 0.070], [0.0158, 0.0625], [0.0150, 0.054], [0.0112, 0.045], [0.0085, 0.040], [0.0072, 0.036]];
  const turn = (p, seg) => skin(Array.from({ length: seg }, (_, j) => { const a = (j / seg) * Math.PI * 2; return p.map(([r, z]) => [Math.cos(a) * r, -Math.sin(a) * r, z]); }), { closeV: true });
  kit.add('alu', turn(prof, n));
  kit.add('alu', turn([[0.0072, 0.036], [0.0046, 0.033], [0.0046, 0.0]], fine ? 16 : 6));
  kit.add('gloss', turn([[0.0092, 0.0365], [0.0092, 0.0325], [0.0050, 0.0318]], fine ? 24 : 8), INK.red);
  return kit;
}
export const leverPath = () => curve(SLOT.map(([x, y]) => [x, y, 0]), 30);

function buildSwitches(kit, legends, fine) {
  // Start button and volume ring ahead of the gate.
  const at = (x, z, fn) => { const m = tunnelMatrix(x, z, 0.0004); const k = new Kit(); fn(k); kit.merge(k, m); };
  at(0.046, 0.288, (k) => {
    k.add('alu', ring(0.0175, 0.0215, 0.007, 0.0014, fine ? 30 : 16));
    k.add('gloss', ring(0.0002, 0.0172, 0.0045, 0.0014, fine ? 30 : 16), INK.red);
    legend(k, legends, t('啟動', 'START'), 0, 0, 0.0048, 0.011, [1, 0.9, 0.85]);
  });
  at(-0.046, 0.288, (k) => {
    k.add('alu', ring(0.0165, 0.019, 0.004, 0.001, fine ? 30 : 16));
    k.add('alu', ring(0.0002, 0.0155, 0.013, 0.0016, fine ? 28 : 12));
    if (fine) k.add('gloss', roundBox(0.0014, 0.008, 0.001, 0.0004, 1).move(0, 0.009, 0.0131), INK.red);
  });
  if (!fine) return;
  // Row of guarded toggles across the slope.
  at(0, 0.405, (k) => {
    k.add('gloss', plate(rectPath(0.188, 0.046, 0.010, 5), -0.002, 0.0024, 0.0011, 2, { cap: 'front' }), INK.black);
    ['damper', 'esc', 'hazard', 'lift', 'exhaust'].forEach((icon, i) => {
      const x = (i - 2) * 0.034, hot = icon === 'hazard';
      if (hot) {
        k.add('gloss', roundBox(0.022, 0.020, 0.008, 0.003, 2).move(x, 0.002, 0.0025), INK.red);
        legend(k, legends, icon, x, 0.002, 0.0067, 0.014, [1, 0.8, 0.75]);
      } else {
        k.add('alu', ring(0.0058, 0.0085, 0.003, 0.0008, 24).move(x, 0.004, 0.0022));
        k.add('alu', roundBox(0.0058, 0.0062, 0.021, 0.0026, 1).place(x, 0.0065, 0.0115, i % 2 ? -0.35 : 0.35));
        legend(k, legends, icon, x, -0.0145, 0.0026, 0.0095);
      }
      if (i < 4) k.add('alu', sweep([[x + 0.017, -0.012, 0.001], [x + 0.017, -0.010, 0.012], [x + 0.017, 0.010, 0.012], [x + 0.017, 0.012, 0.001]].map((p) => p), () => [[-0.0011, -0.0011], [0.0011, -0.0011], [0.0011, 0.0011], [-0.0011, 0.0011]], { up: [1, 0, 0] }));
    });
  });
  // Climate row under the vents.
  at(0, 0.535, (k) => {
    k.add('gloss', plate(rectPath(0.196, 0.040, 0.009, 5), -0.002, 0.0024, 0.0011, 2, { cap: 'front' }), INK.black);
    ['defrost', 'fan', 'mirror', 'lock', 'light'].forEach((icon, i) => button(k, legends, { x: (i - 2) * 0.0355, y: 0, z: 0.0022, w: 0.030, h: 0.024, d: 0.0014, icon, scale: 0.62, n: 2 }));
  });
}

// The fin: a leather-wrapped rail that leaves the dash and falls to the tunnel,
// closing the driver's cell off from the passenger.
function buildFin(kit, fine, lamps) {
  const line = curve([[-0.128, 0.700, 0.668], [-0.146, 0.690, 0.585], [-0.153, 0.640, 0.475], [-0.152, 0.565, 0.360], [-0.148, 0.505, 0.235], [-0.140, 0.476, 0.110], [-0.130, 0.462, 0.0]], fine ? 44 : 16);
  const w = (s) => 0.0165 - 0.006 * smoothstep(0.7, 1, s), hh = (s) => 0.026 - 0.014 * smoothstep(0.55, 1, s);
  kit.add('leather', sweep(line, (i, s) => Array.from({ length: fine ? 16 : 8 }, (_, k, n = fine ? 16 : 8) => { const a = (k / n) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), e = 0.78; return [Math.sign(c) * Math.abs(c) ** e * hh(s), Math.sign(q) * Math.abs(q) ** e * w(s)]; }), { up: [0, 1, 0] }));
  if (fine) {
    const n = line.length, pts = [], ups = [], trim = [];
    line.forEach((p, i) => {
      const s = i / (n - 1), a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)], t = norm(sub(b, a)), u = norm(add([0, 1, 0], t, -t[1]));
      pts.push(add(p, u, hh(s) + 0.0003)); ups.push(u);
      trim.push(add(add(p, u, -hh(s) * 0.15), [1, 0, 0], w(s) + 0.0002));
    });
    sewn(kit, pts, ups);
    kit.add('alu', tube(trim.slice(3, -8), 0.0021, 8)).thin = true;
  }
  // Web under the rail, set in from both faces.
  const web = line.map((p) => {
    const [y, w] = TUNNEL(p[2]), x0 = -(w - 0.006), top = Math.max(y, p[1] - 0.008), foot = y - 0.012;
    return [[x0 + 0.004, foot, p[2]], [p[0] + 0.007, top, p[2]], [p[0] - 0.007, top, p[2]], [x0 - 0.010, foot - 0.03, p[2]]];
  });
  kit.add('carbon', skin(web));
  lamps.push([-0.115, 0.6, 0.45, 0.0006, 0]);
}
