// Dressed bodies. Each outfit is an implicit figure in its clothes, measured off a
// skeleton, and skinned with charts for trunk, sleeves, legs, shoes and hands.
// The same recipe at lower settings gives the far versions and the shadow caster.
import { clamp, lerp, smoothstep } from '../core/math.js';
import { Geo } from './mesh.js';
import { R } from './regions.js';
import { B, SPREAD, humanSkin } from './rig.js';
import { Field, trace } from './sdf.js';

export const LEVELS = [
  { trunk: [28, 20], arm: [12, 14], leg: [14, 17], shoe: [12, 9], hand: 2, extra: 2 },
  { trunk: [16, 10], arm: [8, 7], leg: [8, 8], shoe: [8, 5], hand: 1, extra: 1 },
  { trunk: [10, 6], arm: [5, 4], leg: [6, 5], shoe: [5, 3], hand: 0, extra: 0 },
  { trunk: [7, 5], arm: [4, 3], leg: [5, 4], shoe: [4, 2], hand: 0, extra: 0 },
];

const ridge = (a) => 1 - 2 * Math.abs(Math.sin(a));
const bell = (x, w) => Math.exp(-(x * x) / (w * w));
const sinS = Math.sin(SPREAD), cosS = Math.cos(SPREAD);

export function buildBody(rig, spec, level) {
  const { y, k } = rig, q = LEVELS[level], fine = level < 2;
  const skin = humanSkin(rig), geo = new Geo();
  const { top, bottom } = spec;
  const loose = (top.loose ?? 0.012) * k, bulk = rig.bulk, female = spec.sex === 'f';
  const at = (t) => lerp(y.hip, y.neck, t);
  const S = [rig.shoulder, y.shoulder, -0.014 * k];
  const armAt = (side, t, z = S[2]) => [side * (S[0] + t * sinS), S[1] - t * cosS, z];
  const armLen = rig.upper + rig.fore;
  const sleeve = (top.sleeveR ?? [0.058, 0.05, 0.04]).map((r) => r * k);
  const hemY = y.hip + (top.hem ?? -0.05) * k;

  // ---- Upper body with sleeves, one field so the armholes close up.
  const up = new Field(0.055 * k);
  const chest = 0.155 * bulk, depth = 0.108 * bulk;
  up.ellipsoid([0, at(0.62), -0.006 * k], [chest * k + loose, 0.2 * k, depth * k + loose]);
  up.ellipsoid([0, at(0.3), (0.002 + (spec.belly ?? 0) * 0.4) * k], [(female ? 0.12 : 0.134) * bulk * k + loose, 0.17 * k, (0.092 * bulk + (spec.belly ?? 0)) * k + loose]);
  up.ellipsoid([0, y.hip + 0.045 * k, -0.008 * k], [(female ? 0.162 : 0.15) * k + loose * 0.8, 0.13 * k, 0.108 * k + loose * 0.8]);
  for (const s of [-1, 1]) up.cone([s * 0.03 * k, S[1] + 0.012 * k, -0.02 * k], [s * S[0] * 0.86, S[1] - 0.012 * k, -0.018 * k], 0.064 * k + loose * 0.5, 0.043 * k + loose * 0.6);
  up.cone([0, S[1] - 0.01 * k, -0.024 * k], [0, y.neck + 0.05 * k, -0.014 * k], 0.084 * k, 0.05 * k + loose * 0.4, { sz: 0.9 });
  if (female) for (const s of [-1, 1]) up.ellipsoid([s * 0.062 * k, at(0.63), 0.07 * k], [0.058 * k + loose * 0.5, 0.055 * k, 0.045 * k + loose * 0.5]);
  else for (const s of [-1, 1]) up.ellipsoid([s * 0.075 * k, at(0.7), 0.056 * k], [0.075 * k, 0.06 * k, 0.045 * k + loose * 0.4]);
  if (top.hemR) up.cone([0, at(0.45), 0], [0, hemY - 0.05 * k, 0], (chest - 0.02) * k + loose, top.hemR * k, { sz: 0.74 });
  if (top.hood) up.ellipsoid([0, y.neck - 0.005 * k, -0.082 * k], [0.095 * k, 0.05 * k, 0.05 * k], { tilt: 0.5 });
  for (const s of [-1, 1]) {
    up.cone(armAt(s, 0.018 * k), armAt(s, rig.upper), sleeve[0] * 0.86, sleeve[1], { k: 0.04 * k });
    up.cone(armAt(s, rig.upper), armAt(s, armLen + 0.03 * k), sleeve[1], sleeve[2], { k: 0.02 * k });
  }
  const upper = up.seal();

  const creases = spec.creases ?? 1;
  const topFold = (x, yy, z) => {
    if (!fine) return 0;
    const ax = Math.abs(x), t = (ax - S[0]) * sinS - (yy - S[1]) * cosS;
    const inArm = ax > S[0] + 0.02 * k ? smoothstep(0.02 * k, 0.08 * k, t) : 0;
    const wave = 0.0016 * Math.sin(x * 31 + 3 * Math.sin(yy * 23 + z * 11)) * Math.sin(yy * 47 + 2.5 * Math.sin(x * 19 - z * 29));
    const elbow = 0.0042 * bell(t - rig.upper, 0.055 * k) * ridge(t * 62 + z * 22 + x * 5);
    const cuff = top.sleeve ? 0 : 0.0036 * bell(t - armLen + 0.05 * k, 0.05 * k) * ridge(t * 95 + z * 30);
    const waist = 0.0045 * bell(yy - (hemY + 0.09 * k), 0.07 * k) * ridge(yy * 48 + Math.sin(Math.atan2(x, z) * 3 + 1) * 1.6);
    const drape = 0.004 * (1 - smoothstep(hemY, hemY + 0.22 * k, yy)) * Math.sin(Math.atan2(x, z) * 9 + yy * 6);
    return creases * k * (wave + inArm * (elbow + cuff) + (1 - inArm) * (waist + drape));
  };

  const cloth = (r) => (x, yy, z) => [Math.atan2(x, z) * r, yy];
  const neckLine = (x, z) => y.neck + (top.neck === 'v' ? 0.006 : top.gap !== undefined ? 0.02 : 0.012) * k - (z > 0 ? (top.neck === 'v' ? 0.95 : top.gap !== undefined ? 0.3 : 0.45) * z : -0.05 * z);
  {
    const from = geo.faces, [nu, nv] = q.trunk;
    const bendAt = 0.72, y1 = y.shoulder - 0.06 * k;
    geo.skin(skin.trunk).chart(upper, {
      nu, nv, closed: true, region: R.TOP, bump: topFold, ao: 0.035 * k, uv: cloth(0.15),
      ray(u, v, r) {
        const a = u * Math.PI * 2 + Math.PI, flat = Math.min(1, v / bendAt), e = Math.max(0, (v - bendAt) / (1 - bendAt));
        const lift = e * 1.42;
        r.ox = 0; r.oy = lerp(hemY, y1, flat); r.oz = -0.012 * k;
        r.dx = Math.sin(a) * Math.cos(lift); r.dy = Math.sin(lift); r.dz = Math.cos(a) * Math.cos(lift);
        r.far = Math.min(0.42 * k, Math.abs(r.dx) > 1e-3 ? (S[0] + 0.028 * k) / Math.abs(r.dx) : 9);
      },
    });
    if (fine) geo.split(from, (x, yy, z) => neckLine(x, z) - yy, undefined, null);
    dressTrunk(from);
  }

  // Colours that change across the front: openings, straps, bibs.
  function dressTrunk(from) {
    const cut = (s, inside, only) => geo.split(from, s, inside, undefined, only);
    if (level > 1 && !top.open) return;
    if (top.open) {
      // Jacket worn open over a shirt; the gap widens to the collar.
      const w0 = top.open[0] * k, w1 = top.open[1] * k;
      cut((x, yy, z) => (z > 0 ? lerp(w0, w1, smoothstep(at(spec.tie ? 0.38 : 0.2), at(0.98), yy)) - Math.abs(x) : -1), R.INNER, R.TOP);
      if (spec.tie && fine) geo.band(from, (x, yy, z) => (z > 0 ? x * (1 - 0.9 * (y.neck - yy)) : 1), 0.0165 * k, R.OVER, R.INNER);
    }
    if (level > 1) return;
    const strip = (d, w, region, only) => geo.band(from, d, w * k, region, only);
    if (top.zip) strip((x, yy, z) => (z > 0 ? x : 1), 0.0045, R.STEEL, R.TOP);
    if (top.placket) strip((x, yy, z) => (z > 0 ? x - 0.014 * k : 1), 0.0018, R.STRAP, R.TOP);
    if (bottom.bib) {
      const edge = at(0.72), low = at(0.42);
      cut((x, yy, z) => (z > 0.01 ? lerp(low, edge, smoothstep(0.15 * k, 0.1 * k, Math.abs(x))) : low + 0.04 * k) - yy, R.BOTTOM, R.TOP);
      strip((x, yy, z) => Math.abs(x) - (z > 0 ? 0.086 * k - 0.12 * Math.max(0, yy - edge) : 0.05 * k + 0.1 * (yy - low)), 0.017, R.BOTTOM, R.TOP);
    }
    if (spec.straps) strip((x, yy, z) => (yy < at(0.32) ? 1 : Math.abs(x) - 0.08 * k - (z < 0 ? 0 : 0.12 * Math.max(0, at(0.7) - yy))), 0.0145, spec.straps, [R.TOP, R.INNER]);
    if (spec.sling) strip((x, yy) => (yy - at(0.52)) * 0.72 - x * 0.69, 0.011, spec.sling, [R.TOP, R.INNER]);
    if (spec.apron?.top) strip((x, yy) => (yy < spec.apronTop - 0.03 * k ? 1 : Math.abs(x) - lerp(0.085 * k, 0.05 * k, smoothstep(spec.apronTop, y.neck, yy))), 0.0105, R.OVER, [R.TOP, R.INNER]);
    if (top.yoke) cut((x, yy) => yy - at(0.78), R.INNER, R.TOP);
  }

  // Collar or neckband, close to the neck.
  if (fine) {
    const n = level === 0 ? 22 : 12, h = (top.collar ?? 0.016) * k, fold = top.gap !== undefined, gap = top.gap ?? 0, cz = -0.016 * k;
    geo.skin(skin.trunk).grid((u, v) => {
      const a = lerp(gap, Math.PI * 2 - gap, u), sx = Math.sin(a), sz = Math.cos(a), front = Math.max(0, sz);
      const r0 = (0.0535 + 0.004 * front) * k, yy = neckLine(sx * r0, cz + sz * r0) - 0.003 * k, j = Math.round(v * 4);
      const r = fold ? r0 : Math.max(r0, trace(upper, 0, yy, cz, sx, 0, sz, 0.072 * k) - 0.002 * k);
      // A shirt collar stands up and folds over into two points.
      const o = fold ? [0.001, 0.003, 0.012, 0.0185 + 0.012 * front ** 6, 0.0165][j] : [0.0035, 0.0065, 0.0045, -0.001, -0.004][j];
      const lift = fold ? [0.45, 1, 0.98, -0.12 - 0.75 * front ** 5, -0.05][j] * h : [-0.004 * k, h * 0.45, h, h * 0.95, 0][j];
      return [sx * (r + o * k), yy + lift, cz + sz * (r + o * k)];
    }, { nu: n, nv: 4, closed: gap === 0, region: top.open || top.yoke ? R.INNER : R.TOP, uv: (u, v) => [u * 0.4, v * 0.03], out: [0, y.neck - 0.06 * k, cz], ao: (u, v) => (fold ? 0.7 + 0.3 * v : v > 0.7 ? 0.4 : 0.9) });
    if (top.open) lapels();
  }
  function lapels() {
    for (const s of [-1, 1]) {
      geo.skin(skin.trunk).grid((u, v) => {
        const yy = lerp(at(spec.tie ? 0.45 : 0.3), y.neck + 0.012 * k, v), w = Math.max(0, lerp(top.open[0], top.open[1], smoothstep(at(spec.tie ? 0.38 : 0.2), at(0.98), yy))) * k;
        const x = s * (w + (u * lerp(0.004, 0.05, Math.sin(Math.PI * Math.pow(v, 0.7))) - 0.004) * k);
        const a = Math.atan2(x, 0.1 * k), d = trace(upper, 0, yy, -0.012 * k, Math.sin(a), 0, Math.cos(a), 0.3 * k);
        return [Math.sin(a) * (d + 0.006 * k), yy, -0.012 * k + Math.cos(a) * (d + (0.004 + 0.004 * Math.sin(u * 3)) * k)];
      }, { nu: 2, nv: level === 0 ? 8 : 4, region: R.TOP, uv: (u, v) => [u * 0.05, v * 0.4], out: [0, at(0.6), -0.2] });
    }
  }

  // ---- Sleeves, then whatever arm shows below them.
  const cuffT = top.sleeve === 'short' ? rig.upper * 0.72 : top.sleeve === 'rolled' ? rig.upper + 0.035 * k : armLen - 0.004 * k;
  const armChart = (side, t0, t1, f, region, nu, nv, bump) => geo.skin(skin.arm(side)).chart(f, {
    nu, nv, closed: true, region, bump, ao: 0.03 * k, uv: (x, yy, z, u, v) => [u * 0.3, lerp(t0, t1, v)],
    ray(u, v, r) {
      const a = u * Math.PI * 2, t = lerp(t0, t1, v), o = armAt(side, t);
      r.ox = o[0]; r.oy = o[1]; r.oz = o[2];
      const c = Math.cos(a), s = Math.sin(a);
      r.dx = side * c * cosS; r.dy = c * sinS; r.dz = s;
      r.far = lerp(sleeve[0], sleeve[1], clamp(t / rig.upper, 0, 1)) * 1.35 + 0.012 * k;
    },
  });
  for (const side of [1, -1]) {
    const [nu, nv] = q.arm;
    armChart(side, -0.012 * k, cuffT, upper, R.TOP, nu, top.sleeve === 'short' ? Math.max(3, nv >> 1) : nv, topFold);
    if (fine && (top.sleeve || level === 0)) {
      // Turned-in cuff, so the sleeve has an edge.
      geo.skin(skin.arm(side)).grid((u, v) => {
        const a = u * Math.PI * 2, o = armAt(side, cuffT - (v > 0.6 ? 0.03 : 0) * k);
        const r0 = trace(upper, ...armAt(side, cuffT), side * Math.cos(a) * cosS, Math.cos(a) * sinS, Math.sin(a), 0.1) + (top.sleeve === 'rolled' ? 0.005 * k : 0);
        const r = r0 * (v < 0.3 ? 1 : v < 0.6 ? 0.9 : 0.82);
        return [o[0] + side * Math.cos(a) * cosS * r, o[1] + Math.cos(a) * sinS * r, o[2] + Math.sin(a) * r];
      }, { nu, nv: 2, closed: true, region: R.TOP, out: armAt(side, cuffT - 0.05), uv: (u, v) => [u * 0.3, v * 0.03], ao: () => 0.5 });
    }
    if (top.sleeve) {
      const bare = new Field(0.02 * k);
      bare.cone(armAt(side, 0), armAt(side, rig.upper), 0.044 * k * (female ? 0.88 : 1), 0.037 * k);
      bare.cone(armAt(side, rig.upper), armAt(side, armLen), 0.037 * k, 0.026 * k, { sz: 1.12 });
      bare.ellipsoid(armAt(side, rig.upper + 0.06 * k), [0.036 * k, 0.07 * k, 0.041 * k]);
      const region = top.sleeve === 'gloves' ? R.OVER : R.SKIN;
      armChart(side, cuffT - 0.025 * k, armLen, bare.seal(), region, Math.max(4, nu - 2), Math.max(2, Math.round((nv * (armLen - cuffT)) / armLen)), null);
    }
    hand(side);
  }

  function hand(side) {
    const W = armLen - 0.006 * k, w = armAt(side, W), h = k * (female ? 0.92 : 1);
    // Local frame: a along the arm, b towards the thumb (front), c towards the palm.
    const p = (a, b, c) => [w[0] + side * (sinS * a - cosS * c) * h, w[1] - (cosS * a + sinS * c) * h, w[2] + b * h];
    geo.skin(skin.hand(side));
    const region = spec.gloves ? R.INNER : R.SKIN;
    if (q.hand === 0) {
      geo.tube([p(0, 0, 0), p(0.07, 0.004, 0.004), p(0.15, 0, 0.03)], [0.024 * h, 0.034 * h, 0.014 * h], 4, region, { caps: false, squash: 0.7 });
      return;
    }
    const f = new Field(0.016 * h);
    f.cone(p(-0.02, 0, 0), p(0.03, 0, 0), 0.0255 * h, 0.022 * h);
    for (const b of [-0.024, -0.004, 0.018]) f.cone(p(0.03, b * 0.8, 0.002), p(0.082, b * 1.12, 0.004), 0.0155 * h, 0.0125 * h);
    if (q.hand === 1) {
      for (const b of [-0.02, 0.014]) f.cone(p(0.085, b, 0.004), p(0.15, b * 0.7, 0.034), 0.014 * h, 0.009 * h);
      f.cone(p(0.03, 0.024, 0.006), p(0.09, 0.046, 0.02), 0.013 * h, 0.009 * h);
    }
    const reachA = q.hand === 1 ? 0.15 : 0.088, field = f.seal();
    geo.chart(field, {
      nu: q.hand === 1 ? 7 : 10, nv: q.hand === 1 ? 5 : 5, closed: true, region, ao: 0.012, uv: (x, yy, z, u, v) => [u * 0.1, v * 0.1],
      ray(u, v, r) {
        const a = u * Math.PI * 2, t = lerp(-0.012, reachA, Math.min(1, v * 1.12)), o = p(t, 0, q.hand === 1 ? 0.03 * smoothstep(0.09, 0.15, t) : 0.002);
        const e = p(t + (v > 0.88 ? 0.9 : 0), Math.sin(a), Math.cos(a) + (q.hand === 1 ? 0.03 * smoothstep(0.09, 0.15, t) : 0.002));
        r.ox = o[0]; r.oy = o[1]; r.oz = o[2];
        r.dx = e[0] - o[0]; r.dy = e[1] - o[1]; r.dz = e[2] - o[2];
        r.far = 0.07 * h;
      },
    });
    if (q.hand < 2) return;
    // Fingers curl a little more towards the little one.
    const finger = (a, b, c, da, db, lengths, curls, r) => {
      const path = [p(a, b, c)];
      let angle = 0, x = a, z = c, t = b;
      lengths.forEach((l, i) => {
        angle += curls[i];
        x += Math.cos(angle) * l * da; z += Math.sin(angle) * l; t += db * l;
        path.push(p(x, t, z));
      });
      const tip = path[path.length - 1], before = path[path.length - 2];
      path.push([tip[0] + (tip[0] - before[0]) * 0.18, tip[1] + (tip[1] - before[1]) * 0.18, tip[2] + (tip[2] - before[2]) * 0.18]);
      geo.tube(path, [r * h, r * 1.02 * h, r * 0.92 * h, r * 0.8 * h, r * 0.35 * h], 6, region, { ao: 0.88 });
    };
    [[0.029, 0.0088, 0.92, 0.04], [0.0095, 0.0092, 1, 0], [-0.0105, 0.0088, 0.95, -0.03], [-0.0275, 0.0076, 0.76, -0.08]].forEach(([b, r, l, splay], i) => {
      finger(0.078, b, 0.003, 1, splay, [0.036 * l, 0.024 * l, 0.018 * l], [0.22 + i * 0.05, 0.42 + i * 0.08, 0.3], r);
    });
    const path = [p(0.018, 0.02, 0.004), p(0.045, 0.040, 0.012), p(0.072, 0.047, 0.019), p(0.092, 0.047, 0.025), p(0.096, 0.047, 0.026)];
    geo.tube(path, [0.0135 * h, 0.012 * h, 0.0105 * h, 0.0085 * h, 0.004 * h], 6, region, { ao: 0.9 });
  }

  // ---- Lower body.
  const wide = (bottom.r ?? [0.088, 0.07, 0.062]).map((r) => r * k);
  const shoeTop = spec.shoes === 'boot' ? 0.3 * k : 0.075 * k;
  const legsField = (radii, seat) => {
    const f = new Field(0.045 * k);
    f.ellipsoid([0, y.hip + 0.05 * k, -0.006 * k], [(female ? 0.158 : 0.146) * k + seat, 0.13 * k, 0.1 * k + seat]);
    for (const s of [-1, 1]) {
      f.ellipsoid([s * 0.07 * k, y.hip - 0.012 * k, -0.05 * k], [0.08 * k + seat * 0.5, 0.085 * k, 0.07 * k + seat]);
      f.cone([s * rig.hip, y.hip - 0.01 * k, 0], [s * rig.hip, y.knee, 0.004 * k], radii[0], radii[1], { k: 0.035 * k });
      f.cone([s * rig.hip, y.knee, 0.004 * k], [s * rig.hip, y.ankle * 0.6, -0.012 * k], radii[1], radii[2], { k: 0.02 * k });
      if (bottom.bare) f.ellipsoid([s * rig.hip, y.knee - 0.11 * k, -0.018 * k], [0.048 * k, 0.1 * k, 0.05 * k], { k: 0.03 * k });
    }
    return f.seal();
  };
  const legChart = (side, f, y0, y1, region, nu, nv, bump) => geo.skin(skin.leg(side)).chart(f, {
    nu, nv, closed: true, region, bump, ao: 0.04 * k, uv: (x, yy, z, u) => [u * 0.5, yy],
    ray(u, v, r) {
      const a = u * Math.PI * 2, yy = lerp(y0, y1, v), rise = smoothstep(y.hip - 0.08 * k, y.hip + 0.04 * k, yy);
      r.ox = side * lerp(rig.hip, 0.055 * k, rise); r.oy = yy; r.oz = lerp(-0.004, -0.01, rise) * k;
      r.dx = side * Math.cos(a); r.dy = 0; r.dz = Math.sin(a);
      r.far = 0.3 * k;
      const inward = -r.dx * side;
      if (inward > 0.02) r.far = Math.min(r.far, (Math.abs(r.ox) + (yy > y.hip - 0.09 * k ? 0.028 * k : -0.002 * k)) / inward);
    },
  });
  const legFold = (x, yy, z) => {
    if (!fine) return 0;
    const a = Math.atan2(z, Math.abs(x) - rig.hip), stiff = bottom.creases ?? 1;
    const hem = 0.0065 * bell(yy - (y.ankle + 0.05 * k), 0.075 * k) * ridge(yy * 58 + Math.sin(a * 2 + 1) * 1.3);
    const knee = 0.0045 * bell(yy - y.knee + 0.02 * k, 0.08 * k) * ridge(yy * 40 + Math.sin(a + 2) * 1.6) * (z < 0 ? 1.3 : 0.6);
    const crotch = 0.004 * bell(yy - (y.hip - 0.09 * k), 0.07 * k) * ridge((yy + Math.abs(x) * 0.8) * 44);
    const press = bottom.pressed ? 0.005 * bell(a - Math.PI / 2, 0.22) * smoothstep(y.hip, y.hip - 0.2 * k, yy) : 0;
    return k * (stiff * (hem + knee + crotch) + press);
  };
  const waist = hemY + 0.05 * k, [lu, lv] = q.leg;
  if (bottom.type === 'skirt') {
    const hem = y.knee + (bottom.hem ?? -0.03) * k, flare = (bottom.flare ?? 0.2) * k, pleats = bottom.pleats ?? 0;
    const f = legsField(wide, 0.012 * k), nu = level === 0 ? (pleats ? pleats * 2 : 26) : level === 1 ? 14 : 8, nv = level === 0 ? 7 : 3;
    geo.skin(skin.skirt).grid((u, v) => {
      const a = u * Math.PI * 2 + Math.PI, yy = lerp(hem, waist, v), sx = Math.sin(a), sz = Math.cos(a);
      const hips0 = yy > hemY - 0.01 * k ? trace(upper, 0, yy, -0.008 * k, sx, 0, sz, 0.3 * k) - 0.014 * k : trace(f, 0, Math.max(yy, y.hip - 0.02 * k), -0.008 * k, sx, 0, sz, 0.3 * k) + 0.002 * k;
      const down = 1 - smoothstep(hem, Math.min(y.hip + 0.03 * k, hemY), yy);
      const wave = pleats ? 0.012 * k * (Math.round(u * nu) & 1 ? 1 : -1) * down : 0.012 * k * Math.sin(a * 7 + 0.6 * Math.sin(a * 3)) * down;
      const oval = 1 / Math.hypot(sx / (flare * 1.05), sz / (flare * 0.86));
      const r = lerp(hips0, Math.max(oval, hips0), down) + wave;
      return [sx * r, yy, -0.008 * k + sz * r];
    }, { nu, nv, closed: true, region: R.BOTTOM, out: (p) => [0, p[1], 0], uv: (u, v) => [u * 0.8, lerp(hem, waist, v)], ao: (u, v) => 0.75 + 0.25 * v });
  } else {
    const short = bottom.type === 'shorts', y0 = short ? y.knee + (bottom.hem ?? 0.05) * k : spec.shoes === 'boot' ? shoeTop - 0.03 * k : y.ankle - 0.03 * k;
    const f = legsField(wide, (bottom.seat ?? 0.01) * k);
    for (const side of [1, -1]) {
      legChart(side, f, y0, waist, R.BOTTOM, lu, short ? Math.max(3, Math.round(lv * 0.55)) : lv, legFold);
      if (fine) {
        geo.skin(skin.leg(side)).grid((u, v) => {
          const a = u * Math.PI * 2, r = trace(f, side * rig.hip, y0, -0.004 * k, side * Math.cos(a), 0, Math.sin(a), rig.hip + 0.03 * k) * (v < 0.5 ? 1 : 0.88);
          return [side * (rig.hip + Math.cos(a) * r), y0 + (v < 0.5 ? 0 : 0.04 * k), -0.004 * k + Math.sin(a) * r];
        }, { nu: lu, nv: 1, closed: true, region: R.BOTTOM, out: [side * rig.hip, y0 - 0.1, 0], ao: () => 0.4 });
      }
    }
  }
  if (bottom.type === 'skirt' || bottom.type === 'shorts') {
    const f = new Field(0.02 * k), m = female ? 0.93 : 1;
    for (const s of [-1, 1]) {
      f.cone([s * rig.hip, y.hip, 0], [s * rig.hip, y.knee, 0.006 * k], 0.074 * k * m, 0.05 * k * m);
      f.cone([s * rig.hip, y.knee, 0.006 * k], [s * rig.hip, y.ankle * 0.8, -0.012 * k], 0.047 * k * m, 0.034 * k * m);
      f.ellipsoid([s * rig.hip, y.knee - 0.105 * k, -0.02 * k], [0.046 * k * m, 0.1 * k, 0.05 * k * m], { k: 0.03 * k });
      f.ellipsoid([s * rig.hip, y.knee + 0.004 * k, 0.022 * k], [0.034 * k * m, 0.04 * k, 0.034 * k * m], { k: 0.03 * k });
    }
    const bare = f.seal(), sock = y.ankle + (bottom.sock ?? 0.07) * k;
    for (const side of [1, -1]) {
      const from = geo.faces;
      legChart(side, bare, y.ankle * 0.8, y.knee + (bottom.type === 'shorts' ? (bottom.hem ?? 0.05) + 0.05 : 0.08) * k, bottom.legs ?? R.SKIN, Math.max(5, lu - 3), Math.max(3, Math.round(lv * 0.65)), null);
      if (fine && bottom.sock !== 0) geo.split(from, (x, yy) => sock - yy, R.WHITE);
    }
  }

  // ---- Feet.
  for (const side of [1, -1]) shoe(side);
  function shoe(side) {
    const x = side * rig.hip, z0 = -0.012 * k, w = (spec.shoes === 'boot' ? 1.1 : 1) * k, f = new Field(0.022 * k), slim = spec.shoes === 'leather' ? 0.93 : 1;
    f.ellipsoid([x, 0.036 * w, z0 - 0.03 * w], [0.034 * w * slim, 0.046 * w, 0.042 * w]);
    f.cone([x, 0.056 * w, z0 - 0.01 * w], [x, 0.03 * w, z0 + 0.1 * w], 0.038 * w * slim, 0.03 * w, { sx: 1.08 });
    f.ellipsoid([x + side * 0.004 * w, 0.026 * w, z0 + 0.098 * w], [0.047 * w * slim, 0.031 * w, 0.052 * w]);
    f.ellipsoid([x - side * 0.002 * w, 0.025 * w, z0 + 0.142 * w], [0.04 * w * slim, 0.0265 * w, 0.044 * w]);
    f.cone([x, 0.05 * w, z0], [x, 0.12 * w, z0], 0.037 * w * slim, 0.036 * w * slim);
    const body = f.seal(), shoeField = (a, b, c) => Math.max(body(a, b, c), -b);
    const from = geo.faces, [nu, nv] = q.shoe;
    geo.skin(skin.foot(side)).chart(shoeField, {
      nu, nv, closed: true, region: R.SHOE, ao: fine ? 0.02 * k : 0, uv: (a, b, c, u, v) => [u * 0.2, v * 0.25],
      ray(u, v, r) {
        const a = u * Math.PI * 2, e = v < 0.2 ? (v / 0.2 - 1) * 1.35 : v > 0.75 ? ((v - 0.75) / 0.25) * 1.35 : 0, flat = clamp((v - 0.2) / 0.55, 0, 1);
        r.ox = x; r.oy = 0.028 * w; r.oz = z0 + lerp(-0.035, 0.135, flat) * w;
        r.dx = Math.sin(a) * Math.cos(e); r.dy = Math.cos(a) * Math.cos(e); r.dz = Math.sin(e);
        r.far = r.dy > 0.4 && flat < 0.4 ? 0.075 * w : 0.14 * w;
      },
    });
    if (fine) geo.split(from, (a, b) => 0.02 * k - b, spec.shoes === 'sneaker' ? R.SOLE : R.RUBBER);
    if (spec.shoes === 'boot') {
      const nr = level > 1 ? 1 : 4, rows = level > 1 ? 1 : 5;
      geo.skin(skin.foot(side)).grid((u, v) => {
        const a = u * Math.PI * 2, j = Math.round(v * rows), wall = Math.min(j, nr) / nr;
        const yy = j > nr ? shoeTop - 0.05 * k : lerp(0.07 * k, shoeTop, wall);
        const r = (lerp(0.043, 0.059, smoothstep(0.1, 0.8, wall)) + (fine ? 0.003 * ridge(yy * 34 + Math.sin(a) * 1.5) * bell(wall - 0.3, 0.3) : 0)) * k * (j > nr ? 0.86 : 1);
        return [x + Math.cos(a) * r, yy, z0 + Math.sin(a) * r * 1.06];
      }, { nu: lu, nv: rows, closed: true, region: R.SHOE, out: (p) => [x, p[1], z0], uv: (u, v) => [u * 0.3, v * 0.3], ao: (u, v) => (v > 0.9 ? 0.3 : 0.95) });
    }
  }

  if (spec.apron) apron();
  function apron() {
    const { apron: a } = spec, waistY = at(0.2), bibY = a.top ? spec.apronTop : waistY, low = y.knee + a.low * k;
    const legs = legsField(wide, 0.012 * k), body = (x, yy, z) => Math.min(upper(x, yy, z), legs(x, yy, z));
    const nu = level === 0 ? 14 : level === 1 ? 8 : 4, nv = level === 0 ? 14 : level === 1 ? 7 : 3, wrap = a.wrap ?? 1.35;
    geo.skin((x, yy, z, out) => (yy < y.spine ? skin.skirt : skin.trunk)(x, yy, z, out)).grid((u, v) => {
      const yy = lerp(low, bibY, v), narrow = smoothstep(waistY + 0.02 * k, waistY + 0.14 * k, yy);
      const phi = (u * 2 - 1) * lerp(wrap, 0.72, narrow), sx = Math.sin(phi), sz = Math.cos(phi);
      const hang = Math.max(0, waistY - yy);
      let r = trace(body, 0, Math.max(yy, y.hip - 0.02 * k), -0.012 * k, sx, 0, sz, 0.32 * k) + (0.011 + 0.03 * hang) * k;
      if (fine) r += k * 0.007 * smoothstep(0, 0.35 * k, hang) * Math.sin(phi * 7 + 1.2 * Math.sin(yy * 9));
      return [sx * r, yy, -0.012 * k + sz * r];
    }, { nu, nv, region: R.OVER, out: (p) => [0, p[1], -0.1], uv: (u, v, p) => [u * 0.6, p[1]], ao: (u, v) => 0.85 + 0.15 * v });
    if (!fine) return;
    // Tie around the waist with a bow behind.
    geo.skin(skin.trunk).grid((u, v) => {
      const phi = u * Math.PI * 2, r = trace(body, 0, waistY, -0.012 * k, Math.sin(phi), 0, Math.cos(phi), 0.32 * k) + (0.013 + 0.003 * Math.sin(v * 3)) * k;
      return [Math.sin(phi) * r, waistY + (v - 0.5) * 0.034 * k, -0.012 * k + Math.cos(phi) * r];
    }, { nu: level === 0 ? 22 : 12, nv: 2, closed: true, region: R.OVER, out: (p) => [0, p[1], 0], uv: (u, v) => [u * 0.7, v * 0.03] });
    if (level === 0) for (const s of [-1, 1]) geo.tube([[0, waistY, -0.13 * k], [s * 0.035 * k, waistY + 0.02 * k, -0.147 * k], [s * 0.06 * k, waistY - 0.005 * k, -0.14 * k], [s * 0.02 * k, waistY - 0.012 * k, -0.137 * k]], 0.007 * k, 4, R.OVER);
  }

  if (spec.pack) pack();
  function pack() {
    const { pack: p } = spec, h = p.size.map((v) => v * k), c = [0, y.shoulder - h[1] * 0.86, -(depth * k + loose + h[2] + 0.008 * k)];
    const f = new Field(0.02 * k);
    f.box(c, h, Math.min(...h) * p.round);
    if (p.pocket) f.box([0, c[1] - h[1] * 0.38, c[2] - h[2] * 0.8], [h[0] * 0.78, h[1] * 0.45, h[2] * 0.5], h[2] * 0.4);
    const from = geo.faces, [nu, nv] = level === 0 ? [20, 12] : level === 1 ? [10, 7] : [6, 4];
    geo.skin(skin.fixed(B.CHEST)).chart(f.seal(), {
      nu, nv, closed: true, region: p.region, ao: 0.02 * k,
      ray(u, v, r) {
        const a = u * Math.PI * 2 + 0.2, e = (v - 0.5) * 3.0;
        r.ox = c[0]; r.oy = c[1]; r.oz = c[2];
        // Even out the corners of the box.
        const m = 1 / Math.max(Math.abs(Math.sin(a)) / h[0], Math.abs(Math.cos(a)) / h[2]);
        r.dx = Math.sin(a) * m * Math.cos(e); r.dz = Math.cos(a) * m * Math.cos(e); r.dy = Math.sin(e) * h[1] * 1.15;
        r.far = 0.5 * k;
      },
    });
    if (fine && p.flap) {
      // School bag: long flap edge, metal catch, side ring.
      geo.split(from, (x, yy, z) => (z < c[2] ? 0.0035 * k - Math.abs(yy - (c[1] - h[1] * 0.72)) : -1), R.BLACK);
      geo.box([0, c[1] - h[1] * 0.98, c[2] - h[2] * 0.9], [0.018 * k, 0.008 * k, 0.012 * k], R.CHROME);
    }
  }
  if (spec.camera && fine) {
    const c = [0, at(0.42), depth * k + loose + 0.045 * k];
    geo.skin(skin.fixed(B.CHEST)).box(c, [0.066 * k, 0.045 * k, 0.026 * k], R.BLACK, { bevel: 0.008 })
      .box([0, c[1] + 0.05 * k, c[2]], [0.024 * k, 0.012 * k, 0.02 * k], R.BLACK, { bevel: 0.004 })
      .lathe([[0.034 * k, 0.02 * k], [0.034 * k, 0.07 * k], [0.028 * k, 0.074 * k], [0.027 * k, 0.062 * k], [0, 0.06 * k]], level === 0 ? 14 : 8, (i) => (i > 2 ? R.DARKGLASS : R.BLACK), { axis: 'z', at: c });
  }
  if (spec.bag && fine) {
    const c = [-0.2 * k, y.hip + 0.01 * k, 0.0];
    geo.skin(skin.fixed(B.HIPS)).box(c, [0.045 * k, 0.1 * k, 0.13 * k], spec.bag, { bevel: 0.016 });
  }
  if (spec.headless) return geo;
  return geo;
}

