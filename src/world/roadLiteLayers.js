// The pixels of the one array texture that the cheap tiers use on and beside the road. Relief
// is painted in, because there are no normal maps there: light from above, joints dark.
import { HARD, HARD_LAYERS } from './roadLayers.js';
import { cellField, fbmField, hex, mix3 } from './roadPixels.js';

// Layers after those of the hard surfaces, and how many metres one repeat covers.
export const LITE = {
  dashed: HARD_LAYERS, plain: HARD_LAYERS + 1, yellow: HARD_LAYERS + 2,
  ground: HARD_LAYERS + 3, canopy: HARD_LAYERS + 4, frame: HARD_LAYERS + 5, rock: HARD.rock,
  grain: HARD_LAYERS + 6, // the stones in the asphalt, 1.9 m across, laid over the road near the car
  words: HARD_LAYERS + 7, // from here on: lettering, each word with 256 pixels to itself
};
export const WORDS = ['start', 'stop', 'slow', 'curve', 'forty', 'fifty', 'diamond', 'chequer', 'white', 'joint'];
const WORD = 256;
export const cellsIn = (n) => (n / WORD) ** 2;
export const layersFor = (n) => LITE.words + Math.ceil(WORDS.length / cellsIn(n));
export const ROAD_REPEAT = 10; // one dash and one gap

// Across the road the texture is stretched between these places, so that the painted
// lines stay where they belong however wide the road is: edge, line, middle, line, edge.
export const ROAD_U = [0, 0.1, 0.5, 0.9, 1];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
// Share of a texel at x (width f) that a stripe covers.
const covered = (x, centre, half, f) => clamp01((Math.min(x + f, centre + half) - Math.max(x - f, centre - half)) / (2 * f));

// Colours used below, unpacked once.
const C_9e9b92 = hex(0x9e9b92), C_aeaba1 = hex(0xaeaba1), C_6f6d64 = hex(0x6f6d64), C_84827a = hex(0x84827a),
  C_a09d94 = hex(0xa09d94), C_7f796e = hex(0x7f796e), C_9a9386 = hex(0x9a9386), C_9a6e58 = hex(0x9a6e58),
  C_8b887f = hex(0x8b887f), C_a29e94 = hex(0xa29e94), C_5f5c55 = hex(0x5f5c55), C_8f8a7f = hex(0x8f8a7f),
  C_666a4c = hex(0x666a4c), C_716e67 = hex(0x716e67), C_918c82 = hex(0x918c82), C_d2d1cb = hex(0xd2d1cb),
  C_bdbbb3 = hex(0xbdbbb3), C_dcdbd5 = hex(0xdcdbd5), C_a9a89f = hex(0xa9a89f), C_8a5a3a = hex(0x8a5a3a),
  C_b4b1a5 = hex(0xb4b1a5), C_a09c90 = hex(0xa09c90), C_77736a = hex(0x77736a), C_5f5d5b = hex(0x5f5d5b),
  C_6a6762 = hex(0x6a6762), C_78705f = hex(0x78705f), C_71685b = hex(0x71685b), C_a1957f = hex(0xa1957f),
  C_a0835f = hex(0xa0835f), C_35332f = hex(0x35332f), C_38472f = hex(0x38472f), C_55633d = hex(0x55633d),
  C_a3a097 = hex(0xa3a097), C_b5b2a8 = hex(0xb5b2a8), C_5a5a37 = hex(0x5a5a37), C_6a5d49 = hex(0x6a5d49);

// Fills one layer with colour `c` times what `shade` returns.
const into = (n, data, c) => (index, shade) => {
  const base = index * n * n * 4;
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const v = shade((x + 0.5) / n, (y + 0.5) / n, i, c), o = base + i * 4;
    data[o] = clamp01((c[0] * v) / 255) * 255; data[o + 1] = clamp01((c[1] * v) / 255) * 255; data[o + 2] = clamp01((c[2] * v) / 255) * 255; data[o + 3] = 255;
  }
};

