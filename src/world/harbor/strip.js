// The quay, every plot of a grade in one mesh. Plots lie in a row and the camera drives along
// it, so the plots in view are always neighbours, and neighbours are one stretch of the
// index. However fine the plots, a stretch is one draw call.
import * as THREE from 'three';
import { Kit } from './kit.js';

const _box = new THREE.Box3(), _frustum = new THREE.Frustum(), _m = new THREE.Matrix4(), _eye = new THREE.Vector3();
const lookThrough = (camera) => _frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);

// `rows` are lists of kits, one kit per plot; each row keeps its own stretches. With `boxes`,
// one per plot, every camera that draws a stretch leaves out the ends it cannot see.
export class Strip {
  constructor(name, rows, material, group, { cheap = true, boxes = null, casts = cheap } = {}) {
    const kits = rows.flat().filter(Boolean), sum = (f) => kits.reduce((n, k) => n + f(k), 0);
    const all = new Kit(sum((k) => k.count), 'lite', sum((k) => k.used));
    this.ranges = rows.map((row) => row.map((k) => { const r = [all.used, 0, all.casting, 0]; if (k) all.join(k); r[1] = all.used; r[3] = all.casting; return r; }));
    this.group = group; this.triangles = all.triangles; this.boxes = boxes; this.pieces = []; this.used = 0;
    if (boxes) all.known = boxes.reduce((sum, box) => sum.union(box), new THREE.Box3());
    // Until the sun map is drawn the weak tiers show the whole of it, as one mesh that casts.
    this.base = all.mesh(name, material, { cheap, shadow: casts }); this.base.frustumCulled = false;
    group.add(this.base);
    if (!boxes) return;
    this.windowOn(this.base);
    // The far strip casts for all: what throws the shadows is the same near and far.
    if (this.base.castShadow) this.base.onBeforeShadow = (renderer, object, camera, shadowCamera) => {
      const [a, b] = this.trim(shadowCamera, 0, boxes.length - 1), from = a > b ? 0 : this.ranges[0][a][2];
      this.base.geometry.setDrawRange(this.triangles * 3 + from, a > b ? 0 : this.ranges[0][b][3] - from);
    };
    this.base.onAfterShadow = () => {};
  }
  windowOn(piece) {
    this.pieces.push(piece);
    // The warm-up (fx/warm.js) draws a piece before update() has ever said what it shows.
    this.aim(piece, 0, 0, 0);
    if (this.boxes) piece.onBeforeRender = (renderer, scene, camera) => {
      const { row, from, to } = piece.userData, [a, b] = this.trim(camera, from, to), r = this.ranges[row];
      if (a > b) piece.geometry.setDrawRange(0, 0); else piece.geometry.setDrawRange(r[a][0], r[b][1] - r[a][0]);
    };
  }
  // Plots a..b of a row belong to this piece; a > b is none of them.
  aim(piece, row, from, to) { Object.assign(piece.userData, { row, from: Math.max(0, from), to: Math.min(this.ranges[row].length - 1, to) }); }
  trim(camera, a, b) {
    lookThrough(camera);
    while (a <= b && !_frustum.intersectsBox(this.boxes[a])) a++;
    while (b > a && !_frustum.intersectsBox(this.boxes[b])) b--;
    return [a, b];
  }
  begin() {
    if (!this.pieces.length) { this.base.castShadow = false; this.pieces.push(this.base); }
    this.used = 0;
  }
  // Shows plots a..b of a row.
  show(row, a, b, layer = null) {
    const from = this.ranges[row][a][0], to = this.ranges[row][b][1];
    if (to <= from) return;
    let piece = this.pieces[this.used];
    if (!piece) {
      // Another window on the same buffers.
      const { geometry, material, name } = this.base, view = new THREE.BufferGeometry();
      view.setIndex(geometry.index); for (const key in geometry.attributes) view.setAttribute(key, geometry.attributes[key]);
      view.boundingSphere = geometry.boundingSphere; view.boundingBox = geometry.boundingBox;
      piece = new THREE.Mesh(view, material);
      piece.name = `${name}-${this.used}`; piece.matrixAutoUpdate = false; piece.frustumCulled = false; piece.receiveShadow = true; piece.renderOrder = this.base.renderOrder;
      this.windowOn(piece); this.group.add(piece);
    }
    if (layer !== null) piece.layers.set(layer);
    piece.visible = true; piece.geometry.setDrawRange(from, to - from); this.used++;
    this.aim(piece, row, a, b);
  }
  end() {
    for (let i = this.used; i < this.pieces.length; i++) this.pieces[i].visible = false;
    // The one that casts has to stay, with nothing to show.
    if (!this.used && this.base.castShadow) { this.base.visible = true; this.aim(this.base, 0, 1, 0); }
  }
  // Every stretch of neighbours that pass the test.
  runs(row, test, layer = null) {
    const n = this.ranges[row].length;
    for (let i = 0; i < n; i++) if (test(i)) { let j = i; while (j + 1 < n && test(j + 1)) j++; this.show(row, i, j, layer); i = j; }
  }
}

