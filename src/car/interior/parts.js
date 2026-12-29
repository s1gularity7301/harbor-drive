import { add, bar, cross, ellipsePath, lathe, norm, Part, plate, rectPath, roundBox, skin, stitches, sub, tube } from './geo.js';

// Small hardware used all over the cabin. "Face space": X to the reader's
// right, Y up, Z towards the reader. FACE turns it to look at the driver.
export const FACE = Math.PI;

// Linear tints for the white-based matte and gloss materials.
export const INK = {
  black: [0.016, 0.016, 0.0175],
  soft: [0.034, 0.034, 0.037],
  grey: [0.085, 0.078, 0.084],
  thread: [0.44, 0.018, 0.016],
  red: [0.42, 0.012, 0.012],
  belt: [0.3, 0.008, 0.01],
  dark: [0.006, 0.006, 0.0066],
  white: [0.62, 0.62, 0.6],
};

export const mm = (pts) => pts.map(([x, y, r]) => [x / 1000, y / 1000, (r ?? 0) / 1000]);
export const mirrorPath = (half) => [...half, ...half.slice().reverse().filter((p) => p[0] !== 0).map(([x, y, r]) => [-x, y, r])];

// A printed legend, h metres high, facing +z.
export function legend(kit, legends, name, x, y, z, h, color = [0.85, 0.88, 0.9]) {
  const [u, v, du, dv] = legends.userData.cell(name), w = (h * du * 1) / dv;
  const p = new Part(
    new Float32Array([-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0]),
    new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    new Float32Array([u, v, u + du, v, u + du, v + dv, u, v + dv]),
    new Uint32Array([0, 1, 2, 0, 2, 3]));
  p.thin = true;
  return kit.add('legend', p.tint(color).move(x, y, z));
}

// A sewn seam: thread, and beside it the dark line where two pieces of leather meet.
// side: distance of that line from the thread, the sign picks the side.
export function sewn(kit, points, up, side = 0.0030, o = { len: 0.0072, gap: 0.0036, r: 0.00075 }) {
  kit.add('matte', stitches(points, up, o), INK.thread).thin = true;
  const last = points.length - 1, count = Math.min(last, 60), ups = Array.isArray(up[0]) ? up : null, line = [];
  for (let k = 0; k <= count; k++) {
    const i = Math.round((k / count) * last), t = sub(points[Math.min(last, i + 1)], points[Math.max(0, i - 1)]), n = ups ? ups[i] : up;
    line.push(add(points[i], norm(cross(t, n)), side));
  }
  kit.add('matte', tube(line, 0.0006, 5), INK.dark).thin = true;
}

// Push button with a rounded cap standing proud of its panel.
export function button(kit, legends, { x, y, z, w = 0.014, h = 0.012, d = 0.004, icon, ink = INK.soft, color, scale = 0.72, material = 'matte', n = 1 }) {
  kit.add(material, roundBox(w, h, d * 2, Math.min(w, h) * 0.22, n).move(x, y, z), ink);
  if (icon) legend(kit, legends, icon, x, y, z + d + 0.0002, Math.min(w, h) * scale, color);
}

// Knurled rotary knob, axis along z, base at z = 0.
export function knob(r, h, { teeth = 28, seg = 2 } = {}) {
  const ring = Array.from({ length: teeth * seg }, (_, i) => {
    const a = (i / (teeth * seg)) * Math.PI * 2, k = 1 - 0.035 * (0.5 - 0.5 * Math.cos(a * teeth));
    return [Math.cos(a) * k, Math.sin(a) * k];
  });
  const prof = [[1, 0], [1, h * 0.72], [0.985, h * 0.86], [0.93, h * 0.97], [0.86, h], [0.8, h * 0.985], [0.74, h * 0.94], [0.001, h * 0.92]];
  const rows = prof.map(([k, z], i) => ring.map(([a, b]) => {
    const s = i > 2 ? 1 / Math.hypot(a, b) : 1;
    return [a * r * k * s, b * r * k * s, z];
  }));
  return skin(rows, { closeU: true, flip: true });
}

// Thin raised frame around a rounded rectangle.
export function bezel(w, h, r, width, depth, seg = 5) {
  return plate(rectPath(w + width * 2, h + width * 2, r + width, seg), 0, depth, Math.min(width, depth) * 0.45, 2, { holes: [rectPath(w, h, r, seg)], cap: 'front' });
}

// Turned washer or ring, axis along z.
export function ring(r0, r1, h, bevel = 0.0006, seg = 26) {
  const p = lathe([[r0, 0], [r0, h - bevel], [r0 + bevel, h], [r1 - bevel, h], [r1, h - bevel], [r1, 0]], seg);
  return p.place(0, 0, 0, Math.PI / 2);
}

export function screw(r = 0.0035) {
  const p = lathe([[0.0001, 0.0006], [r * 0.45, 0.0006], [r * 0.5, 0.0016], [r * 0.85, 0.0018], [r, 0.0012], [r, 0]], 11);
  return p.place(0, 0, 0, Math.PI / 2);
}

// Air vent: bezel, dark throat, vertical guide vanes and tapered louvres.
export function vent(kit, { w, h, r = 0.012, louvres = 5, tilt = 0.25, matrix, fine = true, accent = false }) {
  const out = [];
  const put = (m, p, t) => { p.apply(matrix); kit.add(m, p, t); out.push(p); };
  put('alu', bezel(w, h, r, 0.0045, 0.009, fine ? 4 : 2));
  put('gloss', bezel(w + 0.009, h + 0.009, r + 0.0045, 0.005, 0.0045, fine ? 4 : 2), INK.black);
  const throat = [[0, 0.006], [0, -0.012], [-0.004, -0.03], [-0.012, -0.055]].map(([inset, z]) =>
    rectPath(w + inset * 2 + 0.0004, h + inset * 2 + 0.0004, Math.max(0.003, r + inset), fine ? 4 : 2).map(([x, y]) => [x, y, z]));
  put('matte', skin(throat, { closeU: true, capEnd: true, flip: true }), INK.dark);
  const pitch = h / louvres;
  for (let i = 0; i < louvres; i++) {
    const y = -h / 2 + pitch * (i + 0.5), edge = Math.max(0, Math.abs(y) - (h / 2 - r));
    const lw = w - 2 * (r - Math.sqrt(Math.max(0, r * r - edge * edge))) - 0.001;
    const b = bar(lw, 0.0022, 0.017, 0.0011).warp((p) => { p[1] *= 1 - Math.max(0, -p[2]) * 35; });
    put('matte', b.place(0, y, -0.0055, tilt), INK.soft);
    if (fine) put('alu', bar(lw - 0.0005, 0.0009, 0.0012, 0.0004, 1).place(0, y + Math.sin(-tilt) * 0.0085, -0.0055 + 0.0085 * Math.cos(tilt)));
  }
  if (fine) {
    const vanes = Math.round(w / 0.017);
    for (let i = 1; i < vanes; i++) put('matte', bar(h, 0.0014, 0.014, 0.0006, 1).place(-w / 2 + (w * i) / vanes, 0, -0.026, 0, 0, Math.PI / 2), INK.black);
    put('alu', roundBox(0.011, pitch * 0.72, 0.008, 0.002, 1).move(0, -h / 2 + pitch * (Math.floor(louvres / 2) + 0.5), 0.0035));
    if (accent) put('gloss', roundBox(0.0022, pitch * 0.5, 0.002, 0.0008, 1).move(0, -h / 2 + pitch * (Math.floor(louvres / 2) + 0.5), 0.0075), INK.red);
  }
  return out;
}

export const circle = (r, n) => ellipsePath(r, r, n);
