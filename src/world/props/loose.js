// Light things a car can send flying: crates, cones, buckets, bins, boards. Each
// kind is one instanced mesh; only a few bodies move at any moment.
import * as THREE from 'three';
import { L, Mesher, S } from '../town/mesher.js';
import { rects } from '../town/signs.js';
import { crate, shrub } from './clutter.js';
import { rng } from '../../core/math.js';

const MAX = 72, AWAKE = 18, WAKE_RANGE = 45, GRAVITY = 9.81;

// Drawn about the middle of the body. [half extents, mass]
const KINDS = {
  crate: { half: [0.3, 0.135, 0.2], mass: 2.5, draw: (m, lod = 0) => crate(m, 0, -0.135, 0, 0x2c6db5, 0.6, 0.4, 0.27, lod) },
  crateYellow: { half: [0.3, 0.135, 0.2], mass: 2.5, draw: (m, lod = 0) => crate(m, 0, -0.135, 0, 0xdcae2a, 0.6, 0.4, 0.27, lod) },
  foam: { half: [0.3, 0.12, 0.2], mass: 0.8, draw: (m) => { m.age = 0.2; m.style(L.plaster, 0xeef0ec).box(-0.3, -0.12, -0.2, 0.3, 0.09, 0.2); m.box(-0.31, 0.09, -0.21, 0.31, 0.12, 0.21); m.style(L.paint, 0x2b6fae).front(-0.16, -0.04, 0.16, 0.05, 0.202); m.back(-0.16, -0.04, 0.16, 0.05, -0.202); } },
  cone: { half: [0.18, 0.35, 0.18], mass: 1.8, draw: (m) => { m.age = 0.35; m.style(L.paint, 0x2a2b2c).box(-0.19, -0.35, -0.19, 0.19, -0.32, 0.19); m.style(L.paint, 0xe0531c, 0.2).lathe(0, 0, [[0.13, -0.32], [0.092, -0.06]], 12, false); m.style(L.paint, 0xf0eee6, 0.3).lathe(0, 0, [[0.092, -0.06], [0.062, 0.14]], 12, false); m.style(L.paint, 0xe0531c, 0.2).lathe(0, 0, [[0.062, 0.14], [0.03, 0.35]], 12); } },
  bucket: { half: [0.24, 0.3, 0.24], mass: 2.2, draw: (m) => { m.age = 0.4; m.style(L.paint, 0x3f78a8, 0.3).shade(1, 0.8).lathe(0, 0, [[0.19, -0.3], [0.235, 0.22]], 12, false); m.lathe(0, 0, [[0.25, 0.22], [0.25, 0.26], [0.1, 0.3]], 12); } },
  menu: { half: [0.26, 0.43, 0.2], mass: 5, draw: (m) => board(m, 'menu') },
  standCafe: { half: [0.26, 0.43, 0.2], mass: 5, draw: (m) => board(m, 'standCafe') },
  plant: { half: [0.2, 0.42, 0.2], mass: 7, draw: (m, lod = 0) => { const r = rng(77); m.age = 0.3; m.style(L.lysin, 0xa05f3e).lathe(0, 0, [[0.13, -0.42], [0.18, -0.12], [0.195, -0.12], [0.195, -0.08]], 10, false); m.style(L.dirt, 0x54422f).disc(0, -0.1, 0, 0.18, 9); shrub(m, 0, -0.12, 0, 0.27, 0.54, 0x5d7f3a, lod, r); } },
};
function board(m, skin) {
  m.age = 0.3;
  for (const yaw of [0, Math.PI]) {
    m.push(0, 0, 0, yaw).move(0, 0.42, 0.02).pitch(-0.19).move(0, -0.85, 0);
    m.style(L.wood, 0x6b4a30).box(-0.27, 0, -0.02, 0.27, 0.85, 0.0);
    m.picture(rects[skin], -0.24, 0.09, 0.24, 0.80, 0.006);
    m.pop();
  }
}
const DEFAULT_CAP = 16;

