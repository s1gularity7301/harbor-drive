// Heads: one implicit face per kind of person, hair as shells that start at a
// hairline and grow out of the skull, and hats over that. Units are metres for an
// adult head 0.225 high, eyes at the origin, and scaled to the skeleton at the end.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/math.js';
import { Geo } from './mesh.js';
import { R } from './regions.js';
import { humanSkin } from './rig.js';
import { Field, trace } from './sdf.js';

const DEG = Math.PI / 180;
export const FACE = { x0: -0.09, y0: -0.135, size: 0.18 }; // the part of the face each art cell covers
const LEVELS = [
  { head: [30, 21], hair: [34, 12], hat: [30, 8], tube: 7, fine: true },
  { head: [16, 11], hair: [18, 6], hat: [16, 4], tube: 5, fine: true },
  { head: [9, 7], hair: [9, 4], hat: [9, 3], tube: 4, fine: false },
];

const SHAPES = {
  m: { jaw: 1.04, chin: 1.06, cheek: 1, brow: 1.1, nose: 1.05, neck: 1, face: 1, skull: 1 },
  f: { jaw: 0.9, chin: 0.88, cheek: 1.02, brow: 0.55, nose: 0.86, neck: 0.82, face: 0.97, skull: 0.985 },
  c: { jaw: 0.86, chin: 0.72, cheek: 1.16, brow: 0.3, nose: 0.68, neck: 0.72, face: 0.98, skull: 1.04 },
  em: { jaw: 1.02, chin: 1.08, cheek: 0.9, brow: 1.2, nose: 1.15, neck: 0.92, face: 0.98, skull: 0.985 },
  ef: { jaw: 0.95, chin: 0.92, cheek: 0.98, brow: 0.7, nose: 1.0, neck: 0.8, face: 0.98, skull: 0.975 },
};

function headField(s) {
  const f = new Field(0.022);
  f.ellipsoid([0, 0.026, -0.014], [0.0755 * s.skull, 0.087 * s.skull, 0.094 * s.skull]);
  f.ellipsoid([0, -0.022, 0.018], [0.061 * s.face, 0.076, 0.07]);
  f.ellipsoid([0, -0.063, 0.024], [0.0475 * s.jaw, 0.034, 0.052], { k: 0.03 });
  f.ellipsoid([0, -0.094, 0.06], [0.021 * s.chin, 0.0155, 0.018 * s.chin], { k: 0.026 });
  for (const d of [-1, 1]) f.ellipsoid([d * 0.038, -0.02, 0.053], [0.022 * s.cheek, 0.02, 0.021 * s.cheek], { k: 0.022 });
  f.cone([-0.034, 0.0175, 0.0735], [0.034, 0.0175, 0.0735], 0.0085 * (0.75 + 0.25 * s.brow), undefined, { k: 0.016 });
  for (const d of [-1, 1]) f.ellipsoid([d * 0.0305, 0.0015, 0.0935], [0.0165, 0.0105, 0.0135], { k: 0.014, cut: true });
  for (const d of [-1, 1]) f.ellipsoid([d * 0.031, -0.0005, 0.0705], [0.0145, 0.0105, 0.0125], { k: 0.005 });
  f.cone([0, 0.009, 0.0795], [0, -0.026, 0.0975 * (0.5 + 0.5 * Math.min(1.05, 0.95 + 0.1 * s.nose))], 0.0062, 0.0105 * s.nose, { k: 0.012 });
  for (const d of [-1, 1]) f.ellipsoid([d * 0.0098 * s.nose, -0.0315, 0.0855], [0.0068, 0.0066, 0.0085], { k: 0.007 });
  f.ellipsoid([0, -0.0525, 0.0785], [0.0225, 0.0052, 0.0105], { k: 0.006 });
  f.ellipsoid([0, -0.0615, 0.0768], [0.0185, 0.0056, 0.0105], { k: 0.006 });
  f.cone([0, -0.05, -0.022], [0, -0.2, -0.036], 0.05 * s.neck, 0.056 * s.neck, { k: 0.03 });
  return f.seal();
}

