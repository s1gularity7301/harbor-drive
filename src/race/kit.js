// Geometry for the start structure. Everything goes into one mesh with one material, so
// what a surface is made of travels with its vertices:
//   color  paint, linear
//   surf   roughness, metalness, how far cloth blows (0..1)
//   lamp   which lamp lights this spot: first red, second red, amber, green
import * as THREE from 'three';

const _color = new THREE.Color();
export const FULL = [0, 0, 1, 1];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit {
  constructor(cells) {
    this.cells = cells;
    Object.assign(this, { p: [], n: [], uv: [], color: [], surf: [], lamp: [], index: [], shade: [], count: 0 });
    this.place();
    this.paint('#ffffff', 0.6, 0);
  }

  // Placing of what follows: moved to `at`, turned by `yaw` about the upright.
  place(at = [0, 0, 0], yaw = 0) {
    this.at = at;
    this.cos = Math.cos(yaw);
    this.sin = Math.sin(yaw);
    return this;
  }

  // `solid` parts cast a shadow.
  paint(color, rough = 0.6, metal = 0, { cell = 'plain', solid = true, lamp = null } = {}) {
    _color.set(color);
    this.rgb = [_color.r, _color.g, _color.b];
    this.make = [rough, metal, 0];
    this.cell = this.cells[cell];
    this.solid = solid;
    this.glow = lamp ?? [0, 0, 0, 0];
    return this;
  }

  // u, v run 0..1 across the current picture.
  vertex(p, n, u = 0.5, v = 0.5) {
    const { cos, sin, at, cell } = this;
    this.p.push(at[0] + p[0] * cos + p[2] * sin, at[1] + p[1], at[2] - p[0] * sin + p[2] * cos);
    this.n.push(n[0] * cos + n[2] * sin, n[1], -n[0] * sin + n[2] * cos);
    this.uv.push(cell[0] + (cell[2] - cell[0]) * u, cell[1] + (cell[3] - cell[1]) * v);
    this.color.push(...this.rgb);
    this.surf.push(...this.make);
    this.lamp.push(...this.glow);
    return this.count++;
  }

  tri(a, b, c) {
    this.index.push(a, b, c);
    if (this.solid) this.shade.push(a, b, c);
  }

  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

  // Corners counter-clockwise from the lower left, seen from the front.
  face(a, b, c, d, part = FULL) {
    const n = unit(cross(sub(b, a), sub(d, a)));
    if (!part) { // the picture runs from a to d
      this.quad(this.vertex(a, n, 0, 0), this.vertex(b, n, 0, 1), this.vertex(c, n, 1, 1), this.vertex(d, n, 1, 0));
      return;
    }
    const [u0, v0, u1, v1] = part;
    this.quad(this.vertex(a, n, u0, v0), this.vertex(b, n, u1, v0), this.vertex(c, n, u1, v1), this.vertex(d, n, u0, v1));
  }

  // Upright box; `skip` leaves out faces: any of l r b t (bottom, top) f (front, +z) k (back).
  box(x, y, z, w, h, d, skip = '') {
    const X = [x - w / 2, x + w / 2], Y = [y, y + h], Z = [z - d / 2, z + d / 2];
    const at = (i, j, k) => [X[i], Y[j], Z[k]];
    if (!skip.includes('f')) this.face(at(0, 0, 1), at(1, 0, 1), at(1, 1, 1), at(0, 1, 1));
    if (!skip.includes('k')) this.face(at(1, 0, 0), at(0, 0, 0), at(0, 1, 0), at(1, 1, 0));
    if (!skip.includes('r')) this.face(at(1, 0, 1), at(1, 0, 0), at(1, 1, 0), at(1, 1, 1));
    if (!skip.includes('l')) this.face(at(0, 0, 0), at(0, 0, 1), at(0, 1, 1), at(0, 1, 0));
    if (!skip.includes('t')) this.face(at(0, 1, 1), at(1, 1, 1), at(1, 1, 0), at(0, 1, 0));
    if (!skip.includes('b')) this.face(at(0, 0, 0), at(1, 0, 0), at(1, 0, 1), at(0, 0, 1));
    return this;
  }

  // Tube through a list of points.
  tube(points, r, sides = 6) {
    let guide = null; // carried from ring to ring, so the tube does not twist
    const rings = points.map((p, i) => {
      const along = unit(sub(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)]));
      guide ??= cross(Math.abs(along[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], along);
      const y = unit(cross(along, guide)), x = cross(y, along);
      guide = x;
      const start = this.count;
      for (let k = 0; k < sides; k++) {
        const a = ((k + 0.5) / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const n = [x[0] * c + y[0] * s, x[1] * c + y[1] * s, x[2] * c + y[2] * s];
        this.vertex([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n);
      }
      return start;
    });
    for (let i = 0; i + 1 < rings.length; i++) {
      for (let k = 0; k < sides; k++) {
        const q = (k + 1) % sides;
        this.quad(rings[i] + k, rings[i] + q, rings[i + 1] + q, rings[i + 1] + k);
      }
    }
    return this;
  }

  // The same girder as a box with the lattice drawn on it, for the lowest detail.
  girder(a, b, size) {
    const span = sub(b, a), length = Math.hypot(...span), along = unit(span), h = size / 2;
    const x = unit(cross(Math.abs(along[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], along)), y = cross(along, x);
    const { cell } = this, tiles = Math.max(1, Math.round(length / (size * 4)));
    this.cell = this.cells.lattice;
    const at = (t, i, j) => [0, 1, 2].map((k) => a[k] + along[k] * t + x[k] * h * i + y[k] * h * j);
    const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let q = 0; q < 4; q++) {
      const s = corners[q], e = corners[(q + 1) % 4];
      for (let k = 0; k < tiles; k++) {
        const t0 = (length * k) / tiles, t1 = (length * (k + 1)) / tiles;
        this.face(at(t0, ...s), at(t0, ...e), at(t1, ...e), at(t1, ...s), null);
      }
    }
    this.cell = cell;
    return this;
  }

  // Square lattice girder between two points: four chords, and a zigzag on each side.
  truss(a, b, size, { bay = 0.5, chord = 0.027, brace = 0.014, sides = 6, thin = 4 } = {}) {
    const span = sub(b, a), length = Math.hypot(...span), along = unit(span), h = size / 2 - chord;
    const x = unit(cross(Math.abs(along[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], along)), y = cross(along, x);
    const at = (t, i, j) => [0, 1, 2].map((k) => a[k] + along[k] * t + x[k] * h * i + y[k] * h * j);
    const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (const [i, j] of corners) this.tube([at(0, i, j), at(length, i, j)], chord, sides);
    const { solid } = this;
    this.solid = false; // the chords and the cloth make the shadow; the lacing would only shimmer
    const bays = Math.max(1, Math.round(length / bay)), step = length / bays;
    for (let q = 0; q < 4; q++) {
      const from = corners[q], to = corners[(q + 1) % 4];
      for (let k = 0; k < bays; k++) {
        const [s, e] = k & 1 ? [to, from] : [from, to];
        this.tube([at(k * step, ...s), at((k + 1) * step, ...e)], brace, thin);
      }
    }
    this.solid = solid;
    return this;
  }

  // A cloth hung from its upper edge, printed on both sides. The wind has more hold of
  // it further down; `held` cloth is tied at the foot too, so only its middle moves.
  cloth(x, top, z, w, h, cell, { across = 4, down = 4, blow = 1, held = false, bow = 0.03 } = {}) {
    this.cell = this.cells[cell];
    for (const side of [1, -1]) {
      const start = this.count;
      for (let j = 0; j <= down; j++) {
        for (let i = 0; i <= across; i++) {
          const u = i / across, v = j / down;
          this.make[2] = blow * (held ? Math.sin(v * Math.PI) : v * v);
          const px = side > 0 ? u : 1 - u, belly = Math.sin(px * Math.PI * 2 + x) * bow * v;
          this.vertex([x + (px - 0.5) * w, top - h * v, z + belly + side * 0.004], [0, 0, side], u, 1 - v);
        }
      }
      const { solid } = this;
      this.solid = solid && side > 0;
      const row = across + 1;
      for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
        const a = start + j * row + i;
        this.quad(a + row, a + row + 1, a + 1, a);
      }
      this.solid = solid;
    }
    this.make[2] = 0;
    return this;
  }

  // One lamp facing +z: bezel, domed lens and a cut-away visor. `mask` is its channel.
  lamplight(x, y, z, r, tint, mask, { segments = 20, hood = 12, reach = 1.15, bezel = true } = {}) {
    const ring = (radius, depth, k, n) => {
      const a = (k / n) * Math.PI * 2;
      return [x + Math.cos(a) * radius, y + Math.sin(a) * radius, z + depth, Math.cos(a), Math.sin(a)];
    };
    // Lens.
    this.paint(tint, 0.22, 0, { cell: 'lens', solid: false, lamp: mask });
    const middle = this.vertex([x, y, z + r * 0.2], [0, 0, 1], 0.5, 0.5);
    const rows = segments > 12 ? [[0.55, 0.16, 0.22], [1, 0.03, 0.45]] : [[1, 0.03, 0.4]];
    let inner = null;
    for (const [f, depth, lean] of rows) {
      const start = this.count;
      for (let k = 0; k < segments; k++) {
        const [px, py, pz, c, s] = ring(r * f, r * depth, k, segments), l = Math.hypot(1, lean);
        this.vertex([px, py, pz], [(c * lean) / l, (s * lean) / l, 1 / l], 0.5 + (c * f) / 2, 0.5 + (s * f) / 2);
      }
      for (let k = 0; k < segments; k++) {
        const q = (k + 1) % segments;
        if (inner === null) this.tri(middle, start + k, start + q);
        else this.quad(inner + k, start + k, start + q, inner + q);
      }
      inner = start;
    }
    // Bezel: a dark ring that also catches a little of the lamp's own light.
    if (bezel) this.bezel(ring, r, mask, segments);
    // Visor: open at the bottom, longest at the top.
    const from = -0.16 * Math.PI, sweep = Math.PI * 1.32, R = r * 1.13;
    const edge = (k) => {
      const a = from + (k / hood) * sweep, t = Math.max(0, Math.sin(a) * 0.62 + 0.38);
      return [x + Math.cos(a) * R, y + Math.sin(a) * R, Math.cos(a), Math.sin(a), r * (0.16 + (reach - 0.16) * t ** 0.8)];
    };
    for (const inside of [true, false]) {
      this.paint('#0b0c0d', inside ? 0.62 : 0.42, 0, { solid: !inside, lamp: inside ? mask.map((m) => m * 0.016) : null });
      const start = this.count, sign = inside ? -1 : 1;
      for (let k = 0; k <= hood; k++) {
        const [px, py, c, s, len] = edge(k);
        this.vertex([px, py, z], [c * sign, s * sign, 0]);
        // The light fades towards the mouth of the visor.
        const { glow } = this;
        this.glow = glow.map((m) => m * 0.25);
        this.vertex([px, py, z + len], [c * sign, s * sign, 0]);
        this.glow = glow;
      }
      for (let k = 0; k < hood; k++) {
        const a = start + k * 2;
        if (inside) this.quad(a, a + 1, a + 3, a + 2); else this.quad(a, a + 2, a + 3, a + 1);
      }
    }
    return this;
  }

  bezel(ring, r, mask, segments) {
    this.paint('#0b0c0d', 0.5, 0, { solid: false, lamp: mask.map((m) => m * 0.004) });
    const lip = this.count;
    for (let k = 0; k <= segments; k++) {
      const [ax, ay, az, c, s] = ring(r, r * 0.03, k, segments), [bx, by] = ring(r * 1.13, 0, k, segments);
      this.vertex([ax, ay, az], [-c * 0.3, -s * 0.3, 0.95]);
      this.vertex([bx, by, az], [-c * 0.3, -s * 0.3, 0.95]);
    }
    for (let k = 0; k < segments; k++) this.quad(lip + k * 2, lip + k * 2 + 1, lip + k * 2 + 3, lip + k * 2 + 2);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    const bytes = (list, scale) => Uint8Array.from(list, (v) => Math.max(0, Math.min(255, v * scale + 0.5)));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int16Array.from(this.n, (v) => v * 32767), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.color), 3));
    g.setAttribute('surf', new THREE.BufferAttribute(bytes(this.surf, 255), 3, true));
    g.setAttribute('lamp', new THREE.BufferAttribute(bytes(this.lamp, 255), 4, true));
    g.computeBoundingSphere();
    return g;
  }
}
