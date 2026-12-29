// The harbour's surfaces: one texture array of colour and chip depth, one of
// normal, roughness and cavity. Layer numbers are LAYER in kit.js.
//   colour.a  how readily rust or bare material shows there (0 never); on MESH, coverage
import * as THREE from 'three';
import { cellField, fbmField, valueField } from '../roadPixels.js';
import { rng } from '../../core/math.js';
import { LAYER } from './kit.js';

const N = 512, TAU = Math.PI * 2;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ramp = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// All the pixels. Takes a while, so it normally runs in painter.js, off the main thread.
export function surfacePixels() {
  const colour = new Uint8Array(N * N * 4 * LAYER.SIGN), detail = new Uint8Array(N * N * 4 * LAYER.SIGN);
  const A = fbmField(N, 4, 5, 301, 0.55), B = fbmField(N, 14, 4, 302, 0.55), C = fbmField(N, 48, 3, 303, 0.6), D = fbmField(N, 104, 2, 310, 0.6);
  const S = valueField(N, 90, 304, 2), S2 = valueField(N, 34, 305, 3), G = valueField(N, 256, 306), W = valueField(N, 150, 307, 5);
  const beads = cellField(N, 40, 308), spangle = cellField(N, 20, 309), zinc = cellField(N, 58, 311);
  const height = new Float32Array(N * N), out = [0, 0, 0, 0, 0, 0];

  // paint(x, y, i, out): out = r, g, b (0..255 sRGB), height 0..1, roughness, chip.
  const layer = (index, bump, paint) => {
    const base = index * N * N * 4;
    for (let y = 0, i = 0; y < N; y++) {
      for (let x = 0; x < N; x++, i++) {
        paint(x, y, i, out);
        const o = base + i * 4;
        colour[o] = Math.min(255, Math.max(0, out[0])); colour[o + 1] = Math.min(255, Math.max(0, out[1])); colour[o + 2] = Math.min(255, Math.max(0, out[2]));
        colour[o + 3] = clamp01(out[5]) * 255;
        height[i] = out[3];
        detail[o + 2] = clamp01(out[4]) * 255;
      }
    }
    for (let y = 0; y < N; y++) {
      const up = ((y + N - 1) % N) * N, dn = ((y + 1) % N) * N, row = y * N;
      for (let x = 0; x < N; x++) {
        const l = row + ((x + N - 1) % N), r = row + ((x + 1) % N), h = height[row + x];
        const dx = (height[r] - height[l]) * bump, dy = (height[dn + x] - height[up + x]) * bump;
        const k = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), o = base + (row + x) * 4;
        detail[o] = 127.5 - dx * k; detail[o + 1] = 127.5 - dy * k;
        const mean = (height[l] + height[r] + height[up + x] + height[dn + x]) * 0.25;
        detail[o + 3] = clamp01(0.92 + (h - mean) * bump * 0.45) * 255;
      }
    }
  };
  const set = (o, r, g, b, h, rough, chip = 0) => { o[0] = r; o[1] = g; o[2] = b; o[3] = h; o[4] = rough; o[5] = chip; };
  // Paint lets go in small ragged flakes that keep company in a few spots; the rest stays sound.
  const chipAt = (i) => {
    const spot = ramp(0.5, 0.7, B[i] * 0.65 + A[i] * 0.35);
    return clamp01(0.3 + (C[i] * 0.45 + D[i] * 0.55 - 0.5) * (1 + 1.5 * spot) + 0.46 * spot);
  };

  layer(LAYER.PLAIN, 1.2, (x, y, i, o) => {
    const v = 247 - 10 * (A[i] - 0.5) - 14 * Math.max(0, S[i] - 0.62) - 6 * C[i];
    set(o, v, v - 1, v - 3, 0.5 + 0.03 * C[i], 0.24 + 0.22 * A[i] + 0.1 * S2[i], chipAt(i) * 0.5);
  });
  layer(LAYER.PAINT, 1.1, (x, y, i, o) => {
    const chip = chipAt(i), v = 236 + 16 * (B[i] - 0.5) - 16 * Math.max(0, S2[i] - 0.6);
    set(o, v, v - 2, v - 5, 0.5 - 0.1 * ramp(0.6, 0.75, chip) + 0.05 * C[i], 0.44 + 0.22 * B[i], chip);
  });
  layer(LAYER.CORR, 7, (x, y, i, o) => {
    const wave = 0.5 + 0.5 * Math.cos((x / N) * 16 * TAU);
    const lap = y < 5 ? 1 : 0, seam = x < 3 ? 1 : 0;
    // Fixing screws on every fourth ridge, with a run of rust below each.
    const sx = ((x + 64) % 128) - 64, sy = y % 256, near = Math.abs(sx) < 4;
    const screw = near && Math.abs(sy - 200) < 4 ? 1 : 0, run = near && sy < 200 ? Math.max(0, 1 - (200 - sy) / 130) : 0;
    const v = 214 + 26 * wave + 18 * (B[i] - 0.5) - 70 * lap - 40 * seam - 80 * screw - 20 * Math.max(0, S2[i] - 0.55);
    set(o, v, v - 1, v - 3, wave * 0.55 + 0.3 * lap + 0.4 * screw, 0.42 + 0.2 * B[i], clamp01(chipAt(i) * 0.65 + S[i] * 0.3 + 0.25 * run + 0.2 * lap));
  });
  layer(LAYER.GALV, 1.6, (x, y, i, o) => {
    const v = 178 + 15 * (zinc.id[i] - 0.5) + 22 * (B[i] - 0.5) - 14 * S2[i];
    set(o, v, v + 2, v + 3, 0.5 + 0.06 * C[i], 0.38 + 0.2 * B[i] + 0.09 * zinc.id[i], chipAt(i) * 0.82);
  });
  layer(LAYER.RUST, 5, (x, y, i, o) => {
    const t = clamp01((B[i] - 0.5) * 2.6 + 0.5), k = 0.7 + 0.6 * C[i];
    set(o, (92 + 66 * t) * k, (50 + 38 * t) * k, (32 + 18 * t) * k, C[i], 0.88);
  });
  const plank = Array.from({ length: 8 }, (_, k) => rng(900 + k)());
  layer(LAYER.WOOD, 4, (x, y, i, o) => {
    const k = Math.floor(x / 64), e = Math.min(x % 64, 63 - (x % 64)), gap = 1 - ramp(0, 3.5, e);
    const grain = W[(y * N + ((x + k * 97) % N)) | 0], knot = ramp(0.7, 0.8, B[i]);
    const nail = Math.abs(e - 14) < 2 && (Math.abs((y % 256) - 20) < 2) ? 1 : 0;
    const t = 0.3 * plank[k] + 0.75 * grain, d = (1 - 0.82 * gap) * (1 - 0.4 * nail) * (1 - 0.35 * knot);
    set(o, (108 + 62 * t) * d, (97 + 56 * t) * d, (81 + 47 * t) * d, (1 - gap) * 0.7 + 0.22 * grain, 0.8);
  });
  layer(LAYER.CONCRETE, 3.2, (x, y, i, o) => {
    const joint = Math.max(1 - ramp(0, 3, Math.min(x, N - x)), 1 - ramp(0, 3, Math.min(y, N - y)));
    const pore = ramp(0.84, 0.93, G[i]) * ramp(0.45, 0.6, B[i]);
    const v = 176 + 46 * (A[i] - 0.5) + 28 * (B[i] - 0.5) + 14 * (C[i] - 0.5) - 26 * Math.max(0, S2[i] - 0.55) - 44 * joint - 40 * pore;
    set(o, v + 1, v - 2, v - 10, 0.6 - 0.3 * joint - 0.4 * pore + 0.12 * C[i], 0.86 + 0.1 * B[i]);
  });
  const strands = [[14, 9, 0.9], [-11, 16, 0.2], [17, -6, 0.55], [5, 21, 0.75], [-19, 4, 0.4]];
  layer(LAYER.NET, 5, (x, y, i, o) => {
    let h = 0;
    for (let k = 0; k < strands.length; k++) {
      const [fx, fy, p] = strands[k];
      const phase = ((fx * x + fy * y) / N + p) * TAU + (k & 1 ? 13 : -11) * (A[i] - 0.5) + (k - 2) * 5 * (B[i] - 0.5);
      const line = 1 - Math.abs(Math.sin(phase * 0.5)) * 2.6;
      if (line > 0) h = Math.max(h, line * (0.45 + 0.55 * ((k * 0.37 + A[(i + k * 9001) % (N * N)] * 1.6) % 1)));
    }
    const v = 78 + 176 * h + 34 * (G[i] - 0.5);
    set(o, v, v, v, h, 0.9);
  });
  layer(LAYER.ROPE, 5, (x, y, i, o) => {
    const h = Math.abs(Math.sin(Math.PI * ((3 * x) / N + (2 * y) / N))), hair = G[(i * 7) % (N * N)];
    const v = 120 + 118 * Math.sqrt(h) + 22 * (hair - 0.5);
    set(o, v, v - 3, v - 8, h, 0.88);
  });
  layer(LAYER.TARP, 3.2, (x, y, i, o) => {
    const fold = 1 - Math.min(1, Math.abs(A[i] - 0.5) * 9), small = 1 - Math.min(1, Math.abs(B[i] - 0.5) * 7);
    const weave = ((x >> 1) + (y >> 1)) & 1, v = 224 + 22 * fold - 14 * small + 6 * weave - 22 * Math.max(0, A[i] - 0.6);
    set(o, v, v, v, 0.5 * fold + 0.25 * small, 0.36 + 0.16 * B[i]);
  });
  layer(LAYER.CRATE, 6, (x, y, i, o) => {
    const u = x / N, v = y / N, rib = Math.min(Math.abs(u - 0.03), Math.abs(u - 0.27), Math.abs(u - 0.5), Math.abs(u - 0.73), Math.abs(u - 0.97));
    const lip = v > 0.84 ? 1 : 0, foot = v < 0.07 ? 1 : 0, solid = Math.max(lip, foot, rib < 0.026 ? 1 : 0);
    const bars = Math.floor(v * 9) & 1, hand = Math.abs(u - 0.5) < 0.13 && v > 0.62 && v < 0.78 ? 1 : 0;
    const h = hand ? 0 : solid ? 1 : bars ? 0.62 : 0.4, d = hand ? 0.22 : solid ? 1 : bars ? 0.86 : 0.42;
    const t = (236 + 18 * (B[i] - 0.5) - 26 * Math.max(0, S2[i] - 0.6)) * d;
    set(o, t, t, t, h, 0.4 + 0.2 * B[i]);
  });
  layer(LAYER.FOAM, 3, (x, y, i, o) => {
    const v = y / N, line = Math.abs(v - 0.76) < 0.012 ? 1 : 0, bead = ramp(0, 0.35, beads.gap[i]);
    const dirt = 0.35 * ramp(0.35, 0, v) * ramp(0.4, 0.7, B[i]), t = (238 + 8 * bead) * (1 - 0.45 * line) * (1 - dirt);
    set(o, t, t, t - 4, 0.5 + 0.06 * bead - line * 0.6 + (v > 0.76 ? 0.2 : 0), 0.7);
  });
  layer(LAYER.TILES, 3, (x, y, i, o) => {
    const px = (x * 12) / N, py = (y * 12) / N, fx = px % 1, fy = py % 1;
    const e = Math.min(fx, 1 - fx, fy, 1 - fy), grout = 1 - ramp(0.02, 0.07, e), id = spangle.id[(((py | 0) * 42 + 20) * N + (px | 0) * 42 + 20) % (N * N)];
    const t = 226 + 20 * (id - 0.5) - 10 * S2[i];
    set(o, t - 86 * grout, t - 86 * grout, t - 90 * grout, 1 - grout, 0.2 + 0.6 * grout);
  });
  layer(LAYER.RUBBER, 5, (x, y, i, o) => {
    const block = (x % 64) < 52 && (y % 128) < 112 ? 1 : 0, dust = 26 * ramp(0.45, 0.75, B[i]), v = 30 + 9 * block + dust + 8 * (C[i] - 0.5);
    set(o, v + 1, v, v - 2, block * 0.8, 0.82);
  });
  layer(LAYER.DECK, 3, (x, y, i, o) => {
    const a = (x + y) % 32, b = (x - y + N) % 32, stud = a < 9 && b < 25 && b > 6 ? 1 : 0;
    const scuff = ramp(0.5, 0.86, B[i] * 0.6 + C[i] * 0.4), v = 222 + 10 * stud - 26 * scuff - 26 * Math.max(0, A[i] - 0.52) * 2;
    set(o, v, v - 1, v - 5, 0.4 + 0.3 * stud, 0.55 + 0.2 * scuff, chipAt(i) * 0.75);
  });
  layer(LAYER.GLASS, 0.6, (x, y, i, o) => {
    // Darker at the foot, where one sees in; lighter above, where one sees the sky.
    const v = y / N, t = 0.7 + 1.5 * ramp(0.25, 1, v + 0.3 * (A[i] - 0.5)), dirt = 30 * ramp(0.2, 0, v) * B[i];
    set(o, 32 * t + dirt, 42 * t + dirt, 48 * t + dirt, 0.5, 0.05 + 0.22 * ramp(0.12, 0, v));
  });
  layer(LAYER.SHUTTER, 6, (x, y, i, o) => {
    const f = ((y * 13) / N) % 1, h = Math.sin(f * Math.PI), groove = f < 0.1 ? 1 : 0;
    const v = 214 + 22 * h - 110 * groove - 24 * Math.max(0, S2[i] - 0.55) + 14 * (B[i] - 0.5);
    set(o, v, v, v - 2, h * 0.8, 0.45 + 0.2 * B[i], clamp01(chipAt(i) * 0.7 + S[i] * 0.35));
  });

  // Silver fish packed in ice, laid the same way more or less.
  const fr = new Float32Array(N * N), fg = new Float32Array(N * N), fb = new Float32Array(N * N), fh = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { const v = 150 + 90 * beads.id[i] * ramp(0, 0.3, beads.gap[i]); fr[i] = v * 0.9; fg[i] = v * 0.97; fb[i] = v; }
  const random = rng(77);
  for (let k = 0; k < 230; k++) {
    const cx = random() * N, cy = random() * N, a = (random() - 0.5) * 0.7 + (random() < 0.5 ? 0 : Math.PI), L = random.range(44, 62), H = random.range(9, 13), red = random() < 0.12;
    const c = Math.cos(a), s = Math.sin(a), lift = 0.3 + 0.7 * (k / 230);
    for (let j = -L; j <= L; j++) {
      for (let q = -H * 1.5; q <= H * 1.5; q++) {
        const u = j / L, body = u > -0.72 ? Math.sqrt(Math.max(0, 1 - ((u - 0.12) / 0.88) ** 2)) : 0.3 + (-0.72 - u) * 3.6;
        const w = q / H;
        if (Math.abs(w) > body) continue;
        const x = (Math.round(cx + j * c - q * s) + N * 2) % N, y = (Math.round(cy + j * s + q * c) + N * 2) % N, i = y * N + x;
        const back = ramp(-0.1, 0.85, w / Math.max(body, 0.1)), eye = (u - 0.8) ** 2 * 40 + (w - 0.12) ** 2 * 6 < 0.12;
        const shine = 0.8 + 0.35 * Math.sin(j * 0.9) * 0.2 + 0.15 * (1 - Math.abs(w));
        fr[i] = eye ? 12 : (red ? 196 : 188 - 128 * back) * shine; fg[i] = eye ? 12 : (red ? 92 : 196 - 112 * back) * shine; fb[i] = eye ? 14 : (red ? 78 : 200 - 94 * back) * shine;
        fh[i] = lift + 0.4 * Math.sqrt(Math.max(0, 1 - (w / Math.max(body, 0.1)) ** 2));
      }
    }
  }
  layer(LAYER.FISH, 4, (x, y, i, o) => set(o, fr[i], fg[i], fb[i], fh[i] * 0.7, 0.2));

  // Fishing net, drawn as coverage so distance thins it instead of breaking it up.
  layer(LAYER.MESH, 2, (x, y, i, o) => {
    const wob = 0.18 * (A[i] - 0.5) * 6, u = (x * 14) / N + wob, v = (y * 14) / N;
    const a = Math.abs((((u + v) % 1) + 1) % 1 - 0.5), b = Math.abs((((u - v) % 1) + 1) % 1 - 0.5), d = Math.min(a, b);
    const knot = Math.hypot(a, b) < 0.13 ? 1 : 0, cover = Math.max(1 - ramp(0.035, 0.085, d), knot), t = 205 + 40 * (B[i] - 0.5);
    set(o, t, t, t, cover, 0.9, cover);
  });
  return { colour, detail };
}

