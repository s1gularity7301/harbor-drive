// The plain version of the town: a mesher that takes its surfaces from the picture sheet
// and writes one small vertex, the material that draws it with a single lookup, and the
// flat pieces of a front. The weak tiers see nothing else; the strong ones see it far away
// and in the car's paint.
import * as THREE from 'three';
import { now } from '../../core/daytime.js';
import { liteMaterial } from '../../fx/lite.js';
import { L, Mesher, S } from './mesher.js';
import { LAMP, lampAt, roomLight, shine } from './evening.js';

const GROUND = new Set([L.asphalt, L.slab, L.granite, L.dirt]);
const hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
// Runs up and down again, so that a surface may go on for ever without a seam.
const wave = (v) => { const t = Math.abs(v) % 2; return t > 1 ? 2 - t : t; };

export class PlainMesher extends Mesher {
  constructor(sheet, capacity = 4096) {
    super(capacity);
    this.sheet = sheet;
    this.plain = true;
    this.lift = 0;     // 1: lies flat on a wall and is drawn over it
    this.patch = null; // surface used instead of the layer's own
    this.columns = 0;  // widest piece of an upright face, for shadows kept at the corners
    this.fixed = false;
    this.loose = false; // the picture is laid by whoever draws the face
  }

  vertex(x, y, z, nx, ny, nz, u, v, ao) {
    const i = super.vertex(x, y, z, nx, ny, nz, u, v, ao);
    this.E[i * 4 + 3] = this.lift;
    this.N[i * 4 + 3] = this.fixed ? 1 : 0; // 1: u and v already point into the sheet
    return i;
  }

  // Lays the picture of a surface over the vertices from i on, 1:1 while it is large enough.
  fit(i, n) {
    const { U, N } = this, layer = this.T[i * 4 + 3];
    if (layer === L.sign || N[i * 4 + 3]) return;
    const q = this.sheet.surface(this.patch ?? layer);
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (let k = i; k < i + n; k++) { const u = U[k * 2], v = U[k * 2 + 1]; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    for (let k = i; k < i + n; k++) {
      N[k * 4 + 3] = 1;
      if (!q) { U[k * 2] = this.sheet.spot[0]; U[k * 2 + 1] = this.sheet.spot[1]; continue; }
      const [a, b, c, d] = q.rect;
      if (GROUND.has(layer)) { U[k * 2] = a + (c - a) * wave(U[k * 2] / q.mw); U[k * 2 + 1] = b + (d - b) * wave(U[k * 2 + 1] / q.mh); continue; }
      const whole = this.patch !== null, su = whole ? 1 : Math.min(1, (u1 - u0) / q.mw), sv = whole ? 1 : Math.min(1, (v1 - v0) / q.mh), r = hash(u0, v1);
      let t = (U[k * 2] - u0) / (u1 - u0 || 1);
      if (r > 0.5) t = 1 - t;
      // What stands on the ground shows the dirty foot, everything else hangs from its top edge.
      U[k * 2] = a + (c - a) * (((r * 7.31) % 1) * (1 - su) + t * su);
      U[k * 2 + 1] = b + (d - b) * ((v0 < 0.75 ? 0 : 1 - sv) + ((U[k * 2 + 1] - v0) / (v1 - v0 || 1)) * sv);
    }
  }

  quad(a, b, c, d) {
    super.quad(a, b, c, d);
    if (!this.loose && this.count - a === 4) this.fit(a, 4);
  }

  triangle(a, b, c, uv) { super.triangle(a, b, c, uv); this.fit(this.count - 3, 3); }

  front(x0, y0, x1, y1, z) {
    const n = this.columns ? Math.ceil((x1 - x0) / this.columns) : 1;
    if (n < 2) { super.front(x0, y0, x1, y1, z); return; }
    super.front(x0, y0, x1, y1, z);
    // Cut the face just made into columns that share its picture.
    const i = this.count - 4, { U } = this, u0 = U[i * 2], u1 = U[i * 2 + 2], v0 = U[i * 2 + 1], v1 = U[i * 2 + 5], { uo, vo, low, ao } = this;
    this.count -= 4; this.indexCount -= 6;
    this.uo = this.vo = 0; this.fixed = this.loose = true;
    let before = -1;
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = x0 + (x1 - x0) * t, u = u0 + (u1 - u0) * t, at = this.vertex(x, y0, z, 0, 0, 1, u, v0, low);
      this.vertex(x, y1, z, 0, 0, 1, u, v1, ao);
      if (before >= 0) this.quad(before, at, at + 1, before + 1);
      before = at;
    }
    this.uo = uo; this.vo = vo; this.fixed = this.loose = false;
  }

