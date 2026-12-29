// Pixel recipes for the generated textures: asphalt, hard surfaces, open ground.
// Free of three.js and the page, because workers run them (roadPainter.js) while
// the main thread shapes the land.
import { rng } from '../core/math.js';
import { cellField, fbmField, hex, mix3, packLayer, stampStrokes, valueField } from './roadPixels.js';
import { deckPixels } from './harbor/deck.js';

export const HARD = {
  concrete: 0, slab: 1, paving: 2, lid: 3, stone: 4, steel: 5, lining: 6, signs: 7, diamond: 8, rail: 9, rock: 10,
};
export const HARD_SIZE = 512, HARD_LAYERS = 11;
const GROUND = { grass: 0, soil: 1, rock: 2, canopy: 3, gravel: 4 };
export const GROUND_SIZE = 512, GROUND_LAYERS = 5;
export const ASPHALT_SIZE = 1024;

// Dense-graded asphalt, 2.4 m per repeat: worn stone faces in dark binder.
// Deliberately free of large features, which come from the wear map instead.
function asphaltPixels() {
  const n = ASPHALT_SIZE, colour = new Uint8Array(n * n * 4), detail = new Uint8Array(n * n * 4);
  const coarse = cellField(n, 188, 201, 1), small = cellField(n / 2, 150, 202, 1); // the chips repeat twice
  const fine = valueField(n, 512, 203), pits = valueField(n, 210, 204);
  const binder = hex(0x474644), grey = hex(0x8d8b87), pale = hex(0xb8b4aa), brown = hex(0x94867a), blue = hex(0x74777b);
  const c = [0, 0, 0];
  packLayer(n, colour, detail, 0, 2, (i, out) => {
    const j = (((i / n) | 0) % (n / 2)) * (n / 2) + ((i % n) % (n / 2));
    const id = coarse.id[i], size = 0.42 + 0.3 * ((id * 7.13) % 1);
    const stone = Math.max(0, Math.min(1, (size - coarse.near[i]) * 5));
    const chip = Math.max(0, Math.min(1, (0.46 - small.near[j]) * 4)) * (small.id[j] > 0.35 ? 1 : 0);
    const kind = (id * 13.7) % 1;
    mix3(binder, grey, 0.2 + 0.3 * chip * small.id[j], c);
    if (stone > 0) {
      const tone = kind < 0.16 ? pale : kind < 0.3 ? brown : kind < 0.5 ? blue : grey;
      mix3(c, tone, stone * (0.26 + 0.28 * ((id * 29.1) % 1)), c);
    }
    const pit = Math.max(0, pits[i] - 0.74) * 3.2;
    const v = (0.86 + 0.26 * fine[i]) * (1 - 0.6 * pit);
    out[0] = c[0] * v; out[1] = c[1] * v; out[2] = c[2] * v;
    out[3] = Math.max(0, 0.34 + 0.34 * stone * (0.75 + 0.25 * fine[i]) + 0.14 * chip - 0.3 * pit);
    out[4] = 0.93 - 0.17 * stone + 0.06 * pit;
  });
  return { colour, detail };
}

