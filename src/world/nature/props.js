// What people have left among the plants: the citrus farmers' sheds, crates and monorail,
// vegetable plots behind the village, the paths and stones of the pine grove. All of it
// is one mesh with vertex colours.
import * as THREE from 'three';
import { noise2, rng, TAU } from '../../core/math.js';
import { liteMaterial } from '../../fx/lite.js';

const LEFT = 1, RIGHT = -1;
const lin = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
const TIN = lin(0x8f9a98), RUST = lin(0x7c4f36), WOOD = lin(0x6d5843), PALE = lin(0x9a876b), CRATE = lin(0xd0a52a), NET = lin(0x2f6fa8), CREAM = lin(0xcfc8b2);
const STONE = lin(0x8a8880), MOSS = lin(0x6f755c), STEEL = lin(0x7f8486), ORANGE = lin(0xe07c17), VERMILION = lin(0xa8402a), SOIL = lin(0x5c4632), BLOCK = lin(0x9b9a93);

class Pile {
  constructor() { this.position = []; this.normal = []; this.color = []; this.index = []; }
  // Local axes: x along, y up, z across, turned by yaw round the origin of `at`.
  frame(x, y, z, yaw = 0) { this.o = [x, y, z]; this.c = Math.cos(yaw); this.s = Math.sin(yaw); return this; }
  point(p, n, colour) {
    const { o, c, s } = this;
    this.position.push(o[0] + p[0] * c + p[2] * s, o[1] + p[1], o[2] - p[0] * s + p[2] * c);
    this.normal.push(n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c);
    this.color.push(...colour);
    return this.position.length / 3 - 1;
  }
  quad(a, b, c, d, colour, shade = 1) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    for (let i = 0; i < 3; i++) n[i] /= l;
    const low = colour.map((q) => q * shade), i = [this.point(a, n, low), this.point(b, n, low), this.point(c, n, colour), this.point(d, n, colour)];
    this.index.push(i[0], i[1], i[2], i[0], i[2], i[3]);
    return this;
  }
  // Box from its middle; pitch turns it round the z axis.
  box(x, y, z, hx, hy, hz, colour, { pitch = 0, shade = 0.75 } = {}) {
    const c = Math.cos(pitch), s = Math.sin(pitch), p = (i, j, k) => [x + i * hx * c - j * hy * s, y + i * hx * s + j * hy * c, z + k * hz];
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), colour, shade);
    this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), colour, shade);
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), colour, shade);
    this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), colour, shade);
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), colour);
    return this;
  }
  // Upright round body through [height, radius] rings.
  lathe(x, z, rings, sides, colour) {
    let last = null;
    rings.forEach(([y, r], i) => {
      const a = rings[Math.max(0, i - 1)], b = rings[Math.min(rings.length - 1, i + 1)], slope = Math.atan2(a[1] - b[1], b[0] - a[0] || 1e-3), ring = [];
      for (let k = 0; k <= sides; k++) { const t = (k / sides) * TAU, e = Math.cos(slope); ring.push(this.point([x + Math.cos(t) * r, y, z + Math.sin(t) * r], [Math.cos(t) * e, Math.sin(slope), Math.sin(t) * e], colour)); }
      if (last) for (let k = 0; k < sides; k++) this.index.push(last[k], ring[k], ring[k + 1], last[k], ring[k + 1], last[k + 1]);
      last = ring;
    });
    return this;
  }
  // Flat field stone, broken not rounded: every face has its own plane and tone, the lower
  // edge follows the ground.
  stone(r, h, random, sides, colour, ground) {
    const { o, c, s } = this, wide = random.range(0.6, 0.85), out = Array.from({ length: sides }, () => random.range(0.74, 1.14)), lean = random.range(-0.16, 0.16), slant = random.range(-0.16, 0.16);
    const ring = (q, up, k) => out.map((e, i) => {
      const a = ((i + 0.3 * k * (random() - 0.5)) / sides) * TAU, x = Math.cos(a) * r * q * e, z = Math.sin(a) * r * q * e * wide;
      return [x, ground(o[0] + x * c + z * s, o[2] - x * s + z * c) - o[1] + up + (up > 0 ? lean * x + slant * z + 0.05 * h * k * random() : 0), z];
    });
    const foot = ring(1.05, -0.14, 0), rim = ring(0.93, h * 0.72, 1), top = ring(0.66, h, 1), tone = (k) => colour.map((v) => v * k * random.range(0.86, 1.1));
    for (let i = 0; i < sides; i++) {
      const k = (i + 1) % sides;
      this.quad(foot[k], foot[i], rim[i], rim[k], tone(0.72), 0.6).quad(rim[k], rim[i], top[i], top[k], tone(0.95));
      if (i > 0 && i < sides - 1) this.quad(top[0], top[k], top[i], top[i], colour);
    }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.normal), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.color), 3));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return g;
  }
}

