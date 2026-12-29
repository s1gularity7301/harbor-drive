// The boats at their berths: who lies where, how they move on the water, the
// lines that hold them, and the two that are out at sea with their wakes.
import * as THREE from 'three';
import { lerp, rng, smoothstep } from '../../core/math.js';
import { LAYER, shade } from './kit.js';
import { buildBoat } from './boats.js';
import { SLOT } from './hull.js';
import { NAMES } from './signs.js';
import { BOLLARDS, BOLLARD_Z, DECK, EDGE, PONTOONS, SLIPWAY } from './layout.js';
import { cradle } from './gear.js';
import { INLET_BOATS } from './inlet.js';
import { POSTS } from './seaworks.js';

const E = Math.PI / 2, W = -Math.PI / 2, N = Math.PI, S = 0;
// [type, x, z, heading, berth]. Heading is where the bow points. Berths: quay
// (alongside), nose (bow to the quay, stern to a post), pontoon, buoy, land,
// slip, house (in the bay of the boathouses), way (under way), anchor (off the coast).
const alongside = (beam) => EDGE + 0.5 + beam / 2;
function berths() {
  const list = [
    ['squid', -400.5, alongside(3.45), E, 'quay'], ['squidLarge', -379.5, alongside(3.95), E, 'quay'],
    ['coastal', -421.5, alongside(2.75), W, 'quay'], ['skiff', -432, alongside(1.78), E, 'quay'], ['coastalAft', -456, alongside(3.05), E, 'quay'], ['skiffCabin', -470, alongside(2.05), W, 'quay'],
    ['setnet', -327, alongside(4.7), E, 'quay'], ['coastalAft', -306.5, alongside(3.05), W, 'quay'], ['gala', -356, alongside(3.95), E, 'quay'], ['coastalAft', -287.5, alongside(3.05), E, 'quay'],
    ['squid', -205, alongside(3.45), W, 'quay'], ['setnet', -113, alongside(4.7), W, 'quay'], ['charter', -189, alongside(3.25), E, 'quay'], ['squidLarge', -134.5, alongside(3.95), E, 'quay'],
    ['squid', 60, alongside(3.45), E, 'quay'], ['squidLarge', 126, alongside(3.95), W, 'quay'],
    ['squidLarge', -24, alongside(3.95), W, 'quay'], ['coastalAft', -5, alongside(3.05), E, 'quay'], ['setnet', 186, alongside(4.7), E, 'quay'], ['squid', 208, alongside(3.45), W, 'quay'], ['gala', 293, alongside(3.95), W, 'quay'],
  ];
  // Bow to the quay with stern lines out to the posts.
  const nose = (x0, types) => types.forEach((t, i) => { if (t) list.push([t, x0 + i * 4.6, 0, N, 'nose']); });
  nose(-267.7, ['coastal', 'coastalAft', 'skiffCabin', null, 'coastalAft', null, 'coastal', 'skiffCabin']);
  nose(-77.7, ['coastalAft', 'coastal', null, null, 'coastalAft', null, 'coastal']);
  nose(152.3, ['skiffCabin', 'coastal']);
  nose(258.3, ['skiffCabin', null, null, 'coastal']);
  // Alongside the floating pontoons, both sides.
  const [a, b, c] = PONTOONS;
  for (const [p, side, z, t, h] of [
    [a, 1, 662.5, 'coastal', N], [a, 1, 676, 'coastalAft', S], [a, -1, 654, 'skiff', N], [a, -1, 677.5, 'charter', S],
    [b, 1, 661, 'coastal', N], [b, 1, 674, 'skiffCabin', S],
    [c, 1, 660, 'skiffCabin', N], [c, -1, 653, 'skiff', S],
  ]) list.push([t, p.x + side * (p.width / 2 + 0.25), z, h, 'pontoon', side]);
  // Riding to buoys.
  list.push(['coastalAft', -318, 716, W + 0.35, 'buoy'], ['squid', 92, 712, W + 0.42, 'buoy']);
  // Hauled out.
  list.push(['coastal', -404.5, 618.8, W - 0.32, 'land'], ['skiff', -63, 618, W + 0.25, 'land'], ['skiffCabin', -56, 622.4, W - 0.1, 'land'], ['coastal', SLIPWAY.x, 621, N, 'slip'], ['coastalAft', 27, 618.6, W + 0.22, 'land'], ['coastal', 236, 618, W - 0.2, 'land'], ['skiffCabin', 288.4, 618.6, W + 0.18, 'land'], ['coastalAft', 303.4, 621.6, W - 0.14, 'land'], ['squid', -489.4, 620.2, W + 0.05, 'land']);
  list.push(...INLET_BOATS);
  for (const [type, , , , , , , dark] of ROUTES) list.push([type, 0, 0, 0, 'way', dark]);
  // Last, so that the boats above keep their colours: one fishing at anchor off the bridge.
  list.push(['squidLarge', -826, 460, W - 0.65, 'anchor', 'dark']);
  list.push(['skiff', -218.4, 624.6, W + 0.22, 'land']);
  return list;
}

