// Picks what to draw. Plants are kept in square cells; whenever the camera has moved
// a little, the visible ones are copied, nearest cells first, into the draw buffers.
import * as THREE from 'three';

const STRIDE = 8;

// rows: arrays of eight numbers, x first and z third; what follows them is not copied, but
// `sorted` gives the rows in the order of the data.
export function createCells(rows, size, reachOf) {
  const bins = new Map();
  for (const row of rows) {
    const key = Math.floor(row[0] / size) * 65536 + Math.floor(row[2] / size);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(row);
  }
  const count = bins.size, data = new Float32Array(rows.length * STRIDE);
  const start = new Int32Array(count + 1), ball = new Float32Array(count * 4), reach = new Float32Array(rows.length), sorted = new Array(rows.length);
  let n = 0, c = 0;
  for (const list of bins.values()) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    start[c] = n;
    for (const row of list) {
      for (let i = 0; i < STRIDE; i++) data[n * STRIDE + i] = row[i];
      sorted[n] = row;
      const [r, h] = reachOf(row);
      reach[n++] = Math.max(r, h * 0.5);
      x0 = Math.min(x0, row[0] - r); x1 = Math.max(x1, row[0] + r);
      z0 = Math.min(z0, row[2] - r); z1 = Math.max(z1, row[2] + r);
      y0 = Math.min(y0, row[1]); y1 = Math.max(y1, row[1] + h);
    }
    ball.set([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2], c * 4);
    c++;
  }
  start[count] = n;
  return { count, data, start, ball, reach, sorted, total: rows.length };
}

// A growing list of instances feeding one mesh.
export class Bucket {
  constructor(base, material, capacity, { layer = 1, indices = Infinity } = {}) {
    const geometry = new THREE.InstancedBufferGeometry();
    for (const name of Object.keys(base.attributes)) geometry.setAttribute(name, base.attributes[name]);
    geometry.setIndex(base.index);
    if (Number.isFinite(indices)) geometry.setDrawRange(0, indices);
    this.capacity = capacity;
    this.count = 0;
    this.array = new Float32Array(capacity * STRIDE);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.array, STRIDE).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('rootAt', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0));
    geometry.setAttribute('trait', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
    geometry.instanceCount = 0;
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.range = { start: 0, count: 0 };
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = true;
    this.mesh.layers.set(layer);
    this.mesh.visible = false;
  }
  // The same plants once more with another material, drawn first.
  twin(material) {
    const mesh = new THREE.Mesh(this.mesh.geometry, material);
    mesh.name = 'depth';
    mesh.matrixAutoUpdate = false;
    mesh.layers.mask = this.mesh.layers.mask;
    mesh.renderOrder = -1;
    mesh.receiveShadow = true;
    mesh.visible = false;
    return (this.other = mesh);
  }
  put(data, k) {
    if (this.count >= this.capacity) return false;
    const { array } = this;
    let o = this.count++ * STRIDE;
    for (let i = k * STRIDE, e = i + STRIDE; i < e;) array[o++] = data[i++];
    return true;
  }
  commit() {
    const { mesh, buffer, range, count } = this;
    mesh.visible = count > 0;
    if (this.other) this.other.visible = mesh.visible;
    mesh.geometry.instanceCount = count;
    if (!count) return;
    range.count = count * STRIDE;
    buffer.updateRanges.length = 0;
    buffer.updateRanges.push(range);
    buffer.needsUpdate = true;
  }
}

const _matrix = new THREE.Matrix4(), _look = new THREE.Vector3();

// Camera frustum as five planes, opened up a little so that nothing is missing at the
// edges while the picks are a few frames old.
export class View {
  constructor() {
    this.p = new Float32Array(20);
    this.x = this.y = this.z = 1e9;
    this.fx = this.fz = this.fy = 0;
    this.fov = 0;
  }
  moved(camera, metres, cosine) {
    const { x, y, z } = camera.position;
    camera.getWorldDirection(_look);
    const far = (x - this.x) ** 2 + (y - this.y) ** 2 + (z - this.z) ** 2 > metres * metres;
    const turned = _look.x * this.fx + _look.y * this.fy + _look.z * this.fz < cosine;
    if (!far && !turned && camera.fov === this.fov) return false;
    this.x = x; this.y = y; this.z = z;
    this.fx = _look.x; this.fy = _look.y; this.fz = _look.z;
    this.fov = camera.fov;
    camera.updateMatrixWorld();
    _matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const m = _matrix.elements, { p } = this;
    for (let i = 0; i < 5; i++) {
      const row = i >> 1, sign = i & 1 ? -1 : 1, o = i * 4;
      const near = i === 4;
      let a = m[3] + (near ? m[2] : sign * m[row]), b = m[7] + (near ? m[6] : sign * m[row + 4]);
      let c = m[11] + (near ? m[10] : sign * m[row + 8]), d = m[15] + (near ? m[14] : sign * m[row + 12]);
      const l = 1 / Math.hypot(a, b, c);
      p[o] = a * l; p[o + 1] = b * l; p[o + 2] = c * l; p[o + 3] = d * l;
    }
    return true;
  }
  // -1 outside, 1 fully inside, 0 across an edge. away: distance to the camera.
  test(x, y, z, r, away) {
    const { p } = this, slack = 3 + away * 0.09;
    let inside = 1;
    for (let o = 0; o < 20; o += 4) {
      const d = p[o] * x + p[o + 1] * y + p[o + 2] * z + p[o + 3] + slack;
      if (d < -r) return -1;
      if (d < r) inside = 0;
    }
    return inside;
  }
}

// Cell numbers ordered by distance, by counting sort into rings.
export class Order {
  constructor(cells, ring) {
    this.cells = cells;
    this.ring = ring;
    this.of = new Int32Array(cells.count);
    this.list = new Int32Array(cells.count);
    this.away = new Float32Array(cells.count);
    this.tally = new Int32Array(66);
    this.length = 0;
  }
  sort(view, limit) {
    const { cells, of, list, away, tally, ring } = this, { ball } = cells;
    tally.fill(0);
    for (let c = 0, o = 0; c < cells.count; c++, o += 4) {
      const dx = ball[o] - view.x, dy = ball[o + 1] - view.y, dz = ball[o + 2] - view.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      away[c] = d;
      of[c] = -1;
      if (d - ball[o + 3] > limit) continue;
      const k = Math.min(63, Math.max(0, (d - ball[o + 3] * 0.5) / ring) | 0);
      of[c] = k;
      tally[k + 1]++;
    }
    for (let k = 1; k < 65; k++) tally[k] += tally[k - 1];
    this.length = tally[64];
    for (let c = 0; c < cells.count; c++) if (of[c] >= 0) list[tally[of[c]]++] = c;
    return this.length;
  }
}
