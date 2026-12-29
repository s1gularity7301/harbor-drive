// Leaves for pots, shrubs, weeds and vegetable beds: small cards cut from one picture of
// sprays, set round a dark core. They sit in a mesh of their own because they are cut out
// by alpha, which would slow down everything else.
import * as THREE from 'three';
import { liteMaterial } from '../../fx/lite.js';
import { rng } from '../../core/math.js';
import { L, Mesher } from './mesher.js';

export const SPRAY = { broad: 0, strap: 1, flower: 2, pine: 3, small: 4, stem: 5, salad: 6, vine: 7 };
const COLUMNS = 4, ROWS = 2;

// One picture for all: grey leaves that take their colour from the vertex.
export function paintLeaves(cell = 256) {
  const canvas = document.createElement('canvas'), W = (canvas.width = cell * COLUMNS), H = (canvas.height = cell * ROWS);
  const g = canvas.getContext('2d', { willReadFrequently: true }), r = rng(311), k = cell / 256;
  const leaf = (x, y, len, wide, angle, tone, rib = true) => {
    g.save(); g.translate(x, y); g.rotate(angle); g.scale(k, k);
    const shade = g.createLinearGradient(0, -wide, 0, wide), c = (v) => `rgb(${Math.round(v * 1.02)},${Math.round(v)},${Math.round(v * 0.86)})`;
    shade.addColorStop(0, c(tone * 1.12)); shade.addColorStop(0.5, c(tone)); shade.addColorStop(1, c(tone * 0.74));
    g.fillStyle = shade;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.4, -wide * 1.5, len, 0); g.quadraticCurveTo(len * 0.4, wide * 1.5, 0, 0); g.fill();
    if (rib) { g.strokeStyle = c(tone * 1.32); g.lineWidth = 1.1; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.92, 0); g.stroke(); }
    g.restore();
  };
  const twig = (points, width) => { g.strokeStyle = 'rgb(88,76,58)'; g.lineWidth = width * k; g.lineCap = 'round'; g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const draw = [
    (x0, y0) => { // broad leaves, camellia or laurel
      for (let i = 0; i < 74; i++) { const t = i / 74, a = r() * 6.283, q = 88 * Math.sqrt(1 - t * 0.9), tone = 88 + 118 * t; leaf(x0 + (128 + Math.cos(a) * q * 0.8) * k, y0 + (128 + Math.sin(a) * q * 0.8) * k, r.range(34, 52), r.range(8, 12), a + r.range(-0.9, 0.9), tone * r.range(0.85, 1.1)); }
    },
    (x0, y0) => { // long blades out of one foot
      for (let i = 0; i < 26; i++) {
        const lean = r.range(-1, 1), tall = r.range(120, 238) * (1 - 0.35 * Math.abs(lean)), tone = r.range(95, 205), w = r.range(4, 8);
        g.save(); g.translate(x0 + (128 + lean * 12) * k, y0 + 252 * k); g.scale(k, k);
        g.fillStyle = `rgb(${tone},${tone},${tone * 0.8})`; g.beginPath(); g.moveTo(-w, 0); g.quadraticCurveTo(lean * 40 - w, -tall * 0.75, lean * 108, -tall); g.quadraticCurveTo(lean * 40 + w, -tall * 0.7, w, 0); g.fill();
        g.restore();
      }
    },
    (x0, y0) => { // flower heads only
      for (let i = 0; i < 17; i++) { const a = i * 2.4, q = 24 * Math.sqrt(i), x = x0 + (128 + Math.cos(a) * q * 0.95) * k, y = y0 + (128 + Math.sin(a) * q * 0.95) * k, s = r.range(13, 20) * k, turn = r() * 6; for (let p = 0; p < 5; p++) { const b = turn + p * 1.257, v = r.range(205, 252); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(x + Math.cos(b) * s * 0.55, y + Math.sin(b) * s * 0.55, s * 0.52, s * 0.36, b, 0, 7); g.fill(); } g.fillStyle = 'rgb(214,188,92)'; g.beginPath(); g.arc(x, y, s * 0.2, 0, 7); g.fill(); }
    },
    (x0, y0) => { // needles in tufts
      for (let i = 0; i < 30; i++) { const a = r() * 6.283, q = 74 * Math.sqrt(r()), x = x0 + (128 + Math.cos(a) * q) * k, y = y0 + (128 + Math.sin(a) * q * 0.8) * k; for (let p = 0; p < 26; p++) { const b = r() * 6.283, tone = r.range(80, 200), len = r.range(20, 34) * k; g.strokeStyle = `rgb(${tone},${tone},${tone * 0.82})`; g.lineWidth = 2.1 * k; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * len, y + Math.sin(b) * len * 0.8 - 4 * k); g.stroke(); } }
    },
    (x0, y0) => { // small leaves, box or azalea
      for (let i = 0; i < 260; i++) { const t = i / 260, a = r() * 6.283, q = 104 * Math.sqrt(r()) * (0.82 + 0.18 * Math.sin(a * 5)), tone = 74 + 130 * t; leaf(x0 + (128 + Math.cos(a) * q) * k, y0 + (128 + Math.sin(a) * q) * k, r.range(12, 21), r.range(4, 6.5), r() * 6.283, tone * r.range(0.8, 1.15), false); }
    },
    (x0, y0) => { // upright stem with leaves on both sides, tomato or bean
      twig([[x0 + 128 * k, y0 + 254 * k], [x0 + 122 * k, y0 + 130 * k], [x0 + 130 * k, y0 + 12 * k]], 4);
      for (let i = 0; i < 46; i++) { const t = i / 46, y = 238 - t * 226, s = i % 2 ? 1 : -1, reach = 62 * Math.sin(Math.PI * Math.min(0.96, 0.14 + t * 0.84)); leaf(x0 + (126 + s * r.range(0, reach)) * k, y0 + y * k, r.range(28, 46), r.range(9, 14), (s > 0 ? 0 : Math.PI) - s * r.range(-0.4, 0.9), r.range(95, 200)); }
    },
    (x0, y0) => { // broad head of cabbage or greens, seen from the side
      for (let i = 0; i < 40; i++) { const t = i / 40, lean = r.range(-1.25, 1.25) * (1 - t * 0.4); leaf(x0 + 128 * k, y0 + (246 - t * 40) * k, r.range(100, 168) * (1 - t * 0.35), r.range(22, 34), -Math.PI / 2 + lean, 92 + 105 * t * r.range(0.8, 1.1)); }
    },
    (x0, y0) => { // vine hanging down from the top edge
      for (let n = 0; n < 7; n++) { let x = 26 + n * 34, y = 0; const end = r.range(120, 244), path = [[x0 + x * k, y0]]; while (y < end) { y += 9; x += r.range(-4, 4); path.push([x0 + x * k, y0 + y * k]); } twig(path, 2); for (const [px, py] of path) if (r.chance(0.85)) leaf(px, py, r.range(16, 27), r.range(7, 11), r.range(0.2, 2.9), r.range(85, 205)); }
    },
  ];
  draw.forEach((paint, i) => {
    const x0 = (i % COLUMNS) * cell, y0 = Math.floor(i / COLUMNS) * cell;
    g.save(); g.beginPath(); g.rect(x0 + 2, y0 + (i === SPRAY.vine ? 0 : 2), cell - 4, cell - 3); g.clip(); paint(x0, y0); g.restore();
  });
  // Nothing dark may creep in from the empty parts.
  const image = g.getImageData(0, 0, W, H), data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = (y * W + x) * 4, b = ((H - 1 - y) * W + x) * 4, alpha = image.data[a + 3];
    if (alpha < 10) { data[b] = 128; data[b + 1] = 128; data[b + 2] = 108; } else { data[b] = image.data[a]; data[b + 1] = image.data[a + 1]; data[b + 2] = image.data[a + 2]; data[b + 3] = alpha; }
  }
  const texture = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 2;
  texture.needsUpdate = true;
  return texture;
}