// Working offshore: loops, given by type, middle, radii, speed and starting angle. The first
// two pass beyond the breakwater. Two are placed for the eye on the road, clear of the rocks:
// one at 400 m where it comes down to the bridge (s 4050), one ahead of the bridge itself
// (s 4200 to 4300). The last one waits about inside the harbour mouth, in the picture from
// s 250 to 420. A dark hull stands out from the water against the light.
const ROUTES = [
  ['sailer', -40, 1010, 430, 95, 4.2, 2.25], ['setnet', 520, 960, 330, 120, 5, 3.6],
  ['coastal', -900, -500, 160, 60, 4.5, 0.4], ['squid', -1150, -250, 180, 70, 5, 2.0], ['coastalAft', -1010, 550, 60, 30, 3.8, 5.2], ['setnet', -775, 765, 60, 35, 3.6, 3.4, 'dark'], ['coastal', -480, -640, 180, 60, 4.4, 1.2], ['sailer', -60, -700, 200, 70, 4, 4.4],
  ['squidLarge', 140, 744, 50, 11, 2.4, 4.4],
];

const HULLS = ['#e9ebe6', '#e9ebe6', '#e4e8e6', '#edebe0', '#e9ebe6', '#b7cdd6', '#c3d3c2', '#e9ebe6', '#24466f', '#dfe5e8'];
const TRIMS = [['#1f5fa8', '#1f5fa8', '#7c2f26'], ['#b8362c', '#b8362c', '#23506f'], ['#2b7d57', '#2b7d57', '#7c2f26'], ['#1f5fa8', '#e9ebe6', '#23506f'], ['#d06a25', '#2f8f8a', '#2d5a45'], ['#233a5e', '#8c2f2a', '#7c2f26'], ['#2f8f8a', '#2f8f8a', '#6d2a24']];
const DECKS = ['#8fb3b0', '#7fa3ad', '#9cb59a', '#a9a899', '#5f93a8', '#86ab9d'], ROOFS = ['#e4e6e2', '#e4e6e2', '#7aa0b0', '#d7d3c4', '#a9c0bd'], CANVASES = ['#2f6fc0', '#e0742e', '#d9d5c6', '#3d7a5e', '#2f6fc0', '#8c9aa0'];

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new THREE.Vector3(1, 1, 1);

