// Many copies of a few shapes: only what is near enough to matter is drawn, chosen
// again as the camera moves.
import * as THREE from 'three';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

export class Pool {
  // levels: [{ geometry, reach }] from near to far. shadow: largest cascade, as the
  // half width of its camera in metres, that these still cast into.
  constructor(name, material, levels, { shadow = 0, layer = 0 } = {}) {
    this.name = name; this.material = material; this.levels = levels; this.shadow = shadow; this.layer = layer;
    this.matrices = []; this.colours = []; this.count = 0;
    this.meshes = []; this.at = null;
  }
  add(x, y, z, size = 1, quaternion = _q.identity(), colour = '#ffffff') {
    const i = this.count++;
    _m.compose(_p.set(x, y, z), quaternion, _s.setScalar(size));
    this.matrices.push(..._m.elements);
    _c.set(colour);
    this.colours.push(_c.r, _c.g, _c.b);
    return i;
  }
  build(group) {
    this.matrices = new Float32Array(this.matrices);
    this.colours = new Float32Array(this.colours);
    // Which level and slot each item is drawn in, or -1.
    this.level = new Int8Array(this.count).fill(-1);
    this.slot = new Int32Array(this.count);
    for (const { geometry } of this.levels) {
      const mesh = new THREE.InstancedMesh(geometry, this.material, Math.max(1, this.count));
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, this.count) * 3).fill(1), 3);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.name = `harbour-${this.name}`;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      mesh.castShadow = this.shadow > 0 && this.meshes.length === 0;
      mesh.boundingSphere = new THREE.Sphere();
      mesh.count = 0; mesh.visible = false;
      mesh.layers.set(this.layer);
      if (mesh.castShadow) {
        const { shadow } = this;
        let shown = 0;
        // The smallest cascade holds the car alone: what lies further off cannot shade it.
        mesh.onBeforeShadow = (_r, _o, _cam, shadowCamera) => { shown = mesh.count; if (shadowCamera.right > shadow || (shadowCamera.right < 10 && this.nearest > 22)) mesh.count = 0; };
        mesh.onAfterShadow = () => { mesh.count = shown; };
      }
      this.meshes.push(mesh);
      group.add(mesh);
    }
  }
  // Sort everything into its level again. eye: camera position, zoom: 1 at 60 degrees.
  refresh(eye, zoom) {
    const { matrices: M, meshes, levels } = this;
    this.nearest = 1e9;
    for (const mesh of meshes) { mesh.count = 0; mesh.userData.box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; }
    for (let i = 0; i < this.count; i++) {
      const o = i * 16, x = M[o + 12], y = M[o + 13], z = M[o + 14];
      const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z) * zoom;
      if (d < this.nearest) this.nearest = d;
      let l = 0;
      while (l < levels.length && d > levels[l].reach) l++;
      if (l === levels.length) { this.level[i] = -1; continue; }
      const mesh = meshes[l], k = mesh.count++, b = mesh.userData.box;
      this.level[i] = l; this.slot[i] = k;
      mesh.instanceMatrix.array.set(M.subarray(o, o + 16), k * 16);
      mesh.instanceColor.array.set(this.colours.subarray(i * 3, i * 3 + 3), k * 3);
      b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.min(b[2], z);
      b[3] = Math.max(b[3], x); b[4] = Math.max(b[4], y); b[5] = Math.max(b[5], z);
    }
    for (const mesh of meshes) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      const b = mesh.userData.box;
      mesh.boundingSphere.center.set((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2);
      // Room for loose things to roll before the next refill.
      mesh.boundingSphere.radius = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2 + 12;
      mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceColor.clearUpdateRanges(); mesh.instanceColor.addUpdateRange(0, mesh.count * 3);
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    }
  }
  // Move one item; drawn straight away if it is in view range.
  place(i, position, quaternion) {
    _m.compose(position, quaternion, _s.setScalar(1));
    this.matrices.set(_m.elements, i * 16);
    const l = this.level[i];
    if (l < 0) return;
    const mesh = this.meshes[l];
    mesh.instanceMatrix.array.set(_m.elements, this.slot[i] * 16);
    mesh.instanceMatrix.needsUpdate = true;
  }
  get triangles() { return this.meshes.reduce((n, m) => n + (m.count * m.geometry.index.count) / 3, 0); }
}

// The same for weak computers: all kinds of small thing in one draw call.
export class Batch {
  constructor(name, material) { this.name = name; this.material = material; this.kinds = []; this.items = []; }
  // One kind of thing, with the part of Pool's interface that things are moved by.
  pool(geometry, reach) {
    const kind = { geometry, reach, id: -1 };
    this.kinds.push(kind);
    return {
      add: (x, y, z, size = 1, quaternion = _q.identity(), colour = '#ffffff') => {
        const i = this.items.length;
        _c.set(colour);
        this.items.push({ kind, x, y, z, matrix: new THREE.Matrix4().compose(_p.set(x, y, z), quaternion, _s.setScalar(size)), dye: new THREE.Vector4(_c.r, _c.g, _c.b, 1), shown: true });
        return i;
      },
      place: (i, position, quaternion) => {
        const item = this.items[i];
        item.x = position.x; item.y = position.y; item.z = position.z;
        this.mesh.setMatrixAt(i, item.matrix.compose(position, quaternion, _s.setScalar(1)));
        // Out of the shade it was worked out for.
        if (item.dye.w !== 1) { item.dye.w = 1; this.mesh.setColorAt(i, item.dye); }
      },
    };
  }
  build(group) {
    const { kinds, items } = this, sum = (f) => kinds.reduce((n, k) => n + f(k.geometry), 0);
    const mesh = this.mesh = new THREE.BatchedMesh(Math.max(1, items.length), sum((g) => g.attributes.position.count), sum((g) => g.index.count), this.material);
    mesh.name = `harbour-${this.name}`;
    mesh.sortObjects = false; mesh.frustumCulled = false;
    for (const k of kinds) k.id = mesh.addGeometry(k.geometry);
    items.forEach((item, i) => { mesh.addInstance(item.kind.id); mesh.setMatrixAt(i, item.matrix); mesh.setColorAt(i, item.dye); });
    group.add(mesh);
  }
  // shadeAt(x, y, z): the sun that reaches a place, 0 to 1.
  shade(shadeAt) {
    this.items.forEach((item, i) => { item.dye.w = shadeAt(item.x, item.y + 0.2, item.z) ?? 1; this.mesh.setColorAt(i, item.dye); });
  }
  refresh(eye, zoom) {
    let any = false;
    this.items.forEach((item, i) => {
      const shown = Math.hypot(item.x - eye.x, item.y - eye.y, item.z - eye.z) * zoom < item.kind.reach;
      any ||= shown;
      if (shown !== item.shown) { item.shown = shown; this.mesh.setVisibleAt(i, shown); }
    });
    this.mesh.visible = any;
  }
  get meshes() { return [this.mesh]; }
  get triangles() { return this.items.reduce((n, i) => n + (i.shown ? i.kind.geometry.index.count / 3 : 0), 0); }
}
