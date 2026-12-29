// Plant pictures for weak computers: painted once, leaf by leaf over dark solid masses, so
// that one lookup shows a whole tree. Pixels are written directly, which is ten times
// faster than a canvas and the same in every browser. No sun in them, only the light
// from above and the dark inside of a crown; the sun is added at the vertices.
import * as THREE from 'three';
import { rng, TAU } from '../../core/math.js';

const { sin, cos, sqrt, min, max } = Math;
export const SIZE = 1024;
const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
// Colour times brightness, as one opaque pixel.
const css = (c, k) => (255 << 24) | (min(255, c[2] * k) << 16) | (min(255, c[1] * k) << 8) | min(255, c[0] * k);

const BARK = rgb(0x5d4b3d), PALE = rgb(0x8d8478);
const SHII = [rgb(0x46633a), rgb(0x53733f), rgb(0x5f7f45), rgb(0x3c5834)], KONARA = [rgb(0x667b3d), rgb(0x788a43), rgb(0x57703a), rgb(0x8b9348)];
const SUGI = [rgb(0x456343), rgb(0x537145), rgb(0x64804a), rgb(0x34502f)], SUGI_TIP = [rgb(0x718a4c), rgb(0x7d8f50), rgb(0x86875a)];
const PINE = [rgb(0x46654a), rgb(0x54754e), rgb(0x638452), rgb(0x34503a)], PINE_TIP = [rgb(0x769654), rgb(0x86a25e), rgb(0x688a50)];
const PLATES = [rgb(0x8f7260), rgb(0x6d5548), rgb(0xa78570), rgb(0x584439)], STEM = [rgb(0x8a5c43), rgb(0x6d4634), rgb(0xa06e50), rgb(0x573a2c)];
const SCRUB = [rgb(0x456440), rgb(0x537349), rgb(0x638353), rgb(0x3a5638)], CITRUS = [rgb(0x3d6136), rgb(0x4b7140), rgb(0x5a8048)];
const MAPLE = [rgb(0xa8452a), rgb(0xbb5a30), rgb(0xc77638), rgb(0x8f3526)], GINKGO = [rgb(0xcfa63a), rgb(0xdcb84c), rgb(0xbd9434), rgb(0xa9a044)];
const CHERRY = [rgb(0x9a5a34), rgb(0xa87038), rgb(0x7f7038), rgb(0x8c4630)], BAMBOO = [rgb(0x6f8742), rgb(0x82984c), rgb(0x5c7539), rgb(0x94a65a)];
const GRASS = [rgb(0x68713a), rgb(0x7a7a42), rgb(0x59673a), rgb(0x8f8652)], FERN = [rgb(0x4d6c37), rgb(0x5d7d40), rgb(0x405d30)];

