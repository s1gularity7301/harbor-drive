import { clamp, lerp, smoothstep } from '../../core/math.js';
import { add, cross, curve, Kit, norm, rectPath, roundBox, roundPath, skin, stitches, sub, tube } from './geo.js';
import { INK } from './parts.js';
import { spline } from './dash.js';

// Bucket seat centred on x = 0. The upholstery is one surface: a spine from the
// cushion lip to the head restraint, with a cross-section that raises bolsters.
const SPINE = [
  [0, 0.258, 0.392], [0, 0.300, 0.378], [0, 0.312, 0.300], [0, 0.290, 0.160], [0, 0.264, 0.030], [0, 0.262, -0.060], [0, 0.318, -0.126],
  [0, 0.440, -0.156], [0, 0.600, -0.184], [0, 0.740, -0.204], [0, 0.840, -0.208], [0, 0.925, -0.186], [0, 0.985, -0.190], [0, 1.020, -0.215], [0, 1.022, -0.240],
];
// s (0..1 along the spine): half width, bolster height, bolster share
const SHAPE = spline([
  [0, 0.196, 0.004, 0.4], [0.05, 0.208, 0.030, 0.42], [0.18, 0.222, 0.066, 0.44], [0.34, 0.226, 0.066, 0.44], [0.44, 0.224, 0.056, 0.42], [0.54, 0.226, 0.090, 0.42],
  [0.66, 0.236, 0.112, 0.40], [0.76, 0.240, 0.084, 0.36], [0.825, 0.196, 0.034, 0.36], [0.875, 0.140, 0.020, 0.34], [0.94, 0.130, 0.018, 0.32], [1, 0.104, 0.002, 0.3],
]);
const RIBS = 22;
const SLOT = { x: 0.078, w: 0.066, s0: 0.805, s1: 0.826 };

