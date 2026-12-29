// Shapes and pictures of the wheels: forged rims, tyres, drilled carbon-ceramic discs,
// calipers. Local axis is +X = outboard. `q` is 1 for the full model and less for fewer
// triangles.
//
// The spokes belong to the car. Its `design`:
//   hub, hubRear   how far the hub lies inside the outer face of the wheel
//   full(r0, q, hub)   spokes of the modelled rim: { forked, path: [[r, angle, width, depth], ...] },
//                  r from the hub out to the rim r0; `forked`: with a groove along its back
//   simple(r, hub) the same for the low tier: paths of three or four points
//   shadow(strip)  flat strips for the shadow: strip(r, angle, half width, r, angle, half
//                  width), radii and widths as shares of the tyre's radius
// A spoke that a path cannot describe (folded, twisted) is given by its cross-sections, in
// `full` and in `simple`:
//   { angle, rows: [[[d, u, v, light], ...], ...], smooth, edges }
//   rows from the hub to the rim; in a row the points run from +v over the face to -v.
//   d: metres inside the outer face of the wheel, u: out along the spoke, v: across it,
//   light: 1, less in hollows; smooth: faces that meet at less than this angle (radians)
//   are one curved surface; edges: numbers of the strips that are machined bright, strip k
//   lies between the points k and k + 1
// Optional: handed, for spokes that lean: the rims of the right side are mirrored, so that
// they lean the same way with the rotation on both sides. Whatever has two shapes then
// carries the one for the right as `right`; without it one shape serves both sides.
// Optional: valve, the angle at which the tyre valve sits in the rim; and colours, without
// which those of the car's `look` hold: color, with it barrel (inside of the rim) and edge
// (machined strips); nut
import * as THREE from 'three';
import { clamp, lerp, rng, smoothstep } from '../core/math.js';
import { box, lathe, loft, ngon, Part, place, skin, transformInto } from './exterior/mesher.js';
import { linear } from './exterior/rig.js';
import { canvas, texture } from './materials.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

// Depth of a spoke that comes up out of the wheel and rolls over onto the lip of the rim;
// d: where it would be without the lip.
export const LIP = 0.0034; // just proud of the lip
export const ontoLip = (d) => (d + LIP + Math.hypot(d - LIP, 0.006)) / 2;