export function placeProps(ctx) {
  const { world, placement, quality } = ctx, { track } = world, random = rng(5150), cheap = quality.detail < 2, o = {};
  const vary = (c, lo, hi) => { const k = random.range(lo, hi); return [c[0] * k, c[1] * k, c[2] * k]; };
  const piles = [];
  let pile;
  const group = () => piles.push(pile = new Pile());
  // x and z beside the road, and the yaw that lays x along it with z pointing away.
  const beside = (s, side, d) => {
    track.sample(s, o);
    const k = 1 / Math.hypot(o.tangent.x, o.tangent.z), tx = o.tangent.x * k, tz = o.tangent.z * k, q = side * (o.width / 2 + d);
    return { x: o.pos.x + tz * q, z: o.pos.z - tx * q, yaw: Math.atan2(-tz, tx) + (side === LEFT ? Math.PI : 0), road: o.pos.y, ax: tz * side, az: -tx * side };
  };
  const ground = (x, z) => world.terrainHeight(x, z);
  // Finds room for a thing near the wanted place and stands on the lowest corner.
  function site(s, side, d, hx, hz, { tries = 14, margin = 0.6, rise = 1.4 } = {}) {
    for (let i = 0; i < tries; i++) {
      const p = beside(s + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 2.1, side, d + (i % 3) * 0.7), c = Math.cos(p.yaw), e = Math.sin(p.yaw), r = Math.hypot(hx, hz);
      if (placement ? !placement.isFree(p.x, p.z, r * 0.8, margin) : world.isRoad(p.x, p.z, r + margin)) continue;
      let low = Infinity, high = -Infinity;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const y = ground(p.x + u * hx * c + v * hz * e, p.z - u * hx * e + v * hz * c); low = Math.min(low, y); high = Math.max(high, y); }
      if (high - low > rise) continue;
      placement?.claim({ x: p.x, z: p.z, hx, hz, yaw: p.yaw, kind: 'prop' });
      return { ...p, y: low, high };
    }
    return null;
  }
  const solid = (p, hx, hy, hz) => world.colliders.add({ cx: p.x, cy: p.y + hy, cz: p.z, hx, hy, hz, yaw: p.yaw, kind: 'prop', dynamic: false });

  function crates(x, z, n) {
    for (let i = 0; i < n; i++) {
      const u = x + (i % 3) * 0.56, h = 0.17 + 0.32 * Math.floor(i / 3), tone = random.range(0.8, 1.1), c = CRATE.map((q) => q * tone);
      pile.box(u + random.range(-0.03, 0.03), h, z + random.range(-0.03, 0.03), 0.26, 0.15, 0.18, c);
      if (i >= n - 3 && !cheap) for (let k = 0; k < 6; k++) pile.box(u + ((k % 3) - 1) * 0.15, h + 0.17, z + (k > 2 ? 0.08 : -0.08), 0.045, 0.04, 0.045, ORANGE);
    }
  }
  function shed(s, side, d, wide = 1.9) {
    const p = site(s, side, d, wide, 1.4);
    if (!p) return;
    pile.frame(p.x, p.y, p.z, p.yaw);
    // A lean-to of old boards and tin sheets, high towards the road, its foot in the slope.
    const lift = p.high - p.y, front = 2.35 + lift, back = 1.75 + lift, deep = 1.2, foot = -0.3;
    const top = (z) => front + (back - front) * (z + deep) / (2 * deep);
    const sheet = () => { const r = random(), tone = random.range(0.72, 1.12); return (r < 0.5 ? WOOD : r < 0.68 ? PALE : r < 0.86 ? TIN : RUST).map((q) => q * tone); };
    // Strips of wall from a to b, seen from the side n points to.
    const wall = (ax, az, bx, bz, step) => {
      const l = Math.hypot(bx - ax, bz - az), n = Math.round(l / step), nx = (bz - az) / l, nz = -(bx - ax) / l;
      for (let i = 0; i < n; i++) {
        const t = i / n, u = (i + 1) / n, out = (i % 2) * 0.022, x0 = ax + (bx - ax) * t + nx * out, x1 = ax + (bx - ax) * u + nx * out, z0 = az + (bz - az) * t + nz * out, z1 = az + (bz - az) * u + nz * out, cut = random.range(0, 0.05);
        pile.quad([x1, foot, z1], [x0, foot, z0], [x0, top(z0) - cut, z0], [x1, top(z1) - cut, z1], sheet(), 0.55);
      }
    };
    const step = cheap ? 0.62 : 0.24;
    wall(-wide, -deep, wide, -deep, step); wall(wide, -deep, wide, deep, step); wall(wide, deep, -wide, deep, step); wall(-wide, deep, -wide, -deep, step);
    for (const x of [-wide, wide]) for (const z of [-deep, deep]) pile.box(x, top(z) / 2, z, 0.06, top(z) / 2 + 0.05, 0.06, WOOD.map((q) => q * 0.6));
    // Sliding door on its rail, a small window, and the dark gap beside the door.
    const door = -wide * 0.32;
    pile.box(door + 0.62, lift + 0.95, -deep - 0.01, 0.14, 0.95, 0.03, WOOD.map((q) => q * 0.12));
    for (let i = 0; i < 4; i++) pile.box(door - 0.42 + i * 0.25, lift + 0.95, -deep - 0.06, 0.12, 0.93, 0.02, PALE.map((q) => q * (0.7 + 0.12 * (i % 2))));
    pile.box(door + 0.1, lift + 1.93, -deep - 0.07, 0.95, 0.04, 0.04, STEEL);
    pile.box(wide * 0.55, lift + 1.35, -deep - 0.04, 0.38, 0.27, 0.03, WOOD.map((q) => q * 0.55)).box(wide * 0.55, lift + 1.35, -deep - 0.055, 0.32, 0.21, 0.03, STEEL.map((q) => q * 0.35));
    // Corrugated roof along the slope, held down with a few stones.
    const n = cheap ? 5 : 17, w = (wide + 0.3) / n, half = deep + 0.42;
    for (let i = 0; i < n; i++) {
      const x = -wide - 0.3 + w * (2 * i + 1), y = 0.05 + 0.025 * (i % 2), c = (random.chance(0.25) ? RUST : TIN).map((q) => q * random.range(0.8, 0.95)), za = -half, zb = half, ya = top(-half) + y, yb = top(half) + y;
      pile.quad([x - w, yb, zb], [x + w, yb, zb], [x + w, ya, za], [x - w, ya, za], c);
      pile.quad([x + w, ya - 0.05, za], [x - w, ya - 0.05, za], [x - w, ya, za], [x + w, ya, za], c, 0.5);
      if (!cheap && i % 5 === 2) pile.box(x, (ya + yb) / 2 + 0.07, random.range(-0.6, 0.6), 0.11, 0.07, 0.09, STONE);
    }
    crates(-wide - 1.3, -0.5, 8);
    solid(p, wide, 1.2, 1.2);
  }
  function tank(s, side, d) {
    const p = site(s, side, d, 0.9, 0.9);
    if (!p) return;
    pile.frame(p.x, p.y, p.z, p.yaw);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pile.box(u * 0.6, 0.6, v * 0.6, 0.05, 0.8, 0.05, STEEL);
    pile.lathe(0, 0, [[1.3, 0], [1.3, 0.8], [2.6, 0.8], [2.75, 0.6], [2.8, 0]], cheap ? 7 : 14, CREAM);
  }
  // One rail on short posts climbing the terraces, with its little tractor and wagon.
  function monorail(s, side, d0, length) {
    let last = null;
    for (let d = d0, i = 0; d < d0 + length; d += 2, i++) {
      const p = beside(s + 1.5 * Math.sin(d * 0.13), side, d), y = ground(p.x, p.z);
      if (placement && !placement.isFree(p.x, p.z, 0.3, 1)) break;
      const q = [p.x, y + 0.62, p.z];
      pile.frame(p.x, y, p.z, p.yaw).box(0, 0.25, 0, 0.025, 0.4, 0.025, STEEL);
      if (last) {
        const dx = q[0] - last[0], dy = q[1] - last[1], dz = q[2] - last[2], l = Math.hypot(dx, dz);
        pile.frame((q[0] + last[0]) / 2, (q[1] + last[1]) / 2, (q[2] + last[2]) / 2, Math.atan2(-dz, dx)).box(0, 0, 0, Math.hypot(l, dy) / 2 + 0.02, 0.03, 0.03, STEEL, { pitch: Math.atan2(dy, l) });
        if (i === 2) pile.box(0, 0.32, 0, 0.42, 0.24, 0.24, VERMILION, { pitch: Math.atan2(dy, l) });
        if (i === 3) { pile.box(0, 0.16, 0, 0.8, 0.05, 0.36, STEEL, { pitch: Math.atan2(dy, l) }); crates(-0.55, -0.1, 3); }
      }
      last = q;
      placement?.claim({ x: p.x, z: p.z, hx: 0.5, hz: 1, yaw: p.yaw, kind: 'prop' });
    }
  }
  // A windbreak of blue net between poles.
  function net(s, side, d, bays) {
    for (let i = 0; i < bays; i++) {
      const p = beside(s + i * 2.4, side, d), q = beside(s + (i + 1) * 2.4, side, d), yp = ground(p.x, p.z), yq = ground(q.x, q.z);
      if (placement && !placement.isFree((p.x + q.x) / 2, (p.z + q.z) / 2, 1, 1)) continue;
      pile.frame(p.x, yp, p.z).box(0, 1, 0, 0.03, 1.2, 0.03, STEEL);
      pile.frame(0, 0, 0);
      const sag = 0.12 * random(), a = [p.x, yp + 0.3, p.z], b = [q.x, yq + 0.3, q.z], c = [q.x, yq + 2.05, q.z], e = [p.x, yp + 2.05, p.z], m = [(p.x + q.x) / 2, (yp + yq) / 2 + 2.05 - sag, (p.z + q.z) / 2], w = [m[0], (yp + yq) / 2 + 0.3, m[2]];
      for (const [k, l, u, v] of [[a, w, m, e], [w, b, c, m]]) { pile.quad(k, l, u, v, NET, 0.85); pile.quad(l, k, v, u, NET, 0.85); }
    }
  }
  // The honesty stall: fruit in bags, a tin for the coins.
  function stall(s, side, d) {
    const p = site(s, side, d, 1.3, 0.7);
    if (!p) return;
    pile.frame(p.x, p.high - 0.02, p.z, p.yaw);
    for (const [u, v] of [[-1.15, -0.5], [1.15, -0.5], [-1.15, 0.5], [1.15, 0.5]]) pile.box(u, 0.95, v, 0.04, 1.1 - 0.12 * Math.sign(v), 0.04, WOOD);
    pile.box(0, 0.72, -0.05, 1.2, 0.03, 0.5, PALE).box(0, 1.2, 0.3, 1.2, 0.03, 0.2, PALE).box(0, 0.95, 0.52, 1.2, 0.9, 0.02, WOOD);
    for (let i = 0; i < 3; i++) pile.box(0, 2.02 + 0.045 * i, -0.45 + 0.42 * i, 1.4, 0.025, 0.24, TIN);
    pile.box(0, 1.8, -0.62, 0.95, 0.16, 0.02, CREAM);
    for (let i = 0; i < (cheap ? 6 : 16); i++) pile.box(-1.02 + 0.29 * (i % 8), i < 8 ? 0.83 : 1.3, i < 8 ? -0.2 : 0.3, 0.09, 0.08, 0.09, vary(ORANGE, 0.8, 1.15));
    solid(p, 1.25, 1, 0.55);
  }

  // Citrus terraces.
  group();
  stall(1450, LEFT, 2.9);
  for (const s of [1456, 1562, 1684]) {
    shed(s + 7, LEFT, 7.5, s === 1562 ? 2.4 : 1.8);
    tank(s - 5, LEFT, 9);
    monorail(s + 1, LEFT, 4.2, 58);
    net(s - 24, LEFT, 6.5, 7);
  }
  shed(1610, RIGHT, 11, 1.6);

  // Behind the village: vegetables in rows between concrete block walls.
  group();
  const beds = [];
  for (const [s0, d0, along, deep] of [[842, 3.4, 15, 9], [866, 3.6, 17, 9], [905, 3.4, 18, 10], [926, 3.4, 16, 10], [962, 3.4, 20, 10], [986, 3.4, 18, 10], [1008, 3.6, 17, 10], [1046, 3.4, 18, 9.5], [1078, 3.4, 20, 10], [1102, 3.6, 17, 10], [1138, 3.4, 18, 9]]) {
    const p = beside(s0, RIGHT, d0 + deep / 2);
    const c = Math.cos(p.yaw), e = Math.sin(p.yaw), at = (u, v) => [p.x + u * c + v * e, p.z - u * e + v * c];
    if (placement && [[0, 0], [-0.3, 0], [0.3, 0], [-0.42, -0.35], [0.42, -0.35], [-0.42, 0.35], [0.42, 0.35]].some(([u, v]) => { const [x, z] = at(u * along, v * deep); return !placement.isFree(x, z, 1.2, 0.8); })) continue;
    placement?.claim({ x: p.x, z: p.z, hx: along / 2, hz: deep / 2, yaw: p.yaw, kind: 'plot' });
    // Dark soil over the gravel, laid in strips so that it follows the ground.
    for (let u = -along / 2; u < along / 2 - 0.1; u += along / 6) {
      const spot = (a, v) => { const [x, z] = at(a, v); return [x, ground(x, z) + 0.035, z]; };
      pile.frame(0, 0, 0).quad(spot(u, -deep / 2 + 0.5), spot(u, deep / 2), spot(u + along / 6, deep / 2), spot(u + along / 6, -deep / 2 + 0.5), vary(SOIL, 0.75, 0.9));
    }
    for (let v = -deep / 2 + 1.4; v < deep / 2 - 1; v += 1.35) {
      const crop = random.int(0, 3);
      for (let u = -along / 2 + 1; u < along / 2 - 1; u += 2) {
        const [x, z] = at(u + 1, v), y = ground(x, z);
        pile.frame(x, y, z, p.yaw).box(0, 0.01, 0, 1.02, 0.11, 0.3, vary(SOIL, 0.85, 1.1));
        for (let k = 0; k < 4; k++) { const [bx, bz] = at(u + 0.25 + k * 0.5, v); beds.push([bx, y + 0.12, bz, crop]); }
      }
    }
    for (let u = -along / 2; u < along / 2; u += 0.7) for (const v of [-deep / 2 + 0.35, -deep / 2 + 0.6]) if (random.chance(0.7)) { const [x, z] = at(u + random.range(-0.3, 0.3), v); beds.push([x, ground(x, z), z, 1]); }
    // Wall along the back and one side, a step lower where the land falls.
    const wall = (u0, v0, u1, v1) => {
      const n = Math.round(Math.hypot(u1 - u0, v1 - v0) / 2);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, [x, z] = at(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t), y = Math.floor(ground(x, z) * 5) / 5, turned = Math.abs(v1 - v0) > 1 ? Math.PI / 2 : 0, tone = random.range(0.88, 1.05);
        pile.frame(x, y, z, p.yaw + turned).box(0, 0.35, 0, 1.0, 0.65, 0.06, BLOCK.map((q) => q * tone * 0.7)).box(0, 1.03, 0, 1.0, 0.04, 0.08, BLOCK.map((q) => q * 0.8 * tone));
      }
    };
    wall(-along / 2, deep / 2, along / 2, deep / 2);
    const [wx, wz] = at(0, deep / 2);
    world.colliders.add({ cx: wx, cy: ground(wx, wz) + 0.6, cz: wz, hx: along / 2, hy: 0.8, hz: 0.1, yaw: p.yaw, kind: 'wall', dynamic: false });
    const [sx, sz] = at(along / 2 - 1.6, deep / 2 - 1.5), sy = ground(sx, sz);
    if (random.chance(0.5)) continue;
    pile.frame(sx, sy, sz, p.yaw).box(0, 1, 0, 1.3, 1.1, 1, RUST.map((q, i) => q * 0.3 + TIN[i] * 0.7)).box(0, 2.16, 0, 1.5, 0.04, 1.25, TIN);
  }

  // Flat stones, half sunk, on the bare slope before the bridge over the bay.
  group();
  const stones = rng(4051);
  for (const [s, d, r] of [[3993, 8, 0.9], [3995, 9.6, 0.55], [4012, 13, 1.15], [4027, 6.4, 0.8], [4029, 8, 1.2], [4031.5, 7, 0.5], [4044, 15, 1.3], [4046, 17.2, 0.7], [4051, 7.2, 0.95], [4053, 5.6, 0.5], [4063, 10.5, 1.1], [4065, 9, 0.6], [4074, 6.2, 0.85]]) {
    const p = beside(s, LEFT, d);
    if (placement && !placement.isFree(p.x, p.z, r * 0.6, 1)) continue;
    pile.frame(p.x, ground(p.x, p.z), p.z, stones() * TAU).stone(r, r * stones.range(0.2, 0.32), stones, cheap ? 6 : 8, (stones.chance(0.4) ? MOSS : STONE).map((v, i) => v * [0.74, 0.7, 0.6][i]), ground);
  }

  // The old pine grove by the beach: paths, a low wall, a lantern and a small shrine.
  group();
  const paths = [];
  for (const [s0, d0, s1, d1] of [[4338, 5, 4452, 17], [4392, 3, 4404, 44], [4348, 30, 4440, 34]]) {
    let last = null;
    for (let i = 0; i <= 14; i++) { const t = i / 14, p = beside(s0 + (s1 - s0) * t, LEFT, d0 + (d1 - d0) * t + 1.6 * Math.sin(t * 7 + s0)); if (last) { paths.push([last.x, last.z, p.x, p.z]); placement?.claim({ x: (p.x + last.x) / 2, z: (p.z + last.z) / 2, hx: Math.hypot(p.x - last.x, p.z - last.z) / 2, hz: 0.45, yaw: Math.atan2(last.z - p.z, p.x - last.x), kind: 'path' }); } last = p; }
  }
  const stone = cheap ? 1.6 : 0.62;
  for (let s = 4342; s < 4436; s += stone) {
    if (s > 4386 && s < 4397) continue;
    const p = beside(s, LEFT, 4.1), y = ground(p.x, p.z);
    if (placement && !placement.isFree(p.x, p.z, 0.02, 2.6)) continue;
    // Field stones of all sizes, mossy, none of them level.
    for (let k = 0; k < (cheap ? 1 : 2); k++) pile.frame(p.x, y, p.z, p.yaw + random.range(-0.2, 0.2)).box(random.range(-0.1, 0.1), k * 0.26 + 0.06, 0, stone * random.range(0.46, 0.6), random.range(0.13, 0.2), random.range(0.15, 0.24) - 0.03 * k, vary(random.chance(0.55) ? MOSS : STONE, 0.4, 0.75), { pitch: random.range(-0.13, 0.13) });
    placement?.claim({ x: p.x, z: p.z, hx: stone / 2, hz: 0.25, yaw: p.yaw, kind: 'wall' });
  }
  const lantern = site(4389, LEFT, 6.4, 0.5, 0.5);
  if (lantern) {
    pile.frame(lantern.x, lantern.y, lantern.z, lantern.yaw).box(0, 0.08, 0, 0.42, 0.14, 0.42, STONE);
    pile.lathe(0, 0, [[0.2, 0.3], [0.32, 0.17], [1.05, 0.15], [1.18, 0.3], [1.28, 0.3]], cheap ? 6 : 8, STONE);
    pile.box(0, 1.46, 0, 0.18, 0.19, 0.18, MOSS).box(0, 1.46, 0, 0.09, 0.1, 0.19, lin(0x1c1712)).box(0, 1.46, 0, 0.19, 0.1, 0.09, lin(0x1c1712));
    pile.lathe(0, 0, [[1.64, 0.46], [1.7, 0.44], [1.92, 0.12], [1.98, 0.1], [2.08, 0.1], [2.2, 0]], 6, STONE);
    solid(lantern, 0.35, 1.1, 0.35);
  }
  const hokora = site(4402, LEFT, 24, 1.2, 1.2);
  if (hokora) {
    pile.frame(hokora.x, hokora.high, hokora.z, hokora.yaw).box(0, 0.05, 0, 1, 0.4, 0.9, STONE).box(0, 0.95, 0, 0.5, 0.5, 0.42, WOOD).box(0, 0.95, -0.43, 0.32, 0.36, 0.02, PALE);
    for (const e of [-1, 1]) { pile.quad([e * -0.85, 1.38, -0.05 - e * 0.85], [e * 0.85, 1.38, -0.05 - e * 0.85], [e * 0.85, 1.95, -0.05], [e * -0.85, 1.95, -0.05], lin(0x4d5a55)); }
    for (const e of [-1, 1]) pile.box(e * 0.95, 1.05, -2.2, 0.07, 1.25, 0.07, VERMILION);
    pile.box(0, 2.25, -2.2, 1.3, 0.07, 0.09, VERMILION).box(0, 1.9, -2.2, 1.1, 0.05, 0.05, VERMILION);
  }
  for (const [s, d] of [[4366, 9], [4418, 11], [4431, 9.5]]) {
    const p = site(s, LEFT, d, 0.9, 0.3);
    if (p) { pile.frame(p.x, p.high, p.z, p.yaw).box(0, 0.42, 0, 0.85, 0.035, 0.2, PALE); for (const e of [-1, 1]) pile.box(e * 0.6, 0.18, 0, 0.05, 0.22, 0.16, STONE); }
  }
  // Dinghies laid up keel uppermost.
  for (const [s, d, c] of [[4441, 15, 0xb9bdb6], [4446, 19, 0x4f7f8c], [4452, 14.5, 0xb8ae93]]) {
    const p = site(s, LEFT, d, 1.9, 0.8);
    if (!p) continue;
    pile.frame(p.x, p.high, p.z, p.yaw + random.range(-0.25, 0.25));
    for (const e of [-1, 1]) pile.box(e * 0.9, 0.2, 0, 0.05, 0.25, 0.7, WOOD);
    const hull = [], tone = lin(c);
    for (let i = 0; i <= 8; i++) { const t = i / 8, w = 0.66 * Math.sqrt(Math.sin(Math.PI * Math.min(1, 0.14 + t * 0.86))), x = -1.8 + 3.6 * t; hull.push([[x, 0.5, -w], [x, 0.78, -w * 0.72], [x, 0.92, 0], [x, 0.78, w * 0.72], [x, 0.5, w]]); }
    for (let i = 0; i < 8; i++) for (let k = 0; k < 4; k++) pile.quad(hull[i][k], hull[i][k + 1], hull[i + 1][k + 1], hull[i + 1][k], tone.map((q) => q * (k === 0 || k === 3 ? 0.85 : 1)));
  }

  const material = cheap ? liteMaterial(ctx, { name: 'props', vertexColors: true }) : new THREE.MeshLambertMaterial({ name: 'props', vertexColors: true });
  const object3d = new THREE.Group();
  object3d.name = 'props';
  let triangles = 0;
  for (const p of piles) {
    if (!p.index.length) continue;
    const mesh = new THREE.Mesh(p.geometry(), material);
    mesh.name = 'props'; mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    object3d.add(mesh);
    triangles += p.index.length / 3;
  }
  return { object3d, material, beds, paths, triangles };
}