// Broken rock, 3 m across: facets drawn out sideways, thin upright fissures here and
// there, no beds. Those are in the shape and tint of the blocks that wear it. Open
// ground wears the same rock, so cliff and hillside match where they meet.
function brokenRock(n, grain) {
  const c = [0, 0, 0];
  const big = cellField(n, 5, 441, 1, true), chip = cellField(n, 13, 442, 1, true), warpX = fbmField(n, 5, 6, 443, 0.66), warpY = fbmField(n, 5, 6, 444, 0.66);
  const bulk = fbmField(n, 4, 7, 445, 0.62), lam = fbmField(n, 4, 5, 446, 0.62, 5), stain = fbmField(n, 3, 5, 447, 0.55), spots = fbmField(n, 12, 4, 448, 0.65), split = fbmField(n, 9, 4, 449, 0.55, 0.14);
  return (i, out) => {
    const x = i % n, y = (i / n) | 0, wx = (x + (warpX[i] - 0.5) * 150 + n * 2) | 0, wy = (y * 2 + (warpY[i] - 0.5) * 190 + n * 2) | 0;
    const k = (wy % n) * n + (wx % n), q = ((wy + 91) % n) * n + ((wx + 37) % n);
    const fissure = Math.max(0, 1 - Math.abs(split[i] - 0.5) * 60) * Math.max(0, Math.min(1, (stain[i] - 0.5) * 9));
    const face = 0.5 + 0.34 * big.tilt[k] + 0.24 * chip.tilt[q] + 0.6 * (bulk[i] - 0.5) + 0.5 * (lam[i] - 0.5);
    const h = Math.max(0, Math.min(1, 0.15 + 0.66 * face + 0.2 * (grain[i] - 0.5))) * (1 - 0.3 * fissure);
    mix3(hex(0x7a756c), hex(0xaaa396), Math.max(0, Math.min(1, 0.15 + 0.9 * (face - 0.15))), c);
    mix3(c, hex(0x957c60), 0.35 * Math.max(0, Math.min(1, (stain[i] - 0.55) * 6)), c);
    mix3(c, hex(0xb9b6ab), 0.45 * Math.max(0, Math.min(1, (spots[i] - 0.62) * 9)), c); // lichen
    const v = (0.8 + 0.4 * grain[i]) * (1 - 0.4 * fissure);
    out[0] = c[0] * v; out[1] = c[1] * v; out[2] = c[2] * v;
    out[3] = h;
    out[4] = 0.88 + 0.08 * grain[i];
  };
}