// ---------------------------------------------------------------- tyre textures
// Canvas rows bottom to top: 0..1/4 sidewall (bead to shoulder), 1/4..1 tread.
const TW = 2048, TH = 512, SIDE = TH / 4;
export function tyreTextures() {
  const height = canvas(TW, TH, (g) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, TW, TH);
    const sy = (f) => TH - SIDE * f; // fraction up the sidewall
    // Sidewall: rim guard, ribs, serration, lettering
    for (const [f, w, c] of [[0.07, 7, '#b4b4b4'], [0.17, 2, '#a4a4a4'], [0.80, 2, '#a8a8a8'], [0.86, 2, '#606060'], [0.93, 3, '#a0a0a0']]) {
      g.fillStyle = c;
      g.fillRect(0, sy(f) - w / 2, TW, w);
    }
    g.fillStyle = '#989898';
    for (let x = 0; x < TW; x += 8) g.fillRect(x, sy(0.985), 3, SIDE * 0.045);
    // Tread: directional shoulder blocks and sipes between the main grooves
    g.fillStyle = '#383838';
    const T = TH - SIDE;
    for (let x = 0; x < TW; x += 32) {
      for (const side of [0, 1]) {
        g.save();
        if (side) { g.translate(0, T); g.scale(1, -1); }
        g.beginPath();
        g.moveTo(x, 0); g.lineTo(x + 6, 0); g.lineTo(x + 22, T * 0.215); g.lineTo(x + 17, T * 0.215);
        g.fill();
        g.beginPath();
        g.moveTo(x + 12, T * 0.265); g.lineTo(x + 15, T * 0.265); g.lineTo(x + 26, T * 0.36); g.lineTo(x + 23, T * 0.36);
        g.fill();
        g.restore();
      }
    }
    g.fillStyle = '#d8d8d8';
  });
  const letters = canvas(TW, TH, (g) => {
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const y = TH - SIDE * 0.50;
    for (const c of [0, 1]) {
      const x = (c + 0.5) * (TW / 2);
      g.font = 'italic 900 46px Arial, sans-serif';
      g.save(); g.translate(x - 270, y); g.scale(1.5, 1); g.fillText('NAGIWA', 0, 2); g.restore();
      g.font = 'italic 700 25px Arial, sans-serif';
      g.save(); g.translate(x + 40, y - 12); g.scale(1.35, 1); g.fillText('SHIOKAZE R', 0, 0); g.restore();
      g.font = '700 18px Arial, sans-serif';
      g.save(); g.translate(x + 40, y + 17); g.scale(1.35, 1); g.fillText('ZR20  (102Y)', 0, 0); g.restore();
      g.font = '700 13px Arial, sans-serif';
      g.save(); g.translate(x + 300, y + 20); g.scale(1.35, 1); g.fillText('ROTATION ▸  TUBELESS', 0, 0); g.restore();
    }
  });
  const hg = height.getContext('2d');
  hg.globalAlpha = 0.6;
  hg.drawImage(letters, 0, 0);
  const src = hg.getImageData(0, 0, TW, TH).data, out = new ImageData(TW, TH);
  for (let y = 0; y < TH; y++) {
    const up = Math.max(0, y - 1) * TW, dn = Math.min(TH - 1, y + 1) * TW;
    for (let x = 0; x < TW; x++) {
      const l = src[(y * TW + ((x + TW - 1) & (TW - 1))) * 4], r = src[(y * TW + ((x + 1) & (TW - 1))) * 4];
      const a = src[(up + x) * 4], b = src[(dn + x) * 4], k = (y * TW + x) * 4;
      out.data[k] = clamp(128 + (l - r) * 0.8, 0, 255);
      out.data[k + 1] = clamp(128 + (b - a) * 0.8, 0, 255);
      out.data[k + 2] = 235;
      out.data[k + 3] = 255;
    }
  }
  const color = canvas(TW, TH, (g) => {
    // Rubber in daylight is dark grey, not black; the scrubbed tread is lighter still
    g.fillStyle = '#2c2c2e';
    g.fillRect(0, 0, TW, TH);
    g.fillStyle = '#3b3a3a';
    g.fillRect(0, TH - SIDE - (TH - SIDE) * 0.94, TW, (TH - SIDE) * 0.88);
    // Sipes and ribs: dirt and shade in what lies deep, wear on what stands out
    g.globalCompositeOperation = 'overlay';
    g.globalAlpha = 0.85;
    g.drawImage(height, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 0.30;
    g.drawImage(letters, 0, 0);
  });
  return {
    normal: texture(canvas(TW, TH, (g) => g.putImageData(out, 0, 0)), { aniso: 8 }),
    color: texture(color, { srgb: true, aniso: 8 }),
  };
}