  // Round things: fewer sides, their picture is only a tone.
  lathe(x, z, profile, sides = 8, cap = true) { this.loose = true; super.lathe(x, z, profile, Math.min(sides, 6), cap); this.loose = false; }
  tube(a, b, r, sides = 5, r2 = r) { this.loose = true; super.tube(a, b, r, Math.min(sides, 3), r2); this.loose = false; }
  ball(x, y, z, rx, ry, rz, sides = 8, rows = 5) { this.loose = true; super.ball(x, y, z, rx, ry, rz, Math.min(sides, 6), Math.min(rows, 3)); this.loose = false; }
  ring(x, y, z, R, r, sides, tube) { this.loose = true; super.ring(x, y, z, R, r, Math.min(sides, 8), Math.min(tube, 2)); this.loose = false; }

  // ---- pictures ------------------------------------------------------------
  picture(rect, x0, y0, x1, y1, z, glow = 0, tint = 0xffffff) { this.loose = true; super.picture(this.sheet.sign(rect), x0, y0, x1, y1, z, glow, tint); this.loose = false; }
  plate(x, y, z, r, sides = 8, rect = null) { this.loose = true; super.plate(x, y, z, r, Math.min(sides, r > 0.3 ? 16 : 8), rect && this.sheet.sign(rect)); this.loose = false; }
  rect(r) { return this.sheet.sign(r); }

  // Named picture lying on a wall. `flip` turns it left to right for variety.
  decal(name, x0, y0, x1, y1, z = 0.012, { flip = false, glow = 0, tint = 0xffffff } = {}) {
    let q = typeof name === 'string' ? this.sheet.picture(name) : this.sheet.sign(name);
    if (flip) q = [q[2], q[1], q[0], q[3]];
    const { uo, vo } = this;
    this.uo = this.vo = 0; this.lift = 1; this.loose = true;
    this.style(L.sign, tint, 0, glow);
    super.front(x0, y0, x1, y1, z);
    const i = (this.count - 4) * 2, { U } = this;
    U[i] = U[i + 6] = q[0]; U[i + 2] = U[i + 4] = q[2]; U[i + 1] = U[i + 3] = q[1]; U[i + 5] = U[i + 7] = q[3];
    this.uo = uo; this.vo = vo; this.lift = 0; this.loose = false;
  }

  // Flat shape cut from a neutral picture (a vehicle's side), in the present tint.
  // `points`: [x, y, z, u, v], u and v 0..1, counter-clockwise from outside.
  cutout(name, points) {
    const q = this.sheet.picture(name), [a, b, c] = points, { uo, vo } = this;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, start = this.count;
    this.uo = this.vo = 0; this.fixed = true;
    for (const [x, y, z, u, v] of points) this.vertex(x, y, z, nx, ny, nz, q[0] + (q[2] - q[0]) * u, q[1] + (q[3] - q[1]) * v);
    for (let i = 2; i < points.length; i++) this.tri(start, start + i - 1, start + i);
    this.uo = uo; this.vo = vo; this.fixed = false;
  }

  pane(x0, y0, x1, y1, z, { kind = 1, light = 0, seed = 0.5 } = {}) {
    light = roomLight(light, seed);
    const name = { 0: 'alu0', 1: 'alu1', 2: 'alu2a', 3: light ? 'latticeLit' : 'lattice', 5: 'small5', 6: 'alu6', 7: 'alu7', 8: 'shopGoods' }[kind] ?? 'alu0';
    this.decal(name, x0, y0, x1, y1, z, { flip: seed > 0.5, glow: light * shine(0.12, 0.34) });
  }