const faceUv = (x, y, z) => [z < 0.012 ? (x > 0 ? 0.97 : 0.03) : clamp(0.5 + x / FACE.size, 0.02, 0.98), z < 0.012 ? 0.985 : clamp((y - FACE.y0) / FACE.size, 0.01, 0.985)];

function skull(geo, f, shape, q) {
  const [nu, nv] = q.head;
  geo.chart(f, {
    nu, nv, closed: true, region: R.FACE, ao: q.fine ? 0.012 : 0, uv: faceUv,
    ray(u, v, r) {
      // More columns across the face than behind it.
      const t = u * Math.PI * 2, az = t - 0.42 * Math.sin(t), el = lerp(-62, 90, Math.pow(v, 0.92)) * DEG;
      r.ox = 0; r.oy = 0; r.oz = -0.006;
      r.dx = Math.sin(az) * Math.cos(el); r.dy = Math.sin(el); r.dz = Math.cos(az) * Math.cos(el);
      r.far = 0.16;
    },
  });
  geo.chart(f, {
    nu: Math.max(5, nu >> 1), nv: q.fine ? 4 : 1, closed: true, region: R.SKIN, ao: q.fine ? 0.03 : 0, uv: () => [0, 0],
    ray(u, v, r) {
      const a = u * Math.PI * 2, y = lerp(-0.075, -0.19, v);
      r.ox = 0; r.oy = y; r.oz = -0.026; r.dx = Math.sin(a); r.dy = 0; r.dz = Math.cos(a); r.far = 0.068;
    },
  });
  if (!q.fine) return;
  for (const d of [-1, 1]) {
    const e = new Field(0.004), x = d * 0.0735 * shape.skull;
    e.ellipsoid([x, -0.002, -0.014], [0.0085, 0.031, 0.0185], { tilt: -0.25, k: 0.004 });
    e.ellipsoid([x + d * 0.008, 0.002, -0.009], [0.006, 0.019, 0.0095], { tilt: -0.2, k: 0.004, cut: true });
    const n = q.tube > 5 ? [12, 7] : [7, 4];
    geo.chart(e.seal(), {
      nu: n[0], nv: n[1], closed: true, region: R.SKIN, ao: 0.006, uv: () => [0, 0],
      ray(u, v, r) {
        const a = u * Math.PI * 2, w = (v - 0.5) * Math.PI;
        r.ox = x - d * 0.003; r.oy = -0.002; r.oz = -0.014;
        r.dx = Math.sin(w) * d; r.dy = Math.cos(a) * Math.cos(w); r.dz = Math.sin(a) * Math.cos(w) * 0.7; r.far = 0.05;
      },
    });
  }
}

const curve = (points) => (a) => {
  for (let i = 1; i < points.length; i++) {
    if (a <= points[i][0]) {
      const [x0, y0] = points[i - 1], [x1, y1] = points[i], t = (a - x0) / (x1 - x0);
      return lerp(y0, y1, t * t * (3 - 2 * t));
    }
  }
  return points[points.length - 1][1];
};

// line: lowest elevation of the hair by azimuth from the face, degrees.
const HAIR = {
  crop: { line: [[0, 47], [34, 44], [54, 31], [70, 10], [80, -8], [90, 2], [104, -14], [140, -34], [180, -40]], side: 0.008, top: 0.021, lump: 0.0035 },
  parted: { line: [[0, 36], [30, 34], [52, 24], [68, 6], [82, -14], [92, -4], [108, -18], [140, -38], [180, -44]], side: 0.013, top: 0.027, lump: 0.004, part: 0.35 },
  fringe: { line: [[0, 24], [32, 21], [52, 12], [66, -4], [82, -20], [96, -14], [110, -26], [145, -42], [180, -47]], side: 0.015, top: 0.025, lump: 0.004 },
  thin: { line: [[0, 66], [38, 60], [58, 36], [74, 8], [84, -8], [96, 0], [110, -16], [145, -34], [180, -40]], side: 0.007, top: 0.006, lump: 0.0015 },
  bob: { line: [[0, 23], [30, 20], [46, 10], [58, -34], [76, -52], [120, -56], [180, -56]], side: 0.02, top: 0.024, lump: 0.0035, hang: 0.092 },
  long: { line: [[0, 40], [22, 38], [40, 26], [54, -12], [70, -50], [120, -56], [180, -56]], side: 0.017, top: 0.022, lump: 0.0035, hang: 0.088, curtain: 0.2, part: 0.12 },
  tied: { line: [[0, 43], [34, 40], [54, 28], [70, 10], [84, -4], [96, -6], [120, -22], [180, -40]], side: 0.009, top: 0.015, lump: 0.002 },
  perm: { line: [[0, 42], [34, 38], [52, 26], [68, 2], [84, -22], [110, -36], [180, -44]], side: 0.025, top: 0.032, lump: 0.008, curl: true },
};