export function discTextures(inner) {
  const random = rng(7), N = 512, c = N / 2;
  const color = canvas(N, N, (g) => {
    g.fillStyle = '#6d6b69';
    g.beginPath(); g.arc(c, c, c - 1, 0, 7); g.fill();
    g.fillStyle = '#6d6b69';
    g.fillRect(0, 0, N, N);
    for (let k = 0; k < 2600; k++) { // chopped-fibre mottling
      g.strokeStyle = `rgba(${random() < 0.5 ? '30,30,32' : '150,146,142'},${0.10 + random() * 0.16})`;
      g.lineWidth = 1 + random() * 1.6;
      const x = random() * N, y = random() * N, a = random() * TAU, l = 5 + random() * 12;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    g.lineWidth = 1;
    for (let r = inner * c; r < c; r += 2.2) { // pad sweep
      g.strokeStyle = `rgba(${random() < 0.5 ? '0,0,0' : '220,215,210'},${random() * 0.10})`;
      g.beginPath(); g.arc(c, c, r, 0, 7); g.stroke();
    }
    g.globalCompositeOperation = 'destination-out';
    const rows = 5, arms = 22;
    for (let a = 0; a < arms; a++) for (let k = 0; k < rows; k++) {
      const f = (k + 0.5 + (a % 2) * 0.35) / (rows + 0.35), r = lerp(inner + 0.035, 0.965, f) * c, t = (a / arms) * TAU + f * 0.42;
      g.beginPath(); g.arc(c + Math.cos(t) * r, c + Math.sin(t) * r, 4.4, 0, 7); g.fill();
    }
  });
  const glow = canvas(128, 128, (g) => {
    const f = g.createRadialGradient(64, 64, inner * 64, 64, 64, 64);
    f.addColorStop(0, '#2a2a2a'); f.addColorStop(0.35, '#fff'); f.addColorStop(0.8, '#fff'); f.addColorStop(1, '#8a8a8a');
    g.fillStyle = f;
    g.fillRect(0, 0, 128, 128);
  });
  return { color: texture(color, { srgb: true }), glow: texture(glow, { srgb: true }) };
}

// ---------------------------------------------------------------- geometry
const seg = (n, q) => Math.max(6, Math.round(n * q));
function tyre(spec, q) {
  const part = new Part(), w = spec.width / 2, R = spec.radius, r0 = spec.rim;
  const half = [ // outboard side, bead to tread edge
    [w - 0.016, r0 + 0.004], [w - 0.006, r0 + 0.006], [w - 0.0015, r0 + 0.013], [w - 0.004, r0 + 0.019], [w - 0.0005, lerp(r0, R, 0.36)],
    [w, lerp(r0, R, 0.52)], [w - 0.003, lerp(r0, R, 0.70)], [w - 0.010, lerp(r0, R, 0.86)], [w - 0.019, R - 0.0062], [w - 0.030, R - 0.0025], [w - 0.046, R - 0.0008],
  ];
  const groove = [];
  for (const g of [-0.29, -0.10, 0.10, 0.29]) {
    const x = g * spec.width, a = 0.0052, b = 0.0040;
    groove.push([x - a, R], [x - b, R - 0.0062], [x + b, R - 0.0062], [x + a, R]);
  }
  const profile = [...half.map(([x, r]) => [-x, r]), ...groove, ...half.reverse()];
  const total = spec.width;
  lathe(part, profile, seg(96, q), {
    crease: 0.7,
    ao: (q) => (q[1] < R - 0.004 && Math.abs(q[0]) < w * 0.7 ? 0.35 : q[1] < r0 + 0.008 ? 0.5 : 1),
    uv: (a, _, q) => {
      const side = Math.abs(q[0]) > w - 0.0195 || q[1] < R - 0.0063 && Math.abs(q[0]) > w * 0.7;
      return [q[0] > 0 ? 1 - a : a, side ? 0.25 * clamp((q[1] - r0) / (R - r0 - 0.006), 0, 1) : 0.25 + 0.75 * (0.5 + q[0] / total)];
    },
  });
  return part;
}

// Adds the shape of the right-hand wheel: turned over in the plane of the wheel, the outer
// face stays outside. Places in a picture are kept, so the picture turns over with it.
const sided = (part, design) => {
  if (!design.handed || !part.count) return part;
  const o = new Part(), flip = (a) => a.map((x, k) => (k % 3 === 2 ? -x : x));
  o.p = flip(part.p); o.n = flip(part.n); o.t = [...part.t]; o.a = [...part.a];
  if (part.c) o.c = [...part.c];
  for (let k = 0; k < part.i.length; k += 3) o.tri(part.i[k], part.i[k + 2], part.i[k + 1]);
  part.right = o;
  return part;
};

// Gives all points that have no colour yet this one.
const dye = (part, color) => {
  if (!color) return;
  const c = linear(color);
  part.c ??= [];
  while (part.c.length < part.p.length) part.c.push(...c);
};

// A spoke given by its cross-sections; see the head of this file. w: x of the outer face.
function sectioned(part, { angle, rows, smooth = 0.2, edges = [] }, w, design) {
  const c = Math.cos(angle), s = Math.sin(angle), m = rows.length - 1, n = rows[0].length - 1, limit = Math.cos(smooth);
  const at = rows.map((row) => row.map(([d, u, v]) => V(w - d, u * c - v * s, u * s + v * c))), e1 = V(), e2 = V();
  // Of each face a normal as long as the face is large: where a bevel meets a broad face the
  // broad one stays flat and the bevel does the turning
  const normals = Array.from({ length: m }, (_, r) => Array.from({ length: n }, (_, k) => V().crossVectors(e1.subVectors(at[r + 1][k + 1], at[r][k]), e2.subVectors(at[r + 1][k], at[r][k + 1]))));
  const ids = new Map(), sum = V(), color = design.color && linear(design.color), bright = design.edge && linear(design.edge);
  for (let r = 0; r < m; r++) for (let k = 0; k < n; k++) {
    const own = normals[r][k], size = own.length();
    if (size < 1e-9) continue;
    const machined = edges.includes(k), quad = [[r, k], [r, k + 1], [r + 1, k + 1], [r + 1, k]].map(([i, j]) => {
      sum.set(0, 0, 0);
      for (const a of [i - 1, i]) for (const b of [j - 1, j]) {
        const o = normals[a]?.[b];
        if (o && o.dot(own) > limit * size * o.length()) sum.add(o);
      }
      sum.normalize();
      const key = `${i},${j},${machined},${sum.x.toFixed(2)},${sum.y.toFixed(2)},${sum.z.toFixed(2)}`;
      if (!ids.has(key)) {
        const p = at[i][j];
        ids.set(key, part.vert(p.x, p.y, p.z, sum.x, sum.y, sum.z, 0, 0, rows[i][j][3] ?? 1));
        if (color) (part.c ??= []).push(...(machined && bright ? bright : color));
      }
      return ids.get(key);
    });
    // Where two points lie on each other the face is a single triangle
    if (at[r][k].distanceToSquared(at[r][k + 1]) > 1e-12) part.tri(quad[0], quad[1], quad[2]);
    if (at[r + 1][k].distanceToSquared(at[r + 1][k + 1]) > 1e-12) part.tri(quad[0], quad[2], quad[3]);
  }
}

function rim(spec, front, q, design) {
  const part = new Part(), w = spec.width / 2, r0 = spec.rim;
  // Barrel and lips: a closed profile so both sides of the lips have thickness
  const lip = w - 0.004;
  lathe(part, [[-lip, r0 + 0.006], [-lip, r0 - 0.008], [-lip + 0.012, r0 - 0.014], [-lip + 0.030, r0 - 0.022], [w - 0.085, r0 - 0.026], [w - 0.040, r0 - 0.020], [w - 0.016, r0 - 0.013], [lip - 0.002, r0 - 0.009], [lip, r0 - 0.006], [lip, r0 + 0.004], [lip - 0.004, r0 + 0.007], [lip - 0.014, r0 + 0.006]],
    seg(84, q), { flip: true, crease: 0.5, ao: (q) => 0.35 + 0.65 * smoothstep(-0.02, w * 0.75, q[0]) });
  dye(part, design.barrel ?? design.color);
  if (design.barrel) { // the lip, from the seventh strip on, keeps the colour of the spokes
    part.c.length = 6 * 2 * (seg(84, q) + 1) * 3;
    dye(part, design.color);
  }

  const hubX = w - (front ? design.hub : design.hubRear), rimX = w - 0.020;
  const face = (r) => lerp(hubX, rimX, clamp((r - 0.05) / 0.185, 0, 1) ** 1.55);
  const section = q < 1 ? [[0.44, -1], [0.5, -0.12], [0.40, 0], [0.15, 0], [0, -0.10], [-0.15, 0], [-0.40, 0], [-0.5, -0.12], [-0.44, -1]] : [[0.40, -1], [0.5, -0.86], [0.5, -0.13], [0.40, 0], [0.17, 0], [0.11, -0.10], [-0.11, -0.10], [-0.17, 0], [-0.40, 0], [-0.5, -0.13], [-0.5, -0.86], [-0.40, -1]];
  const plain = q < 1 ? [[0.44, -1], [0.5, -0.14], [0.34, 0], [-0.34, 0], [-0.5, -0.14], [-0.44, -1]] : [[0.36, -1], [0.5, -0.82], [0.5, -0.16], [0.36, 0], [-0.36, 0], [-0.5, -0.16], [-0.5, -0.82], [-0.36, -1]];
  const spoke = (sect, path) => {
    const pts = path.map(([r, a]) => V(face(r), r * Math.cos(a), r * Math.sin(a)));
    loft(part, sect, path.map(([, , sw, d], k) => {
      const t = V().subVectors(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]).normalize();
      const lat = V().crossVectors(V(1, 0, 0), t).negate().normalize();
      return { o: pts[k], x: lat.clone().negate(), y: V().crossVectors(t, lat.clone().negate()), sx: sw, sy: d };
    }), { hard: true, caps: false, ao: 0.95 });
  };
  for (const s of design.full(r0, q, w - hubX)) {
    if (s.rows) sectioned(part, s, w, design);
    else spoke(s.forked ? section : plain, s.path);
  }
  // Hub: domed boss the spokes grow from, with a recessed seat for the nut
  lathe(part, [[hubX - 0.060, 0.070], [hubX - 0.014, 0.070], [hubX - 0.002, 0.063], [hubX + 0.003, 0.055], [hubX + 0.003, 0.046], [hubX - 0.006, 0.043], [hubX - 0.006, 0.002]], seg(42, q), { crease: 0.5 });
  dye(part, design.color);
  if (design.valve !== undefined && q === 1) {
    const g = new Part();
    lathe(g, [[-0.012, 0.0055], [0.004, 0.0050], [0.005, 0.0038], [0.018, 0.0038], [0.0185, 0.0046], [0.029, 0.0046], [0.031, 0.0034], [0.031, 0]], 10, { crease: 0.5 });
    // Out of the slope of the barrel, leaning towards the axle
    transformInto(part, g, place(0, 0, 0, design.valve).multiply(place(w - 0.052, r0 - 0.021, 0, 0, 0, -0.75)));
    dye(part, design.barrel ?? design.color);
  }
  return { part, hubX };
}