// Layers that share no pattern with the others: a second worker paints them meanwhile.
const LOOSE = [LITE.grain, LITE.ground, LITE.canopy];
function paintLoose(n) {
  const data = new Uint8Array(n * n * 4 * LOOSE.length), c = [0, 0, 0], put = into(n, data, c), layer = (index, shade) => put(LOOSE.indexOf(index), shade);
  { // Stones of one to two centimetres in dark binder, some of them pale. Middle grey on average.
    const stone = cellField(n, Math.round(n / 5.3), 31, 1, true), rough = fbmField(n, n / 2, 1, 32, 1), wear = fbmField(n, 7, 3, 33, 0.6), value = new Float32Array(n * n);
    let sum = 0;
    for (let i = 0; i < n * n; i++) { const t = stone.tilt[i]; sum += value[i] = 0.42 + 0.3 * t + (t > 0.55 ? 0.35 * (t - 0.55) : 0) + 0.26 * rough[i] + 0.16 * wear[i]; }
    const mean = sum / (n * n);
    layer(LITE.grain, (u, v, i) => { c[0] = c[1] = c[2] = 128; return 1 + 0.95 * (value[i] / mean - 1); });
  }

  { // Open ground: short blades and crumbs, almost grey. The colour is in the vertices.
    const blade = fbmField(n, 64, 2, 21, 0.7), tuft = fbmField(n, 14, 4, 22, 0.65);
    layer(LITE.ground, (u, v, i) => { c[0] = 118; c[1] = 118; c[2] = 114; return 0.58 + 0.5 * blade[i] * (0.6 + 0.7 * tuft[i]) + 0.32 * tuft[i]; });
  }
  { // A wood from outside or above: crowns lit on top, 24 m per repeat.
    const crown = cellField(n, 9, 101, 1), tuft = cellField(n, 30, 102, 1);
    layer(LITE.canopy, (u, v, i) => {
      const big = clamp01(1 - crown.near[i] * 1.2), small = clamp01(1 - tuft.near[i] * 1.3), h = 0.6 * Math.sqrt(big) + 0.4 * small;
      mix3(C_38472f, C_55633d, crown.id[i], c);
      return 0.42 + 0.85 * h;
    });
  }
  return data;
}

