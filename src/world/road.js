// The carriageway: asphalt, laid markings, and the kerbs and gutters beside it.
import * as THREE from 'three';
import { rng } from '../core/math.js';
import { HARD } from './roadMesher.js';
import { CROSSINGS, CROSSING_LENGTH } from './roadMarks.js';
import { LEFT, RIGHT } from './trackProfile.js';

// Growing buffers with the attribute set of the road shader.
class RoadBuffer {
  constructor(marks, light) {
    Object.assign(this, { marks, light, p: [], n: [], uv: [], along: [], lane: [], wear: [], lit: [], mark: [], index: [], count: 0 });
    this.out = { x: 0, y: 0, z: 0 };
    this.l4 = [1, 1, 0, 0];
  }

  vertex(stations, st, l, lift, bridge, mark = null, raw = false) {
    const [x, y, z] = stations.onRoad(st, l, lift), n = stations.normal(st, l, this.out), { marks } = this;
    const s = st.s, inside = Math.max(0, s);
    this.p.push(x, y, z);
    this.n.push(n.x, n.y, n.z);
    this.uv.push(l, s);
    this.along.push(st.hx, st.hz);
    this.lane.push(st.hw, marks.centre(inside), raw ? 2 : mark ? 0 : marks.grit(inside), marks.inset(inside));
    this.wear.push(marks.repairs(inside) * 255, marks.skid(s) * 255, (marks.line(s) * 0.5 + 0.5) * 255, bridge * 255);
    this.light(x, y, z, n.x, n.y, n.z, this.l4);
    this.lit.push(this.l4[0] * 255, this.l4[1] * 255, Math.min(255, this.l4[2] * 255), marks.tone(inside) * 127.5);
    if (mark) this.mark.push(mark[0], mark[1]);
    return this.count++;
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    const add = (name, array, size, normalized = false) => g.setAttribute(name, new THREE.BufferAttribute(array, size, normalized));
    add('position', new Float32Array(this.p), 3);
    add('normal', new Float32Array(this.n), 3);
    add('uv', new Float32Array(this.uv), 2);
    add('along', new Float32Array(this.along), 2);
    add('lane', new Float32Array(this.lane), 4);
    add('wear', Uint8Array.from(this.wear), 4, true);
    add('light', Uint8Array.from(this.lit), 4, true);
    if (this.mark.length) add('mark', new Float32Array(this.mark), 2);
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(this.index), 1));
    g.computeBoundingSphere();
    return g;
  }
}

export function buildRoad({ track, field, stations, marks, materials, meshers, tunnelLight }) {
  const group = new THREE.Group();
  group.name = 'road';
  const daylight = (x, y, z, nx, ny, nz, out) => { out[0] = out[1] = 1; out[2] = out[3] = 0; };
  let triangles = 0;
  const add = (buffer, material, name, order) => {
    const mesh = new THREE.Mesh(buffer.geometry(), material);
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = order;
    group.add(mesh);
    triangles += buffer.index.length / 3;
  };
  const lightFor = (chunk) => (chunk.kind === 'tunnel' ? tunnelLight : daylight);

  for (const chunk of stations.chunks) {
    const buffer = new RoadBuffer(marks, lightFor(chunk)), { columns } = chunk;
    const bridge = chunk.kind === 'bridge' ? 1 : 0;
    for (const st of chunk.stations) {
      for (let c = 0; c <= columns; c++) buffer.vertex(stations, st, st.hw * (1 - (2 * c) / columns), 0, bridge);
    }
    const w = columns + 1;
    for (let i = 0; i + 1 < chunk.stations.length; i++) {
      for (let c = 0; c < columns; c++) { // column 0 is the left edge
        const a = i * w + c, b = a + 1, d = a + w, e = d + 1;
        buffer.index.push(a, b, e, a, e, d);
      }
    }
    add(buffer, materials.road, `road-${chunk.kind}`, 0);
    buildStrips(chunk, stations, field, meshers.for(chunk));
  }

  const paint = paintInto({ track, stations, marks, rects: materials.rects }, lightFor);
  layMarkings({ track, stations, marks }, paint.lay);
  for (const buffer of paint.buffers()) add(buffer, materials.marking, 'road-markings', 1);
  return { object3d: group, triangles: () => triangles };
}