export function createLeafMaterial(ctx, map) {
  const material = liteMaterial(ctx, {
    name: 'town-leaves', map, alphaTest: 0.42, baked: true,
    pars: 'attribute vec4 tone;', vertex: 'tint = pow( tone.rgb, vec3( 2.2 ) ) * vec3( 1.75, 1.7, 1.75 );',
  });
  material.side = THREE.DoubleSide; // the normals stand for the whole bush and stay as they are
  return material;
}

export class LeafMesher extends Mesher {
  // Card with its middle at p, looking along n, `sx` by `sy` metres, turned by `roll`.
  // `light` is the direction it is lit from, usually away from the middle of the bush.
  card(spray, p, n, sx, sy, roll, light, ao, low = ao) {
    let ax = n[2], az = -n[0], len = Math.hypot(ax, az);
    if (len < 1e-3) { ax = 1; az = 0; len = 1; }
    ax /= len; az /= len;
    const bx = n[1] * az, by = n[2] * ax - n[0] * az, bz = -n[1] * ax, c = Math.cos(roll), s = Math.sin(roll);
    const X = [ax * c + bx * s, by * s, az * c + bz * s], Y = [bx * c - ax * s, by * c, bz * c - az * s];
    const u = (spray % COLUMNS) / COLUMNS, v = 1 - (Math.floor(spray / COLUMNS) + 1) / ROWS, du = 1 / COLUMNS, dv = 1 / ROWS, e = 0.002;
    const at = (i, j) => this.vertex(p[0] + X[0] * i * sx / 2 + Y[0] * j * sy / 2, p[1] + X[1] * i * sx / 2 + Y[1] * j * sy / 2, p[2] + X[2] * i * sx / 2 + Y[2] * j * sy / 2,
      light[0] + X[0] * i * 0.35 + Y[0] * j * 0.35, light[1] + X[1] * i * 0.35 + Y[1] * j * 0.35, light[2] + X[2] * i * 0.35 + Y[2] * j * 0.35,
      u + (i > 0 ? du - e : e), v + (j > 0 ? dv - e : e), (j > 0 ? ao : low) * 255);
    const a = at(-1, -1), b = at(1, -1), d = at(1, 1), f = at(-1, 1);
    this.quad(a, b, d, f);
  }

