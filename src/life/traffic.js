// Local traffic keeping left on a two-way road. Vehicles run along the lap in arc
// length and offset, keep their distance, slow for bends, stop at crossings and make
// room for a fast car behind. When hit they become free bodies that skid to a stop
// with their hazard lights on, and later drive back into the lane or are replaced
// far away. Riders on two wheels are people: they are not solid and always get clear.
import * as THREE from 'three';
import { approach, clamp, lerp, rng, smoothstep, wrapAngle } from '../core/math.js';
import { CROSSING_LENGTH } from '../world/roadMarks.js';
import { FLEET, BICYCLE } from './vehicles.js';
import { clipPose } from './poses.js';
import { createPose, writeBones } from './rig.js';
import { dress } from './cast.js';
import { closest, createThreat, gapToCar, predict } from './threats.js';

const DRIVE = 0, LOOSE = 1, REJOIN = 2, STUCK = 3, OFF = 4;
export const STATES = ['drive', 'loose', 'rejoin', 'stuck', 'off'];
const INSET = [[0, 0.72], [770, 0.3], [2461, 0.45], [2762, 0.4], [4083, 0.5], [4330, 0.4], [4460, 0.72]];
const LIMITS = [[0, 11.5], [700, 11.5], [790, 8.6], [1340, 8.6], [1440, 12.5], [2420, 12.5], [2470, 14], [2760, 14], [2830, 13], [4080, 14], [4335, 14], [4450, 11.5], [4588, 11.5]];
const STEP = 4, GRIP = 2.3, G = 9.81;

const PAINTS = {
  hatch: [['#8c1f24', 0.22], ['#2f5a86', -0.28], ['#e7e5df', 0.25], ['#c9b46a', -0.3], ['#3f7d74', -0.28], ['#c56b3a', 0.24]],
  sedan: [['#b9bfc4', -0.26], ['#23272e', 0.2], ['#ece9e2', 0.24], ['#4a5a72', -0.28]],
  van: [['#eceae4', 0.32], ['#aebfc9', -0.34], ['#d9d2bd', 0.32]],
  kei: [['#f0efe9', 0.36], ['#9fb8c9', 0.36], ['#5e7a63', 0.36]],
  lorry: [['#eceff0', 0.32], ['#3f6f9a', 0.3]], bus: [['#f2f1ec', 0.3]], scooter: [['#31536e', 0.25], ['#8a2f2c', 0.25], ['#e6e2d6', 0.28]], bicycle: [['#6f8a96', 0.3], ['#2c3036', 0.3], ['#a8433c', 0.3]],
};
const DRIVERS = { hatch: ['office', 'visitor', 'casual', 'grandpa'], sedan: ['suit', 'casual', 'grandpa'], van: ['keeper', 'casual', 'hostess'], kei: ['fisher', 'grandpa', 'packer'], lorry: ['casual', 'packer'], bus: ['suit'], scooter: ['casual', 'keeper'], bicycle: ['office', 'grandma', 'casual', 'hostess'] };
// Order of the line-up: [type, direction]. +1 goes the same way as the lap.
const LINEUP = [['kei', 1], ['hatch', -1], ['van', 1], ['sedan', 1], ['lorry', -1], ['bicycle', 1], ['hatch', 1], ['kei', -1], ['bus', 1], ['scooter', 1], ['van', -1], ['sedan', 1], ['bicycle', -1], ['kei', 1], ['hatch', -1], ['lorry', 1], ['bicycle', 1]];

const _v = new THREE.Matrix4(), _b = new THREE.Matrix4(), _w = new THREE.Matrix4(), _q = new THREE.Matrix4(), F = new THREE.Vector3(), U = new THREE.Vector3(), S = new THREE.Vector3();
const _s = new THREE.Vector3(), _e = new THREE.Euler();