function hair(geo, f, style, q, press) {
  const s = HAIR[style], line = curve(s.line), [nu, nv] = q.hair;
  const at = (u, v) => {
    const az = (u - 0.5) * Math.PI * 2, d = Math.abs(az) / DEG, low = (line(d) + (q.fine ? 2.6 * Math.sin(az * 17 + 1) + 1.8 * Math.sin(az * 29) : 0)) * DEG;
    const e = lerp(low, Math.PI / 2, Math.pow(Math.max(0, (v * nv - 1) / (nv - 1)), 0.95)), first = v < 0.5 / nv;
    const cx = Math.sin(az) * Math.cos(e), cy = Math.sin(e), cz = Math.cos(az) * Math.cos(e);
    let r = trace(f, 0, 0, -0.006, cx, cy, cz, 0.16);
    if (first) r -= 0.004;
    else {
      const above = smoothstep(-0.15, 1.0, e);
      let t = lerp(s.side, s.top, above) * smoothstep(-0.5 / nv, 1.6 / nv, v - 0.4 / nv);
      if (s.part) t *= 1 - 0.55 * Math.exp(-(((cx * r - s.part * 0.1) / 0.008) ** 2)) * smoothstep(0.3, 0.9, e) * (cz > -0.3 ? 1 : 0);
      t += s.lump * (s.curl ? Math.sin(az * 10 + 1.7 * Math.sin(e * 7)) * Math.sin(e * 11 + Math.sin(az * 5)) : Math.sin(az * 9 + 2.2 * Math.sin(e * 3.1 + az)) * 0.8 + 0.5 * Math.sin(az * 5 - e * 7) + 0.7 * Math.sin(az * 14 + e * 4) * Math.cos(e));
      if (press !== undefined && e > press - 0.1) t = Math.min(t, 0.006);
      r += Math.max(0.0025, t);
      if (s.hang && e < 0.35) {
        const flat = s.hang * (1 + 0.1 * Math.abs(Math.sin(az))) + 0.004 * Math.sin(az * 13);
        r = Math.max(r, Math.min(0.17, flat / Math.max(0.3, Math.cos(e))) * smoothstep(0.35, -0.1, e) + r * (1 - smoothstep(0.35, -0.1, e)));
      }
    }
    return [cx * r, cy * r, cz * r - 0.006];
  };
  geo.grid(at, {
    nu, nv, closed: true, region: R.HAIR, out: [0, 0, -0.01], uv: (u, v) => [u * 7, v * 0.12],
    ao: (u, v) => 0.45 + 0.55 * smoothstep(0, 0.35, v),
  });
  if (s.curtain) {
    geo.grid((u, v) => {
      const az = lerp(-108, 108, u) * DEG + Math.PI, y = lerp(-0.055, -0.055 - s.curtain, v), w = lerp(0.092, 0.07, v) + 0.004 * Math.sin(u * 40 + v * 3);
      const edge = 1 - 0.25 * smoothstep(0.6, 1, v) * Math.abs(u * 2 - 1);
      return [Math.sin(az) * w, y * edge - 0.0 * v, Math.cos(az) * w * 0.98 - 0.012 - 0.024 * v];
    }, { nu: q.fine ? 16 : 6, nv: q.fine ? 6 : 2, region: R.HAIR, out: [0, -0.1, 0.02], uv: (u, v) => [u * 3.5, v * 0.2], ao: (u, v) => 0.8 - 0.2 * v });
  }
}

