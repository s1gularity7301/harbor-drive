// Tiling surfaces for the town, one 512 x 512 layer each. Colours are drawn around
// a neutral grey of 200 and tinted per vertex; alpha is how much of the tint
// applies, so rust, moss and mortar keep their own colour.
import { cellField, fbmField, valueField } from '../roadPixels.js';
import { rng } from '../../core/math.js';
import { L } from './layers.js';

export const SURFACES = 23;
const N = 512;

// [metres per repeat u, v, kind (0 plain, 1 wall, 2 roof, 3 ground)]
const SPEC = {
  [L.plaster]: [3.1, 3.1, 1], [L.lap]: [1.82, 1.82, 1], [L.vboard]: [1.82, 1.82, 1], [L.lysin]: [2.3, 2.3, 1],
  [L.siding]: [1.82, 1.82, 1], [L.corr]: [1.98, 1.98, 1], [L.kawara]: [2.12, 2.115, 2], [L.kawaraNear]: [2.12, 2.115, 2],
  [L.seam]: [1.82, 3.64, 2], [L.concrete]: [3.6, 3.6, 1], [L.block]: [1.6, 1.6, 1], [L.stone]: [2.4, 2.4, 1],
  [L.asphalt]: [3.2, 3.2, 3], [L.slab]: [3, 3, 3], [L.wood]: [0.9, 1.8, 0], [L.paint]: [2.2, 2.2, 0],
  [L.shutter]: [2.4, 2.4, 1], [L.namako]: [1.8, 1.8, 1], [L.ceramic]: [1.2, 1.2, 1], [L.fabric]: [1.1, 1.1, 0],
  [L.granite]: [1.6, 1.6, 1], [L.dirt]: [2.6, 2.6, 3], [L.foliage]: [0.7, 0.7, 0],
};

export function surfaceScales() {
  return Array.from({ length: SURFACES }, (_, i) => [1 / SPEC[i][0], 1 / SPEC[i][1], SPEC[i][2], 1]);
}

