// The people of the town. Each has something to do: a way to walk, a bench, a net
// to mend. All of them keep an eye on cars, step or run clear of any that comes at
// them, look shaken, and go back to what they were doing. Nobody can be hit: if a
// car would still reach someone they fade out before it does.
import * as THREE from 'three';
import { approach, clamp, lerp, rng, smoothstep, wrapAngle } from '../core/math.js';
import { CLIPS, broom, clipPose, lookPose, walkPose } from './poses.js';
import { createPose, mixPose, strideOf, writeBones } from './rig.js';
import { B } from './rig.js';
import { dress } from './cast.js';
import { closest, gapToCar } from './threats.js';

const STAY = 0, WALK = 1, WAIT = 2, FLEE = 3, SHOCK = 4, BACK = 5, GONE = 6;
export const MODES = ['stay', 'walk', 'wait', 'flee', 'shock', 'back', 'gone'];
const FAR = 380;

const _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _p = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _w = new THREE.Vector3();
const scratch = createPose();

// What someone does at each kind of place: [role, clip, props, weight].
const JOBS = {
  fish: [['grandpa', 'angle', ['rod', 'bucket']], ['casual', 'angle', ['rod', 'bucket']], ['fisher', 'angle', ['rod', 'bucket']]],
  mend: [['fisher', 'mend', ['crateSeat', 'net']], ['packer', 'mend', ['crateSeat', 'net']]],
  look: [['visitor', 'photo', ['phone']], ['tourist', 'photo', ['phone']], ['grandpa', 'behind'], ['casual', 'phone', ['phone']], ['suit', 'stand']],
  work: [['fisher', 'folded'], ['packer', 'stand'], ['fisher', 'phone', ['phone']], ['packer', 'sweep', ['broom']]],
  market: [['seller', 'chat'], ['packer', 'folded'], ['seller', 'stand'], ['packer', 'sweep', ['broom']], ['hostess', 'chat'], ['grandma', 'stand']],
  shop: [['keeper', 'sweep', ['broom']], ['hostess', 'stand'], ['keeper', 'folded'], ['hostess', 'sweep', ['broom']], ['grandma', 'chat'], ['visitor', 'phone', ['phone']]],
  bench: [['grandma', 'sit'], ['grandpa', 'sit'], ['suit', 'sit'], ['visitor', 'sit']],
  busstop: [['office', 'phone', ['phone']], ['suit', 'phone', ['phone']], ['grandma', 'stand'], ['casual', 'stand']],
  shrine: [['tourist', 'photo', ['phone']], ['grandma', 'stand'], ['visitor', 'stand']],
  idle: [['casual', 'phone', ['phone']], ['tourist', 'photo', ['phone']], ['suit', 'phone', ['phone']], ['grandpa', 'behind'], ['keeper', 'sweep', ['broom']], ['visitor', 'photo', ['phone']], ['office', 'stand']],
};
const TALKERS = [['fisher', 'packer'], ['seller', 'grandma'], ['keeper', 'suit'], ['grandma', 'grandma'], ['office', 'visitor'], ['hostess', 'casual'], ['fisher', 'fisher'], ['visitor', 'tourist'], ['grandpa', 'grandpa']];
const WALKERS = ['office', 'suit', 'casual', 'visitor', 'fisher', 'grandpa', 'tourist', 'packer', 'grandma', 'casual', 'hostess', 'visitor', 'fisher', 'suit'];