function paint(n) {
  const layers = layersFor(n), data = new Uint8Array(n * n * 4 * layers), c = [0, 0, 0];
  const grain = fbmField(n, 40, 3, 11, 0.8), cloud = fbmField(n, 4, 5, 12, 0.58), crumb = fbmField(n, n / 2, 1, 15, 1), streak = fbmField(n, 16, 3, 13, 0.6, 0.12), lump = fbmField(n, 9, 4, 14, 0.6);
  const layer = into(n, data, c);
  const texel = 1 / n;
  // Joint every `period` of the repeat, never thinner than it can be drawn.
  const joint = (x, period, half) => { const q = x % period, d = Math.min(q, period - q); return clamp01((half + texel - d) / texel) * Math.min(1, (2 * half) / texel); };

  layer(HARD.concrete, (u, v, i) => {
    mix3(C_9e9b92, C_aeaba1, cloud[i], c);
    mix3(c, C_6f6d64, clamp01((streak[i] - 0.48) * 1.7) * 0.6, c);
    return (0.92 + 0.16 * grain[i]) * (1 - 0.3 * Math.max(joint(u, 0.5, 0.003), joint(v, 0.25, 0.003)));
  });
  layer(HARD.slab, (u, v, i) => {
    mix3(C_84827a, C_a09d94, cloud[i], c);
    return (0.92 + 0.14 * grain[i]) * (1 - 0.5 * Math.max(joint(u, 1, 0.004), joint(v, 1, 0.004)));
  });
  layer(HARD.paving, (u, v, i) => {
    const r = Math.floor(v * 12), q = u * 6 + (r & 1) * 0.5, f = q % 1, e = v * 12 - r, t = Math.abs(Math.sin((Math.floor(q) % 6) * 12.9 + r * 78.2) * 43758.5) % 1;
    mix3(C_7f796e, C_9a9386, t, c);
    if (t > 0.82) mix3(c, C_9a6e58, 0.5, c);
    return (0.92 + 0.14 * grain[i]) * (1 - 0.4 * Math.max(clamp01(1 - Math.min(f, 1 - f) * 12), clamp01(1 - Math.min(e, 1 - e) * 7)));
  });
  layer(HARD.lid, (u, v, i) => {
    mix3(C_8b887f, C_a29e94, cloud[i], c);
    return (0.9 + 0.18 * grain[i]) * (1 - 0.7 * joint(v, 0.25, 0.005)) * (1 - 0.4 * joint(u, 0.1875, 0.004));
  });
  { // Rough coursed stone: rows of uneven height, blocks of uneven length.
    const cells = cellField(n, 9, 411, 0.8);
    layer(HARD.stone, (u, v, i) => {
      const e = clamp01(cells.gap[i] * 7), t = cells.id[i];
      mix3(C_5f5c55, C_8f8a7f, t * 0.7 + 0.5 * (lump[i] - 0.2), c);
      mix3(c, C_666a4c, clamp01((cloud[i] - 0.5) * 2) * 0.35, c);
      return (0.55 + 0.5 * e) * (0.88 + 0.2 * grain[i]);
    });
  }
  // Blocks laid on their corners.
  layer(HARD.diamond, (u, v, i) => {
    const a = (u + v) * 5, b = (u - v + 1) * 5, fa = a % 1, fb = b % 1, e = Math.min(fa, 1 - fa, fb, 1 - fb), t = Math.abs(Math.sin(Math.floor(a) * 12.9 + Math.floor(b) * 78.2) * 43758.5) % 1;
    mix3(C_716e67, C_918c82, t * 0.8 + 0.3 * (lump[i] - 0.3), c);
    mix3(c, C_666a4c, clamp01((cloud[i] - 0.55) * 2) * 0.4, c);
    return (0.62 + 0.42 * clamp01(e * 9)) * (0.9 + 0.2 * grain[i]);
  });
  layer(HARD.steel, (u, v, i) => { mix3(C_d2d1cb, C_bdbbb3, cloud[i], c); return 0.96 + 0.06 * grain[i]; });
  // Four guardrail strips above one another, each with its two ribs shaded in.
  layer(HARD.rail, (u, v, i) => {
    const kind = Math.floor(v * 4), h = (v * 4) % 1, rib = 0.72 + 0.34 * Math.abs(Math.sin(h * Math.PI * 2)) * (h > 0.5 ? 1 : 0.86) + 0.12 * h;
    mix3(C_dcdbd5, C_a9a89f, kind === 1 ? 0.55 + 0.3 * cloud[i] : 0.2 * cloud[i], c);
    const splice = Math.abs(u - 0.5) * 4;
    if (kind > 1) mix3(c, C_8a5a3a, clamp01(1.2 - splice * (kind === 3 ? 1.6 : 5)) * clamp01((streak[i] - 0.3) * 2) * 0.8, c);
    return rib * (0.96 + 0.06 * grain[i]) * (1 - 0.35 * clamp01(1 - (splice - 0.02) * 40) - 0.45 * clamp01(1 - Math.abs(h - 0.5) * 16));
  });
  layer(HARD.lining, (u, v, i) => {
    mix3(C_b4b1a5, C_a09c90, cloud[i], c);
    mix3(c, C_77736a, clamp01((streak[i] - 0.48) * 1.7) * 0.6, c);
    return (0.95 + 0.08 * grain[i]) * (1 - 0.4 * Math.max(joint(u, 0.5, 0.003), joint(v, 0.25, 0.003)));
  });

  // Asphalt: worn wheel paths, a drip line between them, a seam in the middle, no paint.
  const asphalt = (u, v, i) => {
    const a = Math.min(u, 1 - u), q = a - 0.3, wheel = Math.exp(-(((Math.abs(q) - 0.107) / 0.04) ** 2)), drip = Math.exp(-((q / 0.045) ** 2));
    mix3(C_5f5d5b, C_6a6762, crumb[i], c);
    if (a < 0.1) mix3(c, C_78705f, clamp01(1 - a / 0.075) * (0.25 + 0.6 * cloud[i]), c);
    return (0.75 + 0.24 * crumb[i] + 0.14 * cloud[i]) * (1 - 0.1 * wheel - 0.07 * drip) * (1 - 0.28 * covered(u, 0.516, 0.0016, texel / 2));
  };
  layer(LITE.dashed, asphalt); // the same surface three times: the lines come later
  for (const index of [LITE.plain, LITE.yellow]) data.copyWithin(index * n * n * 4, LITE.dashed * n * n * 4, (LITE.dashed + 1) * n * n * 4);
  layer(LITE.words, (u, v, i) => { mix3(C_5f5d5b, C_6a6762, crumb[i], c); return 0.77 + 0.24 * crumb[i] + 0.12 * cloud[i]; });
  for (let index = LITE.words + 1; index < layers; index++) data.copyWithin(index * n * n * 4, LITE.words * n * n * 4, (LITE.words + 1) * n * n * 4);
  { // Inclined beds with upright joints between them; 8 m along by 8 m up.
    const beds = [], rows = 11;
    let top = 0;
    for (let k = 0; k < rows; k++) { const h = 0.5 + 1.1 * (Math.abs(Math.sin(k * 91.7) * 437.5) % 1); beds.push([top, top + h, Math.abs(Math.sin(k * 37.1) * 953.7) % 1, Math.abs(Math.sin(k * 11.3) * 631.1) % 1]); top += h; }
    const facet = cellField(n, 7, 103, 1, true);
    layer(LITE.rock, (u, v, i) => {
      const y = ((v + 0.035 * Math.sin(u * 6.2832) + 0.03 * (lump[i] - 0.5) + 1) % 1) * top;
      const [a, b, tone, luck] = beds.find((q) => y < q[1]) ?? beds[0], f = (y - a) / (b - a);
      const count = 2 + Math.floor(luck * 3), along = u * count + luck * 7 + 0.3 * (lump[i] - 0.5) + 0.22 * (f - 0.5) * (luck - 0.5), across = along - Math.floor(along);
      const block = Math.abs(Math.sin((Math.floor(along) % count) * 17.3 + luck * 91) * 517.3) % 1, crack = clamp01(1 - Math.min(across, 1 - across) * 30) * clamp01((streak[i] - 0.4) * 5);
      mix3(C_71685b, C_a1957f, clamp01(tone * 0.6 + 0.3 * block + 0.5 * (cloud[i] - 0.4)), c);
      if (luck > 0.7) mix3(c, C_a0835f, 0.4, c);
      mix3(c, C_35332f, clamp01((streak[i] - 0.55) * 4) * 0.5, c);
      return (0.84 + 0.2 * f) * (0.84 + 0.26 * grain[i] + 0.16 * facet.tilt[i]) * (1 - 0.3 * clamp01(1 - f * 6) * (0.3 + luck)) * (1 - 0.32 * crack);
    });
  }
  // Slope held by a concrete lattice, one field per repeat, planted between the beams.
  layer(LITE.frame, (u, v, i) => {
    const x = Math.abs(u - 0.5), y = Math.abs(v - 0.5), beam = Math.max(x, y) > 0.43;
    if (beam) { mix3(C_a3a097, C_b5b2a8, cloud[i], c); return (0.94 + 0.1 * grain[i]) * (v < 0.07 && x < 0.43 ? 0.8 : 1); }
    mix3(C_5a5a37, C_6a5d49, clamp01(lump[i] * 1.6 - 0.3), c);
    return (0.62 + 0.6 * grain[i]) * (v > 0.86 ? 0.65 : 1);
  });

  return data;
}

