import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/math.js';
import { add, curve, dist, ellipsePath, Kit, plate, rectPath, roundBox, roundPath, skin, stitches, sweep, tube } from './geo.js';
import { button, INK, legend, ring, sewn } from './parts.js';
import { canopy, pillarBand } from './layout.js';
import { spline } from './dash.js';

const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

// ---------------------------------------------------------------- doors
// Left door in car axes; the right one is its mirror. Door inner line by z:
// x of the main panel, height of the window ledge.
const DOOR = spline([
  [-0.62, 0.650, 0.782], [-0.44, 0.672, 0.782], [-0.2, 0.692, 0.779], [0.1, 0.702, 0.772], [0.4, 0.704, 0.764], [0.66, 0.700, 0.748], [0.85, 0.690, 0.715], [1.02, 0.670, 0.67],
]);

export function buildDoor(legends, fine, lamps, driver) {
  const kit = new Kit(), nz = fine ? 40 : 16, seg = fine ? 5 : 2, zs = steps(-0.62, 1.0, nz);
  const band = (mat, pts, tint) => kit.add(mat, skin(zs.map((z) => { const [x, y] = DOOR(z); return roundPath(pts(x, y, z), seg).map(([a, b]) => [a, b, z]); }), { flip: true }), tint);
  // Window ledge rolling into a padded upper, seamed above the carbon.
  band('leather', (x, y, z) => { const g = canopy(5.5, z, 0.005); return [[g[0] + 0.004, y - 0.03], [g[0] - 0.012, y - 0.004, 0.01], [x + 0.018, y, 0.022], [x - 0.006, y - 0.040, 0.03], [x - 0.004, y - 0.088, 0.012], [x + 0.014, y - 0.096]]; });
  band('carbon', (x, y) => [[x + 0.012, y - 0.090], [x + 0.013, y - 0.115, 0.02], [x + 0.010, y - 0.170, 0.02], [x + 0.012, y - 0.186]]);
  band('suede', (x, y) => [[x + 0.014, y - 0.176], [x - 0.002, y - 0.182, 0.008], [x - 0.006, y - 0.24, 0.05], [x - 0.004, y - 0.36, 0.08], [x + 0.012, y - 0.395]]);
  band('leather', (x, y) => [[x + 0.014, y - 0.385], [x + 0.001, y - 0.392, 0.006], [x + 0.004, y - 0.50, 0.06], [x + 0.022, 0.150]], [0.8, 0.8, 0.8]);
  const at = (z, dx, dy) => { const [x, y] = DOOR(z); return [x + dx, y + dy, z]; };
  const along = (z0, z1, dx, dy, n = nz) => steps(z0, z1, n).map((z) => at(z, dx, dy));

  kit.add('alu', sweep(along(-0.44, 0.9, 0.0105, -0.1765), () => ellipsePath(0.0032, 0.0032, fine ? 8 : 5), { up: [0, 1, 0] }));
  const glow = along(-0.42, 0.62, 0.0095, -0.0985);
  kit.add('strip', tube(glow, 0.0015, fine ? 6 : 4), [1, 1, 1]).thin = true;
  for (let i = 0; i < glow.length; i += fine ? 3 : 2) lamps.push([glow[i][0] - 0.02, glow[i][1] - 0.012, glow[i][2], 0.0013, 0]);
  if (fine) {
    for (const d of [-0.030, -0.0385]) {
      const p = along(-0.44, 0.62, 0, 0, 120).map(([x, y, z]) => [x - 0.0048 + (d + 0.04) * 0.55, y + d, z]);
      sewn(kit, p, [-0.92, 0.38, 0]);
    }
    sewn(kit, along(-0.44, 0.7, -0.0062, -0.355, 90), [-1, 0, 0]);
  }

  // Arm rest, growing out of the panel and dying back into it.
  const arm = steps(0, 1, fine ? 30 : 12).map((t) => {
    const z = lerp(-0.34, 0.45, t), [x, y] = DOOR(z), e = Math.sqrt(Math.max(0, 1 - Math.abs(2 * t - 1) ** 5)), out = 0.004 + 0.064 * e * (1 - 0.25 * t), h = 0.012 + 0.022 * e;
    const yc = y - 0.215 + 0.030 * t;
    return roundPath([[x + 0.02, yc + h], [x - out + 0.006, yc + h, 0.018], [x - out, yc - h * 0.4, 0.016], [x - out * 0.45, yc - h * 1.5, 0.02], [x + 0.02, yc - h * 1.8]], seg).map(([a, b]) => [a, b, z]);
  });
  kit.add('leather', skin(arm, { flip: true }));
  if (fine) {
    const p = steps(0.06, 0.94, 80).map((t) => { const z = lerp(-0.34, 0.45, t), [x, y] = DOOR(z), e = Math.sqrt(Math.max(0, 1 - Math.abs(2 * t - 1) ** 5)); return [x - (0.004 + 0.064 * e * (1 - 0.25 * t)) + 0.021, y - 0.215 + 0.030 * t + 0.0123 + 0.022 * e, z]; });
    sewn(kit, p, [0, 1, 0]);
  }

  // Pull handle: a machined bar standing off the carbon.
  const bar = curve([at(0.10, 0.012, -0.122), at(0.125, -0.018, -0.126), at(0.20, -0.034, -0.130), at(0.30, -0.034, -0.130), at(0.375, -0.018, -0.127), at(0.40, 0.012, -0.124)], fine ? 36 : 10);
  kit.add('alu', sweep(bar, () => ellipsePath(0.0105, 0.0062, fine ? 16 : 6, 2.8), { up: [0, 1, 0] }));
  // Release lever in its cup, ahead of the pull.
  const face = (z, dx, dy) => new THREE.Matrix4().makeTranslation(...at(z, dx, dy)).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2));
  const put = (m, mat, p, t) => kit.add(mat, p.apply(m), t);
  const cup = face(0.500, 0.0095, -0.138);
  put(cup, 'gloss', plate(rectPath(0.088, 0.034, 0.012, seg), 0, 0.0035, 0.0014, 2, { cap: 'front' }), INK.black);
  put(cup, 'alu', roundBox(0.070, 0.013, 0.008, 0.0036, fine ? 3 : 1).place(0.002, 0.002, 0.0085, 0, 0.09));
  // Speaker.
  const sp = face(0.56, -0.001, -0.47);
  put(sp, 'alu', ring(0.070, 0.0755, 0.005, 0.0015, fine ? 44 : 20));
  put(sp, 'perf', ring(0.0002, 0.0702, 0.0026, 0.001, fine ? 48 : 16), [0.7, 0.7, 0.7]);
  if (fine) {
    legend(kit, legends, 'KAZE', 0, 0, 0.0032, 0.010, [0.5, 0.52, 0.55]).apply(sp);
    // Window and mirror switches on the arm rest.
    const [ax, ay] = DOOR(0.33), pad = new THREE.Matrix4().makeTranslation(ax - 0.026, ay - 0.1545, 0.345).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2 + 0.05));
    const k = new Kit();
    k.add('gloss', plate(rectPath(0.050, 0.115, 0.010, 5), -0.004, 0.002, 0.001, 2, { cap: 'front' }), INK.black);
    (driver ? ['window', 'window', 'mirror', 'lock'] : ['window', 'lock']).forEach((icon, i, o) => button(k, legends, { x: o.length === 4 && i < 2 ? (i ? 0.011 : -0.011) : 0, y: 0.036 - (o.length === 4 ? Math.max(0, i - 1) : i) * 0.034, z: 0.002, w: o.length === 4 && i < 2 ? 0.019 : 0.036, h: 0.024, d: 0.0032, icon, scale: 0.6, n: 1 }));
    kit.merge(k, pad);
  }
  // Map pocket lip.
  kit.add('leather', sweep(curve([at(-0.36, 0.012, -0.44), at(-0.30, -0.024, -0.45), at(-0.05, -0.032, -0.455), at(0.25, -0.030, -0.45), at(0.40, 0.012, -0.44)], fine ? 40 : 10), () => roundPath([[-0.085, -0.004, 0.003], [0.004, -0.007, 0.006], [0.004, 0.006, 0.006], [-0.085, 0.004, 0.003]], fine ? 4 : 1, true), { up: [0, 1, 0] }), [0.85, 0.85, 0.85]);
  return kit;
}