function lockNut(hubX, q, color) {
  const part = new Part(), x = hubX - 0.006;
  lathe(part, [[x, 0.0405], [x + 0.016, 0.0405], [x + 0.019, 0.038], [x + 0.019, 0.026], [x + 0.010, 0.0235], [x + 0.010, 0]], seg(36, q), { crease: 0.4 });
  if (q === 1) for (let k = 0; k < 8; k++) { // drive lugs
    const a = (k / 8) * TAU;
    box(part, 0.010, 0.014, 0.0085, place(x + 0.021, Math.cos(a) * 0.032, Math.sin(a) * 0.032, a, 0, 0), 0.0015);
  }
  dye(part, color);
  return part;
}

const DISC_X = -0.034;
function disc(R, q) {
  const part = new Part(), ri = R * 0.60, uv = (q, t) => [0.5 + (q[1] * Math.sin(t)) / (2 * R), 0.5 + (q[1] * Math.cos(t)) / (2 * R)];
  const opt = { crease: 0.3, uv: (_a, _b, q, t) => uv(q, t) };
  for (const s of [-1, 1]) { // two plates with cooling vanes between
    const x0 = DISC_X + s * 0.0055, x1 = DISC_X + s * 0.0175;
    const [a, b] = s > 0 ? [x0, x1] : [x1, x0];
    lathe(part, [[a, ri], [a, R], [b, R], [b, ri]], seg(60, q), { ...opt, ao: (q) => (q[0] === x0 ? 0.3 : 1) });
  }
  return part;
}
function discHat(R, q) {
  const part = new Part(), ri = R * 0.60;
  // Cooling vanes: of each only its two sides and its outer end can be seen
  if (q === 1) for (let k = 0; k < 40; k++) {
    const a = (k / 40) * TAU, c = Math.cos(a), s = Math.sin(a), x = DISC_X + 0.0055, y = DISC_X - 0.0055;
    const line = [[ri + 0.003, 0.002], [R - 0.003, 0.002], [R - 0.003, -0.002], [ri + 0.003, -0.002]].map(([r, v]) => [r * c - v * s, r * s + v * c]);
    for (const [i, u, v] of [[0, 0, 1], [1, 1, 0], [2, 0, -1]]) {
      const [p, o] = [line[i], line[i + 1]], n = [u * c - v * s, u * s + v * c], at = (px, [b, d]) => part.vert(px, b, d, 0, ...n, 0, 0, 0.45);
      part.quad(at(x, p), at(y, p), at(y, o), at(x, o));
    }
  }
  lathe(part, [[DISC_X - 0.012, ri + 0.006], [DISC_X + 0.020, ri + 0.006], [DISC_X + 0.021, ri - 0.010], [DISC_X + 0.045, ri - 0.018], [DISC_X + 0.047, ri - 0.030], [DISC_X + 0.047, 0.04]], seg(48, q), { crease: 0.4, ao: 0.8 });
  if (q === 1) for (let k = 0; k < 10; k++) {
    const g = new Part(), a = ((k + 0.5) / 10) * TAU;
    loft(g, ngon(6, 0.0062), [0, 0.006].map((x) => ({ o: V(x, 0, 0), x: V(0, 1, 0), y: V(0, 0, 1) })), { flat: true });
    transformInto(part, g, place(DISC_X + 0.0195, Math.cos(a) * (ri - 0.001), Math.sin(a) * (ri - 0.001)));
  }
  return part;
}