// `plain` makes a mesher for the weak tiers: everything then shares a single mesh, and a
// body that moves rewrites its own corners.
export function createLoose(ctx, material, plain = null) {
  const { world } = ctx, list = ctx.dynamics ?? [];
  const group = new THREE.Group();
  group.name = 'town-loose';
  const bodies = [], byKind = {};
  const Q = new THREE.Quaternion(), V = new THREE.Vector3(), P = new THREE.Vector3(), M = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0), QY = new THREE.Quaternion();
  let awake = 0, turn = 0, one = null;

  // Rest `on` metres above the ground at x, z, turned by yaw.
  function add(kind, x, y, z, yaw) {
    const k = KINDS[kind], set = (byKind[kind] ??= []);
    if (!k || bodies.length >= MAX || set.length >= DEFAULT_CAP) return null;
    const [hx, hy, hz] = k.half;
    const b = {
      cx: x, cy: y + hy, cz: z, hx, hy, hz, yaw, vx: 0, vz: 0, yawRate: 0, mass: k.mass, active: false, kind: 'prop',
      vy: 0, moving: false, still: 0, spin: new THREE.Vector3(), q: new THREE.Quaternion().setFromAxisAngle(UP, yaw), set, slot: set.length,
      home: [x, y + hy, z, yaw], moved: false,
      hit(jx, jy, jz, px, py, pz) {
        if (!Number.isFinite(jx + jz)) return;
        if (!b.moving) { if (awake >= AWAKE) land(oldest()); b.moving = true; awake++; }
        b.moved = true;
        b.still = 0;
        b.vx = THREE.MathUtils.clamp(b.vx + jx / b.mass, -70, 70);
        b.vz = THREE.MathUtils.clamp(b.vz + jz / b.mass, -70, 70);
        const speed = Math.hypot(b.vx, b.vz);
        b.vy = Math.max(b.vy, Math.min(9, 0.6 + speed * 0.16) * (0.7 + 0.6 * Math.random()));
        // Tumble about the axis across its path, plus whatever the offset adds.
        const s = Math.min(16, speed / (hy * 3 + 0.3));
        b.spin.set((b.vz / (speed + 0.01)) * s, ((pz - b.cz) * jx - (px - b.cx) * jz) / (b.mass * 0.25 + 1), (-b.vx / (speed + 0.01)) * s);
        b.spin.y = THREE.MathUtils.clamp(b.spin.y, -12, 12);
        void jy; void py;
      },
    };
    set.push(b); bodies.push(b); list.push(b);
    return b;
  }
  // Drop whatever was put within r of a spot that something solid now takes.
  function clear(x, z, r) {
    for (const b of bodies.filter((q) => Math.hypot(q.cx - x, q.cz - z) < r + q.hx)) {
      for (const from of [bodies, list, b.set]) { const i = from.indexOf(b); if (i >= 0) from.splice(i, 1); }
      b.set.forEach((q, i) => { q.slot = i; });
    }
  }
  const oldest = () => bodies.reduce((a, b) => (b.moving && (!a || b.still > a.still) ? b : a), null);

  const N3 = new THREE.Vector3();
  function write(b) {
    if (one) { // its own stretch of the shared mesh
      const { position, normal } = one.geometry.attributes, { from, rest: shape, turn: facing } = b;
      for (let i = 0; i < shape.length; i += 3) {
        const v = from + i / 3;
        P.set(shape[i], shape[i + 1], shape[i + 2]).applyQuaternion(b.q);
        position.setXYZ(v, P.x + b.cx, P.y + b.cy, P.z + b.cz);
        N3.set(facing[i], facing[i + 1], facing[i + 2]).applyQuaternion(b.q);
        normal.setXYZ(v, N3.x, N3.y, N3.z);
      }
      position.needsUpdate = normal.needsUpdate = true;
      return;
    }
    b.set.mesh.setMatrixAt(b.slot, M.compose(P.set(b.cx, b.cy, b.cz), b.q, ONE));
    b.set.mesh.instanceMatrix.needsUpdate = true;
  }

  function rest(b) {
    if (!b || !b.moving) return;
    b.moving = false; awake--;
    b.vx = b.vz = b.vy = b.yawRate = 0;
    b.spin.set(0, 0, 0);
  }

  // Too many in the air: set this one down where it is.
  function land(b) {
    if (!b) return;
    b.q.setFromAxisAngle(UP, b.yaw);
    b.cy = height(b.cx, b.cz, b.cy) + b.hy;
    rest(b);
    write(b);
  }

  function step(b, dt) {
    b.vy -= GRAVITY * dt;
    b.cx += b.vx * dt; b.cy += b.vy * dt; b.cz += b.vz * dt;
    const w = b.spin.length();
    if (w > 1e-3) b.q.premultiply(Q.setFromAxisAngle(V.copy(b.spin).divideScalar(w), w * dt)).normalize();
    // Height of the lowest corner in the present pose.
    const ax = V.set(1, 0, 0).applyQuaternion(b.q).y, ay = V.set(0, 1, 0).applyQuaternion(b.q).y, az = V.set(0, 0, 1).applyQuaternion(b.q).y;
    const low = Math.abs(ax) * b.hx + Math.abs(ay) * b.hy + Math.abs(az) * b.hz;
    const floor = height(b.cx, b.cz, b.cy);
    if (b.cy - low < floor) {
      b.cy = floor + low;
      if (b.vy < -1.2) { b.vy *= -0.32; b.spin.multiplyScalar(0.7); } else b.vy = 0;
      const drag = Math.exp(-3.2 * dt);
      b.vx *= drag; b.vz *= drag; b.spin.multiplyScalar(Math.exp(-3.5 * dt));
      const slow = b.vx * b.vx + b.vz * b.vz + w * w * 0.05 < 0.12;
      if (slow) {
        // Ease the nearest face down flat.
        const big = Math.abs(ay) >= Math.abs(ax) && Math.abs(ay) >= Math.abs(az) ? [0, Math.sign(ay) || 1, 0] : Math.abs(ax) >= Math.abs(az) ? [Math.sign(ax), 0, 0] : [0, 0, Math.sign(az)];
        V.set(big[0], big[1], big[2]).applyQuaternion(b.q);
        QY.setFromUnitVectors(V, UP);
        Q.identity().slerp(QY, Math.min(1, dt * 9));
        b.q.premultiply(Q).normalize();
        b.still += dt;
        if (b.still > 0.8) rest(b);
      }
    }
    b.yaw = Math.atan2(2 * (b.q.w * b.q.y + b.q.x * b.q.z), 1 - 2 * (b.q.y * b.q.y + b.q.x * b.q.x));
    b.yawRate = b.spin.y;
  }

  const out = { height: 0, normal: { x: 0, y: 1, z: 0 }, surface: '' };
  const height = (x, z, y) => { const g = world.ground(x, z, y + 0.5, out) ?? out; return Number.isFinite(g.height) ? g.height : world.terrainHeight(x, z); };

  function finish() {
    let triangles = 0;
    if (plain) {
      if (!bodies.length) return { triangles, bodies: 0 };
      const m = plain();
      for (const b of bodies) {
        b.from = m.count;
        KINDS[Object.keys(byKind).find((k) => byKind[k] === b.set)].draw(m, 1);
        b.rest = m.P.slice(b.from * 3, m.count * 3);
        b.turn = new Float32Array(b.rest.length);
        for (let i = 0; i < b.turn.length; i++) b.turn[i] = m.N[(b.from + Math.floor(i / 3)) * 4 + (i % 3)] / 127;
      }
      one = new THREE.Mesh(m.geometry(), material);
      one.name = 'loose';
      one.frustumCulled = false;
      one.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
      one.geometry.attributes.normal.setUsage(THREE.DynamicDrawUsage);
      group.add(one);
      for (const b of bodies) write(b);
      return { triangles: m.triangles, bodies: bodies.length };
    }
    for (const [kind, set] of Object.entries(byKind)) {
      if (!set.length) continue;
      const m = new Mesher(1024);
      KINDS[kind].draw(m);
      const g = m.geometry(), mesh = new THREE.InstancedMesh(g, material, set.length);
      mesh.name = `loose ${kind}`;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.layers.set(1);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      set.mesh = mesh;
      triangles += m.triangles * set.length;
      group.add(mesh);
      for (const b of set) write(b);
    }
    return { triangles, bodies: bodies.length };
  }

  const home = () => {
    for (const b of bodies) if (b.moved) {
      rest(b); b.moved = false;
      [b.cx, b.cy, b.cz, b.yaw] = b.home;
      b.q.setFromAxisAngle(UP, b.yaw);
      write(b);
    }
  };
  ctx.bus?.on?.('reset', home);
  ctx.bus?.on?.('rewind', ({ on }) => { if (!on) home(); });

  return {
    group, add, clear, finish, bodies,
    update(dt, x, z) {
      // Only bodies near the car take part in collisions; look at a few per frame.
      for (let i = 0; i < 12 && bodies.length; i++) {
        const b = bodies[(turn = (turn + 1) % bodies.length)], dx = b.cx - x, dz = b.cz - z;
        // With several cars on the road, near any of them.
        const near = ctx.crowd?.some((p) => (b.cx - p.x) ** 2 + (b.cz - p.z) ** 2 < WAKE_RANGE * WAKE_RANGE * 9);
        b.active = near || b.moving || dx * dx + dz * dz < WAKE_RANGE * WAKE_RANGE * 9;
      }
      if (!awake) return;
      const h = Math.min(dt, 0.05) / 2;
      for (const b of bodies) if (b.moving) { step(b, h); if (b.moving) step(b, h); write(b); }
    },
    dispose() { for (const b of bodies) { const i = list.indexOf(b); if (i >= 0) list.splice(i, 1); } group.traverse((o) => o.isInstancedMesh && o.dispose()); },
  };
}
void S;