const tail = (geo, q, path, radii) => geo.tube(path, radii, q.tube + 1, R.HAIR, { ao: 0.85 });

const HATS = {
  // band: elevation of the rim at front, side and back; rise: height above the skull.
  cap: { band: [27, 20, 6], out: 0.014, rise: 0.022, visor: 0.078 },
  school: { band: [27, 17, 8], out: 0.017, rise: 0.034, brim: 0.052, slope: 0.35 },
  bucket: { band: [27, 17, 8], out: 0.017, rise: 0.022, brim: 0.058, slope: 0.85, flat: true },
  straw: { band: [29, 20, 12], out: 0.018, rise: 0.034, brim: 0.105, slope: 0.22 },
  beanie: { band: [25, 10, -16], out: 0.014, rise: 0.036 },
};

function hat(geo, f, kind, q) {
  const h = HATS[kind], [nu, nv] = q.hat;
  const band = (az) => { const c = Math.cos(az); return (c > 0 ? lerp(h.band[1], h.band[0], c) : lerp(h.band[1], h.band[2], -c)) * DEG; };
  const shell = (az, e) => {
    const cx = Math.sin(az) * Math.cos(e), cy = Math.sin(e), cz = Math.cos(az) * Math.cos(e);
    // Smooth oval over the skull and the hair pressed under it.
    let r = 1 / Math.hypot(cx / (0.079 + h.out), cy / (0.106 + h.rise), cz / (0.099 + h.out));
    if (h.flat) r = Math.min(r, (0.112 + 0.012 * Math.cos(az)) / Math.max(0.2, cy));
    r += 0.0022 * Math.sin(az * 6 + 1) * Math.cos(e);
    return [cx * r, cy * r, cz * r - 0.008];
  };
  geo.grid((u, v) => {
    const az = u * Math.PI * 2, b = band(az), j = v * (nv + 1) - 1;
    if (j < 0) { const p = shell(az, b + 0.03); return [p[0] * 0.93, p[1] + 0.004, (p[2] + 0.008) * 0.93 - 0.008]; }
    return shell(az, lerp(b, Math.PI / 2, j / nv));
  }, { nu, nv: nv + 1, closed: true, region: R.HAT, out: [0, 0.02, -0.01], uv: (u, v) => [u * 0.6, v * 0.18], ao: (u, v) => (v < 0.02 ? 0.3 : 1) });
  if (h.brim) {
    geo.grid((u, v) => {
      const az = u * Math.PI * 2, p = shell(az, band(az) + 0.02), w = h.brim * v * (1 + 0.12 * Math.cos(az)), wave = 0.004 * Math.sin(az * 3 + 0.8) * v;
      return [p[0] + Math.sin(az) * w, p[1] - w * h.slope + wave, p[2] + Math.cos(az) * w];
    }, { nu, nv: q.fine ? 3 : 1, closed: true, region: R.HAT, out: (p) => [p[0] * 0.8, p[1] - 1, p[2] * 0.8], uv: (u, v) => [u * 0.9, v * h.brim], ao: () => 0.95 });
  }
  if (h.visor) {
    geo.grid((u, v) => {
      const az = lerp(-62, 62, u) * DEG, p = shell(az, band(az) + 0.02), w = h.visor * v * Math.pow(Math.max(0, Math.cos(az * 1.35)), 0.55);
      return [p[0] * (1 + 0.04 * v), p[1] - w * 0.22 - 0.012 * v * Math.sin(az) ** 2, p[2] + w];
    }, { nu: q.fine ? 14 : 6, nv: q.fine ? 4 : 1, region: R.HAT, out: (p) => [p[0], p[1] - 1, p[2]], uv: (u, v) => [u * 0.2, v * 0.1], ao: () => 0.95 });
    if (q.fine) geo.box([0, 0.026 + 0.106 + h.rise - 0.026, -0.008], [0.006, 0.003, 0.006], R.HAT);
  }
}