class Brush {
  // pixels: the whole sheet, bottom row first; x, y, w, h: this picture, y downwards.
  constructor(pixels, size, scale, [x, y, w, h], random) {
    Object.assign(this, { pixels, size, scale, x, y, w, h, random });
    this.x0 = Math.ceil(x * scale); this.x1 = Math.floor((x + w) * scale) - 1; this.y0 = Math.ceil(y * scale); this.y1 = Math.floor((y + h) * scale) - 1;
  }
  X(u) { return this.x + (u + 1) * 0.5 * this.w; } // -1..1 across
  Y(v) { return this.y + (1 - v) * this.h; }       // 0..1 up
  span(xa, xb, y, colour) {
    if (y < this.y0 || y > this.y1) return;
    const row = (this.size - 1 - y) * this.size;
    this.pixels.fill(colour, row + max(this.x0, xa), row + min(this.x1, xb) + 1);
  }
  // Leaves [x, y, brightness, angle, size]: small diamonds.
  leaves(list, colours, size, thin = 0.42) {
    const { pixels, random, scale, x0, x1, y0, y1 } = this, row = this.size;
    for (const [x, y, tone, a, s = 1] of list) {
      const l = size * s * scale, w = max(0.55, thin * l), c = cos(a), e = sin(a), ex = max(Math.abs(c) * l, Math.abs(e) * w), ey = max(Math.abs(e) * l, Math.abs(c) * w), px = x * scale - 0.5, py = y * scale - 0.5;
      const colour = css(colours[(random() * colours.length) | 0], 0.38 + 1.02 * max(0, min(1, tone))), cl = c / l, el = e / l, cw = c / w, ew = e / w;
      for (let j = max(y0, Math.ceil(py - ey)), je = min(y1, py + ey); j <= je; j++) {
        const dy = j - py, at = (row - 1 - j) * row;
        for (let i = max(x0, Math.ceil(px - ex)), ie = min(x1, px + ex); i <= ie; i++) { const dx = i - px; if (Math.abs(dx * cl + dy * el) + Math.abs(dy * cw - dx * ew) <= 1) pixels[at + i] = colour; }
      }
    }
  }
  blob(x, y, rx, ry, colour, rough = 0.12) {
    const { scale, random } = this, X = x * scale, Y = y * scale, R = rx * scale, Q = ry * scale;
    for (let j = Math.ceil(Y - Q); j <= Y + Q; j++) { const k = sqrt(max(0, 1 - ((j - Y) / Q) ** 2)) * R; this.span(Math.round(X - k * (1 + rough * (random() * 2 - 1))), Math.round(X + k * (1 + rough * (random() * 2 - 1))) - 1, j, colour); }
  }
  // A curve through pixel points, w0 to w1 wide.
  stroke(points, w0, w1, colour) {
    const { scale } = this, n = points.length - 1;
    for (let k = 0; k < n; k++) {
      const [ax, ay] = points[k], [bx, by] = points[k + 1], steps = Math.ceil(max(Math.abs(bx - ax), Math.abs(by - ay)) * scale) + 1, flat = Math.abs(bx - ax) > Math.abs(by - ay);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, half = max(0.5, (w0 + (w1 - w0) * ((k + t) / n)) * scale) / 2, x = (ax + (bx - ax) * t) * scale, y = (ay + (by - ay) * t) * scale;
        if (flat) for (let j = Math.round(y - half); j < y + half - 0.01; j++) this.span(x | 0, x | 0, j, colour);
        else this.span(Math.round(x - half), Math.max(Math.round(x - half), Math.round(x + half) - 1), y | 0, colour);
      }
    }
  }
  line(points, w0, w1, colour) { this.stroke(points.map(([u, v]) => [this.X(u), this.Y(v)]), w0, w1, colour); }
  // Filled outline of [u, v] corners.
  poly(points, colour) {
    const { scale } = this, p = points.map(([u, v]) => [this.X(u) * scale, this.Y(v) * scale]), lo = min(...p.map((q) => q[1])), hi = max(...p.map((q) => q[1]));
    for (let j = max(this.y0, Math.ceil(lo)); j <= min(this.y1, hi); j++) {
      const cuts = [];
      for (let i = 0; i < p.length; i++) { const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length]; if ((ay <= j) !== (by <= j)) cuts.push(ax + ((bx - ax) * (j - ay)) / (by - ay)); }
      cuts.sort((q, w) => q - w);
      for (let i = 0; i + 1 < cuts.length; i += 2) this.span(Math.round(cuts[i]), Math.round(cuts[i + 1]) - 1, j, colour);
    }
  }
  // Puffs [u, v, radius in heights, flatness], painted from the back to the front.
  crown(puffs, colours, { size = 4, dense = 1, dark = 0.34, spike = false } = {}) {
    const { random, h } = this, low = min(...puffs.map((p) => p[1] - p[2])), top = max(...puffs.map((p) => p[1] + p[2]));
    for (const [u, v, r, flat = 0.8] of puffs) {
      const x = this.X(u), y = this.Y(v), R = r * h, high = (v - low) / (top - low);
      this.blob(x, y, R * 0.9, R * 0.9 * flat, css(colours[0], dark * (0.8 + 0.5 * high)));
    }
    puffs.forEach(([u, v, r, flat = 0.8]) => {
      const x = this.X(u), y = this.Y(v), R = r * h, high = (v - low) / (top - low), n = Math.round((R * R * flat * 3.6 * dense) / (size * size)), list = [];
      this.blob(x, y + R * 0.12, R * 0.82, R * 0.82 * flat, css(colours[0], dark * (1 + 0.4 * high)));
      for (let i = 0; i < n; i++) {
        const a = random() * TAU, q = sqrt(random()) * 1.04, dx = cos(a) * q, dy = sin(a) * q, face = sqrt(max(0, 1 - q * q));
        const tone = 0.16 + 0.3 * high + 0.34 * (0.5 - 0.5 * dy) + 0.14 * face + (random() - 0.5) * 0.3;
        list.push([x + dx * R, y + dy * R * flat, tone, spike ? Math.atan2(dy - 0.7, dx) + (random() - 0.5) : random() * TAU, 0.7 + random() * 0.7]);
      }
      this.leaves(list, colours, size, spike ? 0.16 : 0.45);
    });
  }
  trunk(points, w, colour = BARK, bright = 0.8) {
    this.line(points, w, w * 0.45, css(colour, bright * 0.62));
    this.line(points.map(([u, v]) => [u + (w * 0.4) / this.w, v]), w * 0.45, w * 0.2, css(colour, bright * 1.05));
  }
}

const ring = (random, n, spread, v0, v1, r, flat) => {
  // Puffs filling an egg: the low ones reach wide.
  const list = [];
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, side = (i % 2 ? 1 : -1) * (0.25 + 0.75 * random()); list.push([side * spread * sqrt(max(0, 1 - Math.pow(t, 2.4))), v0 + (v1 - v0) * t, r * random.range(0.8, 1.15), flat]); }
  for (let i = 0; i < n * 0.6; i++) list.push([random.range(-0.5, 0.5) * spread, v0 + (v1 - v0) * random.range(0.1, 0.8), r * random.range(0.8, 1.1), flat]);
  return list;
};

