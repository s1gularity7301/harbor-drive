// Tileable pixel fields for the generated textures. Everything wraps, so any
// layer built from these can repeat without a seam.
import { rng } from '../core/math.js';

const wrap = (i, n) => ((i % n) + n) % n;

// Smooth value noise with `freq` cells across an n x n tile, 0..1.
export function valueField(n, freq, seed, freqY = freq) {
  const lattice = new Float32Array(freq * freqY);
  const random = rng(seed);
  for (let i = 0; i < lattice.length; i++) lattice[i] = random();
  const out = new Float32Array(n * n);
  const ix = new Int32Array(n), jx = new Int32Array(n), wx = new Float32Array(n);
  for (let x = 0; x < n; x++) {
    const u = (x / n) * freq, i = Math.floor(u), f = u - i;
    ix[x] = i % freq; jx[x] = (i + 1) % freq; wx[x] = f * f * (3 - 2 * f);
  }
  for (let y = 0; y < n; y++) {
    const v = (y / n) * freqY, r = Math.floor(v), f = v - r, w = f * f * (3 - 2 * f);
    const a = (r % freqY) * freq, b = ((r + 1) % freqY) * freq, row = y * n;
    for (let x = 0; x < n; x++) {
      const i = ix[x], j = jx[x], t = wx[x];
      const p = lattice[a + i] + (lattice[a + j] - lattice[a + i]) * t;
      const q = lattice[b + i] + (lattice[b + j] - lattice[b + i]) * t;
      out[row + x] = p + (q - p) * w;
    }
  }
  return out;
}

export function fbmField(n, freq, octaves, seed, gain = 0.5, stretch = 1) {
  const out = new Float32Array(n * n);
  let amp = 1, total = 0, f = freq;
  for (let o = 0; o < octaves && f <= n / 2; o++) {
    const layer = valueField(n, f, seed + o * 101, Math.max(1, Math.round(f * stretch)));
    for (let i = 0; i < out.length; i++) out[i] += amp * layer[i];
    total += amp;
    amp *= gain;
    f *= 2;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

// Cellular field: distance to the nearest point, gap to the second, and a
// stable random number per cell. With `facets`, also a plane tilted at random
// across each cell, about -0.7..0.7: broken faces rather than rounded ones.
export function cellField(n, cells, seed, jitter = 0.9, facets = false) {
  const tilt = facets ? new Float32Array(n * n) : null;
  const near = new Float32Array(n * n), gap = new Float32Array(n * n), id = new Float32Array(n * n);
  const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells), pr = new Float32Array(cells * cells);
  const random = rng(seed);
  for (let i = 0; i < px.length; i++) {
    px[i] = 0.5 + (random() - 0.5) * jitter;
    py[i] = 0.5 + (random() - 0.5) * jitter;
    pr[i] = random();
  }
  for (let y = 0; y < n; y++) {
    const v = ((y + 0.5) / n) * cells, cy = Math.floor(v);
    for (let x = 0; x < n; x++) {
      const u = ((x + 0.5) / n) * cells, cx = Math.floor(u);
      let d1 = 9, d2 = 9, who = 0, ox = 0, oy = 0;
      for (let r = -1; r <= 1; r++) {
        const yy = cy + r, row = (yy < 0 ? yy + cells : yy >= cells ? yy - cells : yy) * cells;
        for (let c = -1; c <= 1; c++) {
          const xx = cx + c, k = row + (xx < 0 ? xx + cells : xx >= cells ? xx - cells : xx);
          const dx = xx + px[k] - u, dy = yy + py[k] - v, d = dx * dx + dy * dy;
          if (d < d1) { d2 = d1; d1 = d; who = k; ox = dx; oy = dy; } else if (d < d2) d2 = d;
        }
      }
      const i = y * n + x;
      near[i] = Math.sqrt(d1);
      gap[i] = Math.sqrt(d2) - near[i];
      id[i] = pr[who];
      if (facets) tilt[i] = ox * Math.cos(pr[who] * 251) + oy * Math.sin(pr[who] * 251);
    }
  }
  return { near, gap, id, tilt };
}

// Short strokes stamped into height and tone fields: grass blades, leaf litter.
export function stampStrokes(n, count, seed, { length, width, curl = 0, height, tone, lift = 1 }) {
  const random = rng(seed);
  for (let k = 0; k < count; k++) {
    let x = random() * n, y = random() * n, a = random() * Math.PI * 2;
    const len = random.range(length[0], length[1]), w = random.range(width[0], width[1]);
    const h = random.range(0.35, 1) * lift, t = random();
    const bend = (random() - 0.5) * curl;
    for (let q = 0; q < len; q++) {
      const p = q / len, r = Math.max(0.5, w * (1 - p * 0.7));
      const R = Math.ceil(r);
      for (let j = -R; j <= R; j++) {
        for (let i = -R; i <= R; i++) {
          if (i * i + j * j > r * r) continue;
          const o = wrap(Math.round(y) + j, n) * n + wrap(Math.round(x) + i, n);
          const v = h * (0.45 + 0.55 * p);
          if (v > height[o]) { height[o] = v; tone[o] = t; }
        }
      }
      x += Math.cos(a); y += Math.sin(a);
      a += bend;
    }
  }
}

export const mix3 = (a, b, t, out) => {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
};
export const hex = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

// Fill one layer of the packed pair: colour + height, normal + roughness + cavity.
// `shade(i, out)` returns via out: [r, g, b, height, roughness] with rgb 0..255.
export function packLayer(n, colour, detail, layer, bump, shade) {
  const base = layer * n * n * 4, height = new Float32Array(n * n), out = [0, 0, 0, 0, 0];
  for (let i = 0; i < n * n; i++) {
    shade(i, out);
    const o = base + i * 4;
    colour[o] = out[0]; colour[o + 1] = out[1]; colour[o + 2] = out[2];
    colour[o + 3] = Math.max(0, Math.min(255, out[3] * 255));
    height[i] = out[3];
    detail[o + 2] = Math.max(0, Math.min(255, out[4] * 255));
  }
  for (let y = 0; y < n; y++) {
    const up = ((y + n - 1) % n) * n, dn = ((y + 1) % n) * n, row = y * n;
    for (let x = 0; x < n; x++) {
      const l = (x + n - 1) % n, r = (x + 1) % n;
      const dx = (height[row + r] - height[row + l]) * bump, dy = (height[dn + x] - height[up + x]) * bump;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1), o = base + (row + x) * 4;
      detail[o] = 127.5 - dx * inv * 127.5;
      detail[o + 1] = 127.5 - dy * inv * 127.5;
      const mean = (height[row + l] + height[row + r] + height[up + x] + height[dn + x]) / 4;
      detail[o + 3] = Math.max(0, Math.min(255, 255 * (0.86 + (height[row + x] - mean) * bump * 0.5)));
    }
  }
}