function caliper(R, mid, pistons, right, q) {
  const label = new Part(), N = q < 1 ? 10 : 16;
  const part = new Part(), X = V(1, 0, 0), half = pistons * 0.19 + 0.02;
  const r1 = R + 0.024, r0 = R - 0.080, o = 0.056;
  const sect = [[o - 0.006, r0], [o, r0 + 0.012], [o, r1 - 0.026], [o - 0.014, r1], [-o + 0.014, r1], [-o, r1 - 0.026], [-o, r0 + 0.012], [-o + 0.006, r0], [-0.021, r0], [-0.021, R + 0.004], [0.021, R + 0.004], [0.021, r0]];
  const frames = [];
  for (let k = 0; k <= N; k++) {
    const t = lerp(-half, half, k / N), a = mid + t;
    const end = Math.max(0, Math.abs(t) - half + 0.10) / 0.10;
    frames.push({ o: V(DISC_X, 0, 0), x: X, y: V(0, Math.cos(a), Math.sin(a)), sx: 1 - 0.18 * end * end, sy: 1 - 0.030 * end * end });
  }
  loft(part, sect, frames, { hard: true, uvScale: 0 });
  const end = (k, s) => { // flat ends of the casting
    const f = frames[k], n = V(0, -Math.sin(mid + s * half), Math.cos(mid + s * half)).multiplyScalar(s);
    for (const c of [[0, 1, 2, 3, 10, 11], [4, 5, 6, 7, 8, 9], [3, 4, 9, 10]]) {
      const ids = c.map((i) => { const p = V().copy(f.o).addScaledVector(X, sect[i][0] * f.sx).addScaledVector(f.y, sect[i][1] * f.sy); return part.vert(p.x, p.y, p.z, n.x, n.y, n.z); });
      for (let i = 1; i < ids.length - 1; i++) s > 0 ? part.tri(ids[0], ids[i], ids[i + 1]) : part.tri(ids[0], ids[i + 1], ids[i]);
    }
  };
  end(0, -1);
  end(N, 1);
  for (let k = 0; k < pistons; k++) { // bores on the outboard face
    const a = mid + (k - (pistons - 1) / 2) * 0.36, g = new Part(), r = 0.021 - 0.0015 * Math.abs(k - (pistons - 1) / 2);
    lathe(g, [[0, r], [0.005, r], [0.007, r - 0.002], [0.007, r - 0.007], [0.0045, r - 0.009], [0.0045, 0.001]], seg(22, q), { crease: 0.4, uv: () => [0, 0] });
    transformInto(part, g, place(DISC_X + o - 0.001, Math.cos(a) * (r0 + 0.026), Math.sin(a) * (r0 + 0.026)));
  }
  // Bridge ribs across the outside
  for (const t of [-0.42, 0, 0.42]) box(part, 0.070, 0.008, 0.016, place(DISC_X, Math.cos(mid + t * half * 2) * (r1 + 0.001), Math.sin(mid + t * half * 2) * (r1 + 0.001), mid + t * half * 2), 0.002);
  // Lettering on the outboard face, above the bores
  const rl = r1 - 0.040, n = 12, span = half * 0.66;
  const ids = [];
  for (let k = 0; k <= n; k++) for (const j of [0, 1]) {
    const a = mid + lerp(-span, span, k / n), r = rl + (j ? 0.0095 : -0.0095);
    ids.push(label.vert(DISC_X + o + 0.0012, Math.cos(a) * r, Math.sin(a) * r, 1, 0, 0, right ? k / n : 1 - k / n, j ? 1 : 0));
  }
  for (let k = 0; k < n; k++) label.quad(ids[k * 2], ids[k * 2 + 1], ids[k * 2 + 3], ids[k * 2 + 2]);
  return { part, label };
}