function broad(b, r, colours, { n = 9, spread = 0.72, v0 = 0.36, v1 = 0.84, puff = 0.17, size = 3.6, flat = 0.84, trunk = 7 } = {}) {
  b.trunk([[0, -0.02], [r.range(-0.05, 0.05), 0.2], [0, 0.62]], trunk);
  for (let i = 0; i < 4; i++) { const e = i % 2 ? 1 : -1; b.trunk([[0, 0.16 + 0.06 * i], [e * spread * 0.4, v0 + 0.02 + 0.05 * i], [e * spread * 0.7, v0 + 0.12]], trunk * 0.45); }
  b.crown(ring(r, n, spread, v0, v1, puff, flat), colours, { size });
}
// A stem that winds, its bark in plates: dark cracks, lit flecks, redder and paler upwards.
function barkStem(b, r, points, w, colours, thin = 0.45) {
  b.line(points, w, w * thin, css(colours[3], 0.62));
  b.line(points.map(([u, v]) => [u + (w * 0.24) / b.w, v]), w * 0.62, w * thin * 0.6, css(colours[1], 0.95));
  const n = points.length - 1, list = [];
  for (let i = 0, m = w * 11; i < m; i++) {
    const t = r() * n, k = min(n - 1, t | 0), q = t - k, e = r.range(-0.44, 0.44), half = w * (1 + (thin - 1) * (t / n));
    list.push([b.X(points[k][0] + (points[k + 1][0] - points[k][0]) * q) + e * half, b.Y(points[k][1] + (points[k + 1][1] - points[k][1]) * q), 0.34 + 0.4 * e + 0.14 * (t / n) + r.range(-0.12, 0.2), 1.57 + r.range(-0.3, 0.3), r.range(0.6, 1.3)]);
  }
  b.leaves(list, colours, w * 0.3 + 0.6, 0.5);
}
// A slim stem hidden by heavy boughs that hang like shingles: each is dark where it goes
// under the one above and light at its tips. gaps: share of boughs that are missing.
function conifer(b, r, clear, full, { gaps = 0.1, round = 0.55, wild = 0.24, tiers = 13 } = {}) {
  barkStem(b, r, [[0, -0.02], [0.01, 0.35], [-0.01, 0.7], [0, 0.94]], 8.5, STEM, 0.3);
  const boughs = [], bulge = [r.range(0.7, 1.05), r.range(0.7, 1.05), r.range(0.8, 1.05), r.range(0.8, 1.05)];
  for (let k = 0; k < tiers; k++) for (const e of [-1, 1, 0]) {
    const t = (k + 0.4 + r.range(-0.3, 0.3)) / tiers, i = (e > 0 ? 1 : 0) + (t > 0.45 ? 2 : 0), wide = full * Math.pow(1 - max(0, t) * 0.97, round) * min(1, 0.7 + t * 2) * bulge[i] * r.range(1 - wild, 1.08);
    if (r.chance(gaps) && t < 0.8) continue;
    boughs.push([e * wide * 0.58, clear + (0.96 - clear) * t, (0.17 + 0.3 * wide) * b.w * 0.5, t, e]);
  }
  // From the top down, so that every bough covers the feet of the ones below... and the middle last.
  boughs.sort((p, q) => (Math.abs(p[4]) - Math.abs(q[4])) * -1 || p[1] - q[1]);
  for (const [u, v, R, t, e] of boughs) {
    const x = b.X(u), y = b.Y(v), long = R * r.range(1.05, 1.5), lean = e * 0.42, tone = r.range(-0.08, 0.12);
    b.blob(x, y, R * 0.9, long * 0.74, css(SUGI[3], 0.34 + 0.16 * t), 0.25);
    const body = [], tips = [];
    for (let i = 0, n = R * 7.5; i < n; i++) {
      const a = r() * TAU, q = sqrt(r()), dx = cos(a) * q, dy = sin(a) * q, low = 0.5 + 0.5 * dy;
      const row = [x + dx * R + e * low * R * 0.12, y + dy * long * 0.8, 0.02 + 0.4 * low * low + 0.12 * t + tone + r.range(-0.1, 0.1), 1.57 - lean - dx * 0.5 + r.range(-0.3, 0.3), r.range(0.8, 1.4)];
      (dy > 0.25 && r.chance(0.32) ? tips : body).push(row);
    }
    b.leaves(body, SUGI, 4.8, 0.24);
    b.leaves(tips.map((p) => [p[0], p[1], p[2] + 0.14, p[3], p[4] * 0.8]), SUGI_TIP, 4.4, 0.24);
  }
  const top = [];
  for (let i = 0; i < 40; i++) { const t = r(); top.push([b.X(r.range(-0.13, 0.13) * (1 - t)), b.Y(0.92 + 0.07 * t), 0.5 + r.range(-0.15, 0.15), 1.57 + r.range(-0.5, 0.5), 0.9]); }
  b.leaves(top, SUGI, 4.4, 0.3);
}
// Clouds of needles [u, v of the flat underside, half width], the hindmost first: lumps of
// brushes, light where they see the sky, dark and even below.
function clouds(b, r, pads, thick = 0.62, size = 5.4) {
  for (const [u, v, w, far = 0] of pads) {
    const x = b.X(u), y = b.Y(v), W = w * b.w * 0.5, T = W * thick, n = Math.max(3, Math.round(W / 7)), lumps = [];
    for (let i = 0; i < n; i++) { const e = n > 1 ? (i / (n - 1)) * 2 - 1 : 0, q = e * 0.8 + r.range(-0.1, 0.1); lumps.push([x + q * W, y - T * (0.32 + 0.42 * sqrt(max(0, 1 - q * q)) + r.range(-0.08, 0.08)), T * r.range(0.44, 0.6)]); }
    lumps.sort(() => r() - 0.5);
    const dim = 1 - 0.28 * far;
    for (const [px, py, R] of lumps) b.blob(px, py + R * 0.25, R * 1.2, R * 0.95, css(PINE[3], 0.5 * dim), 0.15);
    b.blob(x, y - T * 0.2, W * 0.86, T * 0.2, css(PINE[3], 0.42 * dim), 0.15);
    for (const [px, py, R] of lumps) {
      const body = [], tips = [];
      for (let i = 0, m = R * R * 1.15 + 14; i < m; i++) {
        // Needles stand off from the middle of the lump, upwards.
        const a = -Math.PI * r.range(-0.08, 1.08), q = sqrt(r()), dx = cos(a) * q * 1.3, dy = sin(a) * q, high = (y - (py + dy * R)) / (T * 1.35);
        const row = [px + dx * R, py + dy * R + R * 0.3, (0.12 + 0.55 * max(0, min(1, high)) + r.range(-0.12, 0.12)) * dim, Math.atan2(dy - 0.55, dx * 0.9) + r.range(-0.35, 0.35), r.range(0.7, 1.25)];
        (high > 0.5 && q > 0.45 && r.chance(0.55) ? tips : body).push(row);
      }
      b.leaves(body, PINE, size, 0.17);
      b.leaves(tips.map((p) => [p[0], p[1] - 1, p[2] + 0.02, p[3], p[4]]), PINE_TIP, size * 0.9, 0.17);
    }
  }
}
// limbs: [where on the stem, 0 to 1; bend; the pads at their ends]. A pad with a 1 behind it
// stands on the far side of the stem.
function pine(b, r, stem, pads, { w = 9, thick = 0.62, second } = {}) {
  const at = (list, v) => { for (let i = 1; i < list.length; i++) if (list[i][1] >= v) { const [a, c] = [list[i - 1], list[i]], q = (v - a[1]) / (c[1] - a[1]); return a[0] + (c[0] - a[0]) * q; } return list[list.length - 1][0]; };
  const limb = ([u, v, wide, , on = 0]) => {
    const path = on && second ? second : stem, foot = max(0.16, min(path[path.length - 1][1] - 0.04, v - 0.05 - 0.13 * Math.abs(u - at(path, v)))), x = at(path, foot);
    if (Math.abs(u - x) < 0.12) return;
    b.line([[x, foot], [x + (u - x) * 0.4, foot + (v - foot) * 0.15], [x + (u - x) * 0.72, foot + (v - foot) * 0.75], [u, v + 0.02]], 3.8, 1.6, css(PLATES[1], 0.72));
    b.line([[x, foot + 0.006], [x + (u - x) * 0.4, foot + (v - foot) * 0.15 + 0.008], [x + (u - x) * 0.72, foot + (v - foot) * 0.75 + 0.008]], 1.3, 0.8, css(PLATES[2], 0.95));
  };
  // All of it stays clear of the edges of the picture.
  pads = pads.map(([u, v, wide, ...rest]) => { const side = 0.97 - 1.22 * wide; return [max(-side, min(side, u)), min(v, 0.98 - (1.4 * thick * wide * b.w * 0.5) / b.h), wide, ...rest]; });
  const far = pads.filter((p) => p[3]), near = pads.filter((p) => !p[3]);
  far.forEach(limb);
  clouds(b, r, far, thick);
  if (second) barkStem(b, r, second, w * 0.72, PLATES, 0.4);
  barkStem(b, r, stem, w, PLATES, 0.36);
  near.forEach(limb);
  clouds(b, r, near, thick);
}
// Blades from the ground: count, height, lean outwards, width in pixels.
function blades(b, r, colours, n, high, lean, width, base = 0.62) {
  // The foot is round, so that a tuft on a slope does not stand on an edge.
  const base0 = [[-base * 0.6, 0], [-base, 0.12 * high]];
  for (let i = 1; i < 10; i++) base0.push([-base + (2 * base * i) / 10, high * r.range(0.25, 0.5) * (1 - 0.5 * Math.abs(i / 5 - 1))]);
  b.poly([...base0, [base, 0.12 * high], [base * 0.6, 0]], css(colours[2], 0.4));
  for (let i = 0; i < n; i++) {
    const u = r.range(-base, base), l = u * 0.4 + r.range(-lean, lean), t = i / n, h = high * r.range(0.6, 1) * (1 - 0.3 * Math.abs(u)), tip = max(-0.98, min(0.98, u + l)), points = [], foot = 0.13 * high * (u / base) ** 4;
    for (let k = 0; k <= 4; k++) { const q = k / 4; points.push([(1 - q) * (1 - q) * u + 2 * q * (1 - q) * (u + l * 0.2) + q * q * tip, foot + (h - foot) * (1.2 * q * (1 - q) + q * q)]); }
    b.line(points, width * 2 * r.range(0.7, 1.2), 0.4, css(r.pick(colours), 0.5 + 0.55 * t + r.range(-0.1, 0.1)));
  }
}