// Lines are painted into every level of detail by themselves, never thinner than a
// texel: averaged from the level above they would be gone thirty metres ahead.
function lineLevels(n, data) {
  const levels = [], white = [214, 214, 206], yellow = [222, 152, 40];
  for (const [index, middle] of [[LITE.dashed, 'dash'], [LITE.plain, null], [LITE.yellow, 'solid']]) {
    let above = Float32Array.from(data.subarray(index * n * n * 4, (index + 1) * n * n * 4)), size = n;
    for (let level = 0; size >= 1; level++) {
      const out = new Uint8Array(size * size * 4), texel = 1 / size, metre = 1 / 7; // about the width of the road
      const wide = (w) => Math.max(w * metre, texel * 0.9) / 2, faint = (w) => 0.62 + 0.38 * Math.min(1, (w * metre) / texel);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const o = (y * size + x) * 4, u = (x + 0.5) * texel, v = (y + 0.5) * texel, worn = 0.9;
        // Beyond the width of the road the side lines would swallow it.
        const edge = level > 5 ? 0 : Math.max(covered(u, ROAD_U[1], wide(0.16), texel / 2), covered(u, ROAD_U[3], wide(0.16), texel / 2)) * faint(0.16) * worn;
        let mid = middle && level <= 5 ? covered(u, 0.5, wide(0.16), texel / 2) * faint(0.16) * worn : 0;
        if (middle === 'dash') mid *= covered(v, 0.25, 0.25, texel / 2);
        for (let k = 0; k < 3; k++) {
          let q = above[o + k];
          if (level <= 5) { q += (white[k] - q) * edge; q += ((middle === 'solid' ? yellow : white)[k] - q) * mid; }
          out[o + k] = q;
        }
        out[o + 3] = 255;
      }
      levels.push({ index, level, size, pixels: out });
      if (level === 0) data.set(out, index * n * n * 4);
      if (size === 1) break;
      const half = size / 2, next = new Float32Array(half * half * 4);
      for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) for (let k = 0; k < 4; k++) {
        const o = (y * 2 * size + x * 2) * 4 + k;
        next[(y * half + x) * 4 + k] = (above[o] + above[o + 4] + above[o + size * 4] + above[o + size * 4 + 4]) / 4;
      }
      above = next;
      size = half;
    }
  }
  return levels;
}