// Everything but the signs, which need a canvas and are added on arrival.
function hardscapePixels() {
  const n = HARD_SIZE, c = [0, 0, 0], bytes = n * n * 4 * HARD_LAYERS;
  const colour = new Uint8Array(bytes), detail = new Uint8Array(bytes);
  const grain = fbmField(n, 64, 3, 401, 0.8), cloud = fbmField(n, 4, 6, 402, 0.58), streak = fbmField(n, 24, 4, 403, 0.6, 0.12);
  const holes = cellField(n, 34, 404), fine = valueField(n, 256, 405);
  const grey = hex(0xa8a59c), dirty = hex(0x6f6d64), pale = hex(0xbdbab0), moss = hex(0x666a4c), rust = hex(0x8a5a3a);
  const line = (x, period, width) => { const q = x % period; return Math.max(0, 1 - Math.min(q, period - q) / width); };

  // Cast concrete: shutter lines, tie holes, water streaks.
  packLayer(n, colour, detail, HARD.concrete, 2.4, (i, out) => {
    const x = i % n, y = (i / n) | 0;
    const seam = Math.max(line(y, n / 4, 1.6), 0.8 * line(x, n / 2, 1.6));
    const tx = (x + n / 8) % (n / 4) - n / 8, ty = (y + n / 8) % (n / 4) - n / 8;
    const tie = Math.max(0, 1 - Math.hypot(tx, ty) / 3.6);
    const pore = holes.id[i] > 0.84 ? Math.max(0, 1 - holes.near[i] * 7) : 0;
    mix3(grey, pale, cloud[i], c);
    mix3(c, dirty, Math.max(0, Math.min(0.42, (streak[i] - 0.5) * 1.5)), c);
    mix3(c, moss, Math.max(0, Math.min(0.25, (cloud[i] - 0.62) * 1.6)), c);
    const v = (0.9 + 0.18 * grain[i]) * (1 - 0.32 * seam) * (1 - 0.5 * tie) * (1 - 0.45 * pore);
    out[0] = c[0] * v; out[1] = c[1] * v; out[2] = c[2] * v;
    out[3] = 0.6 + 0.08 * grain[i] - 0.3 * seam - 0.5 * tie - 0.4 * pore;
    out[4] = 0.86 + 0.1 * grain[i];
  });
  // Quay deck: src/world/harbor/deck.js.
  packLayer(n, colour, detail, HARD.slab, 1.9, deckPixels({ n, grain, cloud, streak, holes, fine }));
  // Interlocking footway blocks, 0.2 x 0.1 m, warm grey with a few clay ones.
  {
    const cols = 6, rows = 12, tones = Array.from({ length: cols * rows * 2 }, ((r) => () => r())(rng(9)));
    packLayer(n, colour, detail, HARD.paving, 2.4, (i, out) => {
      const x = (i % n) / n, y = ((i / n) | 0) / n;
      const r = Math.floor(y * rows), sx = x * cols + (r & 1) * 0.5, q = Math.floor(sx) % cols;
      const fx = sx - Math.floor(sx), fy = y * rows - r;
      const ex = Math.min(fx, 1 - fx) * (1.2 / cols), ey = Math.min(fy, 1 - fy) * (1.2 / rows), e = Math.min(ex, ey);
      const joint = Math.max(0, 1 - e / 0.0045), bevel = Math.min(1, e / 0.009), t = tones[r * cols + q];
      mix3(hex(0x8d877c), hex(0xaca596), t, c);
      if (t > 0.8) mix3(c, hex(0x9a6e58), 0.55, c);
      mix3(c, dirty, 0.4 * cloud[i], c);
      const v = (0.88 + 0.2 * grain[i]) * (1 - 0.55 * joint);
      out[0] = c[0] * v; out[1] = c[1] * v; out[2] = c[2] * v;
      out[3] = 0.3 + 0.35 * bevel + 0.05 * grain[i] - 0.1 * joint;
      out[4] = 0.88;
    });
  }
  // Gutter lids, 0.6 m each along v, with lifting slots.
  packLayer(n, colour, detail, HARD.lid, 2.8, (i, out) => {
    const u = ((i % n) / n) * 2.4, v0 = (((i / n) | 0) / n) * 2.4;
    const lv = v0 % 0.6, gap = Math.max(0, 1 - Math.min(lv, 0.6 - lv) / 0.008), lu = u % 0.45;
    const edge = Math.max(0, 1 - Math.min(lu, 0.45 - lu) / 0.012);
    const slot = Math.min(lv, 0.6 - lv) < 0.028 && Math.abs(lu - 0.225) < 0.07 ? 1 : 0;
    const dark = Math.max(gap, edge * 0.8, slot);
    mix3(hex(0x98958b), hex(0xb0aca1), cloud[i], c);
    mix3(c, dirty, 0.5 * streak[i], c);
    const v = (0.88 + 0.2 * grain[i]) * (1 - 0.8 * dark);
    out[0] = c[0] * v; out[1] = c[1] * v; out[2] = c[2] * v;
    out[3] = 0.6 + 0.06 * grain[i] - 0.5 * dark;
    out[4] = 0.9;
  });
  // Rough coursed wall: rows of uneven height, blocks of uneven length with broken
  // faces, thin grey joints. 2.6 m per repeat.
  {
    const random = rng(411), cut = (total, least, most) => { // widths that add up to the repeat
      const list = [];
      for (let left = total; left > 0;) { const w = left < most ? left : Math.min(least + random() * (most - least), left - least); list.push(w); left -= w; }
      return list;
    };
    const table = (widths) => { const of = new Uint8Array(n), into = new Float32Array(n), size = new Float32Array(n); let k = 0, from = 0; for (let i = 0; i < n; i++) { while (i >= from + widths[k] && k < widths.length - 1) from += widths[k++]; of[i] = k; into[i] = i - from; size[i] = widths[k]; } return { of, into, size }; };
    const rows = table(cut(n, 42, 74)), blocks = Array.from({ length: 16 }, () => table(cut(n, 58, 150))), ids = Array.from({ length: 512 }, () => random());
    const bendX = fbmField(n, 12, 3, 414), bendY = fbmField(n, 9, 3, 415), rough = fbmField(n, 16, 5, 416, 0.66), mossy = fbmField(n, 6, 5, 413, 0.6), facet = cellField(n, 17, 412, 1, true);
    packLayer(n, colour, detail, HARD.stone, 4.2, (i, out) => {
      const x = ((i % n) + ((bendX[i] - 0.5) * 15 | 0) + n) % n, y = (((i / n) | 0) + ((bendY[i] - 0.5) * 17 | 0) + n) % n;
      const row = rows.of[y], q = blocks[row], id = ids[(row * 23 + q.of[x]) % 512];
      const ex = Math.min(q.into[x], q.size[x] - q.into[x]), ey = Math.min(rows.into[y], rows.size[y] - rows.into[y]), R = 9;
      const e = ex < R && ey < R ? Math.max(0, R - Math.hypot(R - ex, R - ey)) : Math.min(ex, ey);
      const face = Math.min(1, Math.max(0, (e - 1.6) / 5)), swell = Math.min(1, e / 20);
      mix3(hex(0x77736a), hex(0xa29d91), id * 0.75 + 0.6 * (rough[i] - 0.4), c);
      if ((id * 7) % 1 > 0.72) mix3(c, hex(0x8c7a66), 0.4, c);
      mix3(hex(0x807d75), c, face, c);
      mix3(c, moss, Math.max(0, Math.min(0.6, (mossy[i] - 0.5) * 3)) * (1.15 - 0.8 * face), c);
      const v = (0.74 + 0.26 * face) * (0.8 + 0.36 * grain[i]);
      out[0] = c[0] * v; out[1] = c[1] * v; out[2] = c[2] * v;
      out[3] = 0.12 + face * (0.3 + 0.2 * swell + 0.12 * id + 0.14 * facet.tilt[i] + 0.24 * (rough[i] - 0.5)) + 0.05 * grain[i];
      out[4] = 0.9;
    });
  }
  // Blocks of 35 cm laid on their corners, as on every hill road built since the
  // sixties. 2.5 m per repeat.
  {
    const bendX = fbmField(n, 10, 3, 424), bendY = fbmField(n, 10, 3, 425), rough = fbmField(n, 22, 4, 426, 0.66), mossy = fbmField(n, 5, 5, 423, 0.6);
    const ids = Array.from({ length: 128 }, ((r) => () => r())(rng(427)));
    packLayer(n, colour, detail, HARD.diamond, 3.6, (i, out) => {
      const x = (i % n) + (bendX[i] - 0.5) * 5, y = ((i / n) | 0) + (bendY[i] - 0.5) * 5;
      const a = ((x + y) / n) * 5 + 5, b = ((x - y) / n) * 5 + 10, fa = a % 1, fb = b % 1;
      const e = Math.min(fa, 1 - fa, fb, 1 - fb) * 0.354, id = ids[((Math.floor(a) % 5) * 5 + (Math.floor(b) % 5)) % 128];
      const face = Math.min(1, Math.max(0, (e - 0.007) / 0.012)), swell = Math.min(1, e / 0.07);
      mix3(hex(0x85827a), hex(0xa8a49a), id * 0.7 + 0.5 * (rough[i] - 0.35), c);
      mix3(hex(0x7d7a72), c, face, c);
      mix3(c, dirty, Math.max(0, Math.min(0.45, (streak[i] - 0.5) * 1.6)), c);
      mix3(c, moss, Math.max(0, Math.min(0.55, (mossy[i] - 0.52) * 3)) * (1.1 - 0.7 * face), c);
      const v = (0.76 + 0.24 * face) * (0.82 + 0.32 * grain[i]);
      out[0] = c[0] * v; out[1] = c[1] * v; out[2] = c[2] * v;
      out[3] = 0.1 + face * (0.34 + 0.22 * swell + 0.08 * id + 0.22 * (rough[i] - 0.5)) + 0.05 * grain[i];
      out[4] = 0.9;
    });
  }
  // Guardrail panels of 4 m, joined where the repeat ends. Four ages above one another,
  // 35 cm each; the shader picks one for every panel: clean, dusty, rust at the bolts,
  // dented and rusty.
  {
    const dent = fbmField(n, 5, 3, 431), film = fbmField(n, 7, 5, 432, 0.6, 0.5), H = n / 4;
    packLayer(n, colour, detail, HARD.rail, 1.3, (i, out) => {
      const x = i % n, y = (i / n) | 0, age = Math.floor(y / H), h = (y % H) / H, from = Math.min(x, n - x) / 128; // metres from the joint
      const wide = x < n / 2 ? x : x - n, bx = Math.abs(Math.abs(wide) - 11), lap = Math.max(0, 1 - Math.abs(wide - 21) / 1.3);
      let bolt = 0, weep = 0;
      for (const at of [0.2, 0.42, 0.58, 0.8]) {
        const dy = (h - at) * H;
        bolt = Math.max(bolt, 1 - Math.hypot(bx, dy) / 2.6);
        if (dy < 0) weep = Math.max(weep, (1 - bx / 1.3) * Math.max(0, 1 + dy / (age === 3 ? 34 : 22)));
      }
      bolt = Math.max(0, bolt); weep = Math.max(0, weep);
      mix3([232, 232, 227], [212, 212, 205], cloud[i], c);
      const dusty = [0.12, 0.55, 0.3, 0.45][age];
      mix3(c, hex(0x9a9180), Math.max(0, Math.min(0.8, dusty * (0.5 + film[i]) * (1.15 - h) + 0.5 * dusty * Math.max(0, 1 - Math.abs(h - 0.5) * 7))), c);
      const rusty = age === 2 ? 0.75 * weep : age === 3 ? Math.max(0.9 * weep, Math.max(0, Math.min(0.85, (film[i] - 0.6) * 9)) * (0.5 + 0.5 * grain[i]), from > 1.2 && h < 0.08 ? 0.5 * streak[i] : 0) : 0.12 * weep;
      mix3(c, rust, Math.min(0.9, rusty + (age > 1 ? 0.3 * bolt : 0)), c);
      const v = (0.96 + 0.06 * grain[i]) * (1 - 0.45 * lap) * (1 - 0.18 * bolt);
      out[0] = c[0] * v; out[1] = c[1] * v; out[2] = c[2] * v;
      out[3] = 0.5 + 0.3 * Math.min(1, bolt * 2) - 0.25 * lap + (age === 3 ? 2.2 * (dent[i] - 0.5) : 0.1 * (dent[i] - 0.5)) - 0.1 * rusty;
      out[4] = 0.44 + 0.3 * dusty * film[i] + 0.35 * rusty;
    });
  }
  packLayer(n, colour, detail, HARD.rock, 5.5, brokenRock(n, grain));
  // Painted steel: splice every 4 m along u, chips and rust bleeding from bolts.
  packLayer(n, colour, detail, HARD.steel, 1.1, (i, out) => {
    const x = i % n, y = (i / n) | 0, u = x / n, wear = cloud[i] * 0.6 + streak[i] * 0.4;
    const splice = Math.max(0, 1 - Math.abs(u - 0.5) * 4 / 0.012);
    const bolt = Math.max(0, 1 - Math.hypot((((u - 0.5) * 4 + 0.09) % 0.18) - 0.09, ((y / n) * 4 % 0.12) - 0.06) / 0.014) * (Math.abs(u - 0.5) * 4 < 0.17 ? 1 : 0);
    const spot = Math.max(0, Math.min(1, (wear - 0.62) * 7)) * (0.4 + 0.6 * grain[i]);
    mix3([236, 236, 230], [200, 200, 192], Math.max(0, wear - 0.3) * 1.2, c);
    mix3(c, rust, Math.min(0.85, spot * 0.8 + bolt * 0.35), c);
    const v = (0.96 + 0.06 * grain[i]) * (1 - 0.5 * splice);
    out[0] = c[0] * v; out[1] = c[1] * v; out[2] = c[2] * v;
    out[3] = 0.5 + 0.35 * bolt - 0.3 * splice - 0.1 * spot;
    out[4] = 0.42 + 0.4 * spot + 0.1 * fine[i];
  });
  // Tunnel lining: 2 x 1 m panels, soot drifting up from the traffic.
  packLayer(n, colour, detail, HARD.lining, 1.6, (i, out) => {
    const x = i % n, y = (i / n) | 0;
    const seam = Math.max(line(x, n / 2, 1.8), line(y, n / 4, 1.8));
    mix3(hex(0xc9c6ba), hex(0xb2aea2), cloud[i], c);
    mix3(c, hex(0x77736a), Math.max(0, Math.min(0.45, (streak[i] - 0.48) * 1.7)), c);
    const v = (0.93 + 0.1 * grain[i]) * (1 - 0.5 * seam);
    out[0] = c[0] * v; out[1] = c[1] * v; out[2] = c[2] * v;
    out[3] = 0.6 + 0.03 * grain[i] - 0.3 * seam;
    out[4] = 0.55 + 0.2 * cloud[i];
  });
  return { colour, detail };
}