// name: [width, height in pixels, paint, base colour under the transparent parts]
const PICTURES = {
  cedar: [92, 260, (b, r) => conifer(b, r, 0.44, 0.94), SUGI[1]],
  cedarEdge: [100, 220, (b, r) => conifer(b, r, 0.13, 0.95, { tiers: 15, round: 0.75, wild: 0.3 }), SUGI[1]],
  cedarOld: [120, 236, (b, r) => conifer(b, r, 0.32, 0.92, { gaps: 0.3, round: 0.45, wild: 0.4, tiers: 11 }), SUGI[1]],
  shii: [192, 176, (b, r) => broad(b, r, SHII), SHII[0]],
  shiiTall: [168, 192, (b, r) => broad(b, r, SHII, { n: 11, spread: 0.68, puff: 0.16, v0: 0.34 }), SHII[0]],
  konara: [184, 176, (b, r) => broad(b, r, KONARA, { n: 10, puff: 0.16 }), KONARA[0]],
  konaraLow: [128, 128, (b, r) => broad(b, r, KONARA, { n: 7, v0: 0.24, puff: 0.2, trunk: 4 }), KONARA[0]],
  dome: [224, 136, (b, r) => broad(b, r, SHII, { n: 11, spread: 0.78, v0: 0.24, v1: 0.8, puff: 0.21, flat: 0.8, trunk: 5 }), SHII[0]],
  domeLow: [208, 112, (b, r) => broad(b, r, SCRUB, { n: 11, spread: 0.8, v0: 0.2, v1: 0.78, puff: 0.23, flat: 0.78, trunk: 4 }), SCRUB[0]],
  pine: [208, 160, (b, r) => pine(b, r, [[-0.3, -0.02], [-0.27, 0.14], [-0.08, 0.34], [0.08, 0.52], [0.13, 0.72], [0.26, 0.9]],
    [[-0.34, 0.6, 0.26, 1], [0.6, 0.62, 0.3, 1], [0.12, 0.7, 0.3, 1], [-0.62, 0.42, 0.33], [0.64, 0.44, 0.3], [-0.2, 0.5, 0.24], [0.36, 0.56, 0.3], [-0.3, 0.72, 0.32], [0.64, 0.74, 0.26], [0.02, 0.82, 0.28], [0.36, 0.86, 0.3]]), PINE[0]],
  pineTall: [176, 208, (b, r) => pine(b, r, [[-0.1, -0.02], [-0.1, 0.18], [-0.02, 0.4], [0.06, 0.6], [0.05, 0.78], [0.14, 0.92]],
    [[-0.3, 0.64, 0.34, 1], [0.5, 0.7, 0.3, 1], [-0.6, 0.55, 0.34], [0.6, 0.56, 0.36], [0.16, 0.62, 0.32], [-0.5, 0.74, 0.36], [0.62, 0.79, 0.28], [0.12, 0.79, 0.36], [-0.24, 0.88, 0.34], [0.32, 0.9, 0.34]], { w: 10 }), PINE[0]],
  pineLow: [208, 116, (b, r) => pine(b, r, [[-0.56, -0.02], [-0.5, 0.2], [-0.24, 0.42], [0.06, 0.58], [0.34, 0.74], [0.5, 0.88]],
    [[0.02, 0.72, 0.26, 1], [-0.5, 0.5, 0.26], [0.36, 0.5, 0.28], [-0.2, 0.62, 0.28], [0.74, 0.62, 0.24], [0.2, 0.78, 0.3], [0.7, 0.82, 0.26], [0.46, 0.86, 0.32]], { w: 8, thick: 0.5 }), PINE[0]],
  pineTwin: [184, 160, (b, r) => pine(b, r, [[-0.14, -0.02], [-0.08, 0.2], [0.1, 0.42], [0.2, 0.66], [0.3, 0.9]],
    [[-0.1, 0.62, 0.3, 1], [0.24, 0.64, 0.26, 1], [-0.68, 0.4, 0.28, 0, 1], [0.66, 0.46, 0.32], [-0.36, 0.55, 0.34, 0, 1], [0.3, 0.56, 0.28], [-0.52, 0.7, 0.3, 0, 1], [0.7, 0.7, 0.28], [0.06, 0.78, 0.32], [0.4, 0.86, 0.34]], { second: [[-0.16, -0.02], [-0.22, 0.2], [-0.36, 0.45], [-0.42, 0.72]] }), PINE[0]],
  pineYoung: [104, 176, (b, r) => pine(b, r, [[-0.04, -0.02], [0.02, 0.3], [-0.02, 0.6], [0.04, 0.92]],
    [[0.2, 0.3, 0.4, 1], [-0.3, 0.42, 0.4, 1], [-0.46, 0.18, 0.46], [0.5, 0.24, 0.44], [0.0, 0.3, 0.42], [-0.44, 0.42, 0.4], [0.44, 0.48, 0.42], [-0.04, 0.55, 0.4], [-0.32, 0.65, 0.36], [0.34, 0.7, 0.34], [0, 0.78, 0.34], [0.04, 0.9, 0.22]], { w: 6, thick: 1 }), PINE[0]],
  pineOld: [216, 152, (b, r) => pine(b, r, [[-0.1, -0.02], [-0.02, 0.14], [-0.1, 0.3], [0.04, 0.5], [0.02, 0.68], [0.16, 0.9]],
    [[-0.44, 0.52, 0.28, 1], [0.44, 0.58, 0.28, 1], [0, 0.66, 0.3, 1], [-0.72, 0.3, 0.26], [0.7, 0.32, 0.28], [-0.36, 0.4, 0.26], [0.3, 0.44, 0.28], [-0.62, 0.6, 0.3], [0.68, 0.62, 0.28], [-0.2, 0.7, 0.32], [0.38, 0.76, 0.32], [0.08, 0.86, 0.34]], { w: 13, thick: 0.56 }), PINE[0]],
  bamboo: [136, 192, (b, r) => {
    for (let i = 0; i < 9; i++) { const u = r.range(-0.3, 0.3), t = u * 2 + r.range(-0.2, 0.2); b.trunk([[u, -0.02], [u + (t - u) * 0.3, 0.5], [t, 0.85]], 3, rgb(0x8a9a55), 0.95); }
    b.crown(ring(r, 9, 0.62, 0.46, 0.88, 0.13, 0.95), BAMBOO, { size: 5, dense: 1.2, dark: 0.4 });
  }, BAMBOO[0]],
  citrus: [112, 104, (b, r) => { broad(b, r, CITRUS, { n: 6, spread: 0.6, v0: 0.32, v1: 0.72, puff: 0.24, trunk: 4 }); for (let i = 0; i < 44; i++) { const a = r() * TAU, q = sqrt(r()) * 0.75; b.blob(b.X(cos(a) * q), b.Y(0.54 + sin(a) * q * 0.4), 2.5, 2.5, css(rgb(0xe08a22), r.range(0.75, 1.1)), 0); } }, CITRUS[0]],
  camphor: [232, 208, (b, r) => broad(b, r, SHII, { n: 17, spread: 0.8, v0: 0.32, v1: 0.88, puff: 0.125, size: 3.2, trunk: 17 }), SHII[0]],
  persimmon: [120, 112, (b, r) => { broad(b, r, CHERRY, { n: 7, spread: 0.68, v0: 0.42, v1: 0.8, puff: 0.15, size: 3.4, trunk: 5 }); for (let i = 0; i < 40; i++) { const a = r() * TAU, q = sqrt(r()) * 0.8; b.blob(b.X(cos(a) * q), b.Y(0.62 + sin(a) * q * 0.32), 2.7, 2.6, css(rgb(0xe37a1e), r.range(0.85, 1.1)), 0); } }, CHERRY[0]],
  cherry: [144, 128, (b, r) => broad(b, r, CHERRY, { n: 9, spread: 0.72, v0: 0.4, v1: 0.82, puff: 0.16, size: 3.2, trunk: 5 }), CHERRY[0]],
  maple: [144, 136, (b, r) => broad(b, r, MAPLE, { n: 9, spread: 0.72, v0: 0.34, v1: 0.82, puff: 0.18, size: 3.4, trunk: 5 }), MAPLE[0]],
  ginkgo: [112, 192, (b, r) => broad(b, r, GINKGO, { n: 13, spread: 0.62, v0: 0.24, v1: 0.9, puff: 0.12, size: 3.2, trunk: 6 }), GINKGO[0]],
  shrub: [168, 132, (b, r) => b.crown(ring(r, 7, 0.62, 0.24, 0.66, 0.3, 0.9), SHII, { size: 4 }), SHII[0]],
  scrub: [192, 88, (b, r) => b.crown(ring(r, 9, 0.72, 0.26, 0.5, 0.4, 0.9), SCRUB, { size: 3.4 }), SCRUB[0]],
  turf: [144, 60, (b, r) => blades(b, r, GRASS, 150, 0.98, 0.25, 1.7, 0.86), GRASS[0]],
  grass: [160, 108, (b, r) => blades(b, r, GRASS, 170, 0.99, 0.32, 1.9, 0.74), GRASS[0]],
  tall: [152, 150, (b, r) => blades(b, r, GRASS, 150, 0.99, 0.3, 2, 0.62), GRASS[0]],
  weed: [124, 98, (b, r) => b.crown(ring(r, 6, 0.5, 0.2, 0.6, 0.27, 0.9), FERN, { size: 4.4 }), FERN[0]],
  fern: [160, 92, (b, r) => {
    for (let k = 0; k < 11; k++) { const e = ((k + 0.5) / 11 - 0.5) * 2, list = [], tip = [e * 0.96, 0.95 - 0.75 * e * e]; for (let i = 0; i < 46; i++) { const t = (i + 1) / 46, u = tip[0] * t, v = tip[1] * t * (1.5 - 0.5 * t); list.push([b.X(u), b.Y(v), 0.2 + 0.55 * t + r.range(-0.12, 0.12), Math.atan2(-tip[1], tip[0] + 0.01) + (i % 2 ? 1.1 : -1.1), 1.3 * (1.1 - t)]); } b.leaves(list, FERN, 6, 0.3); }
  }, FERN[0]],
  pampas: [144, 208, (b, r) => {
    blades(b, r, GRASS, 90, 0.6, 0.34, 1.6, 0.5);
    for (let i = 0; i < 9; i++) { const u = ((i + 0.5) / 9 - 0.5) * 0.7, t = u * 1.9 + r.range(-0.06, 0.06), v = r.range(0.7, 0.86), list = []; b.line([[u * 0.4, 0.1], [t * 0.8, v * 0.7], [t, v]], 1.5, 1, css(rgb(0xa79d68), 0.9)); for (let k = 0; k < 40; k++) { const q = r(), s = r.range(-1, 1); list.push([b.X(t + 0.12 * q + s * 0.07 * (0.3 + q * (1 - q) * 3)), b.Y(v + 0.13 * q - 0.05 * q * Math.abs(s)), 0.75 + 0.2 * q + r.range(-0.15, 0.1), -1.1 + s * 0.8, 1]); } b.leaves(list, [rgb(0xd8d0bd), rgb(0xe2dccb), rgb(0xc9bfa8)], 4.5, 0.2); }
  }, rgb(0xa79d80)],
  goldenrod: [72, 104, (b, r) => { blades(b, r, FERN, 40, 0.75, 0.2, 1.4, 0.5); for (let i = 0; i < 6; i++) { const u = ((i + 0.5) / 6 - 0.5) * 1.3, v = r.range(0.68, 0.84); b.line([[u * 0.6, 0.1], [u, v]], 1.6, 1.2, css(FERN[1], 0.9)); b.crown([[u, v, 0.07, 1.1], [u * 1.08, v + 0.07, 0.05, 1.1]], [rgb(0xcfa52e), rgb(0xdcb840)], { size: 2.6, dark: 0.6 }); } }, rgb(0x9a8d38)],
  reed: [112, 160, (b, r) => { blades(b, r, GRASS, 90, 0.95, 0.18, 1.6, 0.72); for (let i = 0; i < 8; i++) b.blob(b.X(r.range(-0.8, 0.8)), b.Y(r.range(0.82, 0.96)), 2.4, 7, css(rgb(0x8d7658), 1), 0.2); }, GRASS[0]],
  ivy: [224, 144, (b, r) => {
    const list = [];
    for (let k = 0; k < 26; k++) { const u = ((k + 0.5) / 26 - 0.5) * 1.92, l = r.range(0.35, 0.95) * (1 - 0.86 * u * u); for (let i = 0; i < l * 38; i++) { const t = r() * l; list.push([b.X(u + r.range(-0.05, 0.05)), b.Y(0.97 - t), 0.25 + 0.3 * r() + 0.25 * t, r() * TAU, 1.1 - 0.4 * t]); } }
    const edge = []; for (let i = 0; i <= 16; i++) { const u = i / 8 - 1; edge.push([0.93 * u, 0.98 - r.range(0.22, 0.52) * (1 - 0.8 * u * u)]); }
    b.poly([[-0.93, 0.98], ...edge, [0.93, 0.98]], css(SHII[3], 0.4));
    b.leaves(list, SHII, 4.4, 0.7);
  }, SHII[0]],
  // Boughs, for trees close by that are more than one picture.
  boughRound: [128, 120, (b, r) => b.crown(ring(r, 8, 0.58, 0.28, 0.74, 0.25, 0.95), SHII, { size: 4.6 }), SHII[0]],
  boughGold: [128, 120, (b, r) => b.crown(ring(r, 8, 0.58, 0.28, 0.74, 0.25, 0.95), KONARA, { size: 4.6 }), KONARA[0]],
  boughCedar: [120, 128, (b, r) => {
    // One heavy bough: tassels lying over each other, their ends hanging free.
    const list = [], tips = [];
    b.blob(b.X(0), b.Y(0.56), b.w * 0.3, b.h * 0.3, css(SUGI[3], 0.4), 0.1);
    for (let k = 0; k < 26; k++) {
      const q = 1 - k / 26, u = (((k * 0.618 + 0.3) % 1) * 2 - 1) * 0.72 * sqrt(max(0.15, 1 - (q * 2 - 1) ** 2)), v = 0.92 - 0.62 * q;
      for (let i = 0; i < 38; i++) { const t = r(), s = r.range(-1, 1); (t > 0.55 && r.chance(0.5) ? tips : list).push([b.X(u + s * 0.17 * (1 - 0.4 * t) + u * 0.18 * t), b.Y(v - 0.26 * t), 0.02 + 0.5 * t + r.range(-0.12, 0.12), 1.57 - u * 0.5 - s * 0.3, r.range(0.8, 1.2)]); }
    }
    b.leaves(list, SUGI, 5, 0.2); b.leaves(tips, SUGI_TIP, 4.6, 0.2);
  }, SUGI[1]],
  boughPine: [136, 88, (b, r) => clouds(b, r, [[-0.36, 0.16, 0.36], [0.4, 0.2, 0.36], [0.03, 0.24, 0.6]], 0.86, 5.4), PINE[0]],
  bark: [48, 128, (b, r) => { b.poly([[-1, -0.1], [-1, 1.1], [1, 1.1], [1, -0.1]], css(BARK, 1.05)); for (let i = 0; i < 90; i++) { const u = r.range(-1, 1), v = r(); b.line([[u, v], [u, v - r.range(0.06, 0.24)]], 1.5, 1.5, css(r.chance(0.5) ? PALE : BARK, r.range(0.55, 1))); } }, BARK],
};
export const NAMES = Object.keys(PICTURES);

