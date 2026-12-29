// Instanced pieces of the harbour: tetrapods and bollards that stay put, and the
// light things (boxes, floats, cones, drums) that a car sends flying.
import * as THREE from 'three';
import { clamp, lerp, rng } from '../../core/math.js';
import { Kit, LAYER } from './kit.js';
import { Batch, Pool } from './pools.js';
import { crateTrim } from './fittings.js';
import { BOLLARDS, BOLLARD_Z, DECK } from './layout.js';

const { PLAIN, PAINT, GALV, RUST, CONCRETE, CRATE, FOAM } = LAYER;
const BODIES = 40;       // entries this department keeps in ctx.dynamics
const LOOSE = 72;        // most things in motion at once
const NOTICE = 16;       // metres from the car at which props become solid

function tetrapod(sides, caps, cheap = false) {
  const k = new Kit(400).use(CONCRETE, '#c3c0b5', 0.6).marine(1);
  // Unit height: legs from a common centre at 109.5 degrees.
  const legs = [[0, 1, 0], ...[0, 1, 2].map((i) => { const a = (i * Math.PI * 2) / 3; return [Math.cos(a) * 0.943, -0.333, Math.sin(a) * 0.943]; })];
  for (const [x, y, z] of legs) k.cyl(x * 0.02, y * 0.02, z * 0.02, x * 0.6, y * 0.6, z * 0.6, 0.235, 0.135, sides, caps);
  return k.geometry(cheap);
}

// Each takes an empty kit; what it leaves out depends on the kit's grade.
const shapes = {
  crate: (k) => {
    k.fit = true;
    k.use(CRATE, '#ffffff', 0.4).box(0, 0, 0, 0.3, 0.135, 0.2, 'yY');
    k.open(0.4).use(CRATE, '#ffffff', 0.5).face([-0.29, -0.115, 0.19], [0.29, -0.115, 0.19], [0.29, -0.115, -0.19], [-0.29, -0.115, -0.19]).open(1);
    k.fit = false; if (!k.plain && !k.coarse) { crateTrim(k, '#ffffff', -0.14); return; }
    // Rolled rim.
    k.use(PLAIN, '#ffffff', 0.4);
    k.box(0, 0.13, 0.2, 0.312, 0.012, 0.014).box(0, 0.13, -0.2, 0.312, 0.012, 0.014).box(0.3, 0.13, 0, 0.014, 0.012, 0.2).box(-0.3, 0.13, 0, 0.014, 0.012, 0.2);
  },
  foam: (k, signs) => {
    k.fit = true;
    k.use(FOAM, '#ffffff', 0.2).rbox(0, 0, 0, 0.31, 0.16, 0.2, 0.012); k.fit = false;
    if (!k.plain) for (const s of [1, -1]) k.push().yaw(s > 0 ? 0 : Math.PI).sign(signs.rects.foamside, 0, -0.04, 0.2035, 0.17, 0.0765).pop();
  },
  float: (k) => k.use(PLAIN, '#ffffff', 0.4).ball(0, 0, 0, 0.17, k.plain ? 12 : 20, k.plain ? 8 : 12).turned(0, 0.15, 0, [[0.05, 0], [0.045, 0.05], [0.02, 0.06], [0, 0.06]], k.plain ? 8 : 12),
  cone: (k) => {
    const n = k.plain ? 14 : 22;
    k.use(PLAIN, k.plain ? '#d9481f' : '#26282a', 0.4); if (k.plain) k.box(0, -0.33, 0, 0.19, 0.02, 0.19, 'y'); else k.rbox(0, -0.33, 0, 0.19, 0.02, 0.19, 0.012);
    k.use(PLAIN, '#d9481f', 0.35).turned(0, -0.31, 0, [[0.155, 0, 1], [0.15, 0.015], [0.138, 0.022], [0.105, 0.17, 1]], n).turned(0, -0.31, 0, [[0.078, 0.31, 1], [0.034, 0.6], [0.032, 0.63], [0.024, 0.64, 1], [0.02, 0.62]], n);
    k.use(PLAIN, '#efeee8', 0.25).turned(0, -0.31, 0, [[0.1065, 0.17, 1], [0.0795, 0.31, 1]], n);
  },
  drum: (k) => k.use(PAINT, '#ffffff', 0.72).lathe([[0, -0.44], [0.29, -0.44, 1], [0.29, -0.16], [0.302, -0.145], [0.29, -0.13], [0.29, 0.13], [0.302, 0.145], [0.29, 0.16], [0.29, 0.43], [0.3, 0.435], [0.3, 0.448], [0.285, 0.45, 1], [0.275, 0.43, 1], [0, 0.43]], k.plain ? 16 : 26),
};
// Small enough that the grades for a whole harbour would drop them.
const SMALL = { round: 0.4, bar: 0.02, speck: 0.004, cloth: 0.4, plain: true, slack: 0.03 };
const shape = (name, signs, cheap, simple = cheap) => { const k = new Kit(300); if (simple) { k.grade = SMALL; k.plain = true; } shapes[name](k, signs); return k.geometry(cheap); };

