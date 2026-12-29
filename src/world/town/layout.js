// Where everything in the town stands. Fronts are listed by hand along the road;
// rows behind them, clutter and wiring follow from those lists.
import { rng } from '../../core/math.js';
import { L, S } from './mesher.js';
import { rects } from './signs.js';
import { buildHouse, planHouse } from './houses.js';
import { KONBINI, SCHOOL, buildKonbini, buildSchool, konbiniPole, planHall, planKoban, planShop } from './shops.js';
import { createGroundwork, stair, terrace } from './ground.js';
import { basin, grave, hall, hallProxy, komainu, stoneLantern, templeGate, torii } from './landmarks.js';
import * as street from '../props/street.js';
import { parkedCars } from '../props/parked.js';
import { fishLoad } from '../props/vehicles.js';
import { bench, crateStack, shrub, wheelieBin } from '../props/clutter.js';
import { dressFoot } from './feet.js';

// Tokens: h any house, m dark timber, w mortar, n newer, t sheet metal, k storehouse,
// two-letter flats f; S:key a shop; La lane a metres wide; Pa parking; Ga garden;
// Ya working yard; _a open gap; named places in capitals.
const FRONTS = [
  // Harbour straight, land side, sheds and yards first, shops towards the village.
  { side: 'L', from: -96, set: 0.55, list: 't Y11 S:zosen L2.4 t w P10 k L1.8 m h t G9 m L2.2 w S:gone h k L1.7 n P13 S:kumiai L2.6 m w t L1.6 k m G8 h L2 w S:jitensha m L1.8 h n' },
  { side: 'L', from: 232, set: 0.5, list: 'w L2 m S:kanamono h L1.7 k m w TEMPLE m k L1.8 w S:sakeya m P9 h L2.2 S:tanabe S:goneB w m L1.6 S:kissa w KONBINI L2.4 S:cleaning m HALL BUS L2 w S:photo m L1.7 k S:snack h m L2.3 S:denki w G7 m L1.8 S:shokudo m n L2 S:sengyo w m L1.6 t h S:gone2 m L1.8 k w P11 m S:goneB3 L2 h m G9 t L1.7 w m k' },
  // Village, both sides.
  { side: 'L', from: 806, set: 3.7, list: 'm w L1.8 S:books m L1.6 S:wagashi m _5' },
  { side: 'L', from: 868, set: 2.6, list: 'KOBAN L2.4' },
  { side: 'L', from: 886, set: 1.9, list: 'S:hamakaze S:salon L1.7 S:pharmacy m L1.6 S:sakeya2 w m L1.8 S:barber2 k m L1.5 w SHRINE m k L1.7 w S:gone m L1.6 h k w L1.8 m G8 S:snack2 w L1.6 m h t L2 m k w G7 m L1.7 h m t G8 t' },
  { side: 'R', from: 800, set: 1.9, list: 'm S:sengyo2 L1.7 w k m _7 S:tanabe2 m L1.8 S:shokudo2 S:goneB P9' },
  { side: 'R', from: 888, set: 3.4, list: 'S:barber L1.8 S:kissa2 m w L1.6 S:denki2 m' },
  { side: 'R', from: 948, set: 1.9, list: 'SCHOOL w m L1.7 S:books2 k _6 m w t L1.8 m S:kanamono2 BUS w m k L2 m h _8 t m' },
  { side: 'R', from: 1122, set: 3.3, list: 'w L1.7 m S:kumiai2 _9 k' },
];
const SETS = { k: 'kura', m: 'minka', w: 'showa', n: 'modern', t: 'tin' };