export function createFleet(ctx, yard, materials) {
  const { tier } = yard, { cheap } = tier, random = rng(3303), group = new THREE.Group(), list = berths();
  // Prototypes: every type in five levels, from full detail to a silhouette. The second is
  // the first without what is too thin or too small to see from the road. Weak computers
  // do without both.
  const LEVELS = [[0, tier.near], [0, 'mid'], [1, tier.near], [2, cheap ? 'low' : 'high'], [2, 'lite']], last = 4, reach = tier.boats;
  const built = new Map(), used = new Set(list.map((b) => b[0]));
  let vertices = 0, indices = 0, paneVertices = 3, paneIndices = 3;
  for (const type of used) {
    const levels = LEVELS.map(([d, grade], i) => (reach[i] === 0 ? null : buildBoat(type, d, materials.signs, grade, cheap)));
    built.set(type, { ...levels[last], levels });
    for (const { geometry, glass } of levels.filter(Boolean)) {
      vertices += geometry.attributes.position.count; indices += geometry.index.count;
      if (glass) { paneVertices += glass.attributes.position.count; paneIndices += glass.index.count; }
    }
  }
  const mesh = new THREE.BatchedMesh(list.length, vertices, indices, materials.fleet);
  for (const b of built.values()) b.ids = b.levels.map((l) => { if (!l) return -1; const id = mesh.addGeometry(l.geometry); l.geometry.dispose(); return id; });
  // Window glass and lamp bulbs of the boats close by. The rest get a speck of nothing.
  const panes = tier.boats[0] && materials.panes ? new THREE.BatchedMesh(list.length, paneVertices, paneIndices, materials.panes) : null;
  let none = -1;
  if (panes) {
    panes.name = 'harbour-panes'; panes.frustumCulled = false; panes.renderOrder = 901; panes.layers.set(1);
    for (const b of built.values()) {
      const { glass } = b.levels[0], more = b.levels[1].glass;
      if (none < 0) { const g = new THREE.BufferGeometry(); for (const [name, a] of Object.entries(glass.attributes)) g.setAttribute(name, new THREE.BufferAttribute(new a.array.constructor(3 * a.itemSize), a.itemSize, a.normalized)); g.setIndex([0, 1, 2]); none = panes.addGeometry(g); g.dispose(); }
      b.panes = [glass, more].map((g) => { const id = panes.addGeometry(g); g.dispose(); return id; });
    }
    for (const _ of list) panes.addInstance(none);
    group.add(panes);
  }
  mesh.name = 'harbour-fleet';
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;

  const palette = new Uint8Array(16 * list.length * 4).fill(255);
  const paint = (boat, slot, colour) => { const c = shade(colour); palette.set([c[0], c[1], c[2]], (boat * 16 + slot) * 4); };
  const ropes = [], turns = new Map();
  const boats = list.map(([type, x, z, yaw, berth, side], i) => {
    const { shape, cleats, ids, panes: glazed } = built.get(type), { length: L, beam: B } = shape;
    const b = { i, type, x, z, yaw, berth, y: 0, L, B, shape, ids, panes: glazed, level: last, seen: true, phase: random() * 6.28, rate: random.range(0.85, 1.2), lively: L < 8 ? 1.5 : L > 14 ? 0.55 : 1, matrix: new THREE.Matrix4(), moves: berth !== 'land' && berth !== 'slip', list: random.range(-0.012, 0.012), pitch: 0 };
    mesh.addInstance(ids[last]);
    const drawn = random.pick(HULLS), hull = side === 'dark' ? '#24466f' : drawn, dark = hull === '#24466f', trim = random.pick(TRIMS);
    paint(i, SLOT.HULL, hull); paint(i, SLOT.STRIPE, dark ? '#e9ebe6' : trim[0]); paint(i, SLOT.BAND, trim[1] === hull ? trim[0] : trim[1]); paint(i, SLOT.BOTTOM, trim[2]);
    paint(i, SLOT.DECK, random.pick(DECKS)); paint(i, SLOT.HOUSE, random.pick(['#ecece6', '#e6e9e8', '#ebe6d8'])); paint(i, SLOT.ROOF, random.pick(ROOFS)); paint(i, SLOT.CANVAS, random.pick(CANVASES));
    paint(i, SLOT.FLOAT, '#e8692b'); paint(i, SLOT.GEAR, '#c9bda5'); paint(i, SLOT.INNER, L < 8 ? random.pick(['#6fa3c4', '#7db0b0', '#c9d6d6']) : '#cdd8d4'); paint(i, SLOT.INK, dark ? '#f0efe6' : '#141c28');
    const row = i % NAMES.length;
    palette.set([Math.floor(row / 20), row % 20, 0], (i * 16 + SLOT.NAME) * 4);

    // Where the hull stands, and what it is tied to.
    const here = (p) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [b.x + p[0] * c + p[2] * s, p[1], b.z - p[0] * s + p[2] * c]; };
    const line = (cleat, mirror, to, slack = 0.25, r = 0.02) => ropes.push({ boat: i, local: [cleat[0] * mirror, cleat[1], cleat[2]], to, slack, r });
    const bollard = (near, away) => { let best = near > 0 ? BOLLARDS[BOLLARDS.length - 1] : BOLLARDS[0]; for (const q of BOLLARDS) if ((q - near) * away > 0 && Math.abs(q - near) < Math.abs(best - near)) best = q; return [best, DECK + 0.3, BOLLARD_Z]; };
    // A line to the quay: an eye over the bollard, then over the wheel stops and the edge.
    const ashore = (cleat, mirror, to, slack, r) => { const end = here([cleat[0] * mirror, cleat[1], cleat[2]]); line(cleat, mirror, cheap ? to : lead(yard, turns, to, end, r), slack, r); };
    if (berth === 'quay') {
      const east = Math.sin(yaw) > 0 ? 1 : -1, bow = here(cleats.bow), stern = here(cleats.aft), m = east > 0 ? -1 : 1;
      ashore(cleats.bow, 1, bollard(bow[0] + east * 1.5, east), 0.3, 0.02); ashore(cleats.fore, m, bollard(bow[0] - east * 3, -east), 0.16, 0.017);
      ashore(cleats.aft, m, bollard(stern[0] - east * 1.5, -east), 0.3, 0.02); ashore(cleats.aft, m, bollard(stern[0] + east * 3, east), 0.14, 0.017);
    } else if (berth === 'nose') {
      b.z = EDGE + 1.1 + L / 2 + random.range(0, 0.5); b.x += random.range(-0.25, 0.25); b.yaw += random.range(-0.045, 0.045);
      const bow = here(cleats.bow);
      ashore(cleats.bow, 1, bollard(bow[0], 1), 0.16, 0.018); ashore(cleats.bow, 1, bollard(bow[0], -1), 0.16, 0.018);
      for (const m of [1, -1]) {
        const from = here([cleats.aft[0] * m, cleats.aft[1], cleats.aft[2]]);
        let post = null, best = 1e9;
        for (const p of POSTS) { const d = Math.hypot(p[0] - from[0], p[1] - from[2]); if ((p[0] - from[0]) * (from[0] - b.x) > -0.4 && d < best) { best = d; post = p; } }
        if (post && best < 16) line(cleats.aft, m, [post[0], 1.32, post[1]], 0.3);
      }
    } else if (berth === 'pontoon') {
      b.x += side * (B / 2 + 0.12);
      const p = PONTOONS.reduce((q, w) => (Math.abs(w.x - x) < Math.abs(q.x - x) ? w : q)), px = p.x + side * (p.width / 2 - 0.16), f = Math.cos(yaw) > 0 ? 1 : -1, m = -side * f;
      const fit = (q) => Math.min(p.z1 - 1, Math.max(p.z0 + 2, p.z0 + 2 + Math.round((q - p.z0 - 2) / 4) * 4));
      line(cleats.bow, 1, [px, 0.76, fit(b.z + f * L * 0.62)], 0.12, 0.016); line(cleats.aft, m, [px, 0.76, fit(b.z - f * L * 0.6)], 0.12, 0.016); line(cleats.fore, m, [px, 0.76, fit(b.z)], 0.08, 0.014);
    } else if (berth === 'buoy') {
      const bow = here(cleats.bow), bx = bow[0] + Math.sin(yaw) * 5.5, bz = bow[2] + Math.cos(yaw) * 5.5;
      line(cleats.bow, 1, [bx, 0.42, bz], 0.35, 0.024);
      yard.extra.push(() => yard.big(bx).use(0, '#e0622a', 0.7).ball(bx, 0.12, bz, 0.45, 14, 9).use(3, '#ffffff', 0.4).ring(bx, 0.6, bz, 0.09, 0.02, 10, 5));
    } else if (!b.moves) {
      b.y = shape.draft + 0.24;
      if (berth === 'land') { b.y += DECK; yard.extra.push(() => cradle(yard, x, z, yaw, shape, DECK)); yard.solid(x, z, B * 0.46, L * 0.46, 2, { yaw, kind: 'vehicle' }); }
      else { const { yAt, tilt } = yard.slip, at = yAt(z); b.y += at + 0.22; b.pitch = -tilt; yard.extra.push(() => cradle(yard, x, z, yaw, shape, at + 0.22, tilt)); yard.solid(x, z, B * 0.46, L * 0.46, 2.6, { yaw, kind: 'vehicle', y: at }); }
      yard.claim(x, z, B * 0.6, L * 0.55, yaw, 'boat');
    }
    return b;
  });

  // What the reflection probe sees of the boats at the quay: hull and wheelhouse, as boxes.
  const mirror = (k) => {
    for (const { i, x, y, z, yaw, berth, L, B, moves } of boats) {
      if (berth === 'way' || berth === 'anchor' || berth === 'house') continue;
      const high = L * 0.11 + 0.35, colour = (slot) => { k.use(0, '#ffffff', 0.3); k.rgb = palette.slice((i * 16 + slot) * 4, (i * 16 + slot) * 4 + 3); return k; };
      k.push().move(x, moves ? 0 : y - 0.3, z).yaw(yaw);
      colour(SLOT.HULL).box(0, high / 2, 0, B * 0.42, high / 2 + 0.1, L * 0.46, 'y'); colour(SLOT.HOUSE).box(0, high + L * 0.06 + 0.4, -L * 0.14, B * 0.3, L * 0.06 + 0.4, L * 0.13, 'y').pop();
    }
    return k;
  };

  const texture = new THREE.DataTexture(palette, 16, list.length, THREE.RGBAFormat);
  texture.needsUpdate = true;
  materials.fleetUniforms.fleetPalette.value = texture;

  // Shadows from the simplest level that still has the right outline.
  const shown = new Array(boats.length);
  mesh.onBeforeShadow = function castSimply(renderer, object, camera, shadowCamera, geometry, depth) {
    for (const b of boats) { shown[b.i] = b.ids[b.level]; this.setGeometryIdAt(b.i, b.ids[shadowCamera.right > 60 ? last : Math.max(b.level, b.level < 2 ? 2 : 3)]); }
    this._updateDrawParameters(shadowCamera, geometry, depth);
  };
  mesh.onAfterShadow = function restore() { for (const b of boats) this.setGeometryIdAt(b.i, shown[b.i]); };
  group.add(mesh);

  const lines = cheap ? null : mooringLines(ropes, mesh, materials.uniforms.thinLine, tier.props < 1 ? 7 : 12, tier.props < 1 ? 3 : 5);
  if (lines) group.add(lines);

  const out = boats.filter((b) => b.berth === 'way');
  const routes = ROUTES.map(([, cx, cz, rx, rz, speed, t], i) => ({ boat: out[i], cx, cz, rx, rz, speed, t }));
  const wakes = tier.wakes && !cheap ? createWakes(ctx, routes, materials.macro, tier.wakes) : null;
  if (wakes) group.add(wakes.mesh);

  // Only what the sea mesh itself shows: the swell flattens out with distance.
  const surface = (x, z, eye) => { const far = 1 - smoothstep(260, 520, Math.hypot(x - eye.x, z - eye.z)); return far > 0 ? (ctx.modules.sea?.heightAt(x, z) ?? 0) * far : 0; };
  let clock = 0;
  const pose = (b, eye) => {
    if (b.moves) {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw), l = b.L * 0.36, w = b.B * 0.4, t = clock * b.rate + b.phase, still = b.berth === 'way' ? 0.25 : 1;
      const f = surface(b.x + s * l, b.z + c * l, eye), a = surface(b.x - s * l, b.z - c * l, eye), p = surface(b.x + c * w, b.z - s * w, eye), q = surface(b.x - c * w, b.z + s * w, eye);
      b.y = (f + a) * 0.5 + still * b.lively * (0.022 * Math.sin(t * 1.9) + 0.014 * Math.sin(t * 2.9 + 1));
      _e.set(-(f - a) / (2 * l) * 0.8 + still * b.lively * 0.006 * Math.sin(t * 1.5 + 2) - (b.berth === 'way' ? 0.018 : 0), b.yaw + still * 0.008 * Math.sin(t * 0.31),
        b.list + (p - q) / (2 * w) * 0.6 + still * b.lively * (0.017 * Math.sin(t * 1.7) + 0.011 * Math.sin(t * 2.3 + 0.7)));
    } else _e.set(b.pitch, b.yaw, 0);
    b.matrix.compose(_p.set(b.x, b.y, b.z), _q.setFromEuler(_e), _s);
    mesh.setMatrixAt(b.i, b.matrix);
    if (panes && b.level < 2) panes.setMatrixAt(b.i, b.matrix);
  };
  const origin = new THREE.Vector3(1e9, 0, 0);
  for (const b of boats) pose(b, origin);
  // Without shadows to look up, each boat keeps the light of the place where it lies.
  if (cheap) ctx.modules.sky?.onShade?.((shadeAt) => {
    for (const b of boats) if (b.berth !== 'way') { const c = Math.cos(b.yaw) * b.B * 0.4, s = Math.sin(b.yaw) * b.B * 0.4; palette[b.i * 64] = 127.5 * (shadeAt(b.x + c, b.y + 1.6, b.z - s) + shadeAt(b.x - c, b.y + 1.6, b.z + s)); }
    texture.needsUpdate = true;
  });
  let frame = 0;
  const range = Math.max(0.6, ctx.quality?.reach ?? 1);

  return {
    group, boats, mesh, mirror,
    counts: { afloat: boats.filter((b) => b.moves).length, ashore: boats.filter((b) => !b.moves).length },
    update(dt, camera, zoom, sight) {
      clock += dt;
      const eye = camera.position;
      for (const r of routes) {
        r.t += (r.speed * dt) / Math.hypot(r.rx * Math.sin(r.t), r.rz * Math.cos(r.t));
        r.boat.x = r.cx + r.rx * Math.cos(r.t); r.boat.z = r.cz + r.rz * Math.sin(r.t);
        r.boat.yaw = Math.atan2(-r.rx * Math.sin(r.t), r.rz * Math.cos(r.t));
      }
      frame++;
      let close = false;
      for (const b of boats) {
        const d = Math.hypot(b.x - eye.x, b.z - eye.z, eye.y) * zoom;
        // Nobody sees a far boat bob: those take turns.
        if (b.moves && (d < 140 || (b.i + frame) % (cheap ? 12 : 4) === 0 || dt === 0)) pose(b, eye);
        let level = 0;
        // Behind the hills nobody misses them.
        const hidden = b.berth === 'way' || b.berth === 'anchor' ? false : b.berth === 'house' ? !sight.spot(0) : !sight.quay(b.x);
        const seen = !hidden && d < (b.berth === 'way' || b.berth === 'anchor' ? 1700 : cheap ? Math.min(760, b.L * (tier.near ? 38 : 22)) : 760) * range;
        if (seen !== b.seen) { b.seen = seen; mesh.setVisibleAt(b.i, seen); }
        while (level < last && d >= reach[level] * (b.level <= level ? 1.07 : 1)) level++;
        if (level !== b.level) {
          if (panes && (level < 2 || b.level < 2)) { panes.setGeometryIdAt(b.i, b.panes[level] ?? none); panes.setMatrixAt(b.i, b.matrix); }
          b.level = level; mesh.setGeometryIdAt(b.i, b.ids[level]);
        }
        if (seen && level < 2) close = true;
      }
      if (panes) panes.visible = close;
      if (lines) {
        const near = (x) => ropes.findIndex((r) => r.to[0] > x), a = near(eye.x - 170 / zoom), b = near(eye.x + 170 / zoom), per = lines.geometry.index.count / ropes.length;
        lines.visible = a >= 0 && b !== 0 && eye.z > 440 && eye.y < 90 && sight.quay(-499, 330);
        if (lines.visible) lines.geometry.setDrawRange(a * per, ((b < 0 ? ropes.length : b) - a) * per);
      }
      if (!ctx.view?.turn) wakes?.update(dt, eye, surface);
    },
    get triangles() { return boats.reduce((n, b) => n + mesh.getGeometryRangeAt(b.ids[b.level]).count / 3, 0); },
    dispose() { mesh.dispose(); panes?.dispose(); texture.dispose(); for (const m of [lines, wakes?.mesh]) { m?.geometry.dispose(); m?.material.dispose(); } },
  };
}