// ---------------------------------------------------------------- roof, pillars
// u on the canopy at a given distance across from the rail.
function railU(z, d) {
  const s = Math.sign(d), rail = canopy(3, z);
  let lo = 0, hi = 2.6;
  for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (dist(canopy(3 + s * m, z), rail) < Math.abs(d)) lo = m; else hi = m; }
  return 3 + s * lo;
}

const PILLAR = [[0, 0.003], [0, 0.020], [0.012, 0.0295], [0.05, 0.034], [0.14, 0.037], [0.3, 0.0395], [0.5, 0.0405], [0.62, 0.040], [0.7, 0.0395], [0.86, 0.037], [0.95, 0.034], [0.988, 0.0295], [1, 0.020], [1, 0.003]];

export function buildShell(legends, fine) {
  const kit = new Kit(), seg = fine ? 5 : 2;
  const front = (x) => 0.112 - 0.30 * x * x;

  // Head lining with a rolled front edge.
  const nu = fine ? 36 : 12, us = steps(-3.05, 3.05, nu);
  const rowsAt = [[0.020, 0.016], [0.021, 0.028], [0.014, 0.038], [0, 0.041], ...steps(0.05, 1, fine ? 16 : 5).map((t) => [-t * 0.72, 0.034 + 0.003 * Math.sin(t * 3)])];
  kit.add('suede', skin(rowsAt.map(([dz, inset]) => us.map((u) => { const x = canopy(u, 0.1)[0], z = front(x) + dz; return canopy(u, z, inset); }))));
  if (fine) for (const s of [-1, 1]) {
    const pts = [], ups = [];
    for (let i = 0; i <= 60; i++) { const z = lerp(0.075, -0.56, i / 60), p = canopy(s * 1.75, z, 0.0385); pts.push(p); ups.push([-s * 0.15, -1, 0]); }
    sewn(kit, pts, ups);
  }

  // Pillar and rail trim: one soft moulding from the dash to the rear shelf.
  for (const s of [-1, 1]) {
    const zs = steps(1.07, -0.62, fine ? 54 : 20);
    const rows = zs.map((z) => {
      // Thin beside the windscreen, so as to hide little of the road.
      const [bi, bo] = pillarBand(z), rest = smoothstep(0.27, 0, z), over = lerp(0.003, 0.0145, rest);
      const a = railU(z, -bi - over), b = railU(z, bo + over);
      // Nearly square shoulders: the moulding has to swallow the pillar's inner skin.
      return PILLAR.map(([t, d]) => canopy(s * lerp(a, b, t), z, d * lerp(0.31, 1, rest)));
    });
    kit.add('suede', skin(rows, { flip: s < 0 }));
    if (fine) {
      const mid = zs.filter((z) => z < 0.98 && z > -0.4).map((z) => { const bo = pillarBand(z)[1]; return canopy(s * railU(z, bo * 0.35), z, 0.0403 * lerp(0.31, 1, smoothstep(0.27, 0, z))); });
      // Dark thread here: red dashes beside the road would draw the eye
      kit.add('matte', stitches(mid, [-s * 0.8, -0.5, 0], { len: 0.0072, gap: 0.0036, r: 0.00075 }), INK.grey).thin = true;
    }
    // Sail panel in the front corner of the side window: closes the end of the
    // dash against the glass and carries a tweeter.
    const sail = [[0, 0.006], [0, 0.0135], [0.006, 0.0165], [0.03, 0.0175], [0.14, 0.0175], [0.3, 0.0175], [0.46, 0.0175]].map(([dz, inset]) =>
      [...steps(3.35, 6.6, fine ? 13 : 6), 7.2].map((u) => { const p = canopy(s * Math.min(u, 6.6), 0.765 + 0.060 * (1 - smoothstep(3.4, 6, u)) + dz, inset); if (u > 7) p[1] -= 0.14; return p; }));
    kit.add('suede', skin(sail, { flip: s > 0 }));
    // Waist seal: a black lip along the foot of the glass.
    const seal = steps(1.05, -0.62, fine ? 30 : 10).map((z) => {
      const low = canopy(s * 6.3, z, 0.014);
      return [canopy(s * 5.56, z, 0.003), canopy(s * 5.54, z, 0.0115), canopy(s * 5.62, z, 0.0145), canopy(s * 6.0, z, 0.0145), low, [low[0], low[1] - 0.10, low[2]]];
    });
    kit.add('matte', skin(seal, { flip: s < 0 }), INK.black);
    // Quarter panel behind the door glass.
    const q = steps(-0.40, -0.63, fine ? 8 : 3).map((z) => steps(3.2, 6.1, fine ? 16 : 6).map((u) => { const lead = 0.12 * smoothstep(3, 6, u); return canopy(s * u, z - lead * smoothstep(-0.63, -0.40, z), 0.022); }));
    kit.add('suede', skin(q, { flip: s < 0 }));
    // Belt from its upper guide to the floor reel, with the buckle parked.
    const strap = curve([[s * 0.596, 0.905, -0.470], [s * 0.626, 0.80, -0.455], [s * 0.652, 0.60, -0.425], [s * 0.655, 0.36, -0.385], [s * 0.655, 0.18, -0.360]], fine ? 24 : 8);
    kit.add('cloth', sweep(strap, () => [[-0.0009, -0.022], [0.0009, -0.022], [0.0009, 0.022], [-0.0009, 0.022]], { up: [-s, 0, 0], caps: false }), INK.belt);
    kit.add('matte', roundBox(0.022, 0.058, 0.070, 0.009, fine ? 3 : 1).move(s * 0.600, 0.915, -0.478), INK.soft);
    if (fine) kit.add('alu', roundBox(0.005, 0.040, 0.052, 0.002, 2).place(s * 0.642, 0.56, -0.415, 0.1));
  }

  // Visors folded against the lining.
  for (const s of [-1, 1]) {
    const m = (u, v) => { const x = s * (0.285 + u), z = front(x) - 0.018 - v; let k = 0; for (let i = 0; i < 6; i++) { const p = canopy(s * k, z); k += (Math.abs(x) - Math.abs(p[0])) / 0.18; } return canopy(s * k, z, 0.054); };
    const pad = roundPath([[-0.155, 0.004, 0.02], [0.155, 0.010, 0.02], [0.150, 0.112, 0.03], [-0.150, 0.118, 0.03]], seg, true);
    const c = [0, 0.06], shape = [[1, -0.004], [1.0, 0], [0.985, 0.004], [0.95, 0.0065], [0.6, 0.008], [0.05, 0.0085]];
    kit.add('suede', skin(shape.map(([k, h]) => pad.map(([x, y]) => { const p = m(c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k); return [p[0], p[1] - h, p[2]]; })), { closeU: true, flip: s < 0 }));
    if (fine) {
      const line = roundPath([[-0.147, 0.012, 0.016], [0.147, 0.018, 0.016], [0.142, 0.104, 0.024], [-0.142, 0.110, 0.024]], 4, true).map(([x, y]) => { const p = m(x, y); return [p[0], p[1] - 0.0068, p[2]]; });
      line.push(line[0]);
      kit.add('matte', stitches(line, [0, -1, 0], { len: 0.0055, gap: 0.0035, r: 0.0006 }), INK.thread).thin = true;
    }
  }
  // Overhead lamp pod.
  {
    const c = canopy(0, 0.0, 0.040), m = new THREE.Matrix4().makeTranslation(...c).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.12)).multiply(new THREE.Matrix4().makeRotationZ(Math.PI));
    const k = new Kit();
    k.add('gloss', plate(rectPath(0.12, 0.062, 0.016, seg), -0.01, 0.007, 0.003, 3, { cap: 'front' }), INK.black);
    if (fine) { button(k, legends, { x: -0.034, y: 0, z: 0.007, w: 0.026, h: 0.026, d: 0.002, icon: 'light', n: 1 }); button(k, legends, { x: 0.034, y: 0, z: 0.007, w: 0.026, h: 0.026, d: 0.002, icon: 'light', n: 1 }); button(k, legends, { x: 0, y: 0, z: 0.007, w: 0.026, h: 0.026, d: 0.002, icon: 'phone', n: 1 }); }
    kit.merge(k, m);
  }
  return kit;
}