// Gutter, kerb and footway: one profile whose dimensions vary along the road.
function buildStrips(chunk, stations, field, mesher) {
  if (chunk.kind !== 'open') return;
  for (const side of [LEFT, RIGHT]) {
    const lids = (s) => (s > 792 && s < 1290) || (side === LEFT && (s < 792 || s > 4465));
    const rings = chunk.stations.map((st) => {
      const { gutter, dip, kerb, top, width, end } = field.readStrip(side, st.at.i, st.at.f);
      return { st, d: [0, gutter, gutter + 0.04, top, width], h: [0, dip, kerb, kerb, end + 0.012 * (width - top)] };
    });
    for (let part = 0; part < 4; part++) {
      const walkway = part === 3;
      let previous = null;
      for (const ring of rings) {
        if (walkway && ring.d[4] - ring.d[3] < 0.03) { previous = null; continue; }
        const layer = part === 0 && lids(ring.st.s) ? HARD.lid : walkway ? HARD.paving : HARD.concrete;
        mesher.style(layer, part === 0 && layer === HARD.concrete ? [0.86, 0.86, 0.84] : null);
        const a = stations.beyond(ring.st, side, ring.d[part], ring.h[part]);
        const b = stations.beyond(ring.st, side, ring.d[part + 1], ring.h[part + 1]);
        const run = ring.d[part + 1] - ring.d[part], rise = ring.h[part + 1] - ring.h[part], len = Math.hypot(run, rise) || 1;
        const sign = side === LEFT ? 1 : -1, out = -rise / len, up = run / len;
        const nx = ring.st.lx * sign * out, nz = ring.st.lz * sign * out;
        const v = ring.st.s;
        const i = mesher.vertex(...a, nx, up, nz, ring.d[part], v);
        mesher.vertex(...b, nx, up, nz, ring.d[part] + len, v);
        if (previous !== null) {
          if (side === LEFT) mesher.quad(previous, i, i + 1, previous + 1);
          else mesher.quad(previous, previous + 1, i + 1, i);
        }
        previous = i;
      }
    }
  }
}

function paintInto({ track, stations, marks, rects }, lightFor) {
  const buffers = new Map();
  const L = track.length;
  const bufferFor = (chunk) => {
    if (!buffers.has(chunk)) buffers.set(chunk, new RoadBuffer(marks, lightFor(chunk)));
    return buffers.get(chunk);
  };

  // Lay a rect between s0..s1 and l0 (driver's left) .. l1. `back` turns it to
  // face oncoming traffic. Split at chunk ends and at the road's own stations.
  function lay(name, s0, s1, l0, l1, { back = false, raw = false, repeat = 1, lift = 0.004 } = {}) {
    if (s0 < 0) { s0 += L; s1 += L; }
    const [u0, v0, u1, v1] = rects[name];
    for (const chunk of stations.chunks) {
      const a = Math.max(s0, chunk.s0), b = Math.min(s1, chunk.s1);
      if (b - a < 1e-4) continue;
      const buffer = bufferFor(chunk), bridge = chunk.kind === 'bridge' ? 1 : 0;
      const cuts = [stations.station(a), ...chunk.stations.filter((q) => q.s > a + 0.01 && q.s < b - 0.01), stations.station(b)];
      cuts[0].s = a; cuts[cuts.length - 1].s = b;
      for (let r = 0; r < repeat; r++) {
        const la = l0 + ((l1 - l0) * r) / repeat, lb = l0 + ((l1 - l0) * (r + 1)) / repeat;
        const across = Math.max(1, Math.ceil(Math.abs(lb - la) / 0.8));
        const start = buffer.count;
        for (const st of cuts) {
          let t = (st.s - s0) / (s1 - s0);
          if (back) t = 1 - t;
          for (let c = 0; c <= across; c++) {
            const q = c / across, w = back ? 1 - q : q;
            buffer.vertex(stations, st, la + (lb - la) * q, lift, bridge, [u0 + (u1 - u0) * w, v0 + (v1 - v0) * t], raw);
          }
        }
        const w = across + 1, forward = lb < la;
        for (let i = 0; i + 1 < cuts.length; i++) {
          for (let c = 0; c < across; c++) {
            const p = start + i * w + c, e = p + w + 1;
            if (forward) buffer.index.push(p, p + 1, e, p, e, p + w); else buffer.index.push(p, e, p + 1, p, p + w, e);
          }
        }
      }
    }
  }
  return { lay, buffers: () => buffers.values() };
}