// The part of a mooring line that lies on the quay: an eye dropped over the bollard, its
// splice, and the way over the wheel stop and the edge. Returns where it leaves the quay.
const STOPS = { from: 631.55, to: 631.81, top: DECK + 0.16 }; // drawn with the road, five metres apart, 1.2 m between them
function lead(yard, turns, [bx, , bz], end, r) {
  const n = turns.get(bx) ?? 0, y = DECK + 0.165 + (n % 4) * 0.048, z1 = EDGE + 0.1 + r, dx = end[0] - bx, dz = Math.max(0.4, end[2] - bz), at = (z) => bx + (dx * (z - bz)) / dz;
  turns.set(bx, n + 1);
  const long = Math.hypot(dx, dz), ux = dx / long, uz = dz / long, waist = 0.147 + r, crosses = (z) => ((((at(z) + 497) % 5) + 5) % 5) < 4.02;
  const splice = Math.min(0.55, (0.9 * (STOPS.from - bz)) / uz), point = [bx + ux * splice, y - 0.01, bz + uz * splice], path = [point];
  if (crosses(STOPS.from) || crosses(STOPS.to)) path.push([at(STOPS.from), STOPS.top + r, STOPS.from], [at(STOPS.to), STOPS.top + r, STOPS.to]);
  const lip = [at(z1), DECK + 0.006 + r, z1];
  path.push([at(EDGE + 0.04), DECK + 0.016 + r, EDGE + 0.04], lip);
  yard.extra.push(() => {
    const k = yard.small(bx), eye = [], side = Math.acos(Math.min(0.9, waist / splice)), face = Math.atan2(uz, ux);
    if (k.plain) return;
    for (let i = 0; i <= 12; i++) { const a = face + side + ((Math.PI * 2 - 2 * side) * i) / 12; eye.push([bx + Math.cos(a) * waist, y + 0.004 * Math.sin(i * 2), bz + Math.sin(a) * waist]); }
    k.use(LAYER.ROPE, '#cfc5a6', 0.4).tube([point, ...eye, point], r, 6).tube(path, r, 6);
    // Tucks of the splice, thicker than the line and tapering into it.
    k.tube([0, 0.1, 0.2, 0.3].map((q) => [point[0] + ux * (q - 0.05), point[1] + (q - 0.05) * 0.02, point[2] + uz * (q - 0.05)]).map((v, i) => (i < 3 && Math.hypot(v[0] - bx, v[2] - bz) < Math.hypot(path[1][0] - bx, path[1][2] - bz) ? v : point)), r * 1.45, 6);
    // Old hose where it chafes on the edge.
    const go = [end[0] - lip[0], end[1] - lip[1] - 0.6, end[2] - lip[2]], l = Math.hypot(...go);
    k.use(LAYER.PLAIN, '#3b6f8c', 0.6).tube([path[path.length - 2], lip, go.map((v, c) => lip[c] + (v / l) * 0.24)].map(([a, b, c]) => [a, b + 0.002, c]), r * 1.5, 7);
  });
  return lip;
}