// ---------------------------------------------------------------- floor and bulkhead
export function buildTub(fine) {
  const kit = new Kit(), seg = fine ? 6 : 2;
  const path = roundPath([[-0.56, 0.42], [-0.43, 0.40, 0.05], [-0.40, 0.165, 0.06], [0.68, 0.160, 0.14], [0.955, 0.36, 0.09], [0.97, 0.60]], seg);
  kit.add('carpet', skin(steps(-0.74, 0.74, fine ? 24 : 8).map((x) => path.map(([z, y]) => [x, y + 0.006 * Math.sin(z * 9 + x * 4), z - 0.04 * smoothstep(0.48, 0.62, Math.abs(x)) * smoothstep(0.7, 0.95, z)])), { flip: true }));
  for (const s of [-1, 1]) {
    // Sill: carbon tub edge with a machined tread.
    kit.add('carbon', skin(steps(-0.46, 0.86, fine ? 30 : 8).map((z) => roundPath([[s * 0.735, 0.262], [s * 0.660, 0.262, 0.018], [s * 0.628, 0.150]], seg).map(([x, y]) => [x, y, z])), { flip: s > 0 }));
    kit.add('alu', plate(rectPath(0.60, 0.034, 0.008, 4), 0, 0.0028, 0.001, 2, { cap: 'front' }).place(s * 0.693, 0.2615, 0.12, -Math.PI / 2, 0, Math.PI / 2, 'YXZ'));
    // Loose mat with a bound edge.
    const mat = roundPath([[-0.18, -0.26, 0.05], [0.18, -0.26, 0.05], [0.165, 0.26, 0.05], [-0.165, 0.26, 0.05]], seg, true);
    const lay = (p) => { const z = p[1] + 0.44, x = p[0] + s * 0.40, h = p[2]; p[0] = x; p[2] = z; p[1] = 0.170 + h + 0.55 * Math.max(0, z - 0.60) ** 1.5; };
    kit.add('carpet', plate(mat, 0, 0.007, 0.003, 2, { cap: 'front', maxEdge: 0.07 }).warp(lay).flip(false).warp(() => {}), [1, 1, 1]);
    if (fine) {
      const e = [...mat, mat[0]].map(([x, y]) => { const p = [x * 0.965, y * 0.977, 0.0075]; lay(p); return p; });
      kit.add('matte', stitches(e, [0, 1, 0], { len: 0.012, gap: 0.006, r: 0.0012 }), INK.thread).thin = true;
    }
  }
  // Dead pedal.
  kit.add('alu', roundBox(0.075, 0.19, 0.010, 0.004, 2).place(0.585, 0.285, 0.880, 0.62));
  if (fine) for (let i = 0; i < 5; i++) kit.add('matte', roundBox(0.056, 0.009, 0.006, 0.003, 1).place(0.585, 0.285 + (i - 2) * 0.026, 0.8745 + (i - 2) * 0.0187, 0.62), INK.black);

  // Rear bulkhead with its small window.
  const half = [[0.70, 0.150], [0.69, 0.762]];
  for (const u of steps(6, 0, fine ? 24 : 8)) { const p = canopy(u, -0.55, 0.028); half.push([p[0], p[1]]); }
  const out = [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
  const lean = (p) => { p[2] += -0.525 - 0.045 * clamp((p[1] - 0.4) / 0.6, 0, 1); };
  const win = roundPath([[-0.27, 0.885, 0.03], [0.27, 0.885, 0.03], [0.215, 1.045, 0.04], [-0.215, 1.045, 0.04]], seg, true);
  kit.add('suede', plate(out, -0.012, 0, 0.002, 1, { holes: [win], cap: 'front', maxEdge: 0.12 }).warp(lean));
  const win2 = roundPath([[-0.285, 0.872, 0.036], [0.285, 0.872, 0.036], [0.226, 1.058, 0.048], [-0.226, 1.058, 0.048]], seg, true);
  kit.add('gloss', plate(win2, -0.03, 0.010, 0.004, 3, { holes: [win], cap: 'front', maxEdge: 0.12 }).warp(lean), INK.black);
  // Padded lower panel in three quilted channels.
  for (let i = 0; i < 3; i++) kit.add('leather', roundBox(1.18 - i * 0.02, 0.108, 0.05, 0.022, fine ? 2 : 1).move(0, 0.50 + i * 0.112, -0.532 - i * 0.008));
  return kit;
}

// ---------------------------------------------------------------- pedals, in car axes with their pivots
export function buildPedals(fine) {
  const make = (w, h, holes) => {
    const k = new Kit(), o = rectPath(w, h, 0.012, fine ? 5 : 2);
    k.add('alu', plate(o, 0, 0.007, 0.002, 1, { holes: holes.map(([x, y]) => ellipsePath(0.0052, 0.0052, fine ? 9 : 5).map(([a, b]) => [a + x, b + y])) }));
    if (fine) for (const [x, y] of holes) k.add('matte', ring(0.0001, 0.0046, 0.0098, 0.0012, 7).move(x, y, 0), INK.black);
    k.add('matte', roundBox(0.018, 0.17, 0.012, 0.004, 1).move(0, h / 2 + 0.05, -0.012), INK.soft);
    return k;
  };
  const grid = (nx, ny, dx, dy) => { const o = []; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) o.push([(i - (nx - 1) / 2) * dx, (j - (ny - 1) / 2) * dy]); return o; };
  const turn = new THREE.Matrix4().makeRotationY(Math.PI);
  const at = (k, dy) => { const m = new THREE.Matrix4().makeRotationX(0.42).multiply(turn).multiply(new THREE.Matrix4().makeTranslation(0, dy, 0)); const o = new Kit(); o.merge(k, m); return o; };
  return {
    throttle: { kit: at(make(0.052, 0.140, grid(2, 5, 0.024, 0.025)), -0.16), pivot: [0.262, 0.475, 0.800] },
    brake: { kit: at(make(0.086, 0.070, grid(4, 3, 0.019, 0.021)), -0.17), pivot: [0.372, 0.500, 0.775] },
  };
}