// Everything painted on the road or let into it but the lines along it, by calls to
// lay(name, s0, s1, l0, l1, { back, raw, repeat }).
export function layMarkings({ track, stations, marks }, lay) {
  const L = track.length;
  const half = (s) => track.widthAt(s) / 2;
  const laneMid = (s) => (half(s) - marks.inset(s)) / 2;
  const word = (name, s, width, len, back = false) => {
    const m = laneMid(s) * (back ? -1 : 1);
    lay(name, s, s + len, m + width / 2, m - width / 2, { back });
  };
  const stopLine = (s, back = false, w = 0.4) => {
    const edge = half(s) - marks.inset(s) - 0.1;
    lay('white', s, s + w, back ? -0.12 : edge, back ? -edge : 0.12);
  };

  // Start and finish. The chequers are large: from the grid they are seen at five degrees.
  lay('chequer', 0, 2, half(0) - 0.1, -half(0) + 0.1, { repeat: 3 });
  // The player starts alone, 16 m back in the middle of the road: a box around the nose
  // of the car, and the word beside it where the car does not hide it from the camera.
  const slot = (s, m, reach) => {
    lay('white', s, s + 0.2, m + 1.35, m - 1.35);
    lay('white', s - reach, s, m + 1.35, m + 1.15);
    lay('white', s - reach, s, m - 1.15, m - 1.35);
  };
  slot(L - 13.25, 0, 2.6);
  lay('start', -11.3, -8.5, 4.75, 2.0);
  for (let k = 1; k < 7; k++) slot(L - 18 - k * 8, laneMid(L - 18 - k * 8) * (k & 1 ? 1 : -1), 1.4);

  for (const s of CROSSINGS) {
    const hw = half(s) - 0.35;
    for (let l = 0; l < hw; l += 0.9) {
      lay('white', s, s + CROSSING_LENGTH, l + 0.225, l - 0.225);
      if (l > 0) lay('white', s, s + CROSSING_LENGTH, -l + 0.225, -l - 0.225);
    }
    stopLine(s - 2.6);
    stopLine(s + CROSSING_LENGTH + 2.2, true);
    for (const ahead of [30, 48]) {
      word('diamond', s - ahead, 1.5, 5);
      word('diamond', s + CROSSING_LENGTH + ahead - 5, 1.5, 5, true);
    }
  }
  // Village junctions.
  stopLine(1046);
  word('stop', 1037.4, 1.5, 6.4);
  stopLine(968, true);
  word('stop', 970.6, 1.5, 6.4, true);
  word('slow', 858, 1.5, 4.4);
  word('slow', 1190, 1.5, 4.4, true);
  word('curve', 1312, 1.35, 6.8);
  word('curve', 1716, 1.35, 6.8);
  word('curve', 2172, 1.35, 6.8);
  word('slow', 1548, 1.5, 4.4, true);
  word('slow', 1934, 1.5, 4.4, true);
  for (const s of [96, 420, 776, 1216, 4480]) word('forty', s, 2.6, 5);
  for (const s of [150, 640, 836, 1262]) word('forty', s, 2.6, 5, true);
  for (const s of [1604, 1960, 2806, 3330, 3700, 4350]) word('fifty', s, 2.6, 5);
  for (const s of [1700, 2120, 2900, 3420, 3800, 4060]) word('fifty', s, 2.6, 5, true);

  // Ironwork in the streets of the town.
  const random = rng(4242);
  for (let s = 36; s < 1230; s += random.range(38, 74)) {
    if (CROSSINGS.some((c) => Math.abs(s - c - 2) < 6) || Math.abs(s - 1041) < 7 || Math.abs(s - 973) < 7) continue;
    const l = random.pick([-1, 1]) * random.range(0.8, half(s) - 1.1);
    lay(random.chance(0.4) ? 'fish' : 'cover', s, s + 0.64, l + 0.32, l - 0.32, { raw: true });
  }
  // Expansion joints of the bridge.
  const { bridge } = { bridge: stations.chunks.filter((c) => c.kind === 'bridge') };
  const b0 = bridge[0].s0, b1 = bridge[bridge.length - 1].s1;
  for (const s of [b0 + 0.05, b0 + 80, b0 + 160, b1 - 0.45]) {
    lay('joint', s, s + 0.4, half(s) - 0.02, -half(s) + 0.02, { raw: true, repeat: 6 });
  }
}