// ---- Wardrobe. Colours are chosen per person; these are the cuts.
const adult = { height: 1.7 }, woman = { height: 1.58, shoulder: 0.155, hip: 0.084, head: 0.215, bulk: 0.9 };
const child = { height: 1.24, shoulder: 0.122, hip: 0.064, head: 0.205, legs: 0.485, bulk: 0.98 };
export const RIGS = { m: adult, f: woman, c: child, em: { ...adult, height: 1.62, bulk: 1.02 }, ef: { ...woman, height: 1.5, bulk: 1.02 } };

export const OUTFITS = {
  // Bib overalls in rubber, sweatshirt, boots.
  fisher: { rig: 'm', top: { loose: 0.018, sleeveR: [0.062, 0.054, 0.044], collar: 0.02 }, bottom: { type: 'trousers', bib: true, r: [0.105, 0.092, 0.088], seat: 0.028, creases: 1.5 }, shoes: 'boot' },
  // Windbreaker with a long waterproof apron.
  packer: { rig: 'm', top: { loose: 0.02, sleeveR: [0.066, 0.056, 0.044], collar: 0.036, zip: true }, bottom: { type: 'trousers', r: [0.095, 0.075, 0.07] }, shoes: 'boot', apron: { top: true, low: -0.16 }, apronAt: 0.74 },
  seller: { rig: 'f', sex: 'f', top: { loose: 0.016, sleeveR: [0.056, 0.049, 0.041], collar: 0.018 }, bottom: { type: 'trousers', r: [0.09, 0.07, 0.062] }, shoes: 'boot', apron: { top: true, low: -0.05 }, apronAt: 0.7 },
  keeper: { rig: 'm', top: { loose: 0.012, sleeve: 'rolled', sleeveR: [0.058, 0.052, 0.046], collar: 0.03, gap: 0.2, placket: true }, bottom: { type: 'trousers', r: [0.088, 0.068, 0.06] }, shoes: 'sneaker', apron: { low: 0.04, wrap: 1.5 } },
  hostess: { rig: 'f', sex: 'f', top: { loose: 0.01, sleeve: 'rolled', sleeveR: [0.05, 0.046, 0.042], collar: 0.014 }, bottom: { type: 'trousers', r: [0.082, 0.062, 0.052] }, shoes: 'sneaker', apron: { top: true, low: 0.02 }, apronAt: 0.68 },
  suit: { rig: 'm', top: { loose: 0.019, sleeveR: [0.06, 0.053, 0.046], collar: 0.032, gap: 0.16, open: [-0.012, 0.062], hem: -0.13, hemR: 0.172 }, tie: true, creases: 0.55, bottom: { type: 'trousers', r: [0.086, 0.066, 0.058], pressed: true, creases: 0.5 }, shoes: 'leather' },
  office: { rig: 'f', sex: 'f', top: { loose: 0.012, sleeveR: [0.051, 0.045, 0.038], collar: 0.016, open: [0.05, 0.062], hem: -0.07, hemR: 0.165, neck: 'v' }, bottom: { type: 'skirt', hem: -0.02, flare: 0.185, sock: 0, legs: R.SKIN }, shoes: 'leather', bag: R.STRAP, sling: R.STRAP },
  boy: { rig: 'c', top: { loose: 0.018, sleeveR: [0.062, 0.056, 0.048], collar: 0.018 }, bottom: { type: 'shorts', hem: 0.02, r: [0.098, 0.082, 0.082], sock: 0.13 }, shoes: 'sneaker', pack: { size: [0.155, 0.2, 0.098], round: 0.32, region: R.OVER, flap: true }, straps: R.OVER },
  girl: { rig: 'c', sex: 'c', top: { loose: 0.016, sleeveR: [0.06, 0.053, 0.046], collar: 0.024, gap: 0.2, hem: -0.03 }, bottom: { type: 'skirt', hem: 0.03, flare: 0.225, pleats: 16, sock: 0.17 }, shoes: 'sneaker', pack: { size: [0.155, 0.2, 0.098], round: 0.32, region: R.OVER, flap: true }, straps: R.OVER },
  grandma: { rig: 'ef', sex: 'f', belly: 0.02, top: { loose: 0.02, sleeveR: [0.06, 0.053, 0.043], collar: 0.014, neck: 'v', open: [0.02, 0.05], hem: -0.09, hemR: 0.185 }, bottom: { type: 'trousers', r: [0.092, 0.078, 0.07], seat: 0.018 }, shoes: 'sneaker' },
  grandpa: { rig: 'em', belly: 0.025, top: { loose: 0.02, sleeveR: [0.06, 0.053, 0.045], collar: 0.03, gap: 0.2, hem: -0.08, hemR: 0.18, zip: true }, bottom: { type: 'trousers', r: [0.092, 0.075, 0.068] }, shoes: 'leather' },
  tourist: { rig: 'm', top: { loose: 0.018, sleeve: 'short', sleeveR: [0.066, 0.064, 0.05], collar: 0.014, hemR: 0.18, hem: -0.09 }, bottom: { type: 'shorts', hem: -0.0, r: [0.1, 0.088, 0.086], sock: 0.05 }, shoes: 'sneaker', camera: true, straps: R.STRAP, pack: { size: [0.13, 0.2, 0.075], round: 0.6, region: R.OVER, pocket: true } },
  visitor: { rig: 'f', sex: 'f', top: { loose: 0.024, sleeveR: [0.06, 0.053, 0.044], collar: 0.02, hood: true, hem: -0.07, hemR: 0.172 }, bottom: { type: 'trousers', r: [0.078, 0.054, 0.045], creases: 0.7 }, shoes: 'sneaker', bag: R.OVER, sling: R.OVER },
  casual: { rig: 'm', top: { loose: 0.024, sleeveR: [0.063, 0.056, 0.047], collar: 0.02, hood: true, hem: -0.07, hemR: 0.178 }, bottom: { type: 'trousers', r: [0.088, 0.068, 0.06] }, shoes: 'sneaker' },
};

export function prepare(rig, spec) {
  spec.apronTop = lerp(rig.y.hip, rig.y.neck, spec.apronAt ?? 0.7);
  return spec;
}