function groundPixels() {
  const n = GROUND_SIZE, bytes = n * n * 4 * GROUND_LAYERS;
  const pair = { colour: new Uint8Array(bytes), detail: new Uint8Array(bytes) };
  const c = [0, 0, 0];

  { // Grass at the end of summer: green under straw, blades lying every way.
    const height = new Float32Array(n * n), tone = new Float32Array(n * n);
    stampStrokes(n, 15000, 5, { length: [7, 24], width: [0.6, 1.5], curl: 0.12, height, tone });
    const clump = fbmField(n, 5, 4, 71), dry = fbmField(n, 3, 5, 72);
    const deep = hex(0x35381f), green = hex(0x69703f), straw = hex(0xa49b6b), lime = hex(0x858852);
    packLayer(n, pair.colour, pair.detail, GROUND.grass, 2.6, (i, out) => {
      const h = height[i], t = tone[i], d = dry[i];
      mix3(green, lime, t, c);
      if (t > 0.62 - (d - 0.5) * 0.9) mix3(c, straw, 0.35 + 0.5 * t, c);
      mix3(deep, c, 0.35 + 0.65 * h * (0.6 + 0.55 * clump[i]), out);
      out[3] = 0.25 + 0.6 * h * (0.5 + 0.7 * clump[i]);
      out[4] = 0.94 - 0.12 * h;
    });
  }
  { // Woodland floor and bare earth: crumbs, fallen leaves, small stones.
    const height = new Float32Array(n * n), tone = new Float32Array(n * n), root = new Float32Array(n * n), grown = new Float32Array(n * n);
    stampStrokes(n, 5200, 15, { length: [4, 12], width: [2, 4.6], curl: 0.05, height, tone, lift: 0.75 });
    stampStrokes(n, 26, 16, { length: [70, 190], width: [2.4, 5.5], curl: 0.02, height: root, tone: grown, lift: 0.9 });
    const slab = cellField(n, 15, 84, 1), slabs = fbmField(n, 4, 3, 85);
    const lump = fbmField(n, 7, 6, 81, 0.62), crumb = cellField(n, 70, 82), damp = fbmField(n, 3, 4, 83);
    const dark = hex(0x3f362b), earth = hex(0x62553f), leaf = hex(0x806445), old = hex(0x54452f), stone = hex(0x716d64);
    packLayer(n, pair.colour, pair.detail, GROUND.soil, 3.2, (i, out) => {
      // Flat stones lie together in a few places, half sunk.
      const pebble = slab.id[i] > 0.6 && slabs[i] > 0.57 ? Math.max(0, Math.min(1, (slab.gap[i] - 0.12) * 5)) * 0.45 : 0;
      mix3(dark, earth, 0.15 + 0.85 * lump[i] - 0.3 * (damp[i] - 0.5), c);
      let h = 0.2 + 0.5 * lump[i] + 0.1 * (1 - crumb.near[i]);
      if (height[i] > 0.2) { mix3(old, leaf, tone[i], c); h = Math.max(h, 0.35 + 0.35 * height[i]); }
      if (root[i] > 0.15) { mix3(c, dark, 0.35, c); mix3(c, old, grown[i], c); h = Math.max(h, 0.45 + 0.4 * root[i]); }
      if (pebble > 0) { mix3(c, stone, Math.min(1, pebble * 2.4), c); h = Math.max(h, 0.4 + 0.5 * pebble); }
      out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
      out[3] = h;
      out[4] = 0.95;
    });
  }
  packLayer(n, pair.colour, pair.detail, GROUND.rock, 5.5, brokenRock(n, fbmField(n, 64, 3, 401, 0.8)));
  { // Closed canopy from outside: leaf masses with deep gaps.
    const crown = cellField(n, 11, 101, 1), tuft = cellField(n, 38, 102, 1), leaf = fbmField(n, 64, 3, 103, 0.75);
    const hue = fbmField(n, 5, 4, 104);
    const shade = hex(0x181d14), dark = hex(0x36442f), mid = hex(0x505f3c), light = hex(0x747d50);
    packLayer(n, pair.colour, pair.detail, GROUND.canopy, 7, (i, out) => {
      const big = Math.max(0, 1 - crown.near[i] * 1.25), small = Math.max(0, 1 - tuft.near[i] * 1.3);
      const h = Math.min(1, 0.55 * Math.sqrt(big) + 0.3 * small + 0.22 * leaf[i]);
      mix3(dark, mid, crown.id[i] * 0.7 + 0.5 * hue[i], c);
      mix3(c, light, Math.max(0, tuft.id[i] - 0.45) * 0.8, c);
      mix3(shade, c, Math.min(1, 0.12 + 1.05 * h), out);
      out[3] = h;
      out[4] = 0.9;
    });
  }
  { // Gravel and shell sand.
    const a = cellField(n, 46, 111), b = cellField(n, 21, 112), dirt = fbmField(n, 6, 5, 113), fine = valueField(n, 256, 114);
    const sand = hex(0x84796a), dark = hex(0x4d463d), light = hex(0xa9a294), warm = hex(0x8d7760);
    packLayer(n, pair.colour, pair.detail, GROUND.gravel, 3.4, (i, out) => {
      const p = Math.max(0, 1 - a.near[i] * 1.7), q = b.id[i] > 0.72 ? Math.max(0, 1 - b.near[i] * 1.7) : 0;
      const h = 0.18 + 0.2 * dirt[i] + Math.max(0.4 * p, 0.62 * q);
      mix3(dark, sand, 0.35 + 0.7 * dirt[i], c);
      if (p > 0.15) mix3(c, a.id[i] > 0.5 ? light : warm, Math.min(1, p * 2) * (0.25 + 0.6 * a.id[i]), c);
      if (q > 0.1) mix3(c, b.id[i] > 0.86 ? light : dark, Math.min(0.8, q * 2), c);
      const v = 0.86 + 0.24 * fine[i];
      out[0] = c[0] * v; out[1] = c[1] * v; out[2] = c[2] * v;
      out[3] = h;
      out[4] = 0.92;
    });
  }
  return pair;
}

export const RECIPES = { asphalt: asphaltPixels, hardscape: hardscapePixels, ground: groundPixels };
