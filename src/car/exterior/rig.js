// Few draw calls for a car with many materials and moving parts: whatever shares a
// shader is one mesh. Each vertex carries its own surface values and the number of the
// rigid part it belongs to, and the vertex shader moves the parts.
import * as THREE from 'three';

// corner: turns with the steering; spin: rim, tyre and disc. Both FL FR RL RR.
// extra: for whatever else a car moves (see its move()).
export const BONE = { body: 0, corner: 1, spin: 5, wing: 9, flap: 10, wheel: 11, extra: 12, extra2: 13 };
const COUNT = 14;

export function createRig() {
  const bones = Array.from({ length: COUNT }, () => new THREE.Matrix4());
  return { bones, uniform: { value: bones } };
}

export const RIG_VERTEX = /* glsl */`
attribute vec4 tint;
attribute vec4 surf;
uniform mat4 uBones[ ${COUNT} ];
`;

const _c = new THREE.Color();
export const linear = (c) => _c.set(c).toArray();
const byte = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));

// Collects parts into one geometry. `look(name)` gives [r, g, b, s0, s1, s2] for a
// surface: its linear colour and three values from 0 to 1 whose meaning is the shader's.
// where: 'out' for what no one in the car sees, 'in' for what no one outside sees, 'near'
// for what is left out from a distance, 'cabin' for the plain cabin, which someone inside
// sees only until the real one is there. back: only the reverse of the part.
export class Packer {
  constructor(look) {
    this.look = look;
    this.list = [];
    this.seats = null;
  }

  get triangles() { return this.list.reduce((n, e) => n + (e.part.i.length / 3) * e.faces.length, 0); }

  // side: 1 as it is, -1 reflected, 0 the part and its reflection.
  add(part, name, { bone = 0, side = 1, twoSided = false, back = false, where = 'both' } = {}) {
    if (!part?.count) return this;
    const surface = this.look(name);
    for (const s of side ? [side] : [1, -1]) this.list.push({ part, surface, bone, side: s, twoSided, where, faces: twoSided ? [1, -1] : [back ? -1 : 1] });
    return this;
  }

  // From one of these points only triangles that face it are drawn, and only those that
  // `keep` allows. Call before build().
  sort(points, bones, keep = () => true) { this.seats = { points, bones, keep }; return this; }

  build({ uv = true } = {}) {
    let n = 0, m = 0;
    for (const e of this.list) { const k = e.faces.length; n += e.part.count * k; m += e.part.i.length * k; }
    const P = new Float32Array(n * 3), N = new Int16Array(n * 4), T = uv ? new Float32Array(n * 2) : null, C = new Uint8Array(n * 4), S = new Uint8Array(n * 4);
    const Index = n > 65535 ? Uint32Array : Uint16Array;
    // Groups of triangles: outside and near, outside, plain cabin, outside and inside, only inside
    const close = new Index(m), out = new Index(m), cabin = new Index(m), both = new Index(m), inner = new Index(m);
    let nn = 0, no = 0, nc = 0, nb = 0, ni = 0, base = 0;
    const { points, bones, keep } = this.seats ?? {}, q = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    const triangle = (e, a, b, c) => {
      if (e.where === 'in') { inner[ni++] = a; inner[ni++] = b; inner[ni++] = c; return; }
      if (e.where === 'near') { close[nn++] = a; close[nn++] = b; close[nn++] = c; return; }
      if (e.where === 'cabin') { cabin[nc++] = a; cabin[nc++] = b; cabin[nc++] = c; return; }
      let seen = !!points && e.where !== 'out';
      if (seen) {
        [a, b, c].forEach((v, k) => q[k].fromArray(P, v * 3).applyMatrix4(bones[e.bone]));
        e1.subVectors(q[1], q[0]).cross(e2.subVectors(q[2], q[0]));
        const l = e1.length() || 1;
        seen = keep(q[0], e.bone) && points.some((o) => e1.dot(e2.subVectors(o, q[0])) > -0.09 * l);
      }
      if (seen) { both[nb++] = a; both[nb++] = b; both[nb++] = c; } else { out[no++] = a; out[no++] = b; out[no++] = c; }
    };
    for (const e of this.list) for (const back of e.faces) {
      const { p, n: normal, t, a: ao, c: own, i } = e.part, { side } = e, [r, g, b, s0, s1, s2] = e.surface, count = e.part.count;
      const cr = byte(Math.sqrt(r)), cg = byte(Math.sqrt(g)), cb = byte(Math.sqrt(b)), a0 = byte(s0), a1 = byte(s1), a2 = byte(s2);
      for (let k = 0; k < count; k++) {
        const o = k * 3, d = (base + k) * 3, h = (base + k) * 4;
        P[d] = p[o] * side; P[d + 1] = p[o + 1]; P[d + 2] = p[o + 2];
        // A zero normal would become NaN in the shaders
        const x = normal[o], y = normal[o + 1], z = normal[o + 2], l = Math.hypot(x, y, z), f = l > 1e-6 ? (32767 * back) / l : 0;
        if (f) { N[h] = x * f * side; N[h + 1] = y * f; N[h + 2] = z * f; } else N[h + 1] = 32767;
        if (T) { T[(base + k) * 2] = t[k * 2]; T[(base + k) * 2 + 1] = t[k * 2 + 1]; }
        if (own) { C[h] = byte(Math.sqrt(own[o])); C[h + 1] = byte(Math.sqrt(own[o + 1])); C[h + 2] = byte(Math.sqrt(own[o + 2])); } else { C[h] = cr; C[h + 1] = cg; C[h + 2] = cb; }
        C[h + 3] = byte(ao[k]);
        S[h] = a0; S[h + 1] = a1; S[h + 2] = a2; S[h + 3] = e.bone;
      }
      const flip = side * back < 0;
      for (let k = 0; k < i.length; k += 3) triangle(e, i[k] + base, i[k + (flip ? 2 : 1)] + base, i[k + (flip ? 1 : 2)] + base);
      base += count;
    }
    const index = new Index(m);
    index.set(close.subarray(0, nn)); index.set(out.subarray(0, no), nn); index.set(cabin.subarray(0, nc), nn + no); index.set(both.subarray(0, nb), nn + no + nc); index.set(inner.subarray(0, ni), nn + no + nc + nb);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
    if (T) g.setAttribute('uv', new THREE.BufferAttribute(T, 2));
    g.setAttribute('tint', new THREE.BufferAttribute(C, 4, true));
    g.setAttribute('surf', new THREE.BufferAttribute(S, 4));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.userData = { outside: [0, nn + no + nc + nb], far: [nn, no + nc + nb], seat: [nn + no + nc, nb + ni], waiting: [nn + no, nc + nb + ni] };
    g.setDrawRange(...g.userData.outside);
    return g;
  }
}

// Draw only what can be seen from there: 'seat', 'outside', 'far', or 'waiting', which is
// the seat with the plain cabin.
export const drawFrom = (mesh, place) => {
  const [start, count] = mesh.geometry.userData[place];
  mesh.geometry.setDrawRange(start, count);
  mesh.visible = count > 0;
};
