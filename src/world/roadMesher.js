// Growing geometry buffers for the hard surfaces along the road. One builder
// per road chunk; every element shares the hardscape material, so a chunk of
// kerbs, rails, posts, walls and signs is a single draw call.
import * as THREE from 'three';
import { HARD } from './roadLayers.js';

export { HARD };

// Metres covered by one repeat of each layer, [u, v].
export const TILE = {
  [HARD.concrete]: [3.6, 3.6], [HARD.slab]: [5, 5], [HARD.paving]: [1.2, 1.2], [HARD.lid]: [2.4, 2.4],
  [HARD.stone]: [2.6, 2.6], [HARD.steel]: [4, 4], [HARD.lining]: [4, 4], [HARD.signs]: [1, 1],
  [HARD.diamond]: [2.5, 2.5], [HARD.rail]: [4, 1.4], [HARD.rock]: [3, 3],
};

// Added to the layer of a wall that holds back earth: the fine shader then stains it below
// its drains and along its foot, v being metres above that. Far above the number of any layer.
// The glow of such a face, which has none, says how far below its coping a vertex lies: `below`.
export const HOLDS = 64;
// Added to concrete that was cast in place without earth behind it, like the tunnel portals:
// it gets the marks of the formwork, as a concrete wall with HOLDS does, but no drains.
export const CAST = 32;
for (const layer of [HARD.concrete, HARD.stone, HARD.diamond]) TILE[layer + HOLDS] = TILE[layer];
TILE[HARD.concrete + CAST] = TILE[HARD.concrete];
export const below = (metres) => Math.max(0, metres) / 2; // 0 to 16 m, as the glow for style()

const ONE = [1, 1];

export class Mesher {
  constructor(sun) {
    this.sun = sun; // unit vector towards it
    this.p = []; this.n = []; this.uv = []; this.tint = []; this.light = [];
    this.index = []; this.near = []; this.far = []; // triangles drawn always, from near, from afar
    this.close = []; // small ones that are drawn only right beside the road user
    this.run = this.index;
    this.count = 0;
    this.layer = 0;
    this.rgb = [1, 1, 1];
    this.lit = [1, 1, 0, 0]; // sun, sky, lamp irradiance / 4, glow / 8
    this.lightAt = null;     // optional (x, y, z, nx, ny, nz, out) baked light
    this.shade = [];         // triangles drawn in shadow passes only
    this.solid = this.sealed = false;
  }

  // Whether what follows throws its own shadow. Only what reads as a shadow should,
  // and anything finely shaped is better stood in for by a screen. Faces the sun
  // falls on are left out, unless `lit` asks for them to seal an open shell.
  casts(on = true, lit = false) { this.solid = on; this.sealed = on && lit; return this; }

  // Where the triangles that follow belong: 'close', 'near', 'far', or in every view.
  only(run = null) { this.run = run ? this[run] : this.index; return this; }

  // The surface between two lines of vertices along the road: every row of it from
  // near, only the rows marked `far` from afar. Vertices may coincide, or be missing (-1).
  ribbon(a, b, rows, flip, far = true) {
    const put = (run, i, j) => {
      const p = a[i], q = b[i], r = b[j], s = a[j];
      if (p < 0 || q < 0 || r < 0 || s < 0) return;
      const face = (u, v, w) => {
        if (u === v || v === w || u === w) return;
        if (flip) run.push(u, w, v); else run.push(u, v, w);
        if (run === this.near && this.solid && this.lee(u)) this.shade.push(u, v, w);
      };
      face(p, q, r);
      face(p, r, s);
    };
    for (let i = 0; i + 1 < rows.length; i++) put(this.near, i, i + 1);
    if (!far) return;
    for (let i = 1, last = 0; i < rows.length; i++) if (rows[i].far || i === rows.length - 1) { put(this.far, last, i); last = i; }
  }

  // A sheet nobody sees, up from two feet to two heights: the shadow of a rail,
  // a post or a wall. Points are [x, y, z].
  screen(a, b, c, d) {
    const i = this.count;
    for (const q of [a, b, c, d]) this.point(q);
    this.shade.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  // Shadow of an upright pole, turned square to the sun.
  pole(x, y, z, r, height) {
    const k = r / Math.hypot(this.sun.x, this.sun.z), ox = -this.sun.z * k, oz = this.sun.x * k;
    this.screen([x - ox, y, z - oz], [x + ox, y, z + oz], [x + ox, y + height, z + oz], [x - ox, y + height, z - oz]);
  }
  point([x, y, z]) {
    this.p.push(x, y, z); this.n.push(0, 0, 0); this.uv.push(0, 0); this.tint.push(0, 0, 0, 0); this.light.push(0, 0, 0, 0);
    return this.count++;
  }

  style(layer, rgb = null, glow = 0) {
    this.layer = layer;
    this.rgb = rgb ?? [1, 1, 1];
    this.glow = glow;
    return this;
  }

  vertex(x, y, z, nx, ny, nz, u, v) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    const t = TILE[this.layer] ?? ONE;
    this.uv.push(u / t[0], v / t[1]);
    this.tint.push(this.rgb[0] * 127.5, this.rgb[1] * 127.5, this.rgb[2] * 127.5, this.layer);
    if (this.lightAt) this.lightAt(x, y, z, nx, ny, nz, this.lit);
    this.light.push(this.lit[0] * 255, this.lit[1] * 255, Math.min(255, this.lit[2] * 255), Math.min(255, (this.glow ?? 0) * 31.875));
    return this.count++;
  }