// Six corners round what was painted, 0 to 1 in both directions: bottom, belt and top.
function outline({ pixels, size, x0, x1, y0, y1 }) {
  const BANDS = 16, left = new Array(BANDS).fill(1), right = new Array(BANDS).fill(0), wide = x1 - x0 + 1, tall = y1 - y0 + 1;
  let high = 0;
  for (let j = y0; j <= y1; j++) {
    const v = 1 - (j + 0.5 - y0) / tall, band = min(BANDS - 1, (v * BANDS) | 0), row = (size - 1 - j) * size;
    let a = x0, b = x1;
    while (a <= x1 && pixels[row + a] >>> 24 === 0) a++;
    if (a > x1) continue;
    while (pixels[row + b] >>> 24 === 0) b--;
    left[band] = min(left[band], (a - x0) / wide); right[band] = max(right[band], (b - x0 + 1) / wide); high = max(high, v);
  }
  const top = min(1, high + 0.02);
  // Of a few heights for the belt, the one that leaves the least empty area. Each side is
  // the tightest pair of straight lines through a point on the belt.
  let best = null, least = Infinity;
  for (const belt of [0.12, 0.25, 0.4, 0.6]) {
    const side = (edge, sign) => {
      let reach = -9;
      const out = edge.map((e, i) => (left[i] > right[i] ? -9 : sign * e));
      let ends = null, area = Infinity;
      for (const e of out) reach = max(reach, e);
      for (let step = 0; step < 8; step++) {
        const m = reach + 0.012 - step * 0.05;
        let bottom = -0.2 + (sign < 0 ? -1 : 0), up = bottom, fits = true;
        out.forEach((e, i) => {
          if (e < -8) return;
          for (const v of [i / BANDS, (i + 1) / BANDS]) {
            if (v < belt - 0.001) bottom = max(bottom, m + (e + 0.01 - m) / (1 - v / belt)); else if (v > belt + 0.001) up = max(up, m + (e + 0.01 - m) / ((v - belt) / (top - belt))); else if (e > m) fits = false;
          }
        });
        bottom = min(bottom, sign < 0 ? 0 : 1); up = min(up, sign < 0 ? 0 : 1);
        // Does it really cover everything after the ends were kept inside the picture?
        for (let i = 0; i < BANDS && fits; i++) if (out[i] > -8) for (const v of [i / BANDS, (i + 1) / BANDS]) { const line = v < belt ? bottom + (m - bottom) * (v / belt) : m + (up - m) * min(1, (v - belt) / (top - belt)); if (line < out[i] - 0.004 && v < top) fits = false; }
        const cost = (bottom + m) * belt + (m + up) * (top - belt);
        if (fits && cost < area) { area = cost; ends = [bottom, m, up]; }
      }
      return ends && [ends.map((v) => max(0, min(1, v * sign))), area];
    };
    const L = side(left, -1), R = side(right, 1);
    if (L && R && L[1] + R[1] < least) { least = L[1] + R[1]; best = [L[0][0], 0, R[0][0], 0, R[0][1], belt, R[0][2], top, L[0][2], top, L[0][1], belt]; }
  }
  return best ?? [0, 0, 1, 0, 1, 0.5, 1, top, 0, top, 0, 0.5];
}