export function createTraffic(ctx, { kit, ways, density = 1 }) {
  const { track, world } = ctx, L = track.length, random = rng(90210);
  const { things, thingInfo, glass, glassInfo, skinned, info, bones, fleet, wheels, bike, plates, rigs, bodies, heads } = kit;
  const frameOf = () => ({ pos: new THREE.Vector3(), tangent: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3() });
  const at = frameOf(), at2 = frameOf(), spot = {}, here = { x: 0, y: 0, z: 0 }, ground = { height: 0, normal: new THREE.Vector3(), surface: '' }, boxes = [], list = [], player = createThreat(), pose = createPose();
  player.player = true;
  const wrap = (d) => d - L * Math.round(d / L), mod = (s) => ((s % L) + L) % L;
  const table = (t, s) => { let i = t.length - 1; while (i > 0 && s < t[i][0]) i--; return t[i][1]; };
  const limit = (s) => { for (let i = 1; i < LIMITS.length; i++) if (s <= LIMITS[i][0]) return lerp(LIMITS[i - 1][1], LIMITS[i][1], (s - LIMITS[i - 1][0]) / (LIMITS[i][0] - LIMITS[i - 1][0])); return 11.5; };

  // Speed each way: the local limit, bends at a comfortable pace, braking in good time.
  const n = Math.ceil(L / STEP), pace = { 1: new Float32Array(n), '-1': new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    let k = 0;
    for (let j = -2; j <= 2; j++) k = Math.max(k, Math.abs(track.curvatureAt(mod((i + j) * STEP))));
    pace[1][i] = pace[-1][i] = Math.min(limit(i * STEP), Math.sqrt(GRIP / Math.max(k, 1e-4)));
  }
  for (const d of [1, -1]) for (let r = 0; r < 2 * n; r++) { const i = ((d > 0 ? -r : r) % n + n) % n, next = (i + d + n) % n; pace[d][i] = Math.min(pace[d][i], Math.sqrt(pace[d][next] ** 2 + 2 * 1.5 * STEP)); }
  const speedAt = (s, d) => { const x = mod(s) / STEP, i = Math.floor(x) % n; return lerp(pace[d][i], pace[d][(i + 1) % n], x - Math.floor(x)); };
  const edgeAt = (s) => track.widthAt(s) / 2 - table(INSET, s);

  function make(type, dir) {
    const two = type === 'bicycle' || type === 'scooter', spec = type === 'bicycle' ? { length: 1.75, width: 0.6, height: 1.6, mass: 90, wheels: [] } : FLEET[type];
    const zs = type === 'bicycle' ? BICYCLE.wheels : spec.wheels.map((w) => w.z);
    const v = {
      id: list.length, type, dir, spec, two, half: spec.width / 2, hz: spec.length / 2, front: Math.max(...zs), rearZ: Math.min(...zs), base: Math.max(...zs) - Math.min(...zs), ride: [],
      state: OFF, s: 0, l: 0, lr: 0, v: 0, a: 0, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, w: 0, vis: 0, still: 0, timer: 0, side: 0, shove: 0, pass: 0, blocked: 0, stall: 0, retreat: 0, squeeze: false,
      pitch: 0, roll: 0, spin: 0, steer: 0, slot: things.slot(), glass: fleet[type]?.glass ? glass.slot() : -1, near: 1e9, turnL: false, turnR: false, hazard: 0, brake: false, up: new THREE.Vector3(0, 1, 0),
      eager: random.range(0.9, 1.08), threat: createThreat(), gap: 1e9, ahead: null, seen: false, crank: random() * 6, yields: false, clock: random() * 10,
    };
    const paint = random.pick(PAINTS[type]), plate = random.pick(plates[['kei', 'van'].includes(type) ? 'yellow' : ['lorry', 'bus'].includes(type) ? 'green' : 'white']);
    thingInfo.set(v.slot, 0, 0, 0, plate[0], plate[1]);
    thingInfo.palette(v.slot, [[new THREE.Color(paint[0]), paint[1]], [new THREE.Color(random.pick(['#d7d2c4', '#a83a32', '#39516a'])), 0.4]]);
    const rolls = type === 'bicycle' ? BICYCLE.wheels.map((z) => ({ x: 0, z, r: BICYCLE.r, w: 1, steer: z > 0, kind: 'bicycle' })) : spec.wheels;
    v.wheels = rolls.map((w) => { const slot = things.slot(); thingInfo.set(slot, 0, 0); return { ...w, slot }; });
    // Whoever is at the wheel.
    const look = dress(random.pick(DRIVERS[type]), random);
    if (type === 'scooter') look.headName = 'manHelmet';
    if (type === 'bus') look.headName = 'manCap';
    v.who = { look, rig: rigs[look.rig], a: skinned.slot(), b: skinned.slot(), row: kit.row(), q: { seed: random() * 9, stoop: 0, odd: 1, cab: spec.cab, steer: 0, crank: 0 } };
    for (const s of [v.who.a, v.who.b]) { info.set(s, 0, 0, v.who.row, look.face * 0.125, 0.5); info.set(s, 2, look.pattern, look.scale, 0); info.palette(s, look.palette); }
    if (!two) {
      v.body = { cx: 0, cy: 0, cz: 0, hx: v.half, hy: spec.height / 2 - 0.12, hz: v.hz, yaw: 0, vx: 0, vz: 0, yawRate: 0, mass: spec.mass, active: false, kind: 'vehicle',
        hit(jx, jy, jz, px, py, pz) { knock(v, jx, jz, px, pz); } };
      ctx.dynamics?.push(v.body);
    }
    list.push(v);
    return v;
  }

  function knock(v, jx, jz, px, pz) {
    if (v.state === OFF || !Number.isFinite(jx + jz + px + pz)) return;
    const m = v.spec.mass, dv = Math.hypot(jx, jz) / m, inertia = (m * (v.half * v.half + v.hz * v.hz)) / 3;
    v.shove += dv;
    if (v.state !== LOOSE) {
      if (v.shove < 0.12) return;
      v.state = LOOSE; v.timer = 0; v.still = 0; stats.hits++;
    }
    v.vx += jx / m; v.vz += jz / m;
    v.w = clamp(v.w + ((pz - v.z) * jx - (px - v.x) * jz) / inertia, -5, 5);
    v.still = 0;
  }

  // ---- Placing a vehicle on the lane.
  const home = (v, s) => {
    const edge = edgeAt(s);
    return v.type === 'bicycle' ? v.dir * (track.widthAt(s) / 2 - 0.7) : v.dir * (v.two ? edge * 0.62 : Math.max(edge / 2, v.half + 0.35));
  };
  function follow(v) {
    // Front and rear axle each ride the road at their own arc length.
    const sf = mod(v.s + v.dir * v.front), sr = mod(v.s + v.dir * v.rearZ);
    track.sample(sf, at); track.sample(sr, at2);
    F.set(at.pos.x - at.right.x * v.l, at.pos.y - at.right.y * v.l, at.pos.z - at.right.z * v.l);
    S.set(at2.pos.x - at2.right.x * v.lr, at2.pos.y - at2.right.y * v.lr, at2.pos.z - at2.right.z * v.lr);
    U.set(at.up.x + at2.up.x, at.up.y + at2.up.y, at.up.z + at2.up.z).normalize();
    F.sub(S).normalize();
    v.up.copy(U);
    v.x = S.x - F.x * v.rearZ; v.y = S.y - F.y * v.rearZ; v.z = S.z - F.z * v.rearZ;
    const yaw = Math.atan2(F.x, F.z);
    v.slopeY = F.y;
    v.yaw = yaw;
    v.road = Math.atan2((at.tangent.x + at2.tangent.x) * v.dir, (at.tangent.z + at2.tangent.z) * v.dir);
  }
  // Free or rejoining: resting on the ground under it.
  function settle(v, dt) {
    const g = world.ground(v.x, v.z, v.y + 0.5, ground), k = Math.min(1, dt * 10);
    if (Math.abs(g.height - v.y) < 1.2) v.y = lerp(v.y, g.height, k);
    v.up.lerp(g.normal, k * 0.6).normalize();
    here.x = v.x; here.y = v.y; here.z = v.z;
    const q = track.project(here, v.s, spot);
    v.s = mod(q.s); v.l = q.lateral;
  }

  const hidden = (x, z, eye, look, least) => {
    const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz);
    if (d > 520) return true;
    return d > least && (dx * look.x + dz * look.z) / d < 0.35;
  };

  function spawn(v, centre, eye, look, first) {
    for (let tries = 0; tries < 8; tries++) {
      let s;
      if (first) s = mod(centre + random.range(-300, 950));
      else {
        const quick = centreSpeed * v.dir > 0.8 * speedAt(centre, v.dir);
        s = mod(centre + (v.dir > 0 && !quick && random.chance(0.6) ? -random.range(330, 620) : random.range(480, 1050)));
      }
      if (v.type === 'bicycle') { s = first || Math.abs(wrap(s - 600)) < 700 ? mod(4470 + random.range(0, 1380)) : s; if (!(s > 4470 || s < 1290)) continue; }
      if (ways.crossings.some((g) => Math.abs(wrap(s - g.s)) < 14)) continue;
      const l = home(v, s);
      track.sample(s, at);
      const x = at.pos.x - at.right.x * l, z = at.pos.z - at.right.z * l;
      if (Math.hypot(x - centreX, z - centreZ) < (first ? 45 : 200)) continue;
      if (!first && !hidden(x, z, eye, look, 260)) continue;
      if (list.some((o) => o !== v && o.state !== OFF && Math.abs(wrap(o.s - s)) < (o.dir === v.dir || o.state !== DRIVE ? (v.type === 'bicycle' && o.type !== 'bicycle' ? 14 : 55) : 12))) continue;
      v.s = s; v.l = v.lr = l; v.v = speedAt(s, v.dir) * 0.85; v.a = 0; v.state = DRIVE; v.w = v.shove = v.pass = v.blocked = v.hazard = v.still = v.stall = v.retreat = 0; v.vis = first ? 1 : 0; v.pitch = v.roll = 0; v.stay = 0;
      follow(v);
      return true;
    }
    return false;
  }

  // On the wrong side of the road, whether getting round something or on the way back from it.
  const astray = (v) => !!v.pass || (v.type !== 'bicycle' && v.dir * v.l - v.half < -0.3);

  // ---- Driving.
  function drive(v, dt, playerIn) {
    let want = speedAt(v.s + v.dir * v.v * 0.4, v.dir) * v.eager, target = home(v, v.s);
    if (v.type === 'bicycle') want = v.leaving ? 1.2 : Math.min(want, 4.1 * v.eager);
    const edge = edgeAt(v.s), left = v.dir * (edge - v.half - 0.12 + (track.widthAt(v.s) / 2 - edge) * 0.5);
    v.turnL = v.turnR = false;
    let gap = 1e9, lead = 0, stand = 2.4, block = null, roomL = 1e9, roomR = 1e9;
    const wait = 5 + v.base * 1.5; // room left behind something standing in the lane, enough to pull out round it
    // Space to whoever is alongside, so that nobody moves over into them.
    const beside = (d, l, half, long) => { if (Math.abs(d) < v.hz + long + 0.8) { const free = Math.abs(l - v.l) - half - v.half; if (l > v.l) roomL = Math.min(roomL, free); else roomR = Math.min(roomR, free); } };
    const consider = (g, speed, rest, who) => { if (g < gap) { gap = g; lead = speed; stand = rest; block = who; } };

    for (const o of list) {
      if (o === v || o.state === OFF) continue;
      const d = v.dir * wrap(o.s - v.s);
      beside(d, o.l, o.half, o.hz);
      if (d < -2 || d > 110) continue;
      if (o.type === 'bicycle' && v.type !== 'bicycle' && !v.pass) {
        // Give cyclists room, waiting behind them only where the road is narrow.
        const side = v.dir * o.l - o.half - 0.75 - v.half;
        if (o.dir === v.dir && d < 26 + v.v * 1.5) target = v.dir * Math.min(v.dir * target, Math.max(side, 0.35 + v.half * 0.55));
        if (v.dir * v.l + v.half + 0.35 < v.dir * o.l - o.half || o.dir !== v.dir) continue;
      }
      // Somebody coming the other way is pulling out round something: stop well clear
      // of where they need the road, unless already past that point.
      if (o.pass && o.dir !== v.dir) {
        const line = v.dir * wrap(o.passS - v.s) - v.hz;
        if (line > -1) consider(line, 0, 0.6, o);
      }
      const wide = o.state === DRIVE ? o.half : Math.abs(Math.sin(o.yaw - v.road)) * o.hz + Math.abs(Math.cos(o.yaw - v.road)) * o.half, long = o.state === DRIVE ? o.hz : Math.abs(Math.cos(o.yaw - v.road)) * o.hz + Math.abs(Math.sin(o.yaw - v.road)) * o.half;
      // Pulling out, a long vehicle's tail swings the other way.
      const swing = Math.abs(o.l - o.lr) * 0.6, near = o.state === DRIVE ? Math.max(0, Math.min(o.l, o.lr) - swing - v.l, v.l - Math.max(o.l, o.lr) - swing) : Math.abs(o.l - v.l);
      if (near > wide + v.half + 0.3) continue;
      if (o.state === DRIVE && o.dir !== v.dir && !astray(o) && !astray(v)) continue;
      if (o.state === DRIVE && o.dir === v.dir && d < 0.01) continue;
      const along = o.state === DRIVE ? o.v * (o.dir === v.dir ? 1 : -1) : 0;
      consider(d - long - v.hz, along, o.state === DRIVE ? 2.4 : o === v.pass || v.retreat ? 1 : wait, o);
    }
    v.squeeze = false;
    if (playerIn) {
      const d = v.dir * wrap(player.s - v.s), along = player.along * v.dir, wide = Math.abs(Math.sin(player.yaw - v.road)) * player.hz + Math.abs(Math.cos(player.yaw - v.road)) * player.hx;
      const long = Math.abs(Math.cos(player.yaw - v.road)) * player.hz + Math.abs(Math.sin(player.yaw - v.road)) * player.hx;
      if (player.high < 3) beside(d, player.l, wide, long);
      // Standing near the middle, with room left on this side: squeeze past there.
      const limit = track.widthAt(v.s) / 2 - v.half - 0.08, ideal = v.dir * player.l + wide + v.half + 0.42, past = ideal > limit && ideal < limit + 0.2 ? limit : ideal;
      v.squeeze = !v.pass && Math.abs(along) < 1.5 && player.high < 3 && d > -long - v.hz && d < 32 && past > v.dir * target && past <= limit;
      if (v.squeeze) { target = v.dir * past; want = Math.min(want, ideal > limit ? 1.8 : 3.5); }
      if (d > -1 && d < 110 && Math.abs(player.l - v.l) < wide + v.half + (v.squeeze ? 0.16 : 0.35) && player.high < 3) consider(d - long - v.hz, Math.max(along, -6), v.pass === player || v.retreat || v.squeeze ? 1 : Math.abs(along) < 0.5 ? wait : 3, player);
      const closing = along - v.v;
      if (d < 0 && d > -(18 + closing * 4.2) && closing > 4.5 && along > 9 && !v.pass) { v.side = 2.2; }
      if (d > 0 && along < -14 && d < 150) v.side = Math.max(v.side, 0.7);
    }
    v.side = Math.max(0, v.side - dt);
    if (v.side > 0 && !v.pass) { target = left; want *= v.side > 0.9 ? 0.72 : 0.92; v.turnL = v.side > 0.9 && !v.two; }

    // Zebra crossings: stop for whoever is on it or waiting to be.
    v.yields = false;
    for (const g of ways.crossings) {
      if (!g.walking && (!g.waiting || g.rest > 0)) continue;
      const line = v.dir > 0 ? g.s0 - 2.9 : g.s0 + CROSSING_LENGTH + 2.5, d = v.dir * wrap(line - v.s) - v.hz;
      if (d < -0.8 || d > 70) continue;
      if (d + 0.8 < (v.v * v.v) / (2 * (g.walking ? 6.5 : 3))) continue;
      v.yields = true;
      consider(d, 0, 0.35, null);
    }

    // Past something that will not move, if nothing comes the other way.
    const stuck = block && gap < 16 && (block === player ? Math.abs(player.along) < 0.4 : block.state !== DRIVE && block.still > 2);
    v.blocked = stuck && v.v < 0.4 ? v.blocked + dt : Math.max(0, v.blocked - dt * 0.5);
    // Nose to nose with somebody, on the wrong side of the road: this one gives way.
    const facing = v.pass || (block && block !== player && block.dir !== v.dir && astray(v));
    v.stall = facing && v.v < 0.05 && !v.back && !v.yields ? v.stall + dt : Math.max(0, v.stall - dt * 0.5);
    if (v.pass) {
      const o = v.pass, d = v.dir * wrap(o.s - v.s);
      // The player may shift about while somebody is getting round them.
      let lost = false;
      if (o === player && d > 0) {
        const line = player.l - v.dir * (player.hz * Math.abs(Math.sin(player.yaw - v.road)) + player.hx + v.half + 0.6);
        if (Math.abs(line) > track.widthAt(v.s) / 2 - v.half - 0.15 || Math.abs(line - v.passL) > 1.2) lost = true; else v.passL = line;
      }
      target = v.passL; want = Math.min(want, 4.2); v.turnR = d > -2; v.turnL = !v.turnR;
      if (d < -(v.hz + 4.5) || Math.abs(o.along ?? 0) > 2) { v.pass = 0; v.blocked = v.stall = 0; }
      // No way through after all: back off, return to the lane and try again later.
      else if (lost || v.stall > 6) { v.pass = 0; v.blocked = v.stall = 0; v.retreat = 18; }
    } else if (v.retreat) {
      v.retreat = Math.abs(v.l - target) < 0.5 ? 0 : Math.max(0, v.retreat - dt);
      want = Math.min(want, 3); v.blocked = 0;
    } else if ((v.blocked > 3.2 || v.stall > 3) && astray(v)) {
      v.retreat = 18; v.blocked = v.stall = 0;
    } else if (v.blocked > 3.2) {
      const o = block, wide = o === player ? player.hz * Math.abs(Math.sin(player.yaw - v.road)) + player.hx : Math.abs(Math.sin(o.yaw - v.road)) * o.hz + Math.abs(Math.cos(o.yaw - v.road)) * o.half;
      const room = track.widthAt(v.s) / 2 - v.half - 0.15, right = o.l - v.dir * (wide + v.half + 0.6);
      const free = Math.abs(right) < room && !list.some((q) => q !== v && q !== o && q.state !== OFF && v.dir * wrap(q.s - v.s) > -14 && v.dir * wrap(q.s - v.s) < 95 && (q.dir !== v.dir || q.state !== DRIVE || q.pass) && q.type !== 'bicycle')
        && (o === player || !playerIn || Math.abs(wrap(player.s - v.s)) > 80);
      if (free) { v.pass = o; v.passL = right; v.passS = mod(o.s + v.dir * (v.hz * 2 + 7 + (Math.abs(right - home(v, v.s)) / Math.min(0.62, 1.5 / v.base)))); } else v.blocked = 1.5;
    }

    // Intelligent driver model.
    const a = 1.7, b = 2.4, vv = Math.max(0, v.v), close = Math.max(0.05, gap), star = stand + Math.max(0, vv * 1.25 + (vv * (vv - lead)) / (2 * Math.sqrt(a * b)));
    let acc = a * (1 - (vv / Math.max(0.5, want)) ** 4) - (gap < 1e8 ? a * (star / close) ** 2 : 0);
    if (gap < stand * 0.6) acc = Math.min(acc, -4);
    acc = clamp(acc, -7.5, a);
    v.a = lerp(v.a, acc, Math.min(1, dt * 6));
    v.v = Math.max(0, vv + acc * dt);
    if (v.v < 0.06 && gap < stand + 0.4) v.v = 0;
    // Too close to get round: back up a little first, and so does whoever is behind.
    v.cramped = v.v < 0.05 && ((!v.two && (v.pass || v.retreat || (v.squeeze && block === player)) && gap < (v.back ? 6.5 : 2.2)) || (block?.cramped && block.dir === v.dir && gap < 4.5));
    v.back = v.cramped && !list.some((o) => { const d = v.dir * wrap(v.s - o.s); return o !== v && o.state !== OFF && d > 0 && d < v.hz + o.hz + 1.6 && Math.min(Math.abs(o.l - v.l), Math.abs(o.l - v.lr)) < o.half + v.half + 0.3; }) && !(playerIn && v.dir * wrap(v.s - player.s) > 0 && v.dir * wrap(v.s - player.s) < v.hz + 5);
    if (v.back) v.v = -0.9;
    v.brake = acc < -0.7 || v.v < 0.1;
    v.gap = gap; v.ahead = block;

    // Across the lane only while rolling, more slowly the faster it goes.
    const rate = Math.min((v.pass || v.retreat ? Math.min(0.62, 1.5 / v.base) : 0.4) * Math.max(v.two && v.pass ? 0.8 : 0, v.v), 1.25), move = clamp((target - v.l) * (v.pass || v.retreat ? 4 : 1.6), -Math.min(rate, Math.max(0, (roomR - 0.35) * 2)), Math.min(rate, Math.max(0, (roomL - 0.35) * 2)));
    v.slide = lerp(v.slide ?? 0, move, Math.min(1, dt * 4));
    if (v.v < 0.05 && !(v.two && v.pass)) v.slide = 0;
    v.l += v.slide * dt;
    v.lr += (v.l - v.lr) * Math.min(1, (Math.max(v.two && v.pass ? 0.8 : 0, v.v) * dt) / (v.front - v.rearZ));
    // Riders lean out of the way of a car that would come too close.
    if (v.two && playerIn && player.speed > 1.5) {
      const h = closest(player, v.x, v.z);
      if (h.gap < 0.9 && h.t < 2) {
        const out = v.dir * (track.widthAt(v.s) / 2 + 0.45), go = clamp((Math.abs(player.l) > Math.abs(v.l) && Math.sign(player.l) === v.dir ? v.dir * 0.8 : out) - v.l, -2.6 * dt, 2.6 * dt);
        v.l += go; v.lr += go * 0.9;
      }
    }
    v.s = mod(v.s + v.dir * v.v * dt);
    const px = v.x, pz = v.z, was = v.yaw;
    follow(v);
    if (dt > 0) { v.vx = (v.x - px) / dt; v.vz = (v.z - pz) / dt; v.w = wrapAngle(v.yaw - was) / dt; }
    const k = track.curvatureAt(v.s) * v.dir;
    v.steer = lerp(v.steer, Math.atan(k * (v.front - v.rearZ)) + clamp((v.l - v.lr) * v.dir * -0.0 + (v.v > 0.3 ? (v.slide * v.dir) / Math.max(2, v.v) : 0), -0.4, 0.4), Math.min(1, dt * 6));
    v.pitch = lerp(v.pitch, clamp(-v.a * 0.0075, -0.02, 0.045), Math.min(1, dt * 5));
    v.roll = lerp(v.roll, clamp(v.v * v.v * k * 0.011, -0.05, 0.05), Math.min(1, dt * 4));
    v.spin += (v.v / (v.wheels[0]?.r ?? 0.3)) * dt;
    v.hazard = Math.max(0, v.hazard - dt);
    v.still = v.v < 0.05 ? v.still + dt : 0;
    if (v.shove > 0) v.shove = Math.max(0, v.shove - dt * 0.3);
  }

  // Sliding, spinning, coming to rest against whatever is in the way.
  function skid(v, dt) {
    const steps = Math.max(1, Math.ceil(dt / 0.012)), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
      let f = v.vx * s + v.vz * c, r = v.vx * c - v.vz * s;
      const speed = Math.hypot(f, r);
      f = approach(f, 0, 6.2 * h); r = approach(r, 0, (speed > 3 ? 6.8 : 8) * h);
      v.vx = f * s + r * c; v.vz = f * c - r * s;
      v.w = approach(v.w * Math.exp(-1.1 * h), 0, 1.4 * h);
      v.x += v.vx * h; v.z += v.vz * h; v.yaw = wrapAngle(v.yaw + v.w * h);
      bump(v);
    }
    // Nobody on two wheels is ever run down: they are gone before it gets to them.
    const speed = Math.hypot(v.vx, v.vz);
    for (const o of list) {
      if (!o.two || o.state === OFF) continue;
      const g = gapToCar(v.threat, o.x, o.z).gap;
      if (g < 1.2 + speed * 0.3) o.vis = Math.max(0, o.vis - dt * 9);
      if (g < 0.95 + speed * dt || o.vis <= 0) { o.vis = 0; o.state = OFF; stats.vanished++; }
    }
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw), f = v.vx * s + v.vz * c;
    v.v = 0; v.brake = true;
    v.spin += (f / (v.wheels[0]?.r ?? 0.3)) * dt * 0.35;
    v.pitch = lerp(v.pitch, clamp(f * 0.004, -0.03, 0.03), Math.min(1, dt * 5));
    v.roll = lerp(v.roll, clamp((v.vx * c - v.vz * s) * 0.014, -0.08, 0.08), Math.min(1, dt * 8));
    settle(v, dt);
    v.hazard = 1;
    v.still = Math.hypot(v.vx, v.vz) < 0.12 && Math.abs(v.w) < 0.05 ? v.still + dt : 0;
  }

  // Three circles along the body against the solid things of the world and other vehicles.
  function bump(v) {
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw), reach = Math.max(0, v.hz - v.half);
    const part = (px, pz, nx, nz, depth, ovx = 0, ovz = 0, share = 1) => {
      v.x += nx * depth * share; v.z += nz * depth * share;
      const rx = px - v.x, rz = pz - v.z, vx = v.vx + v.w * rz - ovx, vz = v.vz - v.w * rx - ovz, vn = vx * nx + vz * nz;
      if (vn >= 0) return 0;
      const inertia = (v.half * v.half + v.hz * v.hz) / 3, arm = rz * nx - rx * nz, j = (-1.15 * vn) / (1 + (arm * arm) / inertia) * share;
      v.vx += nx * j; v.vz += nz * j; v.w += (arm * j) / inertia;
      // Scraping takes speed off too.
      const tx = -nz, tz = nx, vt = vx * tx + vz * tz, t = clamp(-vt * 0.3, -0.35 * j, 0.35 * j);
      v.vx += tx * t; v.vz += tz * t;
      return j;
    };
    for (const k of [-1, 0, 1]) {
      const px = v.x + s * reach * k, pz = v.z + c * reach * k, m = world.colliders.query(px, pz, v.half + 0.1, boxes);
      for (let i = 0; i < m; i++) {
        const b = boxes[i];
        if (b.cy + b.hy < v.y + 0.18 || b.cy - b.hy > v.y + v.spec.height) continue;
        const bc = Math.cos(b.yaw), bs = Math.sin(b.yaw), dx = px - b.cx, dz = pz - b.cz, lx = bc * dx - bs * dz, lz = bs * dx + bc * dz;
        let ex = lx - clamp(lx, -b.hx, b.hx), ez = lz - clamp(lz, -b.hz, b.hz), d = Math.hypot(ex, ez), depth = v.half - d;
        if (d < 1e-6) { if (b.hx - Math.abs(lx) < b.hz - Math.abs(lz)) { ex = Math.sign(lx) || 1; ez = 0; depth = v.half + b.hx - Math.abs(lx); } else { ex = 0; ez = Math.sign(lz) || 1; depth = v.half + b.hz - Math.abs(lz); } d = 1; }
        if (depth <= 0) continue;
        ex /= d; ez /= d;
        const nx = ex * bc + ez * bs, nz = ez * bc - ex * bs;
        part(px - nx * v.half, pz - nz * v.half, nx, nz, Math.min(depth, 0.5));
      }
      // The quay edge and any drop hold them like a wheel stop.
      const g = world.ground(px, pz, v.y + 0.5, ground);
      if (g.surface === 'water' || g.height < v.y - 0.9 || g.height > v.y + 0.9) {
        const q = track.locate(px, pz, v.s), side = Math.sign(q.l) || 1;
        track.sample(q.s, at2);
        part(px, pz, at2.right.x * side, at2.right.z * side, 0.06);
      }
    }
    for (const o of list) {
      if (o === v || o.state === OFF || o.two) continue;
      const dx = v.x - o.x, dz = v.z - o.z, far = v.hz + o.hz + 0.2;
      if (dx * dx + dz * dz > far * far) continue;
      if (!meet(v, o)) continue;
      const { nx, nz, depth, px, pz } = touch, share = o.state === DRIVE ? 1 : o.spec.mass / (o.spec.mass + v.spec.mass);
      const j = part(px, pz, nx, nz, depth, o.vx, o.vz, share);
      if (j > 0.05) knock(o, -nx * j * v.spec.mass, -nz * j * v.spec.mass, px, pz);
      else if (o.state !== DRIVE) { o.x -= nx * depth * (1 - share); o.z -= nz * depth * (1 - share); }
    }
  }

  // Do two bodies overlap in plan, and which way are they parted soonest?
  const touch = { nx: 0, nz: 0, depth: 0, px: 0, pz: 0 };
  // Wrecks that came to rest touching ease apart instead of staying inside each other.
  function apart(v, dt) {
    for (const o of list) {
      if (o === v || o.state === OFF || o.two || (v.x - o.x) ** 2 + (v.z - o.z) ** 2 > (v.hz + o.hz + 0.2) ** 2 || !meet(v, o)) continue;
      const step = Math.min(touch.depth, 1.2 * dt), share = o.state === DRIVE ? 1 : 0.5, x = v.x + touch.nx * step * share, z = v.z + touch.nz * step * share;
      if (world.ground(x, z, v.y + 0.5, ground).surface !== 'water') { v.x = x; v.z = z; }
      if (o.state !== DRIVE) { o.x -= touch.nx * step * 0.5; o.z -= touch.nz * step * 0.5; }
    }
  }
  function meet(a, b) {
    const as = Math.sin(a.yaw), ac = Math.cos(a.yaw), bs = Math.sin(b.yaw), bc = Math.cos(b.yaw), dx = a.x - b.x, dz = a.z - b.z;
    const along = Math.abs(as * bs + ac * bc), across = Math.abs(ac * bs - as * bc);
    touch.depth = 1e9;
    for (let i = 0; i < 4; i++) {
      const ax = i === 0 ? as : i === 1 ? ac : i === 2 ? bs : bc, az = i === 0 ? ac : i === 1 ? -as : i === 2 ? bc : -bs, d = dx * ax + dz * az;
      const own = i & 1 ? 'half' : 'hz', me = i < 2 ? a : b, it = i < 2 ? b : a, side = i & 1 ? it.half * along + it.hz * across : it.hz * along + it.half * across;
      const over = me[own] + side - Math.abs(d);
      if (over <= 0) return false;
      if (over < touch.depth) { touch.depth = over; touch.nx = ax * Math.sign(d || 1); touch.nz = az * Math.sign(d || 1); }
    }
    // Where they touch: the corners of either that lie inside the other.
    let n = 0, x = 0, z = 0;
    for (const [p, q, s, c, t, k] of [[a, b, as, ac, bs, bc], [b, a, bs, bc, as, ac]]) for (let i = 0; i < 4; i++) {
      const lx = i & 1 ? p.half : -p.half, lz = i & 2 ? p.hz : -p.hz, wx = p.x + c * lx + s * lz, wz = p.z - s * lx + c * lz, ex = wx - q.x, ez = wz - q.z;
      if (Math.abs(ex * k - ez * t) < q.half + 0.02 && Math.abs(ex * t + ez * k) < q.hz + 0.02) { x += wx; z += wz; n++; }
    }
    touch.px = n ? x / n : (a.x + b.x) / 2; touch.pz = n ? z / n : (a.z + b.z) / 2;
    return true;
  }

  // Back into the lane under its own power.
  function rejoin(v, dt, playerIn) {
    const ahead = mod(v.s + v.dir * 7.5), l = home(v, ahead), long = v.front - v.rearZ;
    track.sample(ahead, at);
    const tx = at.pos.x - at.right.x * l, tz = at.pos.z - at.right.z * l, e = wrapAngle(Math.atan2(tx - v.x, tz - v.z) - v.yaw);
    v.steer = approach(v.steer, clamp(e * 1.4, -0.6, 0.6), dt * 1.2);
    let want = 2.6;
    // Not into the player or anybody else.
    const nose = v.hz + 2.5, nx = v.x + Math.sin(v.yaw) * nose, nz = v.z + Math.cos(v.yaw) * nose;
    if (playerIn && (gapToCar(player, nx, nz).gap < 1.8 || (player.speed > 4 && Math.abs(wrap(player.s - v.s)) < player.speed * 5))) want = 0;
    for (const o of list) if (o !== v && o.state !== OFF && (Math.hypot(o.x - nx, o.z - nz) < o.hz + 1.6 || (o.state === DRIVE && o.v > 1 && o.dir * wrap(v.s - o.s) > 0 && o.dir * wrap(v.s - o.s) < 12 + o.v * 2.5 && Math.abs(home(o, v.s) - v.l) > 0.5 && o.dir === v.dir))) want = 0;
    v.v = approach(v.v, want, dt * (want ? 1 : 4));
    const px = v.x, pz = v.z;
    v.yaw = wrapAngle(v.yaw + (v.v * Math.tan(v.steer) * dt) / long);
    v.x += Math.sin(v.yaw) * v.v * dt; v.z += Math.cos(v.yaw) * v.v * dt;
    const bx = v.x, bz = v.z;
    v.vx = Math.sin(v.yaw) * v.v; v.vz = Math.cos(v.yaw) * v.v; v.w = 0;
    bump(v);
    if (Math.hypot(v.x - bx, v.z - bz) > 0.004) { v.timer += dt * 12; }
    v.w = 0;
    settle(v, dt);
    v.spin += (v.v / v.wheels[0].r) * dt;
    v.turnR = v.v > 0.1; v.turnL = false; v.brake = v.v < 0.1; v.hazard = 0;
    v.pitch = lerp(v.pitch, 0, dt * 3); v.roll = lerp(v.roll, 0, dt * 3);
    v.timer += dt;
    track.sample(v.s, at);
    const lane = Math.atan2(at.tangent.x * v.dir, at.tangent.z * v.dir), off = wrapAngle(v.yaw - lane);
    if (Math.abs(off) < 0.07 && Math.abs(v.l - home(v, v.s)) < 0.45) {
      // The offset of each axle is kept, so nothing jumps.
      const mid = v.l; v.l = mid + Math.sin(off) * v.front; v.lr = mid + Math.sin(off) * v.rearZ;
      if (v.dir < 0) { v.l = mid - Math.sin(off) * v.front; v.lr = mid - Math.sin(off) * v.rearZ; }
      v.state = DRIVE; v.shove = 0; v.slide = 0;
    } else if (v.timer > 22) { v.state = STUCK; v.hazard = 1; v.v = 0; }
    void px; void pz;
  }

  // ---- Showing them.
  const lampsOn = (s) => world.tunnel && s > world.tunnel.s0 - 60 && s < world.tunnel.s1 + 30;
  function draw(v, dt, eye, zoom, frame) {
    const shown = v.state !== OFF && v.vis > 0.02 && v.near / zoom < 900, d = v.near / zoom, level = d < 30 ? 0 : d < 110 ? 1 : 2;
    const g = fleet[v.type] ?? null, who = v.who;
    if (!shown) {
      if (!v.seen) return;
      v.seen = false;
      things.mesh[v.slot] = things.caster[v.slot] = -1;
      if (v.glass >= 0) glass.mesh[v.glass] = -1;
      for (const w of v.wheels) things.mesh[w.slot] = -1;
      skinned.mesh[who.a] = skinned.mesh[who.b] = skinned.caster[who.a] = -1;
      return;
    }
    v.seen = true;
    // Basis: up from the road, forward squared to it.
    U.copy(v.up);
    F.set(Math.sin(v.yaw), 0, Math.cos(v.yaw)).addScaledVector(U, -(Math.sin(v.yaw) * U.x + Math.cos(v.yaw) * U.z)).normalize();
    S.crossVectors(U, F);
    _v.makeBasis(S, U, F).setPosition(v.x, v.y, v.z);
    _b.copy(_v);
    const lean = v.two ? clamp(-v.steer * v.v * v.v * 0.05 - (v.slide ?? 0) * v.dir * 0.08, -0.4, 0.4) : v.roll;
    if (v.two) _b.multiply(_q.makeRotationZ(lean));
    else _b.multiply(_q.makeTranslation(0, 0.35, 0)).multiply(_q.makeRotationFromEuler(_e.set(v.pitch, 0, v.roll))).multiply(_q.makeTranslation(0, -0.35, 0));
    const put = (batch, slot, m, r) => { batch.matrices.set(m.elements, slot * 16); const e = m.elements, o = slot * 4; batch.ball[o] = e[12]; batch.ball[o + 1] = e[13] + 0.8; batch.ball[o + 2] = e[14]; batch.ball[o + 3] = r; batch.moved = true; };
    put(things, v.slot, _b, v.hz + 0.9);
    const set = v.type === 'bicycle' ? bike.body : g.body;
    things.mesh[v.slot] = things.meshOf(set[Math.min(level, set.length - 1)]);
    things.caster[v.slot] = d < 110 && v.type !== 'bicycle' ? things.meshOf(g.caster) : -1;
    thingInfo.put(v.slot, 0, 0, v.vis);
    const blink = (v.clock * 1.45) % 1 < 0.5 ? 2.6 : 0, both = v.hazard > 0;
    thingInfo.put(v.slot, 1, 0, v.brake ? 5 : lampsOn(v.s) ? 1.2 : 0);
    thingInfo.put(v.slot, 1, 1, both || v.turnL ? blink : 0);
    thingInfo.put(v.slot, 1, 2, both || v.turnR ? blink : 0);
    thingInfo.put(v.slot, 1, 3, lampsOn(v.s) ? 7 : v.type === 'scooter' ? 3 : 0);
    if (v.glass >= 0) {
      glass.mesh[v.glass] = level === 0 ? glass.meshOf(g.glass) : -1;
      if (level === 0) { put(glass, v.glass, _b, v.hz + 0.9); glassInfo.put(v.glass, 0, 0, v.vis); }
    }
    const base = v.two ? _b : _v;
    for (const w of v.wheels) {
      const set2 = w.kind === 'bicycle' ? bike.wheel : wheels[w.kind], flip = w.x < 0;
      things.mesh[w.slot] = things.meshOf(set2[Math.min(level, set2.length - 1)]);
      thingInfo.put(w.slot, 0, 0, v.vis);
      if (level === 2 && (frame + v.id) % 3) continue;
      _w.makeRotationFromEuler(_e.set((flip ? -1 : 1) * ((v.spin * v.wheels[0].r) / w.r % 6.28318530718), (w.steer ? v.steer : 0) + (flip ? Math.PI : 0), 0, 'YXZ')).scale(_s.set(w.w, w.r, w.r)).setPosition(w.x, w.r, w.z);
      put(things, w.slot, _w.premultiply(base), w.r + 0.3);
    }
    // Driver or rider.
    const visible = v.two ? d < 260 : level === 0;
    if (!visible) { skinned.mesh[who.a] = skinned.mesh[who.b] = skinned.caster[who.a] = -1; return; }
    const lod = d < 12 && v.two ? 0 : d < 34 ? 1 : d < 95 ? 2 : 3, set3 = bodies[who.look.role];
    skinned.mesh[who.a] = skinned.meshOf(set3[lod === 3 ? who.look.headName : lod]);
    skinned.mesh[who.b] = lod === 3 ? -1 : skinned.meshOf(heads[who.look.headName][lod]);
    skinned.caster[who.a] = v.two && d < 45 ? skinned.meshOf(set3[who.look.headName]) : -1;
    if (!v.two) _b.multiply(_q.makeTranslation(-v.spec.seat.x, v.spec.seat.y, v.spec.seat.z));
    for (const s of [who.a, who.b]) { put(skinned, s, _b, 1.3); info.put(s, 0, 0, v.vis); }
    if (d < 60 || (frame + v.id) % 4 === 0 || !who.posed) {
      who.q.steer = lerp(who.q.steer, clamp(v.steer * 1.6, -1, 1), Math.min(1, dt * 6));
      who.q.crank = v.spin * 0.42;
      clipPose(pose, who.rig, v.two ? (v.type === 'scooter' ? 'scoot' : 'ride') : 'drive', v.clock, who.q);
      writeBones(pose, who.rig, bones.data, who.row);
      kit.bonesMoved();
      who.posed = true;
    }
  }

  // ---- Every frame.
  let on = true, frame = 0, centreX = 0, centreZ = 0, centreSpeed = 0, centreS = 0, started = false;
  const stats = { hits: 0, recycled: 0, vanished: 0, minGap: 1e9 }, cars = [];

  function observe(state, eye) {
    // The player's car as everybody else sees it; without one, the camera is the centre.
    const p = state?.position;
    if (p) {
      const q = state.quaternion, fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
      player.yaw = Math.atan2(fx, fz);
      // The reference point is over the front axle's half; the body reaches a little further ahead.
      player.x = p.x + Math.sin(player.yaw) * 0.1; player.y = p.y; player.z = p.z + Math.cos(player.yaw) * 0.1;
      player.vx = state.velocity.x; player.vz = state.velocity.z; player.turn = state.angularVelocity?.y ?? 0;
      player.hx = 1.0; player.hz = 2.37;
    }
    const x = p ? player.x : eye.x, z = p ? player.z : eye.z;
    here.x = x; here.y = p ? p.y : eye.y; here.z = z;
    const q = track.project(here, state?.trackS ?? centreS, spot);
    player.s = mod(q.s); player.l = q.lateral;
    track.sample(player.s, at);
    player.high = p ? p.y - at.pos.y : 0;
    player.along = p ? player.vx * at.tangent.x + player.vz * at.tangent.z : 0;
    centreS = player.s; centreX = x; centreZ = z; centreSpeed = player.along;
    if (p) predict(player, track);
    return !!p;
  }

  function update(dt, state, eye, look, zoom) {
    frame++;
    const playerIn = observe(state, eye);
    if (!started) { for (const v of list) spawn(v, centreS, eye, look, true); started = true; }
    cars.length = 0;
    if (playerIn) cars.push(player);
    // Nobody holds a crossing for ever: after a while the kerb waits and cars go.
    for (const g of ways.crossings) {
      g.rest = Math.max(0, (g.rest ?? 0) - dt);
      // Something parked on it: nobody can cross, so nobody is waited for.
      let shut = player.count && player.speed < 0.5 && Math.abs(player.l) < g.hw + 1.2 && Math.abs(wrap(player.s - g.s)) < 6.5;
      for (const v of list) if ((v.state === LOOSE || v.state === STUCK) && Math.abs(wrap(v.s - g.s)) < v.hz + 2.2) shut = true;
      if (shut) g.rest = Math.max(g.rest, 0.5);
      g.busy = g.walking || g.waiting ? (g.busy ?? 0) + dt : 0;
      if (g.busy > 13 && !g.rest) { g.rest = 9; g.busy = 0; }
    }
    const frameTime = dt;
    for (const v of list) {
      v.clock += frameTime;
      v.near = Math.hypot(v.x - eye.x, v.y - eye.y, v.z - eye.z);
      // Those far down the road take longer steps, less often.
      const far = v.near / zoom, every = v.state !== DRIVE || far < 130 ? 1 : far < 300 ? 2 : 4;
      v.due = (v.due ?? 0) + frameTime;
      if (every > 1 && (frame + v.id) % every) { if (v.moved && !v.two && v.threat.count && v.state !== OFF) cars.push(v.threat); continue; }
      dt = frameTime > 0 ? Math.min(v.due, 0.15) : 0;
      if (frameTime > 0) v.due = 0;
      v.moved = false;
      if (dt > 0) {
        if (v.state === OFF) { if (on && (frame + v.id) % 20 === 0) { if (spawn(v, centreS, eye, look, false)) stats.recycled++; } } else {
          if (v.state === DRIVE) drive(v, dt, playerIn);
          else if (v.state === LOOSE) {
            skid(v, dt); v.timer += dt;
            if (v.still > 5.5 && on) {
              track.sample(v.s, at);
              const e = Math.abs(wrapAngle(v.yaw - Math.atan2(at.tangent.x * v.dir, at.tangent.z * v.dir)));
              v.state = e < 1.15 && Math.abs(v.l) < track.widthAt(v.s) / 2 + 2.5 ? REJOIN : STUCK; v.timer = 0; v.v = 0;
            }
          } else if (v.state === REJOIN) rejoin(v, dt, playerIn);
          else if (v.state === STUCK) { v.vx = v.vz = v.w = v.v = 0; v.hazard = 1; v.brake = false; v.still += dt; apart(v, dt); settle(v, dt); }
          const d = wrap(v.s - centreS), away = Math.hypot(v.x - centreX, v.z - centreZ);
          const gone = v.dir > 0 ? d < -640 || d > 1250 || (d < -240 && centreSpeed > 12) : d < -240 || d > 1250;
          const leaves = v.type === 'bicycle' && v.s > 1300 && v.s < 4440;
          let show = on;
          if ((gone || leaves || (v.state === STUCK && v.still > 4)) && away > 130 && hidden(v.x, v.z, eye, look, 130)) v.state = OFF;
          else if (leaves && away > 60) show = false;
          v.leaving = leaves;
          if (v.two && playerIn && v.state !== OFF) {
            const g = gapToCar(player, v.x, v.z), toward = Math.max(0, (player.vx - v.vx) * g.nx + (player.vz - v.vz) * g.nz);
            if (g.gap < 0.95 + toward * dt * 1.3) { v.vis = 0; v.state = OFF; stats.vanished++; } else if (g.gap < 1.1 + toward * 0.28) { v.vis = Math.max(0, v.vis - dt * 9); show = false; }
          }
          v.vis = clamp(v.vis + (show ? 1.2 : -1.8) * dt, 0, 1);
          if (!on && v.vis <= 0) v.state = OFF;
        }
      }
      const t = v.threat;
      if (v.state !== OFF && !v.two) {
        t.x = v.x; t.y = v.y; t.z = v.z; t.yaw = v.yaw; t.vx = v.vx; t.vz = v.vz; t.turn = v.state === LOOSE ? v.w : 0; t.hx = v.half; t.hz = v.hz; t.s = v.s; t.l = v.l; t.calm = v.state === DRIVE;
        if (v.near < 260 || Math.hypot(v.x - centreX, v.z - centreZ) < 260) { predict(t, track); cars.push(t); v.moved = true; }
      }
      if (v.body) {
        const b = v.body;
        b.active = v.state !== OFF && v.vis > 0.3;
        b.cx = v.x; b.cy = v.y + 0.12 + b.hy; b.cz = v.z; b.yaw = v.yaw; b.vx = v.vx; b.vz = v.vz; b.yawRate = v.w;
      }
      draw(v, dt, eye, zoom, frame);
    }
    return playerIn ? player : null;
  }

  // May somebody start across, given that it takes them this long?
  function crossing(gate, seconds) {
    if (gate.rest > 0) return false;
    if (player.count && Math.abs(wrap(player.s - gate.s)) < 200) {
      const d = wrap(gate.s - player.s), v = player.along;
      if (Math.abs(d) < 6.5 && (player.speed > 0.5 || Math.abs(player.l) < gate.hw + 1.2)) return false;
      if (player.speed > 0.5 && Math.sign(d) === Math.sign(v) && Math.abs(d) - 5 < Math.max(Math.abs(v), 6) * seconds) return false;
    }
    for (const v of list) {
      if (v.state === OFF || v.vis < 0.1) continue;
      const d = v.dir * wrap(gate.s - v.s);
      if (Math.abs(d) < v.hz + 2.2) return false;
      if (d < 0 || v.v < 0.35) continue;
      // Drivers here stop for whoever is on the crossing, as long as they have the room.
      if (d - v.hz - 2 < Math.min(v.v * seconds, (v.v * v.v) / 5 + v.v * 0.6 + 3)) return false;
    }
    return true;
  }

  const count = Math.max(6, Math.round(LINEUP.length * (0.4 + 0.6 * density)));
  for (const [type, dir] of LINEUP.slice(0, count)) make(type, dir);

  return {
    list, player, cars, stats, update, crossing, speedAt, home,
    get on() { return on; },
    set(value) { on = !!value; },
    spawnAt(v, s) { v.s = mod(s); v.l = v.lr = home(v, s); v.v = speedAt(s, v.dir) * 0.8; v.state = DRIVE; v.vis = 1; v.slide = v.pass = v.shove = v.blocked = v.stall = v.retreat = 0; follow(v); },
    dispose() { for (const v of list) { const i = ctx.dynamics?.indexOf(v.body) ?? -1; if (i >= 0) ctx.dynamics.splice(i, 1); } },
  };
}
void G; void smoothstep;