// One wheel of an axle. The caliper stands still; its label must read the right way
// round, so it is made for each side. label: places from 0 to 1 across the lettering.
export function wheelParts(car, front, q, design) {
  const axle = front ? 'front' : 'rear', spec = car.tyre[axle], R = car.brakeDisc[axle];
  const { part, hubX } = rim(spec, front, q, design);
  // Caliper trails the front hub and leads the rear one, clear of the damper
  const side = (right) => caliper(R, front ? -Math.PI / 2 - 0.12 : Math.PI / 2 + 0.12, front ? 3 : 2, right, q);
  return { rubber: tyre(spec, q), rim: sided(part, design), hat: discHat(R, q), nut: lockNut(hubX, q, design.nut), disc: disc(R, q), caliper: [side(false), side(true)] };
}

// The wheel of the low tiers. full: low; without it only a disc that carries a picture,
// whose places face(a, b) gives.
export function simpleWheel(car, front, full, design, face) {
  const parts = { rubber: new Part(), rim: new Part(), lip: new Part(), nut: new Part(), disc: new Part(), face: new Part(), well: new Part() };
  const axle = front ? 'front' : 'rear', spec = car.tyre[axle], disc = car.brakeDisc[axle];
  const w = spec.width / 2, R = spec.radius, r = spec.rim, seg = full ? 28 : 14;
  lathe(parts.rubber, full ? [[-w, r], [-w, lerp(r, R, 0.6)], [-w + 0.022, R - 0.003], [w - 0.022, R - 0.003], [w - 0.004, lerp(r, R, 0.78)], [w, lerp(r, R, 0.45)], [w - 0.012, r]]
    : [[-w, r], [-w + 0.012, R], [w - 0.012, R], [w - 0.004, r - 0.004]], seg, { crease: 0.9 });
  const hub = w - (front ? design.hub : design.hubRear), at = (q, t) => face(0.5 + 0.5 * (q[1] / (r + 0.004)) * Math.sin(t), 0.5 - 0.5 * (q[1] / (r + 0.004)) * Math.cos(t));
  if (!full) {
    lathe(parts.face, [[w - 0.006, r], [hub, 0.02]], seg, { uv: (_a, _b, q, t) => at(q, t) });
    sided(parts.face, design);
    return parts;
  }
  lathe(parts.lip, [[w - 0.012, r + 0.004], [w - 0.003, r + 0.002], [w - 0.004, r - 0.008], [w - 0.05, r - 0.020]], seg, { crease: 0.6 });
  lathe(parts.well, [[w - 0.05, r - 0.020], [-w * 0.2, r - 0.024], [-w * 0.2, 0.03]], 16, { crease: 0.5, ao: 0.3 });
  lathe(parts.disc, [[-0.018, disc], [-0.018, disc * 0.6]], 24, {});
  // Spokes as three-sided blades: a lit face and two flanks
  const rimX = w - 0.018, x = (q) => lerp(hub, rimX, clamp((q - 0.05) / 0.185, 0, 1) ** 1.55);
  const blade = (path) => {
    const rows = path.map(([q, a, h, d], k) => {
      const [q2, a2] = path[Math.min(k + 1, path.length - 1)], [q0, a0] = path[Math.max(k - 1, 0)];
      const ty = q2 * Math.cos(a2) - q0 * Math.cos(a0), tz = q2 * Math.sin(a2) - q0 * Math.sin(a0), l = Math.hypot(ty, tz), sy = -tz / l, sz = ty / l;
      return [[-1, -d], [-1, 0], [1, 0], [1, -d]].map(([s, dx]) => [x(q) + dx, q * Math.cos(a) + sy * s * h / 2, q * Math.sin(a) + sz * s * h / 2]);
    });
    for (const [i, j] of [[0, 1], [1, 2], [2, 3]]) skin(parts.rim, rows.map((o) => [o[j], o[i]]), { closed: false, caps: false, ao: i === 1 ? 1 : 0.55 });
  };
  for (const s of design.simple(r, w - hub)) s.rows ? sectioned(parts.rim, s, w, design) : blade(s);
  lathe(parts.rim, [[hub - 0.03, 0.068], [hub, 0.062], [hub, 0.040]], 14, {});
  lathe(parts.nut, [[hub - 0.004, 0.040], [hub + 0.012, 0.038], [hub + 0.012, 0.024], [hub + 0.004, 0.022], [hub + 0.004, 0.001]], 12, { crease: 0.5 });
  dye(parts.rim, design.color);
  sided(parts.rim, design);
  dye(parts.lip, design.color);
  dye(parts.well, design.barrel);
  dye(parts.nut, design.nut);
  return parts;
}