  // Blades or stems standing on the ground: cards through one upright line.
  tuft(spray, x, y, z, wide, tall, count, turn = 0, ao = 0.95) {
    for (let i = 0; i < count; i++) {
      const a = turn + (i / count) * Math.PI, n = [Math.sin(a), 0, Math.cos(a)];
      this.card(spray, [x, y + tall / 2, z], n, wide, tall, 0, [n[0] * 0.25, 1, n[2] * 0.25], ao, 0.45);
    }
  }

  geometry() {
    const g = super.geometry(true), n = this.count, uv = new Uint16Array(n * 2), light = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { uv[i * 2] = this.U[i * 2] * 65535; uv[i * 2 + 1] = this.U[i * 2 + 1] * 65535; light[i * 4] = 255; light[i * 4 + 1] = this.E[i * 4]; }
    g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, n * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
    g.setAttribute('tone', new THREE.BufferAttribute(this.T.slice(0, n * 4), 4, true));
    g.setAttribute('light', new THREE.BufferAttribute(light, 4, true));
    return g;
  }
}

// The leaf mesher that goes with a cell's mesher, set to the same place.
export function leavesOf(m) {
  if (!m.leaves) return null;
  m.leaves.m = m.m;
  return m.leaves;
}

const shift = (tint, f) => { const q = (v) => Math.max(0, Math.min(255, Math.round(v * f))); return (q((tint >> 16) & 255) << 16) | (q((tint >> 8) & 255) << 8) | q(tint & 255); };

// Bush of cards round a dark core, 2r wide and h high, standing on y.
export function leafBush(m, x, y, z, r, h, tint, random, { spray = SPRAY.small, share = 1, flower = 0 } = {}) {
  const g = leavesOf(m), size = Math.max(0.5, Math.min(2.4, r / 0.3)), n = Math.max(5, Math.round((9 + 7 * size) * share)), cy = y + h * 0.52;
  m.style(L.foliage, shift(tint, 0.5)).shade(0.34, 0.25).ball(x, cy, z, r * 0.66, h * 0.36, r * 0.66, size > 1.5 ? 8 : 6, 4);
  const start = random() * 6;
  for (let i = 0; i < n; i++) {
    const v = 1 - ((i + 0.5) / n) * 1.62, q = Math.sqrt(Math.max(0, 1 - v * v)), a = start + i * 2.39996, d = [Math.cos(a) * q, v, Math.sin(a) * q];
    const s = (r + h * 0.5) * random.range(0.62, 0.86) * (size > 1.4 ? 0.78 : 1), tilt = [d[0] + random.range(-0.35, 0.35), d[1] + random.range(-0.2, 0.45), d[2] + random.range(-0.35, 0.35)], k = 1 / Math.hypot(...tilt);
    g.style(0, shift(tint, random.range(0.84, 1.2)));
    g.card(spray, [x + d[0] * r * 0.66, cy + d[1] * h * 0.36, z + d[2] * r * 0.66], tilt.map((t) => t * k), s, s, random() * 6.283, [d[0], d[1] + 0.35, d[2]], 0.52 + 0.48 * Math.max(0, v + 0.3) / 1.3);
  }
  if (flower) for (let i = 0; i < 4 + size * 3; i++) {
    const v = random.range(-0.1, 0.95), q = Math.sqrt(1 - v * v), a = i * 2.4, d = [Math.cos(a) * q, v, Math.sin(a) * q], s = Math.min(0.3, r * 0.7);
    g.style(0, flower).card(SPRAY.flower, [x + d[0] * r * 0.9, cy + d[1] * h * 0.5, z + d[2] * r * 0.9], d, s, s, random() * 6, [d[0], d[1] + 0.4, d[2]], 1);
  }
}