// Half extents, mass, and whether it rolls.
const KINDS = {
  crate: { h: [0.3, 0.14, 0.2], mass: 2.5, reach: 210 },
  foam: { h: [0.31, 0.16, 0.2], mass: 3.5, reach: 210 },
  float: { h: [0.17, 0.17, 0.17], mass: 1.2, round: true, reach: 170 },
  cone: { h: [0.17, 0.35, 0.17], mass: 1.6, reach: 210 },
  drum: { h: [0.29, 0.44, 0.29], mass: 14, reach: 230 },
};

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _axis = new THREE.Vector3(), _dq = new THREE.Quaternion(), _up = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export function createProps(ctx, materials, tier) {
  const group = new THREE.Group(), { cheap } = tier, share = tier.props;
  const random = rng(8080);
  const batch = cheap ? new Batch('loose', materials.loose) : null, pools = {}, all = [];
  const add = (pool) => { all.push(pool); return pool; };
  for (const x of BOLLARDS) ctx.placement?.claim({ x, z: BOLLARD_Z, hx: 0.3, hz: 0.3, yaw: 0, kind: 'bollard' });
  for (const [name, { reach }] of Object.entries(KINDS)) {
    pools[name] = cheap ? batch.pool(shape(name, materials.signs, true), reach * share)
      : add(new Pool(name, materials.kit, [{ geometry: shape(name, materials.signs, false), reach: 34 * share }, { geometry: shape(name, materials.signs, false, true), reach: reach * share }], { shadow: name === 'float' ? 0 : 30 }));
  }
  // Tetrapods lie on the open side of the breakwaters: far ones are only seen from the coast road.
  let tetra = null;
  if (cheap) { if (share > 0.4) { const pool = batch.pool(tetrapod(3, 0, true), 190); let n = 0; tetra = { add: (...a) => (n++ % 3 ? 0 : pool.add(...a)) }; } } else {
    tetra = add(new Pool('tetrapods', materials.kit, [{ geometry: tetrapod(9, 1), reach: 60 * share }, { geometry: tetrapod(5, 1), reach: 85 * share }, { geometry: tetrapod(3, 0), reach: 460 * share }]));
    if (share < 1) { const pool = tetra; let n = 0; tetra = { add: (x, y, z, size, ...rest) => (n++ % 3 ? pool.add(x, y, z, size * 1.12, ...rest) : 0) }; }
    // Cast iron: the crown worn bright by ropes, the foot held down by studs in their pockets.
    const cast = new Kit(600).use(PAINT, '#33383a', 0.85).lathe([[0.27, 0, 1], [0.27, 0.04], [0.26, 0.05], [0.19, 0.062], [0.17, 0.075], [0.145, 0.16], [0.15, 0.3], [0.24, 0.38], [0.262, 0.43], [0.25, 0.475]], 28).use(GALV, '#6e6a64', 0.9).lathe([[0.25, 0.475], [0.2, 0.51], [0.1, 0.528], [0, 0.53]], 28);
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) * Math.PI / 3; cast.use(RUST, '#b9a898', 0.2).turned(Math.cos(a) * 0.225, 0.05, Math.sin(a) * 0.225, [[0.026, 0, 1], [0.026, 0.022, 1], [0.012, 0.024], [0.012, 0.042, 1], [0, 0.042]], 6); }
    const bollards = add(new Pool('bollards', materials.kit, [
      { geometry: cast.geometry(), reach: 60 * share },
      { geometry: new Kit(100).use(PAINT, '#33383a', 0.85).lathe([[0.2, 0], [0.15, 0.2], [0.25, 0.42], [0, 0.52]], 6).geometry(), reach: 260 * share },
    ], { shadow: 30 }));
    for (const x of BOLLARDS) bollards.add(x, DECK, BOLLARD_Z);
  }
  if (batch) { all.push(batch); ctx.modules.sky?.onShade?.((shadeAt) => batch.shade(shadeAt)); }

  // --- Loose things ---
  const items = [], stacks = [];
  function item(kind, x, y, z, yaw, colour) {
    const { h } = KINDS[kind];
    const it = {
      kind, spec: KINDS[kind], index: pools[kind].add(x, y, z, 1, _q.setFromAxisAngle(UP, yaw), colour),
      p: new THREE.Vector3(x, y, z), q: _q.clone(), home: new THREE.Vector3(x, y, z), homeQ: _q.clone(),
      v: new THREE.Vector3(), w: new THREE.Vector3(), moving: false, away: false, still: 0, r: Math.hypot(...h) * 0.8, stack: null,
    };
    items.push(it);
    return it;
  }
  // A pile acts as one solid until something knocks it over.
  function pile(kind, x, z, yaw, count, colours, { y = DECK, jitter = 0.05, claim = true } = {}) {
    const { h, mass } = KINDS[kind], members = [];
    for (let i = 0; i < count; i++) members.push(item(kind, x + random.range(-0.012, 0.012), y + h[1] * (2 * i + 1) + 0.002, z + random.range(-0.012, 0.012), yaw + random.range(-jitter, jitter), random.pick(colours)));
    const stack = { members, x, y: y + h[1] * count, z, hx: h[0], hy: h[1] * count, hz: h[2], yaw, mass: mass * count, standing: true };
    for (const m of members) m.stack = stack;
    stacks.push(stack);
    if (claim) ctx.placement?.claim({ x, z, hx: h[0] + 0.05, hz: h[2] + 0.05, yaw, kind: 'prop' });
    return stack;
  }
  const tetrapods = {
    add(x, y, z, size, spin) {
      _e.set(spin() * 6.28, spin() * 6.28, spin() * 6.28);
      const v = 0.82 + 0.3 * spin();
      _c.setRGB(v, v, v * 0.98);
      tetra?.add(x, y, z, size, _q.setFromEuler(_e), _c);
    },
  };
  const _c = new THREE.Color();

  const dynamics = ctx.dynamics ?? [];
  const slots = Array.from({ length: BODIES }, () => {
    const slot = {
      cx: 0, cy: 0, cz: 0, hx: 0, hy: 0, hz: 0, yaw: 0, vx: 0, vz: 0, yawRate: 0, mass: 1, active: false, kind: 'prop', owner: null,
      hit(jx, jy, jz, px, py, pz) { if (slot.owner) knock(slot.owner, jx, jy, jz, px, py, pz); },
    };
    dynamics.push(slot);
    return slot;
  });

  let moving = 0;
  function wake(it) {
    if (!it.moving) {
      // Over the cap, the one that has rolled longest stops where it is.
      if (moving >= LOOSE) { const old = items.find((o) => o.moving); if (old) rest(old); }
      it.moving = true; it.away = true; moving++;
    }
    it.still = 0;
  }
  function rest(it) { if (it.moving) { it.moving = false; moving--; } it.v.set(0, 0, 0); it.w.set(0, 0, 0); }

  function knock(owner, jx, jy, jz, px, py, pz) {
    const push = Math.hypot(jx, jz);
    if (push < 0.5) return;
    if (owner.members) {
      if (!owner.standing) return;
      owner.standing = false;
      const speed = Math.min(push / owner.mass, 17), dx = jx / push, dz = jz / push;
      owner.members.forEach((it, i) => {
        const high = (i + 0.5) / owner.members.length, s = speed * lerp(1.0, 0.45, high) * random.range(0.75, 1.1);
        wake(it);
        it.v.set(dx * s + random.range(-0.16, 0.16) * speed, random.range(0.1, 0.3) * speed + 0.4, dz * s + random.range(-0.16, 0.16) * speed);
        it.w.set(random.range(-1, 1), random.range(-1, 1), random.range(-1, 1)).multiplyScalar(2 + speed * 0.7);
      });
    } else {
      const m = owner.spec.mass, s = Math.min(push / m, 15) / push;
      wake(owner);
      owner.v.x += jx * s; owner.v.z += jz * s; owner.v.y += 0.18 * push * s + clamp(jy / m, -2, 2);
      // Lever arm about the middle turns a square hit into a tumble.
      const rx = px - owner.p.x, ry = clamp(py - owner.p.y, -0.3, 0.3), rz = pz - owner.p.z, k = 5 * s;
      owner.w.x += clamp((ry * jz - rz * jy) * k, -12, 12); owner.w.y += clamp((rz * jx - rx * jz) * k, -8, 8); owner.w.z += clamp((rx * jy - ry * jx) * k, -12, 12);
    }
  }

  const ground = { height: 0, normal: new THREE.Vector3(), surface: '' }, near = [];
  function simulate(it, dt) {
    const { p, q, v, w, spec } = it, { h, round } = spec, { world } = ctx, sea = ctx.modules.sea;
    v.y -= 9.81 * dt;
    p.addScaledVector(v, dt);
    const spin = w.length();
    if (spin > 1e-3) { _dq.setFromAxisAngle(_axis.copy(w).multiplyScalar(1 / spin), spin * dt); q.premultiply(_dq).normalize(); }
    // How far the shape reaches below its middle as it is turned now.
    let support = h[0];
    _up.set(0, 1, 0).applyQuaternion(_dq.copy(q).invert());
    if (!round) support = Math.abs(_up.x) * h[0] + Math.abs(_up.y) * h[1] + Math.abs(_up.z) * h[2];
    const floor = world.ground(p.x, p.z, p.y, ground).height;
    let touching = false, settled = true;
    if (floor < -0.4) {
      // In the harbour: everything here floats.
      const surface = (sea?.heightAt(p.x, p.z) ?? 0) - 0.03;
      if (p.y < surface + support * 0.6) {
        v.y += (surface - p.y) * 60 * dt; v.y *= Math.exp(-5 * dt); v.x *= Math.exp(-1.2 * dt); v.z *= Math.exp(-1.2 * dt); w.multiplyScalar(Math.exp(-2.5 * dt));
        touching = true;
        // Drifting is over soon, but bobbing goes on as long as anyone is near.
        settled = false;
      }
    } else if (p.y - support < floor + 0.002) {
      p.y = floor + support;
      touching = true;
      const fall = -v.y;
      if (fall > 1.2) { v.y = fall * (round ? 0.5 : 0.28); w.x += random.range(-1, 1) * fall; w.z += random.range(-1, 1) * fall; } else v.y = 0;
      const drag = round ? 0.5 : 5.2, speed = Math.hypot(v.x, v.z), keep = speed > 1e-4 ? Math.max(0, speed - drag * dt) / speed : 0;
      v.x *= keep; v.z *= keep;
      if (round) { w.x = v.z / h[0]; w.z = -v.x / h[0]; } else w.multiplyScalar(Math.exp(-3.2 * dt));
    }
    if (touching && !round) {
      // Fall over onto the nearest face.
      const ax = Math.abs(_up.x), ay = Math.abs(_up.y), az = Math.abs(_up.z);
      _v.set(0, 0, 0);
      if (ay >= ax && ay >= az) _v.y = Math.sign(_up.y); else if (ax >= az) _v.x = Math.sign(_up.x); else _v.z = Math.sign(_up.z);
      _v.applyQuaternion(q);
      _axis.crossVectors(_v, UP);
      const off = _axis.length();
      w.addScaledVector(_axis, 34 * dt);
      if (off < 0.02 && w.lengthSq() < 0.4) { _dq.setFromUnitVectors(_v, UP); q.premultiply(_dq); w.multiplyScalar(0.5); } else if (off > 0.02) settled = false;
    }
    if (Math.abs(v.x) + Math.abs(v.z) > 0.8) {
      // Walls and posts.
      const n = world.colliders.query(p.x, p.z, it.r, near);
      for (let i = 0; i < n; i++) {
        const b = near[i];
        if (p.y - 0.1 > b.cy + b.hy || p.y + 0.3 < b.cy - b.hy || b.hy < 0.1) continue;
        const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = p.x - b.cx, dz = p.z - b.cz, lx = c * dx - s * dz, lz = s * dx + c * dz;
        const ox = b.hx + it.r * 0.7 - Math.abs(lx), oz = b.hz + it.r * 0.7 - Math.abs(lz);
        if (ox <= 0 || oz <= 0) continue;
        const alongX = ox < oz, sx = alongX ? Math.sign(lx) : 0, sz = alongX ? 0 : Math.sign(lz), nx = c * sx + s * sz, nz = -s * sx + c * sz, vn = v.x * nx + v.z * nz;
        p.x += nx * Math.min(ox, oz); p.z += nz * Math.min(ox, oz);
        if (vn < 0) { v.x -= 1.35 * vn * nx; v.z -= 1.35 * vn * nz; }
      }
    }
    if (touching && settled && v.lengthSq() < 0.03 && w.lengthSq() < 0.12) { it.still += dt; if (it.still > 0.35) rest(it); } else it.still = 0;
    pools[it.kind].place(it.index, p, q);
  }

  // Loose things never end up inside each other for long.
  function separate(dt) {
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      if (!a.moving) continue;
      for (let j = 0; j < items.length; j++) {
        const b = items[j];
        if (a === b || !b.away || (b.moving && j < i)) continue;
        const dx = a.p.x - b.p.x, dy = a.p.y - b.p.y, dz = a.p.z - b.p.z, need = (a.r + b.r) * 0.78, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > need * need || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), k = ((need - d) / d) * Math.min(1, 9 * dt);
        a.p.x += dx * k; a.p.z += dz * k; a.v.x += dx * k * 3; a.v.z += dz * k * 3;
        if (b.moving) { b.p.x -= dx * k; b.p.z -= dz * k; }
      }
    }
  }

  let tidy = 0;
  // Everything back where it stood.
  function restack(s) {
    for (const it of s.members) { rest(it); it.away = false; it.p.copy(it.home); it.q.copy(it.homeQ); pools[it.kind].place(it.index, it.p, it.q); }
    s.standing = true;
  }
  const offRewind = ctx.bus?.on?.('rewind', ({ on }) => { if (!on) for (const s of stacks) if (!s.standing) restack(s); });
  function offer(slot, owner, dt) {
    slot.owner = owner; slot.active = true;
    if (owner.members) {
      slot.cx = owner.x; slot.cy = owner.y; slot.cz = owner.z; slot.hx = owner.hx; slot.hy = owner.hy; slot.hz = owner.hz; slot.yaw = owner.yaw;
      slot.vx = slot.vz = slot.yawRate = 0; slot.mass = owner.mass;
    } else {
      const { p, spec: { h, mass } } = owner, r = Math.max(h[0], h[2]) * 0.85;
      slot.cx = p.x; slot.cy = p.y; slot.cz = p.z; slot.hx = slot.hz = r; slot.hy = Math.max(h[1], 0.16); slot.yaw = 0;
      slot.vx = owner.v.x; slot.vz = owner.v.z; slot.yawRate = 0; slot.mass = mass;
    }
  }

  const api = {
    group, tetrapods, pile, item, items, stacks, pools, knock, all,
    get moving() { return moving; },
    build() { for (const p of all) p.build(group); },
    update(dt, state) {
      const car = state?.position;
      let used = 0;
      if (car && car.z > 560 && car.z < 700) {
        for (let i = 0; i < stacks.length && used < BODIES; i++) { const s = stacks[i]; if (s.standing && Math.abs(s.x - car.x) < NOTICE && Math.abs(s.z - car.z) < NOTICE) offer(slots[used++], s, dt); }
        for (let i = 0; i < items.length && used < BODIES; i++) { const it = items[i]; if (it.away && Math.abs(it.p.x - car.x) < NOTICE && Math.abs(it.p.z - car.z) < NOTICE) offer(slots[used++], it, dt); }
      }
      for (let i = used; i < BODIES; i++) { slots[i].active = false; slots[i].owner = null; }
      if (moving && dt > 0) {
        const n = Math.min(4, Math.ceil(dt / 0.0167)), h = Math.min(dt, 0.067) / n;
        for (let k = 0; k < n; k++) { for (let i = 0; i < items.length; i++) if (items[i].moving) simulate(items[i], h); separate(h); }
      }
      // Once the player is well away, somebody stacks it all up again.
      tidy += dt;
      if (tidy > 1.5) {
        tidy = 0;
        for (const s of stacks) {
          if (s.standing || (car && Math.hypot(car.x - s.x, car.z - s.z) < 260)) continue;
          restack(s);
        }
      }
    },
    dispose() {
      offRewind?.();
      for (const s of slots) { const i = dynamics.indexOf(s); if (i >= 0) dynamics.splice(i, 1); }
      for (const p of all) for (const m of p.meshes) { m.geometry.dispose(); m.dispose(); }
    },
  };
  return api;
}