// The wheel of the lightest tier, painted. In a car's picture():
//   face((ring) => wheelFace(g, ring, wheels))
export function wheelFace(g, ring, design) {
  const r = 0.27, scale = 128 / (r + 0.004), color = design.color ?? '#8b9097', tone = (c, f) => `#${new THREE.Color(c).multiplyScalar(f).getHexString()}`;
  ring(128, color); ring(119, '#101113'); ring(90, '#3b3a39'); ring(56, '#141416');
  g.lineCap = 'butt';
  for (const s of design.simple(r, design.hub)) {
    if (!s.rows) { // a path: [r, angle, width]
      g.strokeStyle = color;
      for (let k = 1; k < s.length; k++) {
        g.lineWidth = Math.abs(s[k][2]) * scale;
        g.beginPath();
        for (const [q, a] of [s[k - 1], s[k]]) g.lineTo(Math.sin(a) * q * scale, -Math.cos(a) * q * scale);
        g.stroke();
      }
      continue;
    }
    // Every face that looks outward, the darker the more it leans
    const c = Math.cos(s.angle), n = Math.sin(s.angle), e1 = V(), e2 = V(), at = (d, u, v) => V(-d, u * c - v * n, u * n + v * c);
    for (let i = 1; i < s.rows.length; i++) for (let k = 1; k < s.rows[i].length; k++) {
      const quad = [s.rows[i - 1][k - 1], s.rows[i - 1][k], s.rows[i][k], s.rows[i][k - 1]].map((p) => at(...p));
      const lean = e1.subVectors(quad[2], quad[0]).cross(e2.subVectors(quad[3], quad[1])).normalize().x;
      if (lean < 0.2) continue;
      g.fillStyle = g.strokeStyle = s.edges?.includes(k - 1) ? design.edge : tone(color, 0.45 + 0.75 * lean * lean);
      g.lineWidth = 0.6;
      g.beginPath();
      for (const p of quad) g.lineTo(p.z * scale, -p.y * scale);
      g.closePath(); g.fill(); g.stroke();
    }
  }
  ring(26, color); ring(18, design.nut ?? '#8e0f17'); ring(8, '#0b0b0c');
}

// A hollow tyre with flat spokes across it.
export function wheelShadow(spec, seg, design) {
  const part = new Part(), k = 0.715, w = spec.width / 2, R = spec.radius;
  lathe(part, [[-0.93, k], [-0.93, 0.93], [-0.75, 0.982], [0.75, 0.982], [0.93, 0.93], [0.93, k], [-0.93, k]].map(([x, r]) => [x * w, r * R]), seg);
  const x = (r) => lerp(0.34, 0.74, clamp((r - 0.15) / 0.53, 0, 1) ** 1.55);
  const strip = (r0, a0, w0, r1, a1, w1) => part.quad(...[[r0, a0, -w0], [r0, a0, w0], [r1, a1, w1], [r1, a1, -w1]].map(([r, a, q]) =>
    part.vert(x(r) * w, (r * Math.cos(a) - q * Math.sin(a)) * R, (r * Math.sin(a) + q * Math.cos(a)) * R, 1, 0, 0)));
  design.shadow(strip);
  return sided(part, design);
}