  geometry(positionsOnly = false) {
    if (positionsOnly) return super.geometry(true);
    const n = this.count, { sheet, U, T, E, N } = this;
    const uv = new Uint16Array(n * 2), tone = new Uint8Array(n * 4), light = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const q = i * 4, layer = T[q + 3];
      let u = U[i * 2], v = U[i * 2 + 1];
      if (layer !== L.sign && !N[q + 3]) {
        const s = sheet.surface(layer);
        if (s) { const [a, b, c, d] = s.rect; u = a + (c - a) * wave(u / s.mw); v = b + (d - b) * wave(v / s.mh); } else [u, v] = sheet.spot;
      }
      uv[i * 2] = u * 65535; uv[i * 2 + 1] = v * 65535;
      tone[q] = T[q]; tone[q + 1] = T[q + 1]; tone[q + 2] = T[q + 2]; tone[q + 3] = (layer === L.sign ? 1 : 0) + 2 * E[q + 3];
      light[q] = 255; light[q + 1] = E[q]; light[q + 3] = E[q + 1] >> 1;
      N[q + 3] = 0;
    }
    const g = super.geometry(true);
    g.setAttribute('normal', new THREE.BufferAttribute(N.slice(0, n * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
    g.setAttribute('tone', new THREE.BufferAttribute(tone, 4, true));
    g.setAttribute('light', new THREE.BufferAttribute(light, 4, true));
    return g;
  }
}

export function createPlainMaterial(ctx, sheet, name = 'town-plain') {
  return liteMaterial(ctx, {
    name, map: sheet.texture, baked: true,
    pars: 'attribute vec4 tone;',
    vertex: /* glsl */`
      float flags = floor( tone.a * 255.0 + 0.5 ), ownColours = mod( flags, 2.0 );
      tint *= tone.rgb * tone.rgb * ( 0.76 + 0.24 * tone.rgb ) * ( ownColours > 0.5 ? 1.0 : 1.72 );
      if ( flags > 1.5 ) { // flat on a wall: a little towards the eye, more from afar
        vec3 back = cameraPosition - at;
        at += back * ( 0.008 / max( length( back ), 1.0 ) + 3.0e-6 * length( back ) );
      }`,
  });
}

// ---- pieces of a front ----------------------------------------------------------
// The wall is whole; everything in it is a picture laid over it.
export function plainWall(m, x0, x1, y0, y1, top) {
  const mid = y1 - y0 > 3.7 ? y0 + 2.7 : y1;
  m.shade(0.95, 0.8).front(x0, y0, x1, mid, 0);
  if (mid < y1) m.shade(0.95).front(x0, mid, x1, y1, 0);
  void top;
}

const dim = (tint) => ((tint >> 16) & 255) + ((tint >> 8) & 255) + (tint & 255) < 330;
export function windowName({ kind = 1, frame = 0xb4b8ba, wood = false, light = 0, hue = 0.5, w = 1.65, sashes = 2 }) {
  if (kind === 5 || w < 1) return dim(frame) ? 'small5b' : 'small5';
  if (sashes > 2 || w > 3.4) return 'school';
  if (wood) return kind === 7 ? 'wood7' : kind === 1 ? 'wood1' : 'wood0';
  if (dim(frame)) return light > 0.6 && kind < 3 ? 'broLit' : kind === 2 ? 'bro2' : kind === 1 ? 'bro1' : 'bro0';
  if (light > 0.6 && kind < 3) return 'aluLit';
  if ((frame & 0xff) > 0xcc && kind < 2) return kind ? 'pale1' : 'pale0';
  return { 1: 'alu1', 2: hue < 0.35 ? 'alu2a' : hue < 0.75 ? 'alu2b' : 'alu2c', 6: 'alu6', 7: 'alu7' }[kind] ?? 'alu0';
}

export function plainWindow(m, lod, o) {
  if (now.lamps) o = { ...o, light: roomLight(o.light, o.seed) };
  const { x, y, w, h, light = 0, seed = 0.5, grille = null, box = 0, hood = null, rail = false, frame = 0xb4b8ba } = o, x1 = x + w, y1 = y + h;
  m.shade(0.85);
  m.decal(windowName(o), x - 0.03, y - 0.03, x1 + 0.03, y1 + 0.03, 0.02, { flip: seed > 0.5, glow: light * shine(0.10, 0.36) });
  if (lod > 1) {
    if (box) { m.style(L.corr, o.boxTint ?? frame).shade(0.8); m.lift = 1; m.front(box > 0 ? x1 + 0.03 : x - w / 2 - 0.13, y - 0.04, box > 0 ? x1 + w / 2 + 0.13 : x - 0.03, y1 + 0.04, 0.06); m.lift = 0; }
    if (hood !== null) { m.style(L.paint, hood).shade(0.9); m.face([x - 0.15, y1 + 0.08, 0.36], [x1 + 0.15, y1 + 0.08, 0.36], [x1 + 0.15, y1 + 0.2, 0], [x - 0.15, y1 + 0.2, 0]); }
    return;
  }
  if (hood !== null) { m.style(L.paint, hood).shade(0.8); m.box(x - 0.15, y1 + 0.08, 0, x1 + 0.15, y1 + 0.16, 0.36, S.back); }
  if (box) { m.style(L.corr, o.boxTint ?? frame).shade(0.8); m.box(box > 0 ? x1 + 0.03 : x - w / 2 - 0.13, y - 0.04, 0, box > 0 ? x1 + w / 2 + 0.13 : x - 0.03, y1 + 0.04, 0.12, S.back); }
  m.style(L.paint, frame).shade(0.85).box(x - 0.05, y - 0.07, 0, x1 + 0.05, y - 0.02, 0.09, S.back | S.bottom);
  if (grille !== null || rail) { m.style(L.paint, grille ?? frame); for (const q of rail ? [0.1, 0.55] : [0.15, 0.5, 0.85]) m.box(x - 0.05, y + (rail ? q : h * q), 0.1, x1 + 0.05, y + (rail ? q : h * q) + 0.035, 0.13, S.back | S.bottom); }
}

export function plainDoor(m, lod, o, kind) {
  if (now.lamps) o = { ...o, light: roomLight(o.light, o.seed ?? 0.3) };
  const { x, y = 0, w, h, light = 0, tint = 0x5b4030 } = o;
  const name = kind === 'slide' ? (light > 0.5 ? 'slideLit' : o.wood ? 'slideWood' : dim(o.frame ?? 0x5c4a3b) ? 'slideBronze' : 'slideAlu') : o.plain ? 'doorStore' : dim(tint) && (tint >> 16) < 0x50 ? 'doorDark' : 'doorBrown';
  m.shade(0.8).decal(name, x - 0.04, y, x + w + 0.04, y + h + 0.05, 0.02, { glow: light * shine(0.08, 0.28) });
  if (lod < 2 && !o.plain && o.lamp !== false) m.style(L.plaster, 0xffdfb0, 0.4, shine(1.6, 3)).box(x + w + 0.16, y + 1.86, 0.02, x + w + 0.28, y + 2.04, 0.14, S.back);
}

export function plainLattice(m, lod, o) {
  if (now.lamps) o = { ...o, light: roomLight(o.light, o.seed ?? 0.3) };
  const { x, y = 0.45, w, h = 1.75, light = 0, out = 0.22, tint = 0x5a4232 } = o;
  if (lod > 1) { m.shade(0.85).decal(light > 0.5 ? 'latticeLit' : 'lattice', x, y, x + w, y + h, 0.04, { glow: light * shine(0.06, 0.26) }); return; }
  m.style(L.wood, tint).shade(0.85).box(x, y, 0, x + w, y + h, out, S.back | S.front);
  m.shade(0.9).decal(light > 0.5 ? 'latticeLit' : 'lattice', x, y, x + w, y + h, out, { glow: light * shine(0.06, 0.26) });
}

export function plainShutter(m, lod, o) {
  const { x, y = 0, w, h = 2.45, tint = 0x9a9fa2, open = 0 } = o, foot = y + h * open;
  m.lift = 1;
  if (open) m.style(L.paint, 0x1a1816).shade(0.5).front(x, y, x + w, foot + 0.05, 0.01);
  m.style(L.shutter, tint).shade(0.75, 0.9).front(x, foot, x + w, y + h, 0.015);
  m.lift = 0;
}

// Light from a shop front on the pavement and the road before it.
export const spill = (m, { x, y = 0, w, light = 0.5 }) => { if (light > 0.2) lampAt(m, x + w / 2, y + 1.9, 1.1, { color: LAMP.warm, power: 2.2 + 2.6 * light, reach: 9, hood: 0, glow: 0 }); };
export function plainShop(m, lod, o) {
  if (now.lamps) o = { ...o, light: roomLight(o.light ?? 0.5, o.seed) };
  const { x, y = 0, w, h = 2.4, light = 0.5, seed = 0.5, kind = 0 } = o;
  m.shade(0.85).decal(kind === 8 ? (light > 0.4 ? 'shopGoods' : 'shopDark') : light > 0.6 ? 'shopRoom' : 'shopDark', x, y, x + w, y + h, 0.02, { flip: seed > 0.5, glow: shine(0.10, 0.06) + light * shine(0.14, 0.36) });
  spill(m, o);
  void lod;
}

// Tiled or sheet roof as bare slopes with a dark underside. `back` false leaves out what
// only the slope on the far side would show.
const ROOF = { kawara: L.kawara, seam: L.seam, corr: L.corr };
export function plainRoof(m, lod, { w, d, pitch = 0.42, over = 0.6, verge = 0.4, type = 'gable', style = 'kawara', tint = 0x666c72, soffit = 0x6b5a48, thick = 0.1, trim = 0x4d4136 }, { back = true } = {}) {
  if (type === 'flat') return;
  const skin = () => m.style(ROOF[style], tint).shade(1), side = lod > 1 ? 0.14 : verge;
  if (type === 'shed') {
    const x = w / 2 + side, z0 = d / 2 + over, z1 = -d / 2 - 0.3, y0 = -over * pitch + thick, y1 = y0 + (z0 - z1) * pitch;
    skin(); m.face([-x, y0, z0], [x, y0, z0], [x, y1, z1], [-x, y1, z1]);
    m.style(L.wood, soffit).shade(0.35).face([x, y0 - 0.12, z0], [-x, y0 - 0.12, z0], [-x, y0 - 0.12 + over * pitch, d / 2], [x, y0 - 0.12 + over * pitch, d / 2]);
    m.style(L.wood, trim).shade(0.7).front(-x, y0 - 0.14, x, y0, z0);
    return;
  }
  const hip = type !== 'gable', run = d / 2 + over, y0 = -over * pitch + thick, top = y0 + run * pitch, x = w / 2 + (hip ? over : side);
  const r = type === 'gable' ? x : type === 'irimoya' ? x - over - d * 0.22 : Math.max(0.02, x - run);
  for (const f of [1, -1]) {
    skin(); m.face([-x * f, y0, run * f], [x * f, y0, run * f], [r * f, top, 0], [-r * f, top, 0]);
    if (hip) m.triangle([f * x, y0, f * run], [f * x, y0, -f * run], [f * r, top, 0], [0, 0, 2 * run, 0, run, x - r + 0.5]);
    if (f < 0 && !back) continue;
    m.push(0, 0, 0, f > 0 ? 0 : Math.PI);
    m.style(L.wood, soffit).shade(0.36).face([x, y0 - 0.12, run], [-x, y0 - 0.12, run], [-x, y0 - 0.12 + over * pitch, d / 2], [x, y0 - 0.12 + over * pitch, d / 2]);
    m.style(L.wood, trim).shade(0.65).front(-x, y0 - 0.14, x, y0, run);
    m.pop();
  }
  if (hip) for (const s of [1, -1]) { m.push(0, 0, 0, (s * Math.PI) / 2); m.style(L.wood, trim).shade(0.5).front(-run, y0 - 0.14, run, y0, x); if (lod < 2) m.style(L.wood, soffit).shade(0.36).face([run, y0 - 0.12, x], [-run, y0 - 0.12, x], [-run, y0 - 0.12 + over * pitch, w / 2], [run, y0 - 0.12 + over * pitch, w / 2]); m.pop(); }
  if (lod < 2) {
    if (r > 0.3) m.style(style === 'kawara' ? L.kawaraNear : L.paint, tint).shade(0.9).box(-r, top - 0.05, -0.12, r, top + (style === 'kawara' ? 0.22 : 0.05), 0.12, S.bottom);
    if (!hip) for (const s of [1, -1]) for (const f of [1, -1]) { // barge boards and the strip under the verge
      const e = s * x, a = [s * w / 2, y0 - 0.12, f * run], b = [e, y0 - 0.12, f * run], c = [e, top - 0.12, 0], q = [s * w / 2, top - 0.12, 0];
      m.style(L.wood, soffit).shade(0.4); if (s * f > 0) m.face(b, a, q, c); else m.face(a, b, c, q);
      const A = [e, y0 - 0.16, f * run], B = [e, top - 0.16, 0], C = [e, top + 0.03, 0], D = [e, y0 + 0.03, f * run];
      m.style(L.wood, trim).shade(0.75); if (s * f > 0) m.face(A, B, C, D); else m.face(B, A, D, C);
    }
  }
}