export function createPeople(ctx, { ways, kit, count = 84 }) {
  const { track, world } = ctx, random = rng(4211), people = [], ground = { height: 0, normal: new THREE.Vector3(), surface: '' };
  const { skinned: batch, things, info, thingInfo, bones, bodies, heads, propMeshes, rigs } = kit;
  const taken = [], stats = { vanished: 0, fled: 0, moved: 0 };

  // ---- Settling in.
  const claim = (x, z, r) => { for (const t of taken) if (Math.hypot(t[0] - x, t[1] - z) < r) return false; taken.push([x, z]); return true; };

  function make(role, x, y, z, yaw, o = {}) {
    const look = dress(role, random), rig = rigs[look.rig], id = people.length;
    const p = {
      id, role, look, rig, x, y, z, yaw, s: 0, tx: x, tz: z, ax: x, ay: y, az: z, ayaw: yaw, vx: 0, vz: 0, mode: o.path ? WALK : STAY, back: o.path ? WALK : STAY,
      clip: o.clip ?? 'stand', load: o.load ?? null, group: null, node: null, prev: null, link: null, along: 0, off: 0, phase: random(), clock: random() * 60, age: 0, hold: 0, rest: random.range(6, 40),
      q: { seed: random() * 10, stoop: look.style.stoop, odd: random.chance(0.5) ? 1 : -1, seat: o.seat, wide: look.style.wide, look: 0 },
      pose: createPose(), from: createPose(), mix: 1, showing: '', gaze: 0, gazeYaw: 0, fun: 0, funDone: false, curious: random(), nerve: random.range(0.12, 0.3), startle: 0, dx: 0, dz: 0, plan: 0, calm: 0, lost: 0, reveal: 0,
      vis: 1, near: 1e9, wait: 0, due: 0, stale: 0, posed: false, threat: null, crossing: null, over: false, run: 0, shownX: 1e9, shownZ: 0, speed: 0,
      a: batch.slot(), b: batch.slot(), row: kit.row(), props: [], waves: look.light || look.kid,
    };
    if (o.pair) p.pair = o.pair;
    for (const s of [p.a, p.b]) {
      info.set(s, 0, 1, p.row, look.face * 0.125, 0.5);
      info.set(s, 2, look.pattern, look.scale, 0);
      info.palette(s, look.palette);
    }
    for (const name of o.props ?? []) { const s = things.slot(); thingInfo.set(s, 0, 1); thingInfo.palette(s, [[look.palette[5][0], 0.7]]); p.props.push({ name, slot: s }); }
    p.phone = p.props.some((q) => q.name === 'phone');
    people.push(p);
    return p;
  }

  // Nodes and places sorted by where along the lap they are, so that the town can be
  // filled round the player: whoever is far away and out of sight turns up nearer.
  const ZONE = 40, zones = Math.ceil(track.length / ZONE), nodesAt = Array.from({ length: zones }, () => []), zoneOf = (s) => Math.floor((((s % track.length) + track.length) % track.length) / ZONE) % zones;
  for (const n of ways.open) {
    if (n.gate) continue;
    const q = track.locate(n.x, n.z, -1), l = Math.abs(q.l);
    n.s = q.s; n.l = q.l;
    if (l > 60) continue;
    for (let k = l < 12.5 ? 14 : l < 34 ? 2 : 1; k > 0; k--) nodesAt[zoneOf(q.s)].push(n);
  }
  for (const g of ways.crossings) g.near = ways.open.filter((n) => !n.gate && n.links.length && Math.abs(n.l) < 12.5 && Math.hypot(n.x - g.ends[0].x, n.z - g.ends[0].z) < 22);
  const places = {};
  const busy = (x, z, r, self) => people.some((o) => o !== self && Math.abs(o.x - x) < r && Math.abs(o.z - z) < r);

  // Beside a footway, out of the way, on the side away from the road if there is one.
  function aside(node, r) {
    const l = node.links[0], ux = (l.to.x - node.x) / l.length, uz = (l.to.z - node.z) / l.length;
    for (const s of random.chance(0.5) ? [1, -1] : [-1, 1]) {
      const x = node.x + uz * s * (node.room + 0.35), z = node.z - ux * s * (node.room + 0.35);
      if (ways.solid(x, node.y, z, r) || world.isRoad(x, z, 0.35)) continue;
      if (Math.abs(node.l) < 14 && Math.abs(track.locate(x, z, node.s).l) < Math.abs(node.l)) continue;
      const y = ways.heightAt(x, z, node.y + 0.3);
      if (Math.abs(y - node.y) < 0.3) return { x, z, y, s: node.s, yaw: Math.atan2(uz * -s, -ux * -s) };
    }
    return null;
  }

  // Puts somebody down at a place: a spot of their kind, beside the way, or on it.
  function put(p, x, y, z, yaw) {
    p.x = p.ax = x; p.y = p.ay = y; p.z = p.az = z; p.yaw = p.ayaw = yaw; p.vx = p.vz = 0; p.mode = p.back; p.age = 0; p.showing = ''; p.posed = false; p.crossing = null; p.threat = null; p.gaze = 0; p.q.pause = false; p.lost = 0;
    for (const q of p.props) q.x = undefined;
  }
  function start(p, node) {
    p.node = p.prev = node;
    choose(p);
    if (p.link?.gate) p.link = node.links.find((l) => !l.gate) ?? p.link;
    const l = p.link, ux = (l.to.x - node.x) / l.length, uz = (l.to.z - node.z) / l.length, yaw = Math.atan2(ux, uz);
    p.along = 0; p.crossing = null;
    put(p, node.x + uz * p.off, node.y, node.z - ux * p.off, yaw);
    p.vx = ux * p.look.pace; p.vz = uz * p.look.pace; p.s = node.s ?? p.s;
    for (const f of p.party ?? []) {
      const g = f.group;
      put(f, p.x - ux * g.back + uz * g.side, node.y, p.z - uz * g.back - ux * g.side, yaw);
      f.vx = p.vx; f.vz = p.vz; f.node = f.prev = node; f.s = p.s;
    }
  }
  const settleAt = (p, s) => {
    if (p.seat) { p.seat.user = null; }
    p.seat = s; s.user = p;
    const y = ways.heightAt(s.x, s.z, s.y + 0.3);
    put(p, s.x, Math.abs(y - s.y) < 0.5 ? y : s.y, s.z, s.yaw ?? 0);
    p.s = s.s;
  };
  const pairUp = (a, b, s) => { const yaw = random() * 6.28, sx = Math.sin(yaw) * 0.46, sz = Math.cos(yaw) * 0.46; put(a, s.x - sx, s.y, s.z - sz, yaw + random.range(-0.25, 0.25)); put(b, s.x + sx, s.y, s.z + sz, yaw + Math.PI + random.range(-0.25, 0.25)); };

  function settle() {
    const spots = ctx.placement?.spots ?? [], share = count / 84;
    const kindOf = (s) => (s.kind !== 'quay' ? s.kind : s.use === 'fish' || s.use === 'mend' ? s.use : ['dry', 'fuel', 'boat', 'carry'].includes(s.use) ? 'work' : 'look');
    for (const s of spots) {
      const kind = kindOf(s);
      if (!JOBS[kind] || !claim(s.x, s.z, 1.1)) continue;
      if (ctx.world.isRoad(s.x, s.z, 0.2)) continue;
      const q = track.locate(s.x, s.z, -1);
      if (Math.abs(q.l) > 70) continue;
      (places[kind] ??= []).push({ x: s.x, y: s.y, z: s.z, yaw: s.yaw ?? 0, s: q.s, user: null });
    }
    const jobs = (kind, n, extra) => {
      const free = [...(places[kind] ?? [])];
      for (let i = Math.min(Math.round(n * share), free.length); i > 0; i--) {
        const s = free.splice(random.int(0, free.length - 1), 1)[0], [role, clip, props] = random.pick(JOBS[kind]);
        const p = make(role, s.x, s.y, s.z, s.yaw, { clip, props, ...extra });
        p.place = kind;
        settleAt(p, s);
      }
    };
    jobs('fish', 5); jobs('mend', 4, { seat: 0.31 }); jobs('look', 3); jobs('work', 4); jobs('market', 6);
    jobs('shop', 10); jobs('bench', 4, { seat: 0.42 }); jobs('busstop', 4); jobs('shrine', 1);
    if (!ways.open.length) return;
    const lively = nodesAt.map((list, i) => i).filter((i) => nodesAt[i].length);
    const node = (r) => { for (let k = 0; k < 40; k++) { const n = random.pick(nodesAt[random.pick(lively)]); if (!busy(n.x, n.z, r)) return n; } return ways.open[0]; };

    // Beside the footways: people talking, looking at their phones, sweeping.
    for (let i = 0; i < Math.round(7 * share); i++) {
      const [ra, rb] = TALKERS[i % TALKERS.length], a = make(ra, 0, 0, 0, 0, { clip: 'chat' }), b = make(rb, 0, 0, 0, 0, { clip: random.chance(0.6) ? 'chat' : 'folded' });
      b.q.seed = a.q.seed + 0.5; a.pair = b; b.pair = a; a.place = 'pair'; b.place = 'with';
      for (let k = 0; k < 40; k++) { const s = aside(node(4), 0.75); if (s) { pairUp(a, b, s); a.s = b.s = s.s; break; } }
    }
    for (let i = 0; i < Math.round(9 * share); i++) {
      const [role, clip, props] = random.pick(JOBS.idle), p = make(role, 0, 0, 0, 0, { clip, props });
      p.place = 'aside';
      for (let k = 0; k < 40; k++) { const s = aside(node(3), 0.45); if (s) { put(p, s.x, s.y, s.z, s.yaw); p.s = s.s; break; } }
    }

    // Everybody else is on the way somewhere.
    const walker = (role, o = {}) => { const p = make(role, 0, 0, 0, 0, { path: true, clip: 'stand', ...o }); p.off = random.range(0.15, 0.5); p.place = 'walk'; return p; };
    const party = (roles, o, pace) => {
      const lead = walker(roles[0], o[0]);
      lead.look.pace = pace;
      lead.party = roles.slice(1).map((role, i) => {
        const f = make(role, 0, 0, 0, 0, { path: true, clip: 'stand', ...o[i + 1] });
        f.group = { lead, back: 0.15 + Math.floor((i + 1) / 2) * 0.95 + random.range(0, 0.2), side: i % 2 ? 0 : -0.68 };
        f.place = 'with';
        return f;
      });
      start(lead, node(5));
    };
    const parties = [
      () => party(['girl', 'girl', 'boy', 'boy'], [{ load: 'straps' }], 1.05), () => party(['boy', 'girl', 'boy'], [{}, { load: 'straps' }], 1.15),
      () => party(['visitor', 'tourist'], [], 0.95), () => party(['girl', 'boy'], [], 1.2), () => party(['office', 'suit'], [], 1.3), () => party(['grandma', 'grandpa'], [], 0.72), () => party(['visitor', 'visitor'], [{ load: 'phone', props: ['phone'] }], 1.0),
    ];
    for (const p of parties.slice(0, Math.ceil(parties.length * share))) p();
    for (let i = 0; i < Math.round(3 * share); i++) start(walker('grandma', { load: 'cart', props: ['cart'] }), node(5));
    for (let i = 0; i < Math.round(4 * share); i++) start(walker(i & 1 ? 'packer' : 'fisher', { load: 'crate', props: [i & 1 ? 'fishBox' : 'foamBox'] }), node(5));
    for (let i = 0; people.length < count; i++) {
      const role = WALKERS[i % WALKERS.length], stroll = role === 'grandpa' ? { load: 'behind' } : i % 5 === 0 ? { load: 'phone', props: ['phone'] } : {};
      start(walker(role, stroll), node(5));
    }
  }

  // The town is filled round the player. Whoever has been left behind, out of sight,
  // turns up again where the street is emptiest: beyond the corner of the eye, or so
  // far ahead that they are a few pixels tall while they fade in.
  const crowd = new Int16Array(zones), lap = (d) => { d = ((d % track.length) + track.length) % track.length; return d > track.length / 2 ? d - track.length : d; };
  let turnOf = 0, lastCentre = 1e9, low = 0, high = 0;
  function count40() {
    crowd.fill(0);
    for (const p of people) if (p.vis > 0.02 || p.age < 1) crowd[zoneOf(p.s)]++;
  }
  // An empty stretch with somewhere to walk, best of a few.
  function emptiest(centre) {
    let best = -1, least = 1e9;
    for (let k = 0; k < 4; k++) { const z = zoneOf(centre + random.range(low, high)); if (nodesAt[z].length && crowd[z] < least) { least = crowd[z]; best = z; } }
    return best;
  }
  const appear = (p, s, x, z, eye, cut) => {
    crowd[zoneOf(p.s)]--; crowd[zoneOf(s)]++;
    const dim = cut || Math.hypot(x - eye.x, z - eye.z) > 300 ? 1 : 0;
    p.s = s; p.vis = dim; stats.moved++;
    if (p.pair) { p.pair.s = s; p.pair.vis = dim; }
    for (const f of p.party ?? []) { f.s = s; f.vis = dim; }
  };
  function refill(eye, look, centre, cut) {
    const p = people[turnOf++ % people.length], d = lap(p.s - centre);
    if (p.place === 'with' || (d > low - 15 && d < high + 25)) return;
    if (!cut && (!hidden(p, eye, look) || (p.pair && !hidden(p.pair, eye, look)) || (p.party && p.party.some((f) => !hidden(f, eye, look))))) return;
    if (p.place === 'walk' || p.place === 'pair' || p.place === 'aside') {
      const z = emptiest(centre);
      if (z < 0) return;
      // A few set out near a crossing, so that it is used.
      const g = p.place === 'walk' && random.chance(0.25) ? random.pick(ways.crossings) : null, e = g ? lap(g.s - centre) : 1e9;
      const n = g?.near.length && e > low && e < high ? random.pick(g.near) : random.pick(nodesAt[z]);
      if (!(cut || fresh(n.x, n.z, eye, look)) || busy(n.x, n.z, 5, p)) return;
      if (p.place === 'walk') start(p, n);
      else {
        const q = aside(n, p.place === 'pair' ? 0.75 : 0.45);
        if (!q) return;
        if (p.place === 'pair') pairUp(p, p.pair, q); else put(p, q.x, q.y, q.z, q.yaw);
      }
      appear(p, n.s, n.x, n.z, eye, cut);
      return;
    }
    const list = places[p.place];
    for (let k = 0; k < 4; k++) {
      const q = random.pick(list), e = lap(q.s - centre);
      if (q.user || e < low || e > high || !(cut || fresh(q.x, q.z, eye, look)) || busy(q.x, q.z, 0.9, p)) continue;
      settleAt(p, q); appear(p, q.s, q.x, q.z, eye, cut);
      return;
    }
  }
  const away = (x, z, eye, look, far) => { const dx = x - eye.x, dz = z - eye.z, d = Math.sqrt(dx * dx + dz * dz); return d > far || (d > 50 && (dx * look.x + dz * look.z) / d < 0.3); };
  const hidden = (p, eye, look) => p.vis < 0.02 || away(p.x, p.z, eye, look, 280), fresh = (x, z, eye, look) => away(x, z, eye, look, 165);
  function populate(eye, look, centre, along) {
    // Mostly ahead of a moving player, either way round a slow one.
    low = along > 6 ? -60 : along < -6 ? -310 : -170; high = along > 6 ? 310 : along < -6 ? 60 : 230;
    const cut = Math.abs(lap(centre - lastCentre)) > 40;
    lastCentre = centre;
    if (cut || frame % 30 === 0) count40();
    for (let i = cut ? people.length * 8 : 4; i > 0; i--) refill(eye, look, centre, cut);
  }

  // ---- Finding the way.
  function choose(p) {
    const { node, prev } = p, list = node.links;
    if (!list.length) { p.link = null; return; }
    let pick = null, total = 0;
    for (const l of list) {
      // Turning back only at a dead end; crossing the road now and then.
      const w = l.to === prev && list.length > 1 ? 0.02 : l.gate ? 0.8 : l.to.gate ? (l.to.gate.idle > 14 ? 14 : 0.6) : Math.abs(l.to.l) < 12.5 ? 4 : 1;
      total += w;
      if (random() * total < w) pick = l;
    }
    p.link = pick;
    p.along = 0;
    p.over = false;
    if (pick.gate) { p.crossing = pick.gate; p.over = false; p.wait = 0; } else if (!node.gate) p.crossing = null;
  }

  // Point ahead on the way, kept to the left like everything else here.
  const goal = { x: 0, z: 0, y: 0 };
  function ahead(p) {
    const { node: a, link: l } = p, b = l.to, t = clamp(p.along / l.length, 0, 1), ux = (b.x - a.x) / l.length, uz = (b.z - a.z) / l.length;
    const off = p.off * Math.min(1, lerp(a.room, b.room, t) / 0.6);
    goal.x = a.x + (b.x - a.x) * t + uz * off;
    goal.z = a.z + (b.z - a.z) * t - ux * off;
    goal.y = a.y + (b.y - a.y) * t;
  }

  function steer(p, dt, wish, x, z, stop = 0.05) {
    const dx = x - p.x, dz = z - p.z, d = Math.sqrt(dx * dx + dz * dz), v = d < stop ? 0 : Math.min(wish, d * 2.2);
    const tx = d > 1e-4 ? (dx / d) * v : 0, tz = d > 1e-4 ? (dz / d) * v : 0, k = 2.6 * dt;
    const ex = tx - p.vx, ez = tz - p.vz, e = Math.sqrt(ex * ex + ez * ez), q = e > k ? k / e : 1;
    p.vx += ex * q; p.vz += ez * q;
    return d;
  }

  // Keep out of each other's way and round parked cars.
  function mind(p, dt, cars) {
    for (const o of people) {
      if (o === p || o.vis < 0.5) continue;
      const dx = p.x - o.x, dz = p.z - o.z, d2 = dx * dx + dz * dz;
      if (d2 > 0.45 || d2 < 1e-6) continue;
      if (p.group && (o === p.group.lead || o.group?.lead === p.group.lead) || o.group?.lead === p) { if (d2 > 0.16) continue; }
      const d = Math.sqrt(d2), push = (0.67 - d) * 3.2 * dt, fx = dx / d, fz = dz / d;
      // Sidestep to the left when meeting head on.
      p.vx += (fx + fz * 0.6) * push * 3; p.vz += (fz - fx * 0.6) * push * 3;
    }
    for (const c of cars) {
      if (c.speed > 1.5 || Math.abs(c.x - p.x) > 7 || Math.abs(c.z - p.z) > 7) continue;
      const g = gapToCar(c, p.x, p.z);
      if (g.gap > 0.75) continue;
      const into = p.vx * g.nx + p.vz * g.nz;
      if (into < 0) { p.vx -= g.nx * into; p.vz -= g.nz * into; const side = p.vx * g.nz - p.vz * g.nx >= 0 ? 1 : -1; p.vx += g.nz * side * 0.9 * dt * 4; p.vz -= g.nx * side * 0.9 * dt * 4; }
      const out = clamp((0.6 - g.gap) * 3, 0, 1.6);
      p.vx += g.nx * out * dt * 6; p.vz += g.nz * out * dt * 6;
    }
  }

  // Ground that can be stood on, with no wall in the way.
  function open(p, x, z) {
    const q = world.ground(x, z, p.y + 0.4, ground);
    if (q.surface === 'water' || q.height < 0.3 || Math.abs(q.height - p.y) > 0.45) return false;
    return !ways.solid(x, q.height, z, 0.26);
  }

  // ---- Getting clear. Picks the direction that ends farthest from where the car goes.
  function escape(p, car, react) {
    let best = -1e9, bx = 0, bz = 0, bg = 0;
    const c0 = closest(car, p.x, p.z), nx = c0.nx, nz = c0.nz;
    for (let i = 0; i < 9; i++) {
      // Fan out from straight away from the car's path to straight across it.
      const a = (i >> 1) * 0.55 * (i & 1 ? 1 : -1) + (i === 8 ? Math.PI : 0), c = Math.cos(a), s = Math.sin(a);
      const dx = nx * c + nz * s, dz = nz * c - nx * s;
      const g = closest(car, p.x, p.z, dx, dz, react, p.look.top).gap;
      let score = Math.min(g, 2.2) * 2 - Math.abs(a) * 0.12;
      for (const d of [0.7, 1.5, 2.4]) if (!open(p, p.x + dx * d, p.z + dz * d)) { score -= 3.6 - d; break; }
      if (world.isRoad(p.x + dx * 1.8, p.z + dz * 1.8, 0)) score -= 0.9;
      if (score > best) { best = score; bx = dx; bz = dz; bg = g; }
    }
    p.dx = bx; p.dz = bz;
    return bg;
  }

  function alarm(p, cars, dt) {
    let worst = null, need = 0;
    for (const c of cars) {
      const dx = c.x - p.x, dz = c.z - p.z;
      if (dx * dx + dz * dz > c.reach * c.reach || c.speed < 0.6) continue;
      if (c.calm && !world.isRoad(p.x, p.z, 0.3)) continue;
      const h = closest(c, p.x, p.z), margin = 0.62 + Math.min(0.5, c.speed * 0.022);
      if (h.gap < margin && h.t < 2.5 && margin - h.gap > need) { need = margin - h.gap; worst = c; }
    }
    if (worst) {
      if (p.mode !== FLEE) {
        p.mode = FLEE; p.age = 0; p.plan = 0; p.calm = 0;
        p.startle = p.nerve * (closest(worst, p.x, p.z).t < 0.8 ? 0.5 : 1);
        if (p.party) for (const f of p.party) f.nerve = Math.min(f.nerve, 0.2);
      }
      p.threat = worst;
      p.calm = 0;
    } else if (p.mode === FLEE) {
      p.calm += dt;
      if (p.calm > 0.45) { p.mode = SHOCK; p.age = 0; p.hold = random.range(1.6, 3.2); }
    }
  }

  function flee(p, dt) {
    p.plan -= dt;
    if (p.plan <= 0 && p.threat) { escape(p, p.threat, Math.max(0, p.startle - p.age)); p.plan = 0.16; }
    const go = p.age > p.startle && p.calm < 0.12;
    const tx = go ? p.dx * p.look.top : 0, tz = go ? p.dz * p.look.top : 0, k = 9 * dt;
    const ex = tx - p.vx, ez = tz - p.vz, e = Math.sqrt(ex * ex + ez * ez), q = e > k ? k / e : 1;
    p.vx += ex * q; p.vz += ez * q;
  }

  function move(p, dt, careful) {
    let nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
    if (careful && (p.vx || p.vz)) {
      const l = Math.sqrt(p.vx * p.vx + p.vz * p.vz) || 1, lead = 0.12;
      if (!open(p, nx + (p.vx / l) * lead, nz + (p.vz / l) * lead)) {
        // Slide along whichever axis is still open.
        if (open(p, nx, p.z)) { nz = p.z; p.vz = 0; } else if (open(p, p.x, nz)) { nx = p.x; p.vx = 0; } else { nx = p.x; nz = p.z; p.vx = p.vz = 0; p.plan = 0; }
      }
    }
    p.x = nx; p.z = nz;
  }

  // ---- One step of somebody's day.
  function live(p, dt, cars, crossing) {
    p.clock += dt; p.age += dt; p.rest -= dt;
    const pace = p.look.pace, home = p.back === STAY;
    switch (p.mode) {
      case STAY: p.vx = approach(p.vx, 0, dt * 3); p.vz = approach(p.vz, 0, dt * 3); break;
      case WALK: {
        const g = p.group;
        if (g) {
          const L = g.lead, s = Math.sin(L.yaw), c = Math.cos(L.yaw), slow = Math.hypot(L.vx, L.vz);
          if (L.mode === GONE) { p.mode = GONE; p.age = 0; break; }
          const d = steer(p, dt, Math.min(p.look.top * 0.6, slow + 0.9), L.x - s * g.back + c * g.side, L.z - c * g.back - s * g.side, slow < 0.1 ? 0.35 : 0.02);
          // Match the leader's speed rather than rubber-banding after them.
          if (slow > 0.2 && d < 1.2) { p.vx = lerp(p.vx, L.vx + (p.vx - L.vx) * 0.5, Math.min(1, dt * 5)); p.vz = lerp(p.vz, L.vz + (p.vz - L.vz) * 0.5, Math.min(1, dt * 5)); }
          p.crossing = L.crossing;
          mind(p, dt, cars);
          break;
        }
        if (!p.link) break;
        ahead(p);
        let d = Math.hypot(goal.x - p.x, goal.z - p.z);
        for (let i = 0; i < 6 && d < 1.3; i++) {
          p.along += 0.25;
          if (p.along >= p.link.length) {
            const next = p.link.to, gate = p.link.gate;
            p.prev = p.node; p.node = next; p.s = next.s ?? p.s;
            choose(p);
            if (gate) p.crossing = null;
            if (p.link?.gate) { p.mode = WAIT; p.age = 0; break; }
          }
          ahead(p);
          d = Math.hypot(goal.x - p.x, goal.z - p.z);
        }
        const over = p.link.gate, v = over ? Math.max(1.25, pace * 1.12) : pace;
        steer(p, dt, v, goal.x, goal.z);
        mind(p, dt, cars);
        // Shut in halfway over by something parked there: not left standing in the road.
        p.lost = over && Math.hypot(p.vx, p.vz) < 0.15 ? p.lost + dt : 0;
        if (p.lost > 5) { p.mode = GONE; p.age = 0; break; }
        // A look at the view, a message to answer.
        if (p.rest < 0 && !over && !p.load && !p.party) { p.mode = STAY; p.age = 0; p.hold = random.range(4, 12); p.clip = random.chance(0.5) ? 'stand' : 'behind'; p.q.pause = true; p.rest = random.range(40, 120); }
        break;
      }
      case WAIT: {
        const gate = p.crossing;
        steer(p, dt, pace * 0.8, p.node.x, p.node.z, 0.18);
        if (!gate) { p.mode = WALK; break; }
        gate.waiting = Math.max(gate.waiting, 1);
        p.q.look = Math.sin(p.age * 1.7) * 0.9;
        if (p.age > 1.4 && crossing(gate, (gate.hw * 2 + 2) / 1.2 + 1)) { p.mode = WALK; p.age = 0; }
        break;
      }
      case FLEE: flee(p, dt); break;
      case SHOCK:
        p.vx = approach(p.vx, 0, dt * 8); p.vz = approach(p.vz, 0, dt * 8);
        mind(p, dt, cars);
        if (p.age > p.hold) { p.mode = BACK; p.age = 0; p.lost = 0; if (!home && p.link) p.along = clamp(p.along, 0, p.link.length); }
        break;
      case BACK: {
        let x = p.ax, z = p.az;
        if (!home) { if (p.group || !p.link) { p.mode = WALK; break; } ahead(p); x = goal.x; z = goal.z; }
        const d = steer(p, dt, pace, x, z, 0.04);
        mind(p, dt, cars);
        if (d < (home ? 0.07 : 0.8)) { p.mode = p.back; p.age = 0; }
        // Shut out by something that was not there before: slip away unseen and start over.
        p.lost = Math.hypot(p.vx, p.vz) < 0.15 ? p.lost + dt : Math.max(0, p.lost - dt);
        if (p.lost > 4 || p.age > 25) { p.mode = GONE; p.age = 0; }
        break;
      }
      case GONE:
        p.vx = p.vz = 0;
        if (p.vis < 0.02 && p.age > 2.5) {
          let x = p.ax, z = p.az, y = p.ay;
          let clear = true;
          if (!home) {
            const L = p.group?.lead, n = L ?? p.node; x = n.x; z = n.z; y = n.y;
            if (L) { x += Math.cos(L.yaw) * p.group.side; z -= Math.sin(L.yaw) * p.group.side; clear = L.mode !== GONE && !L.link?.gate && !world.isRoad(x, z, 0.3); }
          }
          for (const c of cars) if (Math.hypot(c.x - x, c.z - z) < 9 + c.speed * 2.5) clear = false;
          if (clear) {
            p.x = x; p.z = z; p.y = y; p.yaw = p.ayaw; p.mode = SHOCK; p.age = 0; p.hold = 1.5; p.lost = 0;
            // Back at the kerb: look again before stepping out.
            if (!home && !p.group && p.link?.gate) { p.along = 0; p.crossing = p.link.gate; p.mode = WAIT; }
          }
        }
        break;
    }
    if (p.mode === STAY && p.back === WALK && p.age > p.hold && p.q.pause) { p.mode = WALK; p.q.pause = false; p.age = 0; }
  }

  // Heads turn after a fast or fine car; some wave, some take a picture.
  function notice(p, dt, player) {
    let want = 0, yaw = 0;
    const c = p.mode === FLEE || p.mode === SHOCK ? p.threat : player;
    if (c && (c.player || p.mode === FLEE || p.mode === SHOCK)) {
      const dx = c.x - p.x, dz = c.z - p.z, d = Math.sqrt(dx * dx + dz * dz);
      yaw = wrapAngle(Math.atan2(dx, dz) - p.yaw);
      const alert = p.mode === FLEE || p.mode === SHOCK;
      if (alert || (d < 26 + p.curious * 26 && c.speed > 4 && p.curious > 0.22 && Math.abs(yaw) < 2.3)) want = 1;
      if (Math.abs(yaw) > 1.9 && !alert) want = 0;
      if (!alert && p.waves && !p.funDone && p.curious > 0.45 && d < 34 && d > 7 && c.speed > 5 && c.speed < 30 && (p.mode === STAY || (p.mode === WALK && !p.crossing && !p.group && !p.load)) && !(p.clip === 'sit' || p.clip === 'mend' || p.clip === 'angle')) { p.fun = p.phone ? 4 : 2.6; p.funDone = true; }
      if (d > 120) p.funDone = false;
    }
    p.fun = Math.max(0, p.fun - dt);
    p.gaze = approach(p.gaze, want, dt * (want ? 3.2 : 1.4));
    if (want) p.gazeYaw += clamp(wrapAngle(yaw - p.gazeYaw), -7 * dt, 7 * dt);
    if (p.fun > 0 && c) { p.vx = approach(p.vx, 0, dt * 3); p.vz = approach(p.vz, 0, dt * 3); if (p.fun > 0.5) p.yaw += clamp(yaw, -3 * dt, 3 * dt); }
  }

  // Last line: never let a car touch someone who can be seen.
  function guard(p, cars, dt) {
    let show = p.mode === GONE ? 0 : 1, rate = 1.6;
    for (const c of cars) {
      const dx = c.x - p.x, dz = c.z - p.z, far = c.speed * 0.45 + c.hz + 1.2;
      if (dx * dx + dz * dz > far * far) continue;
      const g = gapToCar(c, p.x, p.z), toward = Math.max(0, (c.vx - p.vx) * g.nx + (c.vz - p.vz) * g.nz), h = closest(c, p.x, p.z);
      if (g.gap < 0.34 + toward * dt * 1.3) { if (p.vis > 0.02) stats.vanished++; p.vis = 0; show = 0; p.mode = GONE; p.age = 0; break; }
      if (c.speed > 1 && h.gap < 0.3 && h.t < 0.3) { show = 0; rate = 9; if (p.vis < 0.5) { p.mode = GONE; p.age = 0; } }
    }
    p.vis = clamp(p.vis + (show ? 1 : -1) * rate * dt, 0, 1);
  }

  // ---- Showing them.
  function pose(p, dt) {
    const w = p.look.wide * p.look.tall, h = p.look.tall, s = Math.sin(p.yaw), c = Math.cos(p.yaw), v = Math.sqrt(p.vx * p.vx + p.vz * p.vz);
    const moving = v > 0.12 && p.fun <= 0;
    let name = moving ? (p.load === 'raise' ? 'walk' : `walk`) : p.mode === SHOCK || p.mode === FLEE ? 'startled' : p.fun > 0 ? (p.phone ? 'photo' : 'hail') : p.mode === STAY ? p.clip : 'stand';
    if (p.mode === BACK) name = moving ? 'walk' : 'stand';
    if (name !== p.showing) {
      p.from.set(p.pose);
      p.mix = p.showing ? 0 : 1;
      p.blend = name === 'startled' ? 0.18 : (p.showing === 'sit' || p.showing === 'mend' || name === 'sit' || name === 'mend') ? 0.55 : 0.32;
      p.showing = name;
      p.since = 0;
    }
    p.since += dt;
    p.q.aim = clamp((p.q.aim ?? 0) + (p.fun > 0 ? 2.6 : -1.6) * dt, 0, 1);
    const target = p.mix < 1 ? scratch : p.pose;
    if (name === 'walk') {
      const lx = (p.vx * c - p.vz * s) / v, lz = (p.vx * s + p.vz * c) / v, own = v / w;
      p.phase += (own * dt) / strideOf(p.rig, own, p.look.style.stride);
      if (p.phase > 1e4) p.phase -= 1e4;
      const raise = p.look.kid && p.crossing && p.link?.gate, busy = p.mode === FLEE ? null : raise ? 'raise' : p.load;
      p.look.style.stoop = p.q.stoop * (p.mode === FLEE ? 0.4 : 1);
      walkPose(target, p.rig, p.phase, own, lx, lz, p.look.style, busy, p.q);
    } else clipPose(target, p.rig, name, name === 'startled' ? p.since : p.clock, p.q);
    if (p.mix < 1) { p.mix = Math.min(1, p.mix + dt / p.blend); mixPose(p.pose, p.from, scratch, smoothstep(0, 1, p.mix)); }
    if (p.gaze > 0.01) lookPose(p.pose, clamp(p.gazeYaw, -1.35, 1.35), -0.02, p.gaze * 0.92);
    writeBones(p.pose, p.rig, bones.data, p.row);
    kit.bonesMoved();
    void h;
  }

  // Frame of a posed hand as a matrix from rest space; 4 is the right one, 0 the left.
  const hand = (p, out, side = 4) => {
    const o = p.row * 24 * 12 + (B.HAND + side) * 12, d = bones.data;
    return out.set(d[o], d[o + 1], d[o + 2], d[o + 3], d[o + 4], d[o + 5], d[o + 6], d[o + 7], d[o + 8], d[o + 9], d[o + 10], d[o + 11], 0, 0, 0, 1);
  };

  const palm = (p, side, out) => { const r = p.rig.rest, o = (B.HAND + side) * 3, d = side ? -1 : 1; return out.set(r[o] + d * 0.028, r[o + 1] - 0.078, r[o + 2]).applyMatrix4(hand(p, _p, side)); };

  function carry(p) {
    const holding = p.mode !== FLEE && p.mode !== SHOCK || true;
    for (const q of p.props) {
      const fixed = q.name === 'crateSeat' || q.name === 'net' || q.name === 'bucket';
      const drop = !fixed && p.mode === FLEE;
      things.mesh[q.slot] = p.vis < 0.02 || p.near > (fixed ? 130 : 75) || !holding ? -1 : things.meshOf(propMeshes[q.name]);
      if (things.mesh[q.slot] < 0) continue;
      thingInfo.put(q.slot, 0, 0, fixed ? 1 : p.vis);
      if (fixed) _m.makeRotationY(p.ayaw).setPosition(p.ax, p.ay, p.az);
      else {
        _m.fromArray(batch.matrices, p.a * 16);
        const k = p.rig.k;
        if (q.name === 'cart') { if (drop || p.mode === SHOCK) { _m.makeRotationY(q.yaw ?? p.yaw).setPosition(q.x ?? p.x, q.y ?? p.y, q.z ?? p.z); } else { q.x = p.x; q.y = p.y; q.z = p.z; q.yaw = p.yaw; } } else if (q.name === 'foamBox' || q.name === 'fishBox') _m.multiply(_n.makeTranslation(0, p.rig.y.hip + 0.16 * k, (p.showing === 'walk' ? 0.34 : 0.3) * k));
        else if (q.name === 'broom') {
          if (p.showing === 'sweep') {
            const b = broom(p.rig, p.clock, p.q);
            _y.set(b.top[0] - b.tip[0], b.top[1] - b.tip[1], b.top[2] - b.tip[2]).normalize();
            _x.set(1, 0, 0).addScaledVector(_y, -_y.x).normalize(); _z.crossVectors(_x, _y);
            _m.multiply(_n.makeBasis(_x, _y, _z).setPosition(b.top[0], b.top[1], b.top[2]));
          } else { _m.multiply(hand(p, _p)); const r = p.rig.rest, o = (B.HAND + 4) * 3; _m.multiply(_n.makeRotationX(0.12).setPosition(r[o], r[o + 1] + 0.32, r[o + 2] + 0.03)); }
        } else if (q.name === 'rod' && p.showing === 'angle') {
          // Through both palms.
          palm(p, 4, _x); palm(p, 0, _y);
          _z.copy(_y).sub(_x).normalize(); _y.set(0, 1, 0).addScaledVector(_z, -_z.y).normalize(); _w.copy(_x); _x.crossVectors(_y, _z);
          _m.multiply(_n.makeBasis(_x, _y, _z).setPosition(_w));
        } else {
          _m.multiply(hand(p, _p));
          const r = p.rig.rest, o = (B.HAND + 4) * 3;
          _n.makeRotationZ(-0.34).setPosition(r[o], r[o + 1], r[o + 2]);
          _m.multiply(_n);
          if (q.name === 'phone' && p.showing !== 'phone' && p.showing !== 'photo' && p.load !== 'phone') { things.mesh[q.slot] = -1; continue; }
          if (q.name === 'rod') _m.multiply(_n.makeRotationX(-0.6).setPosition(0, -0.08, 0));
        }
      }
      const e = _m.elements;
      things.matrices.set(e, q.slot * 16);
      const o = q.slot * 4;
      things.ball[o] = e[12]; things.ball[o + 1] = e[13]; things.ball[o + 2] = e[14]; things.ball[o + 3] = q.name === 'rod' ? 4.5 : 1.6;
      things.moved = true;
    }
  }

  function show(p, eye, zoom) {
    const d = p.near / zoom;
    if (p.vis < 0.02 || d > FAR) { batch.mesh[p.a] = batch.mesh[p.b] = batch.caster[p.a] = -1; for (const q of p.props) things.mesh[q.slot] = -1; p.shown = false; return; }
    const level = d < 10 ? 0 : d < 34 ? 1 : d < 95 ? 2 : 3, set = bodies[p.role];
    batch.mesh[p.a] = batch.meshOf(set[level === 3 ? p.look.headName : level]);
    batch.mesh[p.b] = level === 3 ? -1 : batch.meshOf(heads[p.look.headName][level]);
    batch.caster[p.a] = p.near < 45 ? batch.meshOf(set[p.look.headName]) : -1;
    const w = p.look.wide * p.look.tall, h = p.look.tall, s = Math.sin(p.yaw), c = Math.cos(p.yaw), m = batch.matrices;
    for (const slot of [p.a, p.b]) {
      const o = slot * 16;
      m[o] = c * w; m[o + 1] = 0; m[o + 2] = -s * w; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = h; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = s * w; m[o + 9] = 0; m[o + 10] = c * w; m[o + 11] = 0;
      m[o + 12] = p.x; m[o + 13] = p.y; m[o + 14] = p.z; m[o + 15] = 1;
      const b = slot * 4;
      batch.ball[b] = p.x; batch.ball[b + 1] = p.y + 0.9; batch.ball[b + 2] = p.z; batch.ball[b + 3] = 1.15;
      info.put(slot, 0, 0, p.vis);
    }
    // Eyes shut for a blink now and then.
    if (level === 0) { const t = (p.clock * 0.27 + p.q.seed) % 1; info.put(p.b, 0, 3, t < 0.03 ? 0 : 0.5); }
    batch.moved = true;
    p.shown = true;
  }

    let frame = 0;

  function update(dt, eye, look, zoom, cars, player, centre, crossing) {
    frame++;
    if (dt > 0 || frame === 1) populate(eye, look, centre.s, centre.along);
    for (const g of ways.crossings) { g.idle = g.waiting || g.walking ? 0 : (g.idle ?? random.range(0, 14)) + dt; g.waiting = 0; g.walking = 0; }
    for (const p of people) {
      p.near = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
      let close = false, soon = false;
      for (const c of cars) {
        // Somebody keeping to their lane matters only to people crossing it.
        const dx = c.x - p.x, dz = c.z - p.z, r = c.calm && !p.crossing ? 7 : c.reach + 4;
        const q = dx * dx + dz * dz;
        if (q < r * r) { close = true; if (q < 2000 || c.speed < 2) { soon = true; break; } }
      }
      p.due += dt;
      const d = p.near / zoom, every = soon || d < 24 ? 1 : close || d < 70 ? 2 : d < 140 ? 4 : d < FAR ? 8 : 24;
      const waiting = p.crossing;
      if (waiting && p.mode !== GONE) {
        const road = world.isRoad(p.x, p.z, 0.1);
        if (road) waiting.walking++; else if (p.mode === WAIT) waiting.waiting++;
        else if (p.mode === WALK && p.link?.gate && p.along < p.link.length * 0.5) waiting.walking++;
      }
      if ((frame + p.id) % every) continue;
      const step = dt > 0 ? Math.min(p.due, 0.35) : 0;
      if (dt > 0) p.due = 0;
      if (step <= 0) { if (!p.posed) { pose(p, 0); p.posed = true; } show(p, eye, zoom); continue; }
      const was = p.mode;
      live(p, step, cars, crossing);
      if (close && p.mode !== GONE) alarm(p, cars, step);
      if (was !== FLEE && p.mode === FLEE) stats.fled++;
      const fleeing = p.mode === FLEE || p.mode === SHOCK || p.mode === BACK;
      if (p.vx || p.vz) move(p, step, fleeing || close);
      if (p.vx || p.vz || p.group) {
        const n = p.link, onWay = p.mode === WALK && !close && n;
        const y = onWay && n.gate === null && !p.group ? lerp(p.node.y, n.to.y, clamp(p.along / n.length, 0, 1)) : ways.heightAt(p.x, p.z, p.y + 0.35);
        if (Math.abs(y - p.y) < 1) p.y = lerp(p.y, y, Math.min(1, step * 12));
      }
      // Facing: along the way walked, or towards the car after a scare.
      const v = Math.sqrt(p.vx * p.vx + p.vz * p.vz);
      let face = p.yaw, rate = 4;
      if (v > 0.25 && p.fun <= 0) { face = Math.atan2(p.vx, p.vz); if (p.mode === FLEE) rate = 9; } else if (p.mode === SHOCK && p.threat) { face = Math.atan2(p.threat.x - p.x, p.threat.z - p.z); rate = 5; }
      else if (p.mode === STAY && p.fun <= 0) { if (!p.q.pause) face = p.ayaw; } else if (p.mode === WAIT && p.link) { face = Math.atan2(p.link.to.x - p.x, p.link.to.z - p.z); rate = 3; } else if (p.mode === WALK && p.group) { face = p.group.lead.yaw; rate = 2; }
      p.yaw = wrapAngle(p.yaw + clamp(wrapAngle(face - p.yaw), -rate * step, rate * step));
      notice(p, step, player);
      guard(p, cars, step);
      // Minding cars needs every frame; moving the limbs of somebody far off does not.
      p.stale += step;
      const often = d < 24 ? 1 : d < 60 ? 2 : d < 110 ? 4 : d < 160 ? 6 : 16;
      if (p.vis >= 0.02 && d < FAR && (!p.posed || p.showing === '' || every >= often || (frame + p.id) % often === 0)) { pose(p, p.stale); p.stale = 0; p.posed = true; }
      show(p, eye, zoom);
      if (p.shown) carry(p);
    }
  }

  settle();
  return { people, update, stats, clips: CLIPS };
}