// The quay for strong computers. near, far and plain are the three grades of TIERS (layout.js),
// veils and drapes the hanging nets, one see-through and one not.
export function cellQuay({ near, veils, far, drapes, plain, materials, group, tier, x0 }) {
  const plots = far.length, boxes = near.map((k, i) => k.bounds(new THREE.Box3(new THREE.Vector3(x0 + i * tier.plot, 0, 610), new THREE.Vector3(x0 + (i + 1) * tier.plot, 4, 630))));
  const options = { cheap: false, boxes, casts: false }, own = 1; // the layer the probe does not see
  const close = new Strip('harbour-near', [near], materials.kit, group, options), nets = new Strip('harbour-nets', [veils], materials.net, group, options);
  const wide = new Strip('harbour-far', [far, drapes], materials.kit, group, { ...options, casts: true }), simple = new Strip('harbour-plain', [plain], materials.kit, group, options);
  nets.base.renderOrder = 910;
  const state = new Int8Array(plots).fill(-1), hung = new Uint8Array(plots), echo = new Uint8Array(plots);
  return {
    triangles: { near: close.triangles, far: wide.triangles, plain: simple.triangles },
    update(camera, dt, sight) {
      const zoom = Math.tan((camera.fov * Math.PI) / 360) / 0.577;
      _eye.copy(camera.position);
      let changed = false;
      const set = (list, i, value) => { if (list[i] !== value) { list[i] = value; changed = true; } };
      for (let i = 0; i < plots; i++) {
        const a = x0 + i * tier.plot, d = boxes[i].distanceToPoint(_eye) * zoom, was = state[i];
        // 0 behind the hills, 1 plain, 2 far, 3 near
        const now = d < tier.swap * (was === 3 ? 1.06 : 1) ? 3 : !sight.quay(a, a + tier.plot) ? 0 : d > tier.last * (was === 1 ? 0.96 : 1) ? 1 : 2;
        set(state, i, now); set(hung, i, +(now > 1 && d < tier.nets * (hung[i] ? 1.06 : 1))); set(echo, i, +(now > 0 && Math.max(a - _eye.x, _eye.x - a - tier.plot) < tier.mirror));
      }
      if (!changed) return;
      for (const s of [close, nets, wide, simple]) s.begin();
      close.runs(0, (i) => state[i] === 3, own); nets.runs(0, (i) => hung[i], own);
      wide.runs(0, (i) => state[i] === 2, own); wide.runs(1, (i) => state[i] > 1 && !hung[i], own);
      simple.runs(0, (i) => state[i] === 1, own); simple.runs(0, (i) => echo[i], 2);
      for (const s of [close, nets, wide, simple]) s.end();
    },
  };
}

// near: kits for close by or null; big and small: the far grade, where the small things
// are only drawn up to `tier.minor` metres.
export function stripQuay({ near, big, small, material, group, tier, x0 }) {
  const plots = big.length, far = new Strip('harbour-far', [big, small], material, group), close = near && new Strip('harbour-near', [near], material, group);
  const state = new Uint8Array(plots), away = new Float32Array(plots); // 0 hidden, 1 far with big things only, 2 far, 3 near
  return {
    triangles: { near: close?.triangles ?? 0, far: far.triangles },
    update(camera, dt, sight) {
      if (!(dt > 0)) return;
      const { x, y, z } = camera.position, zoom = Math.tan((camera.fov * Math.PI) / 360) / 0.577;
      camera.updateMatrixWorld(); lookThrough(camera);
      for (let i = 0; i < plots; i++) {
        const a = x0 + i * tier.plot, b = a + tier.plot, dx = Math.max(a - x, x - b, 0), dz = Math.max(605 - z, z - 640, 0), d = away[i] = Math.sqrt(dx * dx + dz * dz + y * y) * zoom, keep = 1.05;
        _box.min.set(a - 7, -2, 602); _box.max.set(b + 7, 16, 652);
        const was = state[i];
        if (d > tier.sight || !sight.quay(a, b) || !_frustum.intersectsBox(_box)) { state[i] = 0; continue; }
        state[i] = near && d < tier.swap * (was === 3 ? keep : 1) ? 3 : d < tier.minor * (was === 2 ? keep : 1) ? 2 : 1;
      }
      far.begin(); far.runs(0, (i) => state[i] === 1 || state[i] === 2); far.runs(1, (i) => state[i] === 2); far.end();
      if (close) { close.begin(); close.runs(0, (i) => state[i] === 3); close.end(); }
    },
  };
}