const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export const LAYER_SIZE = N;
export function paintLayers() {
  const colour = new Uint8Array(N * N * 4 * SURFACES), detail = new Uint8Array(N * N * 4 * SURFACES);
  const height = new Float32Array(N * N);
  const o = new Float64Array(6); // r, g, b, height, roughness, tint share

  const layer = (id, bump, shade) => {
    const base = id * N * N * 4;
    for (let y = 0, i = 0; y < N; y++) {
      for (let x = 0; x < N; x++, i++) {
        o[5] = 1;
        shade(x, y, i);
        const k = base + i * 4;
        colour[k] = o[0] < 0 ? 0 : o[0] > 255 ? 255 : o[0];
        colour[k + 1] = o[1] < 0 ? 0 : o[1] > 255 ? 255 : o[1];
        colour[k + 2] = o[2] < 0 ? 0 : o[2] > 255 ? 255 : o[2];
        colour[k + 3] = o[5] * 255;
        height[i] = o[3];
        detail[k + 2] = o[4] < 0 ? 0 : o[4] > 1 ? 255 : o[4] * 255;
      }
    }
    for (let y = 0; y < N; y++) {
      const up = ((y + N - 1) & (N - 1)) * N, dn = ((y + 1) & (N - 1)) * N, row = y * N;
      for (let x = 0; x < N; x++) {
        const l = height[row + ((x + N - 1) & (N - 1))], r = height[row + ((x + 1) & (N - 1))], u = height[up + x], d = height[dn + x];
        const dx = (r - l) * bump, dy = (d - u) * bump, inv = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), k = base + (row + x) * 4;
        detail[k] = 127.5 - dx * inv;
        detail[k + 1] = 127.5 - dy * inv;
        const open = 0.9 + (height[row + x] - (l + r + u + d) / 4) * bump * 0.6;
        detail[k + 3] = open < 0 ? 0 : open > 1 ? 255 : open * 255;
      }
    }
  };
  const grey = (v, h, rough) => { o[0] = o[1] = o[2] = v; o[3] = h; o[4] = rough; };
  // Blend the pixel towards an untinted colour.
  const over = (r, g, b, t) => {
    if (t <= 0) return;
    if (t > 1) t = 1;
    o[0] += (r - o[0]) * t; o[1] += (g - o[1]) * t; o[2] += (b - o[2]) * t; o[5] *= 1 - t;
  };
  const line = (x, period, width) => { const q = x % period; return sat(1 - Math.min(q, period - q) / width); };

  // Shared noise.
  const cloud = fbmField(N, 4, 6, 902, 0.56), grain = fbmField(N, 64, 3, 901, 0.8), fine = valueField(N, 256, 903);
  const streak = fbmField(N, 24, 4, 904, 0.6, 0.12), mid = fbmField(N, 14, 4, 905, 0.6);
  const fibre = valueField(N, 128, 906, 4), fibre2 = valueField(N, 256, 907, 8);
  const spots = cellField(N, 40, 908, 1);
  const random = rng(4417);
  const table = (n) => Float32Array.from({ length: n }, () => random());
  const tone = table(1024);

  layer(L.plaster, 1.5, (x, y, i) => {
    const flake = sat((cloud[i] - 0.66) * 9) * sat((mid[i] - 0.45) * 5);
    grey(200 * (0.95 + 0.1 * cloud[i]) * (0.985 + 0.03 * fine[i]), 0.5 + 0.10 * mid[i] + 0.03 * grain[i] - 0.25 * flake, 0.9);
    over(160, 146, 122, flake * 0.4);
  });
  // Lapped boards with thin battens, the usual skin of a fisherman's house.
  layer(L.lap, 5, (x, y, i) => {
    const row = y >> 6, f = (y & 63) / 63, seam = (row * 173 + 60) & 511, joint = sat(1 - Math.abs(x - seam) / 1.4);
    const q = x & 127, batten = q < 9 ? 1 : 0, t = tone[row];
    const g = fibre[x * N + ((y + row * 97) & 511)] * 0.55 + streak[x * N + ((y + row * 61) & 511)] * 0.45;
    const gap = sat((f - 0.9) * 11); // in the shade of the board above
    grey(200 * (batten ? 0.92 : 0.8 + 0.3 * t) * (0.78 + 0.42 * g) * (1 - 0.5 * gap * (1 - batten)) * (1 - 0.5 * joint * (1 - batten)),
      (batten ? 1.0 : 0.62 - 0.34 * f) + 0.07 * g - 0.3 * joint * (1 - batten), 0.88);
    if (q === 9 || q === 127) { o[0] *= 0.72; o[1] *= 0.72; o[2] *= 0.72; }
    over(176, 172, 162, sat((cloud[i] - 0.5) * 1.6) * 0.45 * g);
  });
  layer(L.vboard, 3.4, (x, y, i) => {
    const w = N / 10, b = Math.floor(x / w), f = (x % w) / w, t = tone[64 + b], gap = sat(1 - Math.min(f, 1 - f) * 22);
    const g = fibre[(((y >> 3) + b * 60) & 511) * N + ((x + b * 37) & 511)] * 0.6 + fibre2[i] * 0.4;
    const knot = sat(1 - spots.near[i] * 7) * (spots.id[i] > 0.93 ? 1 : 0);
    grey(200 * (0.76 + 0.34 * t) * (0.74 + 0.5 * g) * (1 - 0.7 * gap) * (1 - 0.5 * knot), 0.6 + 0.1 * g - 0.5 * gap, 0.87);
    over(170, 166, 158, sat((streak[i] - 0.52) * 2.5) * 0.2);
  });
  layer(L.lysin, 1.5, (x, y, i) => {
    const lump = 0.6 * grain[i] + 0.4 * fine[i];
    grey(200 * (0.88 + 0.16 * lump) * (0.95 + 0.1 * cloud[i]), 0.3 + 0.5 * lump, 0.95);
  });
  // Pressed cement siding in a small brick pattern.
  layer(L.siding, 3, (x, y, i) => {
    const row = Math.floor(y / 21.34), fy = (y % 21.34) / 21.34, sx = x + (row & 1) * 32, b = (sx >> 6) & 7, fx = (sx & 63) / 63;
    const joint = Math.max(sat(1 - Math.min(fy, 1 - fy) * 9), sat(1 - Math.min(fx, 1 - fx) * 26)), t = tone[100 + row * 8 + b];
    const panel = Math.max(sat(1 - Math.abs(y - 1) / 1.5), sat(1 - Math.abs(x - 256) / 1.5) * 0);
    grey(200 * (0.88 + 0.18 * t) * (0.93 + 0.12 * grain[i]) * (1 - 0.24 * joint) * (1 - 0.5 * panel), 0.7 + 0.1 * mid[i] - 0.4 * joint, 0.8);
  });
  // Corrugated sheet, 26 waves across, lapped every metre, rusting in patches; where they
  // sit on a sheet is up to the material.
  layer(L.corr, 7, (x, y, i) => {
    const wave = 0.5 + 0.5 * Math.cos((x / N) * Math.PI * 2 * 26), f = (y & 255) / 255, lap = sat(1 - f * 60);
    const rust = sat((cloud[i] * 0.55 + streak[i] * 0.6 - 0.61) * 6);
    const nail = (y & 255) > 6 && (y & 255) < 11 && ((x * 26 / N) % 4) < 0.35 ? 1 : 0;
    grey(200 * (0.72 + 0.32 * wave) * (0.95 + 0.08 * fine[i]) * (1 - 0.45 * lap), wave * 0.62 - 0.25 * lap * (1 - wave), 0.52 + 0.4 * rust);
    over(122 * (0.6 + 0.6 * wave), 68 * (0.6 + 0.6 * wave), 40 * (0.6 + 0.6 * wave), rust * (0.5 + 0.5 * mid[i]) + nail * 0.7);
  });
  // Pantiles, 8 across and 9 courses. Row 0 is at the eave, courses overlap upward.
  const roll = (t) => (t < 0.38 ? Math.cos(((t - 0.12) / 0.26) * Math.PI * 0.5) ** 2 : 0.16 * ((t - 0.69) / 0.31) ** 2);
  const pantile = (profile, near) => (x, y, i) => {
    const u = (x / 64) % 1, col = (x >> 6) & 7, cy = (y * 9) / N, row = Math.floor(cy), f = cy - row;
    const t = tone[200 + row * 8 + col], h = roll(u);
    const lip = sat(1 - f * 20), under = sat((f - 0.86) * 7), side = sat(1 - Math.abs(u - 0.40) * 46);
    grey(200 * (0.89 + 0.17 * t) * (0.94 + 0.10 * grain[i]) * (1 + 0.16 * lip) * (1 - 0.62 * under) * (1 - 0.35 * side) * (near ? 1 : 0.86 + 0.24 * h),
      profile * h + 0.42 * (1 - f) - 0.28 * under - 0.1 * side, 0.5 + 0.25 * t + 0.12 * cloud[i]);
    if (t > 0.965) over(142, 112, 94, 0.22);
  };
  layer(L.kawara, 6.5, pantile(1.1, false));
  layer(L.kawaraNear, 4.6, pantile(0, true));
  // Standing-seam metal roof.
  layer(L.seam, 4.5, (x, y, i) => {
    const q = x & 127, rib = q < 7 ? 1 : 0, cross = sat(1 - Math.abs((y & 255) - 3) / 2), rust = sat((cloud[i] * 0.6 + streak[i] * 0.5 - 0.70) * 7);
    grey(200 * (0.93 + 0.1 * cloud[i]) * (rib ? 1.06 : 1) * (q === 7 || q === 8 ? 0.62 : 1) * (1 - 0.3 * cross), rib + 0.12 * mid[i] - 0.3 * cross, 0.42 + 0.35 * rust);
    over(128, 76, 48, rust * 0.8);
  });
  layer(L.concrete, 2.2, (x, y, i) => {
    const seam = Math.max(line(y, 128, 1.5), 0.8 * line(x, 256, 1.5)), tx = ((x + 64) & 127) - 64, ty = ((y + 64) & 127) - 64;
    const tie = sat(1 - Math.hypot(tx, ty) / 3.4), pore = spots.id[i] > 0.82 ? sat(1 - spots.near[i] * 8) : 0;
    grey(200 * (0.86 + 0.2 * cloud[i]) * (0.92 + 0.14 * grain[i]) * (1 - 0.28 * seam) * (1 - 0.45 * tie) * (1 - 0.4 * pore), 0.6 + 0.08 * grain[i] - 0.28 * seam - 0.45 * tie - 0.35 * pore, 0.9);
    over(104, 102, 92, sat((streak[i] - 0.52) * 1.8) * 0.5);
  });
  // Concrete blocks, 0.40 x 0.20 m.
  layer(L.block, 3, (x, y, i) => {
    const row = y >> 6, sx = (x + (row & 1) * 64) & 511, b = sx >> 7, fx = sx & 127, fy = y & 63;
    const joint = Math.max(sat(1 - Math.min(fx, 127 - fx) / 2.2), sat(1 - Math.min(fy, 63 - fy) / 2.2)), t = tone[300 + row * 4 + b];
    grey(200 * (0.88 + 0.16 * t) * (0.80 + 0.34 * grain[i]) * (1 - 0.32 * joint), 0.6 + 0.16 * grain[i] - 0.45 * joint, 0.95);
    over(92, 90, 78, sat((streak[i] - 0.5) * 2.2) * 0.45);
    over(82, 92, 58, sat((cloud[i] - 0.6) * 3) * 0.35);
  });
  // Fitted stone: flat faces, tight joints.
  {
    const block = cellField(N, 7, 921, 0.86), chip = fbmField(N, 22, 4, 922, 0.62);
    layer(L.stone, 6, (x, y, i) => {
      const joint = sat(block.gap[i] * 9), id = block.id[i], h = Math.sqrt(joint) * (0.55 + 0.3 * id) + 0.32 * (chip[i] - 0.5);
      const v = (0.62 + 0.46 * id) * (0.72 + 0.5 * chip[i]) * (0.35 + 0.65 * joint);
      grey(200 * v, h, 0.92);
      if ((id * 7) % 1 > 0.66) over(150 * v, 124 * v, 98 * v, 0.5);
      over(74, 84, 46, sat((mid[i] - 0.45) * 3) * (1.15 - joint) * 0.8);
    });
  }
  // Old lane asphalt: worn stone, cracked.
  {
    const chips = cellField(N, 96, 931, 1);
    layer(L.asphalt, 2.2, (x, y, i) => {
      const s = sat((0.62 - chips.near[i]) * 4) * (0.5 + 0.5 * chips.id[i]);
      const crack = sat(1 - Math.abs(mid[i] - 0.5) * 70) * sat((cloud[i] - 0.52) * 8);
      grey(200 * (0.66 + 0.5 * s) * (0.88 + 0.24 * cloud[i]) * (1 - 0.65 * crack), 0.4 + 0.4 * s - 0.6 * crack, 0.93);
    });
  }
  // Poured yard concrete with cut joints.
  layer(L.slab, 1.8, (x, y, i) => {
    const joint = Math.max(line(x, N, 2.4), line(y, 256, 2.4)), broom = 0.5 + 0.5 * Math.sin(y * 1.9 + 3 * grain[i]);
    const crack = sat(1 - Math.abs(mid[i] - 0.5) * 90) * sat((cloud[i] - 0.6) * 9);
    grey(200 * (0.86 + 0.2 * cloud[i]) * (0.9 + 0.14 * grain[i] + 0.05 * broom) * (1 - 0.55 * joint) * (1 - 0.6 * crack), 0.55 + 0.07 * grain[i] + 0.04 * broom - 0.4 * joint - 0.5 * crack, 0.88);
    over(94, 88, 74, sat((streak[i] * 0.4 + cloud[i] * 0.6 - 0.54) * 3) * 0.45);
  });
  // Planed timber: long wavering grain, a few hairline checks, soft dark figure.
  {
    const line1 = valueField(N, 128, 961, 2), line2 = valueField(N, 64, 962, 3), check = valueField(N, 170, 963, 12);
    layer(L.wood, 1.6, (x, y, i) => {
      const bend = Math.round(5 * Math.sin((y / N) * Math.PI * 2) * cloud[(y >> 2) * N] + 9 * (cloud[i] - 0.5)), at = y * N + ((x + bend + N) & (N - 1));
      const g = line1[at] * 0.45 + fibre2[at] * 0.25 + line2[at] * 0.3, crack = sat((0.075 - check[at]) * 16) * sat((mid[i] - 0.4) * 5);
      grey(200 * (0.76 + 0.44 * g) * (1 - 0.38 * crack) * (0.95 + 0.10 * cloud[i]), 0.5 + 0.2 * g - 0.3 * crack, 0.8);
    });
  }
  layer(L.paint, 0.7, (x, y, i) => {
    const chip = sat((cloud[i] * 0.7 + mid[i] * 0.4 - 0.76) * 9);
    grey(200 * (0.97 + 0.05 * cloud[i]), 0.5 + 0.04 * mid[i] - 0.25 * chip, 0.45 + 0.4 * chip + 0.08 * fine[i]);
    over(126, 80, 54, chip * 0.75);
  });
  // Roll shutter, 32 slats of 75 mm.
  layer(L.shutter, 5.5, (x, y, i) => {
    const f = (y & 15) / 15, curve = Math.sin(f * Math.PI), gap = f < 0.1 ? 1 : 0, rust = sat((streak[i] * 0.75 + cloud[i] * 0.4 - 0.66) * 6);
    grey(200 * (0.80 + 0.22 * curve) * (1 - 0.45 * gap) * (0.96 + 0.06 * fine[i]), curve * 0.55 - 0.2 * gap, 0.5 + 0.4 * rust);
    over(132 * (0.7 + 0.4 * curve), 80 * (0.7 + 0.4 * curve), 50 * (0.7 + 0.4 * curve), rust * 0.75);
  });
  // Storehouse tiles set as diamonds with raised plaster between.
  layer(L.namako, 5, (x, y, i) => {
    const a = (x + y + 1024) % 128, b = (x - y + 1024) % 128, d = Math.min(Math.min(a, 128 - a), Math.min(b, 128 - b)), seam = sat((13 - d) / 5);
    const t = tone[(((x + y) >> 7) * 5 + ((x - y + 512) >> 7)) & 31];
    grey(200 * (0.8 + 0.3 * t) * (0.92 + 0.12 * grain[i]), 0.3 + 0.7 * Math.sqrt(seam), 0.7);
    over(214, 210, 198, seam * 1.4);
  });
  // Small glazed wall tiles, 100 x 50 mm.
  layer(L.ceramic, 2.6, (x, y, i) => {
    const row = Math.floor(y / 21.34), fy = (y % 21.34) / 21.34, sx = x + (row & 1) * 21.34, b = Math.floor(sx / 42.67) % 12, fx = (sx % 42.67) / 42.67;
    const joint = Math.max(sat(1 - Math.min(fy, 1 - fy) * 13), sat(1 - Math.min(fx, 1 - fx) * 26)), t = tone[400 + row * 12 + b];
    grey(200 * (0.82 + 0.3 * t) * (1 - 0.1 * joint), 0.6 + 0.05 * t - 0.4 * joint, 0.22 + 0.6 * joint);
    over(158, 152, 140, joint * 0.8);
  });
  layer(L.fabric, 1.6, (x, y, i) => {
    const weave = ((x >> 1) + (y >> 1)) & 1, wave = 0.5 + 0.5 * Math.sin((x / N) * Math.PI * 12 + 4 * cloud[i]);
    grey(200 * (0.93 + 0.05 * weave) * (0.86 + 0.18 * wave), 0.4 + 0.5 * wave + 0.02 * weave, 0.94);
  });
  const crystal = cellField(N, 190, 971, 1);
  layer(L.granite, 1.5, (x, y, i) => { // crystals: black mica, grey quartz, pale feldspar
    const q = crystal.id[i], edge = sat(crystal.near[i] * 1.5 - 0.25), tone = q < 0.1 ? 0.6 : q < 0.42 ? 0.87 : q < 0.9 ? 1.02 : 1.16;
    grey(200 * (0.84 + 0.18 * mid[i]) * (tone + (0.96 - tone) * edge), 0.5 + 0.22 * q * (1 - edge) + 0.1 * mid[i], 0.86);
    over(92, 98, 74, sat((cloud[i] - 0.55) * 3.4) * 0.6);
    over(190, 188, 170, sat((spots.id[i] - 0.94) * 30) * sat(1 - spots.near[i] * 2.4) * 0.7);
  });
  // Trodden earth and fine gravel.
  {
    const stones = cellField(N, 58, 941, 1);
    layer(L.dirt, 3, (x, y, i) => {
      const s = stones.id[i] > 0.42 ? sat((0.5 - stones.near[i]) * 5) : 0;
      grey(200 * (0.62 + 0.24 * mid[i] + 0.12 * grain[i] + 0.36 * s * stones.id[i]), 0.3 + 0.2 * mid[i] + 0.4 * s, 0.96);
      over(96, 108, 54, sat((cloud[i] - 0.62) * 6) * 0.6 * grain[i]);
    });
  }
  // Leaves, for potted plants and clipped shrubs.
  {
    const leaf = cellField(N, 20, 951, 1), leaf2 = cellField(N, 34, 952, 1);
    layer(L.foliage, 7, (x, y, i) => {
      const h = Math.max((1 - leaf.near[i]) * (0.5 + 0.5 * leaf.id[i]), (1 - leaf2.near[i]) * 0.72 * leaf2.id[i]);
      const edge = sat(leaf.gap[i] * 6);
      grey(200 * (0.35 + 0.85 * h * h) * (0.55 + 0.45 * edge), h, 0.6);
      o[0] *= 0.94 + 0.2 * leaf.id[i];
    });
  }

  return { colour, detail };
}