// Brown needles under the pines, worn to sand along the paths.
export function groveFloor(ctx, paths) {
  const { world, quality } = ctx, { track } = world, cheap = quality.detail < 2, o = {}, position = [], color = [], index = [], needle = lin(0x6b543d), sand = lin(0xa89672), green = lin(0x5d6239);
  const step = cheap ? 4 : 2, rows = Math.ceil(44 / step), cols = Math.ceil(126 / step), solid = [];
  for (let i = 0; i <= cols; i++) {
    track.sample(4334 + i * step, o);
    const k = 1 / Math.hypot(o.tangent.x, o.tangent.z);
    for (let j = 0; j <= rows; j++) {
      const d = 2.4 + j * step, q = o.width / 2 + d, x = o.pos.x + o.tangent.z * k * q, z = o.pos.z - o.tangent.x * k * q;
      let near = 99;
      for (const [ax, az, bx, bz] of paths) { const ux = bx - ax, uz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz))); near = Math.min(near, Math.hypot(ax + ux * t - x, az + uz * t - z)); }
      const worn = Math.max(0, Math.min(1, (2 - near) / 1.4)), dry = noise2(x / 7, z / 7), tone = 0.8 + 0.4 * noise2(x / 2.3, z / 2.3 + 40);
      position.push(x, world.terrainHeight(x, z) + 0.025, z);
      for (let c = 0; c < 3; c++) { const base = needle[c] + (green[c] - needle[c]) * Math.max(0, Math.min(1, (dry - 0.62) * 5)); color.push((base + (sand[c] - base) * worn) * tone); }
      solid.push(Math.min(1, Math.min(i, cols - i) / 3, Math.min(j + 1, rows - j) / 3));
    }
  }
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const a = i * (rows + 1) + j, b = a + rows + 1;
    if (cheap && Math.min(solid[a], solid[b], solid[a + 1], solid[b + 1]) < 0.34) continue;
    index.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(color), 3));
  g.setAttribute('solid', new THREE.BufferAttribute(new Float32Array(solid), 1));
  g.setIndex(index);
  g.computeVertexNormals();
  const offset = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  let material;
  if (cheap) material = liteMaterial(ctx, { name: 'grove-floor', vertexColors: true, ...offset });
  else {
    material = new THREE.MeshLambertMaterial({ name: 'grove-floor', vertexColors: true, ...offset });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float solid; varying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = vec3(position.xz, solid);');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
        varying vec3 vSpot;
        float cellAt(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
        float softly(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cellAt(i), cellAt(i + vec2(1, 0)), f.x), mix(cellAt(i + vec2(0, 1)), cellAt(i + 1.0), f.x), f.y); }`)
        .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
          float broad = softly(vSpot.xy * 1.3);
          if (vSpot.z < 0.15 + 0.75 * broad) discard;
          // Needles lie in strokes of a few directions.
          vec2 across = vec2(vSpot.x * 34.0 + vSpot.y * 9.0, vSpot.y * 6.0 - vSpot.x * 2.0), other = vec2(vSpot.y * 31.0 - vSpot.x * 14.0, vSpot.x * 6.0);
          diffuseColor.rgb *= 0.62 + 0.42 * softly(across) + 0.34 * softly(other);`);
    };
    material.customProgramCacheKey = () => 'nature-grove-floor';
  }
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'grove-floor'; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.layers.set(cheap ? 0 : 1);
  return mesh;
}