// Cloth or shell drawn over skull and hair from a face line of its own.
function hood(geo, f, line, thick, region, q, rim) {
  const at = curve(line), [nu, nv] = q.hair;
  geo.grid((u, v) => {
    const az = (u - 0.5) * Math.PI * 2, low = at(Math.abs(az) / DEG) * DEG, j = Math.max(0, v * nv - 1) / (nv - 1), first = v < 0.5 / nv;
    const e = lerp(low, Math.PI / 2, j), cx = Math.sin(az) * Math.cos(e), cy = Math.sin(e), cz = Math.cos(az) * Math.cos(e);
    const smooth = 1 / Math.hypot(cx / 0.082, cy / 0.114, cz / 0.103);
    let r = Math.max(trace(f, 0, 0, -0.006, cx, cy, cz, 0.16), rim ? smooth * 0.98 : 0) + thick;
    if (first) r -= thick * 0.8;
    else if (!rim) r += 0.0025 * Math.sin(az * 8 + e * 5);
    return [cx * r, cy * r, cz * r - 0.006];
  }, { nu, nv, closed: true, region: (i, j) => (rim && j < 2 ? rim : region), out: [0, 0, -0.01], uv: (u, v) => [u * 0.6, v * 0.2], ao: (u, v) => (v < 0.5 / nv ? 0.3 : 1) });
}

export const HEADS = {
  manCrop: { rig: 'm', face: 0, hair: 'crop' },
  manParted: { rig: 'm', face: 1, hair: 'parted', glasses: true },
  manCap: { rig: 'm', face: 1, hair: 'crop', hat: 'cap' },
  manTowel: { rig: 'm', face: 1, hair: 'crop', towel: true },
  manFringe: { rig: 'm', face: 0, hair: 'fringe' },
  manBucket: { rig: 'm', face: 0, hair: 'fringe', hat: 'bucket' },
  manHelmet: { rig: 'm', face: 0, hair: 'crop', helmet: true },
  womanBob: { rig: 'f', face: 2, hair: 'bob' },
  womanLong: { rig: 'f', face: 2, hair: 'long' },
  womanTail: { rig: 'f', face: 3, hair: 'tied', tail: true },
  womanScarf: { rig: 'f', face: 3, hair: 'tied', scarf: true, mask: true },
  womanHat: { rig: 'f', face: 2, hair: 'long', hat: 'bucket' },
  boyHat: { rig: 'c', face: 4, hair: 'fringe', hat: 'school' },
  girlHat: { rig: 'c', face: 4, hair: 'bob', hat: 'school' },
  girlTails: { rig: 'c', face: 4, hair: 'tied', pigtails: true, hat: 'school' },
  grandpaThin: { rig: 'em', face: 5, hair: 'thin', glasses: true },
  grandpaCap: { rig: 'em', face: 5, hair: 'thin', hat: 'cap' },
  grandmaPerm: { rig: 'ef', face: 6, hair: 'perm' },
  grandmaStraw: { rig: 'ef', face: 6, hair: 'tied', hat: 'straw' },
};