export function buildSeat(fine) {
  const kit = new Kit(), nv = fine ? 88 : 24, seg = fine ? 3 : 2;
  const line = curve(SPINE, nv), fr = line.map((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(nv, i + 1)], t = norm(sub(b, a));
    return { p, t, n: norm(cross([1, 0, 0], t)) };
  });
  // Normals must point at the occupant: up on the cushion, forward on the back.
  const flipN = fr[3].n[1] < 0 ? -1 : 1;
  fr.forEach((f) => { f.n = f.n.map((c) => c * flipN); });
  const at = (f, x, h) => [f.p[0] + x, f.p[1] + f.n[1] * h, f.p[2] + f.n[2] * h];
  const rib = (s) => { // horizontal channels in the insert
    if (s < 0.06 || s > 0.74) return 0;
    const k = (s * RIBS) % 1, d = Math.min(k, 1 - k) * 26;
    return -0.0075 * Math.exp(-(d * d) / 5) + 0.002;
  };
  const insert = [], bolster = [[], []], shell = [];
  const seamL = [[], []], seamU = [], crest = [[], []];
  fr.forEach((f, i) => {
    const s = i / nv, [w, H, share] = SHAPE(s), xs = w * (1 - share), q = fine ? 16 : 6;
    insert.push(Array.from({ length: q + 1 }, (_, k) => {
      const x = lerp(xs, -xs, k / q), e = Math.abs(x) / xs;
      return at(f, x, 0.006 * (1 - e * e) + rib(s) * (1 - e ** 8) - 0.0035 * smoothstep(0.96, 1, e));
    }));
    const half = !(i % 2);
    [1, -1].forEach((sg, b) => {
      const pts = roundPath([[xs, -0.0035], [xs + 0.004, 0.0035, 0.003], [lerp(xs, w, 0.42), 0.006 + H * 0.34, 0.05], [lerp(xs, w, 0.78), H + 0.004, 0.026], [w + 0.002, H * 0.80, 0.022], [w - 0.004, H * 0.30 - 0.004, 0.01], [w - 0.012, H * 0.22 - 0.012]], seg);
      if (half) bolster[b].push(pts.map(([x, h]) => at(f, x * sg, h)));
      seamL[b].push(at(f, (xs + 0.0095) * sg, 0.0068 + H * 0.05));
      crest[b].push(at(f, lerp(xs, w, 0.93) * sg, H * 0.955 + 0.0035));
    });
    seamU.push(f.n);
    // Carbon shell: lip outside the bolster, then round the back.
    if (!half) return;
    const back = -0.040 - 0.012 * Math.sin(clamp(s * 1.15, 0, 1) * Math.PI);
    const side = roundPath([[w - 0.010, H * 0.44], [w + 0.006, H * 0.52 + 0.002, 0.003], [w + 0.012, H * 0.46, 0.004], [w + 0.010, back * 0.35, 0.05], [w * 0.55, back, 0.08], [0, back - 0.003]], seg);
    const full = [...side, ...side.slice(0, -1).reverse().map(([x, h]) => [-x, h])];
    shell.push(full.map(([x, h]) => at(f, x, h)));
  });
  const inSlot = (x, j) => { const s = (j + 0.5) / nv; return s > SLOT.s0 && s < SLOT.s1 && Math.abs(Math.abs(x) - SLOT.x) < SLOT.w / 2; };
  const cut = fine ? (x, y, z, i, j) => inSlot(x, j) : null;
  const shellCut = fine ? (x, y, z, i, j) => inSlot(x, j * 2 + 0.5) : null;
  // Rows run from the lip upwards and across from +x to -x.
  const pad = skin(insert, { skip: cut }), cols = insert[0].length;
  pad.tint([1, 1, 1]);
  // Dirt-dark channels: relief this shallow is too fine for the baked light.
  for (let i = 0; i < pad.count; i++) {
    const c = 1 - 0.62 * clamp(-rib(Math.floor(i / cols) / nv) / 0.0055, 0, 1);
    pad.col[i * 3] = pad.col[i * 3 + 1] = pad.col[i * 3 + 2] = c;
  }
  kit.add('suede', pad);
  kit.add('leather', skin(bolster[0], { flip: true }));
  kit.add('leather', skin(bolster[1]));
  kit.add('carbon', skin(shell, { flip: true, skip: shellCut }));
  // Close the lip and the crown between upholstery and shell.
  for (const e of [0, nv]) {
    const a = insert[e], f = fr[e], b = a.map(([x]) => at(f, x, -0.045));
    kit.add('leather', skin([a, b], { flip: e === 0 }));
  }

  if (fine) {
    [0, 1].forEach((b) => {
      const sg = b ? -1 : 1, pick = (l, a, z) => l.slice(Math.round(a * nv), Math.round(z * nv));
      kit.add('matte', stitches(pick(seamL[b], 0.03, 0.98), pick(seamU, 0.03, 0.98).map((n) => norm([-sg * 0.35, n[1], n[2]])), { len: 0.0076, gap: 0.0038, r: 0.0008 }), INK.thread).thin = true;
      kit.add('matte', tube(pick(crest[b], 0.05, 0.80), 0.0021, 6), INK.belt).thin = true;
    });
    // Harness slots: a framed tunnel through cushion and shell.
    const mid = Math.round(((SLOT.s0 + SLOT.s1) / 2) * nv), f = fr[mid], hgt = 0.040;
    for (const sg of [-1, 1]) {
      const c = at(f, SLOT.x * sg, 0.004), place = (pts, h) => pts.map(([x, y]) => add(add(add(c, [1, 0, 0], x), f.t, y), f.n, h));
      const o = rectPath(SLOT.w + 0.004, hgt, 0.013, 5), i = rectPath(SLOT.w - 0.010, hgt - 0.014, 0.008, 5);
      kit.add('gloss', skin([place(o, -0.004), place(o, 0.002), place(o.map(([x, y]) => [x * 0.97, y * 0.95]), 0.0045), place(i.map(([x, y]) => [x * 1.03, y * 1.06]), 0.0045), place(i, 0.002), place(i, -0.052)], { closeU: true, flip: true }), INK.black);
      kit.add('matte', skin([place(i, -0.050), place(i.map(([x, y]) => [x * 0.02, y * 0.02]), -0.051)], { closeU: true, flip: true }), INK.dark);
    }
    // Wave mark embossed on the head restraint.
    const h = fr[Math.round(0.905 * nv)], c = at(h, 0, 0.0072);
    for (let k = 0; k < 3; k++) {
      const pts = Array.from({ length: 22 }, (_, i) => { const t = i / 21, x = lerp(-0.026, 0.026, t) * (1 - k * 0.16), y = 0.0052 * Math.sin(t * Math.PI * 1.6) + (k - 1) * 0.0105; return add(add(add(c, [-1, 0, 0], x), h.t, y), h.n, -0.0002 - 0.35 * x * x); });
      kit.add('matte', stitches(pts, h.n, { len: 0.004, gap: 0.0006, r: 0.0009 }), INK.thread).thin = true;
    }
  }
  // Runners.
  for (const s of [-1, 1]) {
    kit.add('matte', roundBox(0.030, 0.030, 0.46, 0.006, 1).move(s * 0.155, 0.186, 0.13), INK.black);
    kit.add('alu', roundBox(0.012, 0.055, 0.075, 0.004, 1).move(s * 0.170, 0.215, 0.30));
    kit.add('alu', roundBox(0.012, 0.055, 0.075, 0.004, 1).move(s * 0.170, 0.215, -0.03));
  }
  return kit;
}