export function layTown({ ctx, cells, wires, loose }) {
  const { world, track, placement } = ctx;
  const g = createGroundwork(world), h = g.h;
  const random = rng(20260);
  // Nobody looks closely at anything further than this from the middle of the road.
  const CLOSE = 17, cellAt = (x, z) => (Math.abs(track.locate(x, z, -1).l) > CLOSE ? cells.beyond(x, z) : cells.at(x, z)), stats = { buildings: 0, vehicles: 0, poles: 0, lanes: 0 };
  const both = (cell, draw) => { for (const [m, lod] of cell.levels) draw(m, lod); };
  const eaves = []; // where service wires may land: { x, y, z }
  const lanes = [];
  let seed = 7000;

  // Frame beside the road: origin d metres beyond the edge, +z towards the road.
  const P = {};
  function beside(s, side, d) {
    const at = track.sample(s, P), k = side === 'L' ? -1 : 1, off = at.width / 2 + d;
    const x = at.pos.x + at.right.x * k * off, z = at.pos.z + at.right.z * k * off;
    return { x, z, y: at.pos.y, yaw: Math.atan2(-at.right.x * k, -at.right.z * k), hw: at.width / 2, tangentYaw: Math.atan2(at.tangent.x, at.tangent.z) };
  }
  const local = (f, x, z) => { const c = Math.cos(f.yaw), s = Math.sin(f.yaw); return [f.x + c * x + s * z, f.z - s * x + c * z]; };
  const claim = (f, x0, z0, x1, z1, kind) => { const [x, z] = local(f, (x0 + x1) / 2, (z0 + z1) / 2); return placement.claim({ x, z, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, yaw: f.yaw, kind }); };
  const solid = (f, x0, z0, x1, z1, y0, y1, kind = 'wall') => { const [x, z] = local(f, (x0 + x1) / 2, (z0 + z1) / 2); world.colliders.add({ cx: x, cy: (y0 + y1) / 2, cz: z, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2, hz: (z1 - z0) / 2, yaw: f.yaw, kind, dynamic: false }); };
  const spot = (kind, f, x, y, z, yaw = 0) => { const [wx, wz] = local(f, x, z); placement.spots.push({ kind, x: wx, y: y ?? h(wx, wz), z: wz, yaw: f.yaw + yaw }); };
  const free = (f, x0, z0, x1, z1, road = 1) => {
    const nx = Math.max(1, Math.ceil((x1 - x0) / 2.4)), nz = Math.max(1, Math.ceil((z1 - z0) / 2.4));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const [x, z] = local(f, x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz); if (!placement.isFree(x, z, 0.5, road) || world.canopyAt(x, z) > 0) return false; }
    return true;
  };

  const tools = { local, h, cellAt };
  let queue = []; // houses of the front row wait here until their neighbours are known

  // Put a planned house down on real ground; on a slope it gets a walled terrace.
  function put(spec, f, { most = 4.2, yard = 0, near = true } = {}) {
    const { w, d } = spec, [mx, mz] = local(f, 0, -d / 2), { lo, hi } = g.range(mx, mz, f.yaw, w / 2 + 0.1, d / 2 + 0.1);
    if (hi - lo > most) return false;
    const drop = hi - lo, y = hi + 0.02, cell = spec.plain ? cells.back(mx, mz) : cells.at(mx, mz);
    if (drop > 0.7) {
      const front = Math.max(1.4, yard);
      const { lo: low } = g.range(...local(f, 0, -d / 2 + front / 2), f.yaw, w / 2 + 1, d / 2 + front / 2 + 0.6);
      both(cell, (m, lod) => { m.push(f.x, y, f.z, f.yaw); m.uo = spec.uo; terrace(m, lod, -w / 2 - 0.9, -d - 0.6, w / 2 + 0.9, front, y - low + 0.6); m.uo = 0; m.pop(); });
      claim(f, -w / 2 - 1.1, -d - 0.6, w / 2 + 1.1, front + 0.4, 'house');
      spec.deep = 0.2;
    } else { claim(f, -w / 2 - 0.25, -d - 0.25, w / 2 + 0.25, 0.3, 'house'); spec.deep = y - lo + 0.45; }
    const build = () => buildHouse(cell, spec, f.x, y, f.z, f.yaw);
    if (queue) queue.push(build); else build();
    solid(f, -w / 2, -d, w / 2, 0, lo - 0.5, y + spec.H);
    for (const q of spec.spots) spot(q.kind, f, q.x, q.kind === 'window' ? y + q.y : null, q.z);
    for (const q of spec.loose ?? []) if (near) { const [x, z] = local(f, q.x, q.z); loose.add(q.type === 'aboard' ? q.skin : q.type, x, h(x, z) + 0.03 + (q.y ?? 0), z, f.yaw + (q.yaw ?? 0)); }
    // The service cable lands on the eave, or on the wall where a gable faces the street.
    const toss = random.chance(0.5) ? 1 : -1, k = spec.pipe ? -spec.pipe : toss, top = spec.roof, eave = top.type !== 'flat' && spec.style !== 'kura' && !spec.parapet && (top.axis === 'x' || top.type !== 'gable');
    const lx = k * (w / 2 - 0.17), lz = eave ? top.over + 0.02 : 0.2, ly = eave ? spec.H - top.over * top.pitch + 0.05 : spec.H - 0.4, [ex, ez] = local(f, lx, lz);
    eaves.push({ x: ex, y: y + ly, z: ez, eave, cell, frame: [f.x, y, f.z, f.yaw], lx, lz, ly, foot: spec.base + 1.2, plain: spec.plain });
    spec.at = { ...f, y };
    stats.buildings++;
    return true;
  }

  const parked = parkedCars(ctx), BODY = { truck: 'truck', van: 'van', car: 'hatch' }, SMALL = { scooter: ['scooter', 'cub', 'scooter', 'cub', 'motorcycle'], bicycle: ['bicycle'] };
  const TINTS = [0xe8e9e4, 0xe8e9e4, 0xdfe2e0, 0x5f7f94, 0xb9c4c6, 0x8f9b86, 0xc9b98f];
  function park(kind, x, z, yaw, opts = {}) {
    const big = kind in BODY, cell = cellAt(x, z), y = h(x, z) + 0.035;
    const drawn = opts.tint ?? (kind === 'scooter' ? random.pick([0x8a2f2a, 0x3b5a78, 0xd8d4c6, 0x2f3338]) : kind === 'bicycle' ? random.pick([0x9aa0a4, 0x8a3a34, 0x3f5f78, 0x2f3236]) : random.pick(TINTS));
    const load = kind === 'truck' && (opts.load ?? random.chance(0.6)) ? fishLoad : null, roll = seed++;
    const which = Math.abs(Math.round(x * 3 + z * 5)); // the family car takes turns with the hatchback
    if (big) parked.place(kind === 'car' && which % 5 < 2 ? 'wagon' : BODY[kind], x, y, z, yaw, { colour: opts.tint ?? which % 3 });
    else parked.place(SMALL[kind][which % SMALL[kind].length], x, y, z, yaw, { colour: drawn });
    if (load) both(cell, (m, lod) => { m.push(x, y, z, yaw); load(m, m.plain ? 1 : lod, rng(roll)); m.pop(); });
    if (!big) return;
    placement.claim({ x, z, hx: 0.85, hz: 1.8, yaw, kind: 'vehicle' });
    world.colliders.add({ cx: x, cy: y + 0.9, cz: z, hx: 0.74, hy: 0.9, hz: 1.72, yaw, kind: 'vehicle', dynamic: false });
    stats.vehicles++;
  }
  const add = (f, x, z, draw, { yaw = 0, y = null } = {}) => { const [wx, wz] = local(f, x, z); both(cellAt(wx, wz), (m, lod) => { m.push(wx, (y ?? h(wx, wz)) + 0.03, wz, f.yaw + yaw); draw(m, lod, rng(seed)); m.pop(); }); seed++; return [wx, wz]; };
  const post = (x, z, r = 0.16, tall = 3) => world.colliders.add({ cx: x, cy: h(x, z) + tall / 2, cz: z, hx: r, hy: tall / 2, hz: r, yaw: 0, kind: 'pole', dynamic: false });

  // Lane from the road edge away from the road; bends a little where there is room.
  function runLane(s, side, width, length, bend = 0) {
    const pts = [];
    for (const d of [0.4, 6, 12, 18, 26, 34, 42].filter((d) => d < length).concat(length)) { const f = beside(s, side, d); const [x, z] = local(f, bend * Math.max(0, d - 14) * 0.12, 0); pts.push([x, z]); }
    const surface = random.pick([{ layer: L.asphalt, tint: 0x6d6c69 }, { layer: L.slab, tint: 0xa7a398 }, { layer: L.asphalt, tint: 0x5c5c5b }, { layer: L.granite, tint: 0x9f9b90 }]);
    const line = g.lane(cellAt, pts, width, surface);
    placement.walkways.push({ points: line, width, kind: 'lane' });
    for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i]; placement.claim({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hx: width / 2, hz: Math.hypot(b.x - a.x, b.z - a.z) / 2, yaw: Math.atan2(b.x - a.x, b.z - a.z), kind: 'lane' }); }
    lanes.push({ s, side, width, length, line });
    stats.lanes++;
    return line;
  }

  // Paving between the road's edge and the plots, following the bend exactly so that
  // neighbouring stretches meet without a gap.
  const PAVE = [{ layer: L.slab, tint: 0xb0aca1 }, { layer: L.slab, tint: 0xa5a196 }, { layer: L.slab, tint: 0xbab5a8 }, { layer: L.granite, tint: 0xa7a398 }, { layer: L.dirt, tint: 0x9d9382 }, { layer: L.asphalt, tint: 0x77756f }];
  const paved = { L: [], R: [] };
  function forecourt(side, s0, s1, d0, d1, skin = random.pick(PAVE)) {
    if (s1 - s0 < 0.05) return;
    const n = Math.max(1, Math.ceil((s1 - s0) / 3)), k = Math.max(1, Math.ceil((d1 - d0) / 2.2)), rows = [];
    for (let i = 0; i <= n; i++) { const row = []; for (let j = 0; j <= k; j++) { const s = s0 + ((s1 - s0) * i) / n, d = d0 + ((d1 - d0) * j) / k, f = beside(s, side, d); row.push([f.x, h(f.x, f.z), f.z, s - s0, d]); } rows.push(row); }
    for (let i = 0; i < n; i++) {
      const cell = cellAt((rows[i][0][0] + rows[i + 1][k][0]) / 2, (rows[i][0][2] + rows[i + 1][k][2]) / 2);
      both(cell, (m, lod) => {
        m.age = 0.65; m.uo = m.vo = 0; m.style(skin.layer, skin.tint).shade(0.88);
        const up = lod ? 0.075 : 0.03;
        for (let j = 0; j < k; j++) {
          const q = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]].map(([x, y, z, u, v]) => m.vertex(x, y + up, z, 0, 1, 0, u, v));
          if (side === 'L') { m.tri(q[0], q[1], q[2]); m.tri(q[0], q[2], q[3]); } else { m.tri(q[0], q[2], q[1]); m.tri(q[0], q[3], q[2]); }
        }
      });
    }
    paved[side].push([s0, s1]);
  }

  // ---- open plots ---------------------------------------------------------------
  function parking(f, w, d, n) {
    const cell = cellAt(...local(f, 0, -d / 2));
    g.apron(cell, f.x, f.z, f.yaw, -w / 2, -d, w / 2, 0.4, random.chance(0.5) ? { layer: L.asphalt, tint: 0x6a6967 } : { layer: L.dirt, tint: 0x9a9184 });
    for (let i = 0; i < n; i++) { const x = -w / 2 + 1.6 + (i * (w - 3.2)) / Math.max(1, n - 1); if (random.chance(0.68)) { const [px, pz] = local(f, x, -d + 3 + random.range(-0.2, 0.3)); const type = random.pick(['truck', 'van', 'van', 'truck']); park(type === 'van' && i % 2 ? 'car' : type, px, pz, f.yaw + (random.chance(0.6) ? 0 : Math.PI) + random.range(-0.04, 0.04)); } }
    both(cell, (m, lod) => { m.push(f.x, h(f.x, f.z), f.z, f.yaw); m.age = 0.5; if (!lod) { m.style(L.paint, 0xd8d5ca, 0.1).shade(0.9); for (let i = 0; i <= n; i++) { const x = -w / 2 + 0.3 + (i * (w - 0.6)) / n; m.top(x - 0.05, -d + 0.8, x + 0.05, -d + 5, 0.05); } } m.pop(); });
    add(f, 0, -d, (m, lod) => street.blockWall(m, lod, -w / 2, w / 2, { h: 1.3 }));
    claim(f, -w / 2, -d - 0.2, w / 2, 0, 'yard');
  }
  function garden(f, w, d) {
    const cell = cellAt(...local(f, 0, -d / 2)), y = h(f.x, f.z);
    g.apron(cell, f.x, f.z, f.yaw, -w / 2, -d, w / 2, -0.2, { layer: L.dirt, tint: 0x8a7a62 });
    const tall = random.pick([0.8, 1.2]);
    add(f, 0, 0, (m, lod) => street.blockWall(m, lod, -w / 2, w / 2 - 1.4, { h: tall, tint: 0xb0aca0 }), { y: y - 0.03 });
    solid(f, -w / 2, -0.15, w / 2 - 1.4, 0, y, y + 1);
    add(f, 0, 0, (m, lod, r) => {
      const LEAF = [0x5d7f3a, 0x6f8b42, 0x46682f, 0x7f9a4a];
      const beds = Array.from({ length: Math.floor((d - 2) / 1.1) }, () => [r.pick(LEAF), r.range(0.2, 0.55)]);
      for (const [row, [tint, tall]] of beds.entries()) { const z = -1.4 - row * 1.1, rough = row > 2; // the wall hides most of the beds behind
        if (lod > 1) { // a row of leaves is one low ridge from here
          const a = -w / 2 + 0.5, b = w / 2 - 0.5; m.style(L.foliage, tint).shade(0.95, 0.55);
          m.face([a, 0, z + 0.3], [b, 0, z + 0.3], [b, tall, z], [a, tall, z]); m.face([b, 0, z - 0.3], [a, 0, z - 0.3], [a, tall, z], [b, tall, z]);
          continue;
        }
        for (let x = -w / 2 + 0.7; x < w / 2 - 0.5; x += rough ? 1.4 : 0.55) { m.style(L.foliage, tint).shade(0.9, 0.5); m.ball(x + r.range(-0.05, 0.05), tall * 0.45, z, rough ? 0.6 : 0.24, tall * 0.55, 0.24, rough || lod ? 5 : 7, rough || lod ? 3 : 4); } }
      shrub(m, w / 2 - 1.0, 0, -d + 1.2, 0.9, 1.9, 0x3f5f2c, lod, r); shrub(m, -w / 2 + 0.9, 0, -d + 0.9, 0.7, 1.5, 0x54713a, lod, r);
    });
    claim(f, -w / 2, -d, w / 2, 0.1, 'garden');
  }
  function yard(f, w, d) {
    const cell = cellAt(...local(f, 0, -d / 2));
    g.apron(cell, f.x, f.z, f.yaw, -w / 2, -d, w / 2, 0.4, { layer: L.slab, tint: 0xa39f94, age: 0.9 });
    add(f, -w / 2 + 1.2, -2.2, (m, lod, r) => { for (let i = 0; i < 5; i++) crateStack(m, lod, (i % 3) * 0.66, -Math.floor(i / 3) * 0.46, 0, r, r.int(2, 7)); });
    add(f, w / 2 - 2.4, -d + 2, (m, lod, r) => { // glass-orange and black net floats in a heap
      for (let i = 0; i < 26; i += lod > 1 ? 4 : 1) { const a = i * 2.4, q = 0.16 * Math.sqrt(i) * 1.5; m.age = 0.6; m.style(L.paint, r.pick([0xd8581e, 0xd8581e, 0x26282a, 0xe0b030]), 0.35).ball(Math.cos(a) * q, 0.16 + Math.max(0, 0.75 - q * 0.8) * r.range(0.4, 1), Math.sin(a) * q, 0.16, 0.16, 0.16, lod ? 5 : 9, lod ? 3 : 6); }
    });
    const [px, pz] = local(f, 0.6, -d / 2); park('truck', px, pz, f.yaw + random.range(-0.5, 0.5), { load: true });
    claim(f, -w / 2, -d, w / 2, 0, 'yard');
  }

  // Gap between houses with a low wall at its end and the view beyond kept open.
  function outlook(side, s, w, lean = null) {
    const f = beside(s + w / 2, side, 0.4), deep = 6.4;
    forecourt(side, s, s + w, 0.4, deep + 0.4, PAVE[5]);
    add(f, 0, -deep, (m, lod) => street.blockWall(m, lod, -w / 2 + 0.2, w / 2 - 0.2, { h: 0.75, tint: 0xb4b0a4 }));
    solid(f, -w / 2 + 0.2, -deep - 0.15, w / 2 - 0.2, -deep, h(f.x, f.z) - 1, h(f.x, f.z) + 0.8);
    add(f, 0.4, -deep + 1.5, (m, lod) => bench(m, lod, 0, 0, 0, 1.6, 0x86684a, true), { yaw: Math.PI });
    spot('bench', f, 0.4, null, -deep + 1.4, Math.PI); spot('perch', f, -1.4, h(...local(f, -1.4, -deep)) + 0.78, -deep);
    claim(f, -w / 2, -46, w / 2, 0, 'view');
    // Where the ground falls away to the sea the view opens out in the driver's direction.
    if (lean !== null) for (let d = 16; d < 150; d += 8) { const half = w / 2 + 0.34 * d, mid = -lean * d; claim(f, mid - half, -d - 4.5, mid + half, -d + 4.5, 'view'); }
  }

  // ---- named places ---------------------------------------------------------------
  function konbini(s) {
    const w = 23, f = beside(s + w / 2, 'L', 3.3), back = 11.5, bx = -2.6, cell = cellAt(f.x, f.z - 6);
    const y = h(...local(f, bx, -back - 4)) + 0.02;
    g.apron(cell, f.x, f.z, f.yaw, -w / 2, -back - 0.2, w / 2, 0.5, { layer: L.asphalt, tint: 0x5b5b5c, age: 0.3 });
    const q = local(f, bx, -back);
    buildKonbini(cell, q[0], y, q[1], f.yaw);
    solid(f, bx - KONBINI.w / 2, -back - KONBINI.d, bx + KONBINI.w / 2, -back, y - 1, y + 4);
    claim(f, -w / 2, -back - KONBINI.d - 0.4, w / 2, 0.1, 'shop');
    both(cell, (m, lod) => { m.push(f.x, y, f.z, f.yaw); m.age = 0.35; m.style(L.paint, 0xe6e3d8, 0.1).shade(0.95); for (let i = 0; i <= 5; i++) m.top(bx - 6.9 + i * 2.7, -back + 2.1, bx - 6.78 + i * 2.7, -back + 7, lod ? 0.1 : 0.055); m.style(L.concrete, 0xb9b6ab); if (!lod) for (let i = 0; i < 5; i++) for (const k of [-0.5, 0.5]) m.box(bx - 5.5 + i * 2.7 + k - 0.28, 0.0, -back + 2.35, bx - 5.5 + i * 2.7 + k + 0.28, 0.13, -back + 2.5, 8); m.pop(); });
    [[0, 'van', 0xdfe2e0], [1, 'truck', 0xe8e9e4], [3, 'car', 0xb0483c]].forEach(([i, k, tint]) => park(k, ...local(f, bx - 5.5 + i * 2.7, -back + 4.6), f.yaw + Math.PI + random.range(-0.03, 0.03), { tint, load: false }));
    konbiniPole(cell, ...(([x, z]) => [x, h(x, z), z])(local(f, w / 2 - 1.6, -1.1)), f.yaw + 0.9);
    post(...local(f, w / 2 - 1.6, -1.1), 0.2, 6);
    ['noboriIce', 'noboriSale', 'noboriSoft'].forEach((skin, i) => add(f, -w / 2 + 1 + i * 1.5, -0.5, (m, lod) => street.nobori(m, lod, { skin })));
    spot('shop', f, bx, y, -back + 1.3); spot('shop', f, bx + 4.4, y, -back + 0.9); spot('cat', f, bx - 7, y, -back + 0.7);
    for (let i = 0; i < 3; i++) add(f, bx + 7.9, -back - 1.5 - i * 0.7, (m, lod) => wheelieBin(m, lod, 0, 0, 0, 0x4b6b58), { yaw: Math.PI / 2 });
    for (const x of [-4, -3.4]) park('bicycle', ...local(f, bx + 8.6 + (x + 4) * 0.8, -back + 0.9), f.yaw + 0.1);
    add(f, w / 2 - 0.8, -back - 1, (m, lod) => street.vending(m, lod, { skins: ['vendBlue', 'vendWhite'] }));
    stats.buildings++;
    return w;
  }

  function temple(s) {
    const w = 4.2, f = beside(s + w / 2, 'L', 0.4), line = runLane(s + w / 2, 'L', 3.0, 43.5);
    void line;
    // Stone name post and lanterns lead the eye in from the road.
    for (const x of [-1.9, 1.9]) for (const d of [14.5, 24, 33]) add(f, x, -d, (m, lod) => stoneLantern(m, lod, { h: 1.7 }));
    const gate = beside(s + w / 2, 'L', 45), cell = cells.at(gate.x, gate.z), y0 = h(gate.x, gate.z);
    both(cell, (m, lod) => {
      m.push(gate.x, y0, gate.z, gate.yaw);
      templeGate(m, lod, { w: 3.6, h: 3.5 });
      street.tiledWall(m, lod, -15, -2.5); street.tiledWall(m, lod, 2.5, 13);
      m.pop();
    });
    cell.proxy.push(gate.x, y0, gate.z, gate.yaw); cell.proxy.box(-2.8, 3.2, -1.6, 2.8, 4.4, 1.6); for (const x of [-1.8, 1.8]) cell.proxy.box(x - 0.15, 0, -0.15, x + 0.15, 3.3, 0.15); cell.proxy.box(-15, 0, -0.3, -2.5, 2.1, 0); cell.proxy.box(2.5, 0, -0.3, 13, 2.1, 0); cell.proxy.pop();
    // Court on a stone terrace.
    const court = beside(s + w / 2, 'L', 50), { hi } = g.range(...local(court, -1, -13), court.yaw, 13, 12.5), y1 = Math.max(hi + 0.05, y0 + 1.6);
    both(cellAt(court.x, court.z), (m, lod) => {
      m.push(court.x, y1, court.z, court.yaw);
      terrace(m, lod, -14, -26, 12, 0, y1 - y0 + 1.2, { topTint: 0xb3a88f });
      m.pop();
      m.push(gate.x, y0, gate.z, gate.yaw).move(0, 0.02, -1.6 + 0.05);
      stair(m, lod, { width: 3.4, rise: y1 - y0, run: 3.3, ground: () => -0.2 });
      m.pop();
      m.push(court.x, y1, court.z, court.yaw);
      m.style(L.granite, 0xb8b4a8).shade(0.95).top(-1.1, -8.4, 1.1, 0, 0.04);
      m.push(0, 0, -10.5); hall(m, lod, { w: 10.5, d: 8, floor: 0.95, h: 3.5, roofTint: 0x4b5157, over: 1.9, pitch: 0.72, shrine: false, big: 2.1 }); m.pop();
      for (const x of [-3.2, 3.2]) { m.push(x, 0, -5); stoneLantern(m, lod, { h: 2.4 }); m.pop(); }
      const r = rng(88);
      for (let i = 0; i < 18; i++) { m.push(7.4 + (i % 3) * 1.4, 0, -4 - Math.floor(i / 3) * 1.7, r.range(-0.06, 0.06)); grave(m, lod, r.range(0.75, 1.1)); m.pop(); }
      for (const [x, z, k, t] of [[-11.5, -4, 1.3, 2.2], [-12, -8, 1.0, 1.7], [-10.8, -21, 1.5, 2.6], [5.6, -2.4, 0.7, 1.0], [-5.6, -2.4, 0.7, 1.0]]) shrub(m, x, 0, z, k, t, 0x46652f, lod, r);
      m.pop();
    });
    cell.proxy.push(court.x, y1, court.z - 0, court.yaw).move(0, 0, -10.5); hallProxy(cell.proxy, { w: 10.5, d: 8, floor: 0.95, h: 3.5, over: 1.9, pitch: 0.72 }); cell.proxy.pop();
    claim(gate, -15.4, -33, 13.4, 1.6, 'temple');
    placement.walkways.push({ points: [[0, 1.5, y0 + 0.12], [0, -1.6, y0 + 0.12], [0, -4.9, y1], [0, -13, y1]].map(([x, z, y]) => { const [a, b] = local(gate, x, z); return { x: a, y, z: b }; }), width: 2.4, kind: 'steps' });
    spot('shrine', gate, 0.8, y1 + 0.03, -12.6, Math.PI); spot('cat', gate, -3, y0 + 2.2, -0.14); spot('perch', gate, 6, y0 + 2.25, -0.14);
    stats.buildings += 2;
    return w;
  }

  function hallPlace(s) {
    const w = 16, f = beside(s + w / 2, 'L', 6.4), spec = planHall(41);
    g.apron(cellAt(f.x, f.z), f.x, f.z, f.yaw, -w / 2, -1, w / 2, 3.2, { layer: L.slab, tint: 0xada99e });
    put(spec, f);
    add(f, 5.6, 2.3, (m, lod) => street.noticeBoard(m, lod)); spot('bench', f, -5.2, null, 2.2);
    add(f, -5.2, 1.6, (m, lod) => bench(m, lod, 0, 0, 0, 1.6, 0x8a6a48, true));
    for (let i = 0; i < 4; i++) park('bicycle', ...local(f, 3.6 + i * 0.55, 0.75), f.yaw + 0.15);
    return w;
  }

  function koban(s) {
    const w = 7, f = beside(s + w / 2, 'L', 2.9), spec = planKoban(42);
    g.apron(cellAt(f.x, f.z), f.x, f.z, f.yaw, -w / 2, -1, w / 2, 2.6, { layer: L.slab, tint: 0xb1aea4 });
    put(spec, f);
    park('scooter', ...local(f, 2.4, 1.0), f.yaw + 1.2, { tint: 0xe8e8e4 });
    return w;
  }

  function shrine(s) {
    const w = 13, f = beside(s + w / 2, 'L', 0.4), y0 = h(...local(f, 0, -3)), rise = 13.4, foot = -10.8, run = 21.5, k = cells.at(f.x, f.z);
    const terrain = (z) => h(...local(f, 0, foot + z)) - y0;
    g.apron(k, f.x, f.z, f.yaw, -w / 2, foot - 0.3, w / 2, 0.2, { layer: L.granite, tint: 0xaeaa9e });
    let line;
    both(k, (m, lod) => {
      m.push(f.x, y0 + 0.03, f.z, f.yaw);
      m.push(0, 0, -3.0); torii(m, lod, { w: 5.2, h: 5.6 }); m.pop();
      for (const e of [-1, 1]) { m.push(e * 3.4, 0, -7.2, -e * 0.25); komainu(m, lod, { mirror: e, open: e > 0 }); m.pop(); m.push(e * 4.4, 0, -4.6); stoneLantern(m, lod, { h: 2.3 }); m.pop(); }
      m.push(0, 0, foot);
      line = stair(m, lod, { width: 3.4, rise, run, landings: 2, ground: terrain, rail: true });
      // Lanterns beside the flights, seen climbing the hill from the road, the higher ones from afar.
      for (let i = 1; i < 8; i++) { const t = i / 8, z = -run * t, y = Math.max(terrain(z), rise * t - 0.4); for (const e of [-1, 1]) { m.push(e * 2.75, y, z); stoneLantern(m, i > 2 ? Math.max(1, lod) : lod, { h: 1.75, lit: 1.1 }); m.pop(); } }
      m.pop();
      m.push(-w / 2 + 0.8, -0.03, -2, 0.4); street.roadSign(m, lod, { skin: 'rsTown', shape: 'plate', h: 2.0, size: 0.34 }); m.pop();
      m.pop();
    });
    // Stone stage at the top.
    both(cellAt(...local(f, 0, foot - run - 8)), (m, lod) => {
      m.push(f.x, y0 + 0.03, f.z, f.yaw).push(0, rise, foot - run);
      const under = Math.min(terrain(-run) - rise, terrain(-run - 2) - rise);
      terrace(m, lod, -9, -14, 9, 0.02, -under + 1.4, { top: L.dirt, topTint: 0xb0a48b });
      m.push(0, 0, -1.3); torii(m, lod, { w: 3.9, h: 4.3, name: false }); m.pop();
      m.style(L.granite, 0xb8b4a8).shade(0.95).top(-0.9, -6.2, 0.9, 0, 0.04);
      m.push(0, 0, -8.0); hall(m, lod, { w: 6.2, d: 4.6 }); m.pop();
      for (const e of [-1, 1]) { m.push(e * 3.4, 0, -4.2); stoneLantern(m, lod, { h: 2.2 }); m.pop(); }
      m.push(5.9, 0, -3.4, -0.5); basin(m, lod); m.pop();
      const r = rng(31); for (const [x, z, a, b] of [[-7.6, -2, 0.9, 1.4], [-7.8, -9, 1.3, 2.4], [7.8, -9, 1.3, 2.6], [7.7, -12, 1.1, 2.2]]) shrub(m, x, 0, z, a, b, 0x3f5c2c, lod, r);
      m.pop();
      m.pop();
    });
    const p = k.proxy;
    p.push(f.x, y0, f.z, f.yaw);
    for (const [z, y, tw, th] of [[-3, 0, 5.2, 5.6], [foot - run - 1.3, rise, 3.9, 4.3]]) { for (const e of [-1, 1]) p.box(e * (tw / 2 + 0.05) - 0.2, y, z - 0.2, e * (tw / 2 + 0.05) + 0.2, y + th * 0.95, z + 0.2); p.box(-tw * 0.69, y + th * 0.9, z - 0.25, tw * 0.69, y + th, z + 0.25); p.box(-tw / 2, y + th * 0.7, z - 0.15, tw / 2, y + th * 0.77, z + 0.15); }
    p.box(-9, 6, foot - run - 14, 9, rise, foot - run);
    p.push(0, rise, foot - run - 8); hallProxy(p, { w: 6.2, d: 4.6 }); p.pop(); p.pop();
    claim(f, -w / 2, foot - 0.4, w / 2, 0, 'shrine'); claim(f, -3.3, foot - run, 3.3, foot, 'steps'); claim(f, -10, foot - run - 15, 10, foot - run + 0.5, 'shrine');
    for (const e of [-1, 1]) { solid(f, e * 2.75 - 0.3, -3.3, e * 2.75 + 0.3, -2.7, y0, y0 + 5, 'pole'); solid(f, e * 3.4 - 0.6, -7.9, e * 3.4 + 0.6, -6.5, y0, y0 + 2); solid(f, e * 4.4 - 0.4, -5, e * 4.4 + 0.4, -4.2, y0, y0 + 2); }
    solid(f, -2.3, foot - 6, 2.3, foot - 0.5, y0, y0 + 4);
    placement.walkways.push({ points: [[0, -1], [0, foot]].concat(line.slice(1).map(([z]) => [0, foot + z]), [[0, foot - run - 6]]).map(([x, z], i) => { const [a, b] = local(f, x, z), y = i < 2 ? 0 : i - 1 < line.length ? line[i - 1][1] : rise; return { x: a, y: y0 + 0.03 + y, z: b }; }), width: 3, kind: 'steps' });
    spot('shrine', f, 0.7, y0 + rise + 0.05, foot - run - 6, Math.PI); spot('shrine', f, -2.2, null, -5.5, 0.6); spot('stairs', f, 1.2, y0 + line[1][1] + 0.03, foot + line[1][0] - 0.6); spot('cat', f, -2.9, y0 + 0.4, foot + 0.3); spot('perch', f, 0, y0 + 5.75, -3);
    stats.buildings += 1;
    return w;
  }

  function school(s) {
    const w = 11, f = beside(s + w / 2, 'R', 0.3), far = beside(s + w / 2, 'R', 41), { lo, hi } = g.range(...local(far, 0, -SCHOOL.d / 2), far.yaw, SCHOOL.w / 2, SCHOOL.d / 2);
    void lo;
    const cell = cellAt(far.x, far.z), y = hi + 0.05;
    buildSchool(cell, far.x, y, far.z, far.yaw);
    solid(far, -SCHOOL.w / 2, -SCHOOL.d, SCHOOL.w / 2, 0, y - 1.5, y + 11);
    claim(far, -SCHOOL.w / 2 - 1, -SCHOOL.d - 1, SCHOOL.w / 2 + 1, 3.4, 'school');
    // Way in from the road, then the playing field below it.
    g.apron(cellAt(f.x, f.z), f.x, f.z, f.yaw, -w / 2, -21, w / 2, 0.2, { layer: L.slab, tint: 0xaca89c });
    const mid = beside(s + w / 2, 'R', 20.8);
    g.apron(cell, mid.x, mid.z, mid.yaw, -19, -17, 19, 0, { layer: L.dirt, tint: 0xb7a57f, step: 2.5, age: 0.3 });
    claim(mid, -19, -17, 19, 0, 'field'); claim(f, -w / 2, -21, w / 2, 0, 'yard');
    for (const e of [-1, 1]) {
      add(f, e * 3.3, -2.2, (m) => { m.age = 0.6; m.style(L.granite, 0x9c988c).shade(0.95, 0.8).box(-0.35, -0.3, -0.35, 0.35, 1.9, 0.35, 8); m.box(-0.4, 1.9, -0.4, 0.4, 2.02, 0.4); });
      solid(f, e * 3.3 - 0.35, -2.55, e * 3.3 + 0.35, -1.85, h(f.x, f.z), h(f.x, f.z) + 2);
      add(f, 0, -2.3, (m, lod) => { if (e < 0) street.blockWall(m, lod, -w / 2, -3.7, { h: 1.4 }); else street.blockWall(m, lod, 3.7, w / 2, { h: 1.4 }); });
    }
    add(f, -3.3, -1.84, (m, lod) => { void lod; m.picture(rects.school, -0.17, 0.75, 0.17, 1.8, 0.012); });
    placement.walkways.push({ points: [[0, -1], [0, -10], [0, -20], [0, -38]].map(([a, b]) => { const [x, z] = local(f, a, b); return { x, y: h(x, z) + 0.03, z }; }), width: 3, kind: 'lane' });
    spot('bench', f, 4.2, null, -8, Math.PI / 2);
    for (let i = 0; i < 5; i++) add(f, -w / 2 + 0.8, -4.5 - i * 2.6, (m, lod, r) => shrub(m, 0, 0, 0, 0.7, 1.3, 0x4a6a35, lod, r));
    stats.buildings++;
    return w;
  }

  function busPlace(s, side) {
    const w = 5.4, f = beside(s + w / 2, side, side === 'L' ? 5.0 : 2.5), y = h(f.x, f.z);
    g.apron(cellAt(f.x, f.z), f.x, f.z, f.yaw, -w / 2, -1.8, w / 2, side === 'L' ? 1.8 : 2.2, { layer: L.slab, tint: 0xb0aca1 });
    add(f, 0, 0, (m, lod) => street.busShelter(m, lod));
    const [px, pz] = add(f, -2.2, side === 'L' ? 3.9 : 1.75, (m, lod) => street.busStop(m, lod), { yaw: Math.PI / 2 });
    post(px, pz, 0.12, 2);
    const cell = cellAt(f.x, f.z);
    cell.proxy.push(f.x, y, f.z, f.yaw); cell.proxy.box(-2, 2.35, -1.8, 2, 2.6, 0.2); cell.proxy.box(-1.75, 0, -1.55, 1.75, 2.3, -1.4); cell.proxy.pop();
    claim(f, -2.4, -2, 2.4, 0.5, 'busstop'); solid(f, -1.9, -1.7, 1.9, 0, y, y + 2.5);
    spot('busstop', f, -0.7, y + 0.15, -1.2); spot('busstop', f, 0.9, y + 0.15, -1.2); spot('busstop', f, -1.5, null, 1.0);
    return w;
  }

  const NAMED = { KONBINI: konbini, TEMPLE: temple, HALL: hallPlace, KOBAN: koban, SHRINE: shrine, SCHOOL: school, BUS: busPlace };

  // ---- fronts along the road --------------------------------------------------------
  const plots = { L: [], R: [] };
  let lastStyle = '';
  for (const run of FRONTS) {
    let s = run.from, last = null;
    const inHarbour = run.side === 'L' && s < 780;
    for (const token of run.list.split(' ')) {
      const before = last, c = track.sample(s, P), bend = (run.side === 'L' ? 1 : -1) * (c.curvature ?? 0);
      // On the inside of a bend plots close up towards the back, on the outside they fan out.
      const grow = (w, d) => { const k = bend * (c.width / 2); return w * (bend > 0 ? 1 / Math.max(0.6, 1 - bend * (c.width / 2 + d)) : 1 / (1 - k)); };
      last = null;
      if (NAMED[token]) { const from = s; s += grow(NAMED[token](s, run.side), 8) + 0.5; plots[run.side].push([from + 0.15, s - 0.35]); continue; }
      const type = token[0], size = Number(token.slice(1));
      const base = inHarbour ? 3.25 : 0.4, set = run.set + (inHarbour ? random.range(0, 0.9) : random.range(0, 0.7));
      if (type === 'L') { runLane(s + size / 2 + 0.15, run.side, size, inHarbour ? 43 : run.side === 'L' ? 15.6 : s < 880 ? 14.5 : 24, inHarbour ? random.pick([0, 0, 1, -1]) : 0); s += grow(size + 0.3, 8); continue; }
      if (type === '_') { outlook(run.side, s, size, run.side === 'R' && s > 960 && s < 1110 ? (s < 1040 ? 0.45 : 0.1) : null); s += size; continue; }
      if (type === 'P') { const from = s; parking(beside(s + size / 2, run.side, base), size, inHarbour ? 13 : 9, Math.floor((size - 0.6) / 2.4)); s += grow(size + 0.3, 8); plots[run.side].push([from, s - 0.3]); continue; }
      if (type === 'G') { const from = s; garden(beside(s + size / 2, run.side, base + 0.3), size, inHarbour ? 12 : 9.5); s += grow(size + 0.3, 8); plots[run.side].push([from, s - 0.3]); continue; }
      if (type === 'Y') { const from = s; yard(beside(s + size / 2, run.side, base), size, 13); s += grow(size + 0.3, 8); plots[run.side].push([from, s - 0.3]); continue; }
      let spec;
      const deep = inHarbour ? random.range(8, 11) : Math.min(run.side === 'L' ? 11.2 : 10.5, random.range(7.8, 11.2)) - (run.set > 3 ? 1.4 : 0);
      if (type === 'S') {
        const key = token.slice(2).replace(/\d$/, ''), yardShop = key === 'zosen' || key === 'kumiai';
        spec = planShop(seed++, key, { w: yardShop ? 13 : random.range(5.6, 7.4), d: yardShop ? 11 : deep, parapet: yardShop ? 0 : random.chance(0.45) ? random.range(0.25, 0.9) : 0, style: yardShop ? 'tin' : random.pick(['showa', 'showa', 'minka']) });
      } else {
        let style = SETS[type] ?? random.pick(['minka', 'showa', 'showa', 'modern', 'tin'].filter((q) => q !== lastStyle));
        lastStyle = style;
        spec = planHouse(seed++, { style, d: deep, w: style === 'kura' ? random.range(5, 6.4) : random.range(5.8, 9.2), floors: style === 'kura' ? 2 : random.chance(0.84) ? 2 : 1 });
      }
      const w = spec.w, step = grow(w + 0.35 + random.range(0, 0.6), set + deep), f = beside(s + step / 2, run.side, base + set);
      f.yaw += random.range(-0.012, 0.012);
      if (put(spec, f)) {
        forecourt(run.side, s, s + step, inHarbour ? 3.2 : 0.4, base + set + 0.35, spec.shop ? PAVE[random.int(0, 2)] : undefined);
        furnish(spec, f, set, inHarbour);
        // Between two houses side by side only the higher part of the taller one shows.
        const [ahead, astern] = run.side === 'L' ? ['right', 'left'] : ['left', 'right'];
        spec.shut = before && before.H > spec.H - 1 ? [astern] : [];
        if (before && spec.H > before.H - 1) before.shut.push(ahead);
        last = spec;
      }
      s += step;
    }
    run.to = s;
  }
  for (const build of queue) build();
  queue = null;
  // Whatever lies open along the village road is paved too.
  for (const [side, from, to] of [['L', 798, 1292], ['R', 798, 1186]]) {
    const taken = [...paved[side], ...lanes.filter((q) => q.side === side).map((q) => [q.s - q.width / 2, q.s + q.width / 2]), ...plots[side]].sort((a, b) => a[0] - b[0]);
    let at = from;
    for (const [a, b] of [...taken, [to, to]]) { if (a - at > 0.25) forecourt(side, at, a, 0.4, a - at > 4 ? 3.4 : 2.4, PAVE[a - at > 4 ? 5 : 1]); at = Math.max(at, b); }
  }

  // Things that collect in front of a house.
  function furnish(spec, f, set, inHarbour) {
    const r = random, w = spec.w, room = set + (inHarbour ? 0 : 0.2);
    const clear = (spec.entry ?? 0) > 0 ? -1 : 1; // side away from the door
    const x = clear * (w / 2 - 0.75);
    const held = (a, b) => spec.taken.push([Math.min(a, b), Math.max(a, b)]);
    const before = spec.taken.length;
    if (room > 0.75 && r.chance(0.4)) { held(x - 0.95, x + 0.95); park(r.pick(['bicycle', 'bicycle', 'scooter']), ...local(f, x, 0.42), f.yaw + Math.PI / 2 + r.range(-0.12, 0.12)); }
    else if (!['shokudo', 'sengyo', 'hamakaze', 'wagashi', 'kissa'].includes(spec.shop) && r.chance(spec.shop ? 0.5 : 0.17)) { const n = r.int(1, spec.shop ? 3 : 2), first = r.int(0, 3), skins = Array.from({ length: n }, (_, i) => ['vendWhite', 'vendRed', 'vendBlue', 'vendTobacco'][(first + i) % 4]); held(clear * (w / 2 + 0.2), clear * (w / 2 - 1.1 * n - 0.55)); add(f, clear * (w / 2 - 0.55 * n), 0.78, (m, lod) => street.vending(m, lod, { skins, back: 0.7 })); spot('shop', f, clear * (w / 2 - 0.6), null, 1.7, Math.PI); }
    const flag = r.pick(['noboriSashimi', 'noboriSale', 'noboriSoft']);
    if (spec.shop && r.chance(0.55) && ['hamakaze', 'sengyo', 'sakeya', 'kissa', 'wagashi', 'tanabe', 'shokudo'].includes(spec.shop)) add(f, -clear * (w / 2 - 0.3), Math.min(1.2, room + 0.1), (m, lod) => street.nobori(m, lod, { skin: flag }));
    if (r.chance(0.2)) { const [a, b] = local(f, clear * (w / 2 - (spec.taken.length > before ? 2.25 : 1.5)), 0.55); // beside a parked bike, not in it
      loose.add(r.pick(['bucket', 'plant', 'crate', 'foam', 'crateYellow']), a, h(a, b) + 0.035, b, f.yaw + r.range(-0.3, 0.3)); }
    dressFoot(tools, spec, f, room, inHarbour);
    if (r.chance(0.3)) spot('cat', f, x, null, 0.4);
    if (r.chance(0.4)) { const top = spec.at.y + spec.H + 0.4; spot('perch', f, r.range(-w / 3, w / 3), top, 0.3); }
  }

  return { keep: [], g, h, cellAt, both, beside, local, put, park, add, post, spot, claim, solid, free, eaves, lanes, stats, random, fronts: FRONTS.map((q) => [q.side, q.from, Math.round(q.to)].join(' ')), nextSeed: () => seed++ };
}