  tri(a, b, c) {
    this.run.push(a, b, c);
    if (this.solid && this.lee(a)) this.shade.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.run.push(a, b, c, a, c, d);
    if (this.solid && this.lee(a)) this.shade.push(a, b, c, a, c, d);
  }
  // Turned away from the sun, so casting without darkening its own lit side.
  lee(i) { return this.sealed || this.n[i * 3] * this.sun.x + this.n[i * 3 + 1] * this.sun.y + this.n[i * 3 + 2] * this.sun.z < 0; }

  // Flat quad from four corners (counter-clockwise seen from the front).
  face(a, b, c, d, u = null, v = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = 1 / (Math.hypot(nx, ny, nz) || 1);
    nx *= l; ny *= l; nz *= l;
    const w = u ?? [0, Math.hypot(ux, uy, uz)], h = v ?? [0, Math.hypot(vx, vy, vz)];
    const i = this.vertex(...a, nx, ny, nz, w[0], h[0]);
    this.vertex(...b, nx, ny, nz, w[1], h[0]);
    this.vertex(...c, nx, ny, nz, w[1], h[1]);
    this.vertex(...d, nx, ny, nz, w[0], h[1]);
    this.quad(i, i + 1, i + 2, i + 3);
  }

  // Box in a frame: origin o, unit axes x, y, z, half sizes.
  box(o, x, y, z, hx, hy, hz, skip = '') {
    const at = (i, j, k) => [
      o[0] + x[0] * hx * i + y[0] * hy * j + z[0] * hz * k,
      o[1] + x[1] * hx * i + y[1] * hy * j + z[1] * hz * k,
      o[2] + x[2] * hx * i + y[2] * hy * j + z[2] * hz * k,
    ];
    if (!skip.includes('z')) {
      this.face(at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1));
      this.face(at(1, -1, -1), at(-1, -1, -1), at(-1, 1, -1), at(1, 1, -1));
    }
    if (!skip.includes('x')) {
      this.face(at(1, -1, 1), at(1, -1, -1), at(1, 1, -1), at(1, 1, 1));
      this.face(at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1));
    }
    this.face(at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1));
    if (!skip.includes('b')) this.face(at(-1, -1, -1), at(1, -1, -1), at(1, -1, 1), at(-1, -1, 1));
  }

  // Upright cylinder.
  post(x, y, z, r, height, sides = 8, cap = true) {
    const start = this.count;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      this.vertex(x + c * r, y, z + s * r, c, 0, s, a * r, 0);
      this.vertex(x + c * r, y + height, z + s * r, c, 0, s, a * r, height);
    }
    for (let i = 0; i < sides; i++) this.quad(start + i * 2 + 1, start + i * 2 + 3, start + i * 2 + 2, start + i * 2);
    if (!cap) return this;
    const m = this.vertex(x, y + height + r * 0.35, z, 0, 1, 0, 0, 0);
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      this.vertex(x + Math.cos(a) * r, y + height, z + Math.sin(a) * r, Math.cos(a) * 0.5, 0.86, Math.sin(a) * 0.5, Math.cos(a) * r, Math.sin(a) * r);
    }
    for (let i = 0; i < sides; i++) this.tri(m, m + 2 + i, m + 1 + i);
    return this;
  }

  get empty() { return this.index.length + this.near.length + this.close.length === 0; }

  geometry(tint = 'tint') {
    const g = new THREE.BufferGeometry(), clampByte = (v) => (v < 0 ? 0 : v > 255 ? 255 : v + 0.5);
    const fill = (source, Type, scale) => {
      const out = new Type(source.length);
      if (scale) for (let i = 0; i < out.length; i++) out[i] = source[i] * scale;
      else for (let i = 0; i < out.length; i++) out[i] = clampByte(source[i]);
      return out;
    };
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(fill(this.n, Int16Array, 32767), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute(tint, new THREE.BufferAttribute(fill(this.tint, Uint8Array), 4));
    g.setAttribute('light', new THREE.BufferAttribute(fill(this.light, Uint8Array), 4, true));
    g.computeBoundingSphere();
    return g; // the index is left to roadShade.js
  }
}