// Half the size of `n` x `n` pixels in every layer from `first` to `last`, into `out`.
export function halve(data, n, first, last, out) {
  const h = n / 2;
  for (let layer = first; layer <= last; layer++) for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) {
    const o = (layer * n * n + y * 2 * n + x * 2) * 4, p = (layer * h * h + y * h + x) * 4;
    for (let k = 0; k < 4; k++) out[p + k] = (data[o + k] + data[o + k + 4] + data[o + k + n * 4] + data[o + k + n * 4 + 4] + 2) >> 2;
  }
  return out;
}

// Everything that needs no canvas, so that workers can do it: the pixels, and all their
// smaller sizes, which are not left to the graphics driver. Part 0 is the texture without
// the loose layers, part 1 those alone; `joinLite` puts them where they belong.
export function paintLite(n, part) {
  const loose = part === 1, data = loose ? paintLoose(n) : paint(n), lines = loose ? [] : lineLevels(n, data), levels = [data], count = loose ? LOOSE.length : layersFor(n);
  for (let size = n; size > 1; size /= 2) {
    const out = new Uint8Array((size / 2) ** 2 * 4 * count);
    for (let index = 0; index < count; index++) if (loose || !LOOSE.includes(index)) halve(levels[levels.length - 1], size, index, index, out);
    levels.push(out);
  }
  for (const { index, level, size, pixels } of lines) levels[level].set(pixels, index * size * size * 4);
  return levels;
}
export function joinLite(n, levels, loose) {
  levels.forEach((data, level) => {
    const one = (n >> level) ** 2 * 4;
    LOOSE.forEach((index, k) => data.set(loose[level].subarray(k * one, (k + 1) * one), index * one));
  });
  return levels;
}