export function createHeads() {
  const cache = new Map();
  const base = (kind, level) => {
    const key = kind + level;
    if (!cache.has(key)) {
      const f = headField(SHAPES[kind]), geo = new Geo();
      skull(geo, f, SHAPES[kind], LEVELS[level]);
      cache.set(key, { f, geo });
    }
    return cache.get(key);
  };

  return function buildHead(rig, spec, level) {
    const q = LEVELS[level], { f, geo: face } = base(spec.rig, level), geo = new Geo();
    geo.append(face);
    const covered = spec.hat || spec.helmet || spec.scarf;
    hair(geo, f, spec.hair, q, covered ? (spec.hat ? (HATS[spec.hat].band[1] + 2) * DEG : 0.2) : undefined);
    if (spec.hat) hat(geo, f, spec.hat, q);
    if (spec.scarf) hood(geo, f, [[0, 50], [40, 45], [62, 30], [84, 4], [104, -20], [140, -42], [180, -50]], 0.02, R.HAT, q);
    if (spec.helmet) {
      hood(geo, f, [[0, 31], [42, 28], [58, 10], [72, -30], [100, -48], [180, -44]], 0.034, R.HAT, q, R.BLACK);
      if (q.fine) geo.grid((u, v) => { const a = lerp(-72, 72, u) * DEG, r = 0.128 + 0.012 * v; return [Math.sin(a) * r, lerp(0.062, -0.03, v), Math.cos(a) * r - 0.006]; },
        { nu: 12, nv: 3, region: R.DARKGLASS, out: [0, 0, 0] });
    }
    if (spec.towel) {
      const [nu] = q.hat;
      geo.grid((u, v) => {
        const az = u * Math.PI * 2, a = v * Math.PI * 2, y = 0.052 - 0.014 * Math.cos(az), e = Math.atan2(y, 0.09);
        const cx = Math.sin(az) * Math.cos(e), cy = Math.sin(e), cz = Math.cos(az) * Math.cos(e), r = trace(f, 0, 0, -0.006, cx, cy, cz, 0.16) + 0.013;
        const t = 0.0085 + 0.002 * Math.sin(az * 14 + a * 2), w = 0.021;
        return [cx * r + Math.cos(a) * t * Math.sin(az), cy * r + Math.sin(a) * w, cz * r - 0.006 + Math.cos(a) * t * Math.cos(az)];
      }, { nu, nv: q.fine ? 8 : 4, closed: true, region: R.HAT, out: (p) => { const l = Math.hypot(p[0], p[2]) || 1; return [p[0] - (p[0] / l) * 0.02, p[1], p[2] - (p[2] / l) * 0.02]; }, uv: (u, v) => [u * 0.6, v * 0.06] });
      if (q.fine) for (const d of [-1, 1]) geo.tube([[0, 0.045, -0.118], [d * 0.03, 0.03, -0.132], [d * 0.045, 0.0, -0.128]], [0.011, 0.012, 0.005], 6, R.HAT, { squash: 0.6 });
    }
    if (spec.tail) {
      geo.tube([[0, 0.045, -0.1], [0, 0.043, -0.118]], 0.016, q.tube, R.BLACK);
      tail(geo, q, [[0, 0.043, -0.112], [0, 0.028, -0.145], [0, -0.03, -0.158], [0, -0.1, -0.142], [0, -0.155, -0.13]], [0.014, 0.025, 0.028, 0.02, 0.004]);
    }
    if (spec.pigtails) for (const d of [-1, 1]) tail(geo, q, [[d * 0.066, -0.03, -0.045], [d * 0.09, -0.045, -0.05], [d * 0.1, -0.1, -0.044], [d * 0.092, -0.14, -0.036]], [0.011, 0.018, 0.017, 0.003]);
    if (spec.glasses && q.fine) {
      for (const d of [-1, 1]) {
        const ring = [];
        for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; ring.push([d * 0.031 + 0.0205 * Math.cos(a) * (1 - 0.08 * Math.sin(a)), -0.002 + 0.0155 * Math.sin(a), 0.0945 - 0.004 * Math.abs(Math.cos(a))]); }
        geo.tube(ring, 0.0015, 4, R.BLACK, { caps: false });
        geo.tube([[d * 0.051, 0.004, 0.091], [d * 0.076, 0.004, 0.06], [d * 0.0775, 0.004, -0.012]], 0.0015, 4, R.BLACK);
      }
      geo.tube([[-0.011, 0.002, 0.0975], [0, 0.004, 0.0995], [0.011, 0.002, 0.0975]], 0.0014, 4, R.BLACK);
    }
    if (spec.mask) {
      geo.chart(f, {
        nu: q.fine ? 12 : 5, nv: q.fine ? 7 : 3, region: R.WHITE, inset: -0.0065, ao: 0,
        ray(u, v, r) { const a = lerp(-62, 62, u) * DEG, y = lerp(-0.088, -0.016, v); r.ox = 0; r.oy = y; r.oz = 0; r.dx = Math.sin(a); r.dy = 0; r.dz = Math.cos(a); r.far = 0.14; },
      });
    }
    // Into place on the skeleton.
    const s = rig.head / 0.225, skin = humanSkin(rig).neck;
    geo.skins.length = 1;
    geo.skin(skin);
    geo.sk.fill(geo.skinId);
    geo.transform(new THREE.Matrix4().makeScale(s, s, s).setPosition(0, rig.y.eye, 0.004 * rig.k));
    return geo;
  };
}