// Paints what is asked for. Returns the texture, each picture's place in it, and an
// outline of six corners round each, so that little empty area is drawn.
export function paintPlants(names, { scale = 1 } = {}) {
  const size = Math.round(SIZE * scale), PAD = 3, pixels = new Uint32Array(size * size);
  const place = {}, shelves = [];
  let top = 0;
  for (const name of [...names].sort((a, b) => PICTURES[b][1] - PICTURES[a][1])) {
    const [w, h] = PICTURES[name];
    let shelf = shelves.find((s) => s.height >= h && s.x + w + PAD <= SIZE);
    if (!shelf) { shelf = { x: PAD, y: top + PAD, height: h }; top += h + PAD * 2; shelves.push(shelf); }
    place[name] = [shelf.x, shelf.y, w, h];
    shelf.x += w + PAD * 2;
  }
  if (top > SIZE) throw new Error(`plant pictures need ${top} of ${SIZE} texels`);
  const pictures = {};
  for (const name of names) {
    const [x, y, w, h] = place[name], [, , paint, colour] = PICTURES[name], random = rng(700 + NAMES.indexOf(name) * 31);
    // Under the transparent texels lies the plant's own colour, so no dark rim appears
    // when the texture is read smaller.
    const under = css(colour, 0.8) & 0xffffff, x0 = Math.floor((x - PAD) * scale), x1 = Math.ceil((x + w + PAD) * scale), y0 = Math.floor((y - PAD) * scale), y1 = Math.ceil((y + h + PAD) * scale);
    for (let j = max(0, y0); j < min(size, y1); j++) pixels.fill(under, (size - 1 - j) * size + max(0, x0), (size - 1 - j) * size + min(size, x1));
    const brush = new Brush(pixels, size, scale, place[name], random);
    paint(brush, random);
    pictures[name] = { rect: [x / SIZE, 1 - (y + h) / SIZE, w / SIZE, h / SIZE], hull: outline(brush) };
  }
  const map = new THREE.DataTexture(new Uint8Array(pixels.buffer), size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return { map, pictures, bytes: (size * size * 16) / 3 };
}