const BLUE = ['#2c6db5', '#2c6db5', '#2c6db5', '#3b79bd'], MIXED = ['#2c6db5', '#e3b62f', '#2c6db5', '#3d8f6a', '#c9ccc8'], YELLOW = ['#e3b62f'], WHITE = ['#ffffff', '#f1f3f2'], ORANGE = ['#e8692b', '#e8692b', '#e9b22b', '#d9542a'];

export function placeProps(yard, props) {
  const random = rng(606), { pile } = props;
  // Rows of boxes along the working edge and beside the sheds.
  const row = (x, z, yaw, n, low, high, colours, kind = 'crate', pitch = 0.66) => { for (let i = 0; i < n; i++) pile(kind, x + Math.cos(yaw) * i * pitch, z - Math.sin(yaw) * i * pitch, yaw + (random() - 0.5) * 0.06, random.int(low, high), colours); };
  row(-419.6, 620.4, 0.04, 5, 3, 7, BLUE); row(-419.4, 620.9, 0.04, 4, 2, 5, MIXED); row(-396.2, 628.0, -0.05, 4, 2, 6, MIXED);
  row(-377, 615.4, 1.4, 3, 2, 5, BLUE); row(-355.5, 615.0, 0.1, 4, 3, 6, WHITE, 'foam'); row(-355.4, 615.5, 0.1, 3, 2, 4, WHITE, 'foam');
  row(-344, 627.8, 0, 7, 3, 7, BLUE); row(-331, 627.9, 0, 5, 2, 6, MIXED); row(-316, 615.0, 0, 6, 3, 6, WHITE, 'foam'); row(-322, 624.9, 0, 5, 3, 7, BLUE);
  row(-271, 612.2, 0.05, 4, 2, 5, YELLOW); row(-245.6, 625.2, 0, 5, 2, 6, BLUE); row(-206.6, 619.6, 1.5, 3, 2, 5, MIXED);
  row(-146, 624.8, 0.02, 6, 2, 6, BLUE); row(-115.6, 618.2, 0.02, 5, 3, 7, BLUE); row(-115.4, 617.7, 0.02, 4, 2, 6, MIXED); row(-76.5, 616.2, 1.2, 3, 2, 4, WHITE, 'foam');
  row(-21, 620.6, 0.06, 4, 2, 6, MIXED); row(20, 623.4, 0.0, 6, 2, 6, BLUE); row(68, 624.4, 1.5, 4, 2, 5, YELLOW); row(141.8, 622.6, 0, 5, 2, 6, BLUE);
  row(192, 617, 0.3, 4, 2, 5, MIXED); row(214, 616, 1.3, 4, 2, 5, BLUE); row(243, 624.4, 0, 5, 2, 6, MIXED); row(286, 623.4, 0.05, 5, 2, 5, BLUE);
  // Boxes left where a driver through a gap meets them.
  for (const x of [-366, -217, -86, 79, 204]) {
    pile('crate', x - 3.4, 621.6, 0.4, 3, BLUE, { claim: false }); pile('crate', x + 2.6, 623.4, 1.1, 4, MIXED, { claim: false }); pile('foam', x + 3.6, 619.8, 0.2, 3, WHITE, { claim: false });
    for (const s of [1, -1]) pile('cone', x + s * 5.2, 610.4, random() * 3, 1, ['#ffffff'], { claim: false });
    for (let i = 0; i < 4; i++) pile('float', x + random.range(-4, 4), random.range(620, 627), 0, 1, ORANGE, { claim: false });
  }
  for (const [x, z] of [[-476, 611], [-474.2, 611.2], [-307.6, 629.6], [-311.8, 629.9], [-283.6, 612.4], [-180.6, 611.4], [106.4, 620.4], [106.4, 625.4], [118.6, 619.4], [336.2, 608.8], [349.8, 608.8]]) pile('cone', x, z, random() * 3, 1, ['#ffffff']);
  for (const [x, z, c] of [[-283.4, 624.8, '#2f5f8f'], [-282.7, 625.2, '#a8392b'], [-183.4, 619.6, '#3f6f5a'], [-182.7, 619.3, '#2f5f8f'], [-183, 618.9, '#7a5a3a'], [104.6, 624.4, '#a8392b'], [104.2, 623.7, '#2f5f8f'], [104.8, 623.1, '#2f5f8f'], [-24, 621.4, '#3f6f5a'], [153.6, 616.2, '#a8392b'], [-446.8, 624.4, '#2f5f8f'], [-446.1, 624.7, '#7a5a3a']]) pile('drum', x, z, random() * 3, 1, [c]);
  for (let i = 0; i < 44; i++) {
    const [cx, cz] = random.pick([[-391, 621.6], [-440.5, 619.6], [-264, 613.6], [-104, 620.8], [12, 621.4], [162, 621], [262, 619.4], [34, 620.6]]);
    pile('float', cx + random.range(-2.6, 2.6), cz + random.range(-1.1, 1.1), 0, 1, ORANGE, { claim: false });
  }
}