function finish(texture, anisotropy, srgb) {
  texture.format = THREE.RGBAFormat;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  return texture;
}

// The pair of arrays, filled in as soon as the worker has painted them.
export function surfaceTextures(anisotropy) {
  const colour = finish(new THREE.DataArrayTexture(null, N, N, LAYER.SIGN), anisotropy, true), detail = finish(new THREE.DataArrayTexture(null, N, N, LAYER.SIGN), anisotropy, false);
  const deliver = (pixels) => {
    colour.image.data = pixels.colour; detail.image.data = pixels.detail;
    colour.needsUpdate = detail.needsUpdate = true;
  };
  if (typeof Worker === 'undefined') deliver(surfacePixels());
  else {
    const worker = new Worker(new URL('./painter.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { worker.terminate(); deliver(data); };
    worker.onerror = () => { worker.terminate(); deliver(surfacePixels()); };
    worker.postMessage(0);
  }
  return [colour, detail];
}

// Four unrelated blotch fields, for weathering that never lines up with the tiles.
export function macroTexture() {
  const n = 256, data = new Uint8Array(n * n * 4);
  [[3, 5, 401], [5, 5, 402], [8, 4, 403], [16, 3, 404]].forEach(([freq, octaves, seed], c) => {
    const f = fbmField(n, freq, octaves, seed, 0.55);
    for (let i = 0; i < f.length; i++) data[i * 4 + c] = clamp01((f[i] - 0.5) * 1.9 + 0.5) * 255;
  });
  const texture = finish(new THREE.DataTexture(data, n, n), 4, false);
  texture.needsUpdate = true;
  return texture;
}