// Every line in one mesh. One end is made fast ashore, the other follows its boat:
// the vertex shader reads the boat's matrix from the batch.
function mooringLines(ropes, fleet, thinLine, SEG, SIDES) {
  // Sorted along the quay, so that the ones near the camera are one stretch of the index.
  ropes.sort((a, b) => a.to[0] - b.to[0]);
  const W = SIDES + 1, n = ropes.length * (SEG + 1) * W;
  const anchor = new Float32Array(n * 4), cleat = new Float32Array(n * 4), strand = new Float32Array(n * 3), index = [];
  let v = 0;
  for (const r of ropes) {
    const first = v;
    for (let i = 0; i <= SEG; i++) for (let j = 0; j < W; j++, v++) {
      anchor.set([...r.to, r.slack], v * 4); cleat.set([...r.local, r.boat], v * 4);
      strand.set([i / SEG, (j / SIDES) * Math.PI * 2, r.r], v * 3);
    }
    for (let i = 0; i < SEG; i++) for (let j = 0; j < SIDES; j++) {
      const a = first + i * W + j;
      index.push(a, a + W, a + W + 1, a, a + W + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.577), 3));
  g.setAttribute('anchor', new THREE.BufferAttribute(anchor, 4));
  g.setAttribute('cleat', new THREE.BufferAttribute(cleat, 4));
  g.setAttribute('strand', new THREE.BufferAttribute(strand, 3));
  g.setIndex(index);
  const material = new THREE.MeshStandardMaterial({ color: 0xcfc5a6, roughness: 0.9, side: THREE.DoubleSide });
  material.name = 'harbour-lines';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.thinLine = thinLine;
    shader.uniforms.boatMatrices = { get value() { return fleet._matricesTexture; } };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */`#include <common>
attribute vec4 anchor;
attribute vec4 cleat;
attribute vec3 strand;
uniform highp sampler2D boatMatrices;
uniform float thinLine;
varying vec3 vLay; // metres along the line, angle round it, radius
varying float vWetLine;
vec3 ropeAt, ropeNormal;
void layRope() {
  int size = textureSize(boatMatrices, 0).x, j = int(cleat.w + 0.5) * 4;
  mat4 M = mat4(texelFetch(boatMatrices, ivec2(j % size, j / size), 0), texelFetch(boatMatrices, ivec2((j + 1) % size, (j + 1) / size), 0),
    texelFetch(boatMatrices, ivec2((j + 2) % size, (j + 2) / size), 0), texelFetch(boatMatrices, ivec2((j + 3) % size, (j + 3) / size), 0));
  vec3 a = anchor.xyz, b = (M * vec4(cleat.xyz, 1.0)).xyz;
  float t = strand.x;
  vec3 c = mix(a, b, t) - vec3(0.0, anchor.w * 4.0 * t * (1.0 - t), 0.0);
  vec3 along = normalize(b - a - vec3(0.0, anchor.w * 4.0 * (1.0 - 2.0 * t), 0.0) + vec3(1e-4));
  vec3 across = normalize(cross(along, vec3(0.0, 1.0, 0.0)) + vec3(1e-5));
  vec3 up = cross(across, along);
  ropeNormal = across * cos(strand.y) + up * sin(strand.y);
  // Never thinner than a pixel can show steadily.
  float r = max(strand.z, distance(c, cameraPosition) * thinLine / projectionMatrix[1][1]);
  ropeAt = c + ropeNormal * r;
  vLay = vec3(t * distance(a, b), strand.y, strand.z);
  vWetLine = c.y;
}`)
      .replace('#include <beginnormal_vertex>', 'layRope();\nvec3 objectNormal = ropeNormal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = ropeAt;');
    // Three strands laid round each other, seen as slanting grooves until they get too fine.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLay;\nvarying float vWetLine;')
      .replace('#include <map_fragment>', `float lay = abs(cos(1.5 * vLay.y + vLay.x * 2.9 / vLay.z)), fine = 1.0 - smoothstep(0.25, 0.9, fwidth(vLay.x) / vLay.z);
diffuseColor.rgb *= mix(0.62, 0.30 + 0.62 * sqrt(lay), fine);
diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(0.0, 0.35, vWetLine));`);
  };
  material.customProgramCacheKey = () => 'harbour-lines-2';
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'harbour-lines';
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return mesh;
}

// Foam trailing each moving boat, laid along where it has been.
function createWakes(ctx, routes, macro, ROWS) {
  const COLS = 7, n = routes.length * ROWS * COLS;
  const position = new Float32Array(n * 3), trail = new Float32Array(n * 3), index = [];
  routes.forEach((r, k) => {
    const o = k * ROWS * COLS;
    for (let i = 0; i < ROWS; i++) for (let j = 0; j < COLS; j++) {
      trail.set([i / (ROWS - 1), (j / (COLS - 1)) * 2 - 1, k], (o + i * COLS + j) * 3);
      if (i + 1 < ROWS && j + 1 < COLS) { const a = o + i * COLS + j; index.push(a, a + 1, a + COLS + 1, a, a + COLS + 1, a + COLS); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('trail', new THREE.BufferAttribute(trail, 3));
  g.setIndex(index);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uSun: { value: new THREE.Color() } }]);
  uniforms.tNoise = { value: macro };
  const material = new THREE.ShaderMaterial({
    name: 'harbour-wake', transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide, uniforms,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40,
    vertexShader: /* glsl */`
      attribute vec3 trail;
      varying vec3 vTrail; varying vec2 vPlan;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vTrail = trail; vPlan = position.xz;
        vec4 worldPosition = vec4(position, 1.0);
        vec4 mvPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vTrail; varying vec2 vPlan;
      uniform sampler2D tNoise; uniform vec3 uSun;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        float back = vTrail.x, side = abs(vTrail.y);
        vec4 a = texture2D(tNoise, vPlan / 9.0), b = texture2D(tNoise, vPlan.yx / 3.1);
        float foam = a.g * 0.6 + b.r * 0.5;
        // Two arms peeling off the bow, and churned water down the middle.
        float arms = smoothstep(0.62, 0.86, side) * (1.0 - smoothstep(0.90, 1.0, side)) * (1.0 - back);
        float wash = (1.0 - smoothstep(0.05, 0.34, side * (0.35 + back))) * (1.0 - smoothstep(0.35, 1.0, back));
        float cover = clamp(arms * smoothstep(0.42, 0.72, foam + 0.25 * (1.0 - back)) + wash * smoothstep(0.38, 0.75, foam + 0.2 * (1.0 - back)), 0.0, 1.0) * smoothstep(0.0, 0.03, back);
        gl_FragColor = vec4(vec3(0.60, 0.61, 0.59) * (0.35 + 0.16 * uSun), cover * 0.85);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'harbour-wakes'; mesh.frustumCulled = false; mesh.renderOrder = 902;
  return {
    mesh,
    update(dt, eye, surface) {
      uniforms.uSun.value.copy(ctx.sun.color).multiplyScalar(ctx.sun.intensity);
      let v = 0;
      for (const r of routes) {
        const { boat } = r, reach = 74, pace = Math.hypot(r.rx * Math.sin(r.t), r.rz * Math.cos(r.t));
        for (let i = 0; i < ROWS; i++) {
          const back = (i / (ROWS - 1)) * reach, s = -boat.L * 0.46 + back, t = r.t - s / pace;
          const x = r.cx + r.rx * Math.cos(t), z = r.cz + r.rz * Math.sin(t), h = Math.atan2(-r.rx * Math.sin(t), r.rz * Math.cos(t)), c = Math.cos(h), q = Math.sin(h);
          const w = back < boat.L * 0.5 ? lerp(0.2, boat.B * 0.75, back / (boat.L * 0.5)) : boat.B * 0.75 + (back - boat.L * 0.5) * 0.2;
          for (let j = 0; j < COLS; j++, v++) {
            const o = ((j / (COLS - 1)) * 2 - 1) * w, px = x + c * o, pz = z - q * o;
            position[v * 3] = px; position[v * 3 + 1] = surface(px, pz, eye) + 0.05; position[v * 3 + 2] = pz;
          }
        }
      }
      g.attributes.position.needsUpdate = true;
    },
  };
}
