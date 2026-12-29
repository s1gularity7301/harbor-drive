// Trees and undergrowth for weak computers (tiers low and lite). The same planting as in
// the better tiers, thinner and with larger trees, but every plant is one painted card
// that turns to the eye, cut to six corners. In low the nearest trees are built from a
// trunk and a few boughs. Light, shade and haze are worked out at the corners.
import * as THREE from 'three';
import { liteMaterial } from '../../fx/lite.js';
import { TAU } from '../../core/math.js';
import { paintPlants } from './paint.js';
import { FIELDS, plantTrees } from './planting.js';
import { groveFloor, placeProps } from './props.js';
import { Bucket, createCells, Order, View } from './stream.js';
import { plantUndergrowth, TILES, windCover } from './undergrowth.js';

// Measures of the trees in trees.js, in the same order, and the picture that shows each:
// [kind, height, radius, crown base, picture, shape close by, plan as in trees.js].
const TREES = [
  ['cedar', 18.1, 3, 4.5, 'cedar', 'spire', [17.2, 2.7, 3.2]], ['cedar', 20.7, 2.8, 8.7, 'cedar', 'spire', [18.9, 2.5, 7]], ['cedar', 13.2, 3, 0.4, 'cedarEdge', 'spireLow', [13.5, 2.5, 0]],
  ['cypress', 15.2, 2.8, 2.2, 'cedarEdge', 'spireLow', [15.7, 2.7, 1.7]], ['cypress', 16.8, 2.6, 6.1, 'cedar', 'spire', [16.8, 2.3, 5.5]],
  ['broad', 10.7, 5.6, 3.1, 'shii', 'round'], ['broad', 12.4, 4.9, 4.3, 'shiiTall', 'round'], ['broad', 9.1, 5, 2, 'shii', 'round'], ['broad', 11, 5.4, 3.8, 'konara', 'round'], ['broad', 6.3, 3.6, 1, 'konaraLow', 'round'],
  ['pine', 9.6, 6, 3.3, 'pine', 'lean', [9.1, 5.6, 3.3]], ['pine', 13.1, 5.3, 6.4, 'pineTall', 'tall', [11, 5, 4.1]], ['pine', 7, 6.4, 2, 'pineLow', 'lean', [6.6, 5.9, 1.9]],
  ['bamboo', 10.8, 3.8, 3.3, 'bamboo'], ['bamboo', 8.9, 3.2, 2.6, 'bamboo'], ['citrus', 2.8, 1.75, 0.4, 'citrus'], ['citrus', 2.6, 1.55, 0.4, 'citrus'],
  ['camphor', 17.7, 11.5, 4.5, 'camphor'], ['persimmon', 5.5, 2.9, 1.7, 'persimmon'], ['cherry', 6.5, 4, 1.7, 'cherry'],
  ['shrub', 1.9, 1.3, 0.2, 'shrub'], ['shrub', 1.5, 1.4, 0, 'shrub'], ['dome', 7.2, 6.2, 0.8, 'dome', 'round'], ['dome', 5.3, 5.2, 0, 'domeLow', 'round'],
  ['scrub', 1.3, 2.1, 0, 'scrub'], ['scrub', 1, 1.8, 0, 'scrub'], ['maple', 7.1, 4.3, 1.2, 'maple'], ['ginkgo', 12.4, 3.9, 2.5, 'ginkgo'],
  ['tussock', 1.0, 1.35, 0, 'tall'],
  ['pine', 10.3, 5.8, 2.9, 'pineTwin', 'lean'], ['pine', 6.4, 3, 0.7, 'pineYoung', 'young'], ['pine', 10, 6.4, 1.9, 'pineOld', 'old'],
  ['cedar', 19, 3.9, 3.3, 'cedarOld', 'spire'], ['cedar', 6.4, 1.9, 0, 'cedarEdge', 'spireLow'],
  ['cover', 1.3, 2, 0, 'shrub'], ['cover', 1.3, 2, 0, 'tall'], ['susuki', 1.9, 1.5, 0, 'pampas'],
];
const SHRUB = TREES.findIndex((t) => t[0] === 'scrub');
const SMALL = { turf: 'turf', grass: 'grass', weed: 'weed', fern: 'fern', sasa: 'fern', kudzu: 'weed', shii: 'shrub', scrub: 'scrub', maple: 'maple', pampas: 'pampas', goldenrod: 'goldenrod', cosmos: 'goldenrod', lily: 'weed', reed: 'reed' };
// lite paints fewer pictures; these stand in for the others.
const PLAIN = { shiiTall: 'shii', konaraLow: 'konara', domeLow: 'dome', pineTwin: 'pine', cedarOld: 'cedar', tall: 'grass' };
const BOUGH = { shii: 'boughRound', shiiTall: 'boughRound', konara: 'boughGold', konaraLow: 'boughGold', dome: 'boughRound', domeLow: 'boughRound', cedar: 'boughCedar', cedarEdge: 'boughCedar', cedarOld: 'boughCedar', pine: 'boughPine', pineTall: 'boughPine', pineLow: 'boughPine', pineTwin: 'boughPine', pineYoung: 'boughPine', pineOld: 'boughPine' };
const SHAPES = ['round', 'spire', 'spireLow', 'lean', 'tall', 'young', 'old'];
const TIER = {
  lite: { trees: 600, near: 0, small: 95, step: 2, sparse: 1.6, bulk: 1.55, cards: 2200, tufts: 700, cast: 95, density: 0.15, cover: 3, paint: 0.75 },
  low: { trees: 510, near: 42, small: 150, step: 2.5, sparse: 1.28, bulk: 1.3, cards: 5200, tufts: 2200, cast: 95, density: 0.38, cover: 2.2, paint: 1 },
};

// Pines close by: rings of the stem [x, y, z, radius], and clouds [x, y, z, half width], the
// same as in their pictures but standing in the round. Each hangs on a limb of its own.
const PINES = {
  lean: { stem: [[-0.3, -0.03, 0, 0.05], [-0.26, 0.14, 0.03, 0.036], [-0.08, 0.34, 0, 0.03], [0.08, 0.54, -0.04, 0.024], [0.2, 0.84, 0, 0.01]], high: 0.125,
    pads: [[-0.62, 0.44, 0.24, 0.34], [0.62, 0.46, -0.26, 0.34], [0.1, 0.5, 0.58, 0.32], [-0.14, 0.54, -0.52, 0.34], [-0.42, 0.66, -0.12, 0.34], [0.56, 0.68, 0.3, 0.32], [0.08, 0.7, 0.3, 0.32], [0.16, 0.72, -0.36, 0.32], [-0.1, 0.8, 0, 0.32], [0.46, 0.82, -0.08, 0.32], [0.2, 0.89, 0.04, 0.32]] },
  tall: { stem: [[-0.1, -0.02, 0, 0.055], [-0.1, 0.2, 0.03, 0.036], [-0.02, 0.42, 0, 0.032], [0.06, 0.64, -0.03, 0.025], [0.12, 0.88, 0, 0.01]], high: 0.105,
    pads: [[-0.6, 0.57, 0.2, 0.38], [0.6, 0.58, -0.2, 0.38], [0.14, 0.62, 0.6, 0.36], [-0.1, 0.64, -0.58, 0.36], [-0.5, 0.75, -0.16, 0.38], [0.56, 0.78, 0.24, 0.34], [0.02, 0.78, 0.34, 0.36], [0.16, 0.8, -0.34, 0.34], [-0.2, 0.89, 0.02, 0.36], [0.32, 0.9, 0, 0.36]] },
  young: { stem: [[-0.04, -0.02, 0, 0.05], [0.02, 0.3, 0.02, 0.036], [-0.02, 0.6, 0, 0.024], [0.04, 0.9, 0, 0.01]], high: 0.12,
    pads: [[-0.44, 0.2, 0.2, 0.46], [0.46, 0.24, -0.16, 0.46], [0.06, 0.28, 0.48, 0.44], [-0.08, 0.32, -0.46, 0.44], [-0.38, 0.44, -0.12, 0.42], [0.4, 0.48, 0.14, 0.42], [0, 0.52, 0.36, 0.4], [0.06, 0.58, -0.32, 0.4], [-0.26, 0.67, 0.04, 0.36], [0.28, 0.7, -0.04, 0.36], [0, 0.8, 0.04, 0.34], [0.04, 0.9, 0, 0.24]] },
  old: { stem: [[-0.1, -0.03, 0, 0.075], [-0.02, 0.14, 0.03, 0.054], [-0.1, 0.3, 0, 0.046], [0.04, 0.5, -0.04, 0.036], [0.02, 0.68, 0, 0.026], [0.14, 0.88, 0, 0.01]], high: 0.12,
    pads: [[-0.7, 0.32, 0.18, 0.3], [0.7, 0.34, -0.14, 0.32], [0.08, 0.38, 0.66, 0.32], [-0.2, 0.42, -0.62, 0.32], [-0.36, 0.46, 0.34, 0.28], [0.36, 0.5, 0.36, 0.3], [0.32, 0.56, -0.5, 0.32], [-0.6, 0.62, -0.1, 0.32], [0.64, 0.64, 0.06, 0.32], [-0.18, 0.72, 0.26, 0.34], [-0.06, 0.74, -0.3, 0.34], [0.36, 0.78, 0, 0.34], [0.1, 0.88, 0.02, 0.36]] },
};

// A tree close by in unit measures: a trunk and crossed or fanned boughs.
function shape(kind) {
  const position = [], offset = [], normal = [], uv = [], part = [], index = [];
  const corner = (c, o, n, u, v, p) => { position.push(...c); offset.push(...o); normal.push(...n); uv.push(u, v); part.push(p); return position.length / 3 - 1; };
  // up: how far a ring rises when the boughs come out.
  const trunk = (rings) => {
    let last = null;
    rings.forEach(([x, y, r, up = 0], i) => { const ids = []; for (let k = 0; k <= 5; k++) { const a = (k / 5) * TAU; ids.push(corner([x + Math.cos(a) * r, y, Math.sin(a) * r], [0, up, 0], [Math.cos(a), 0.1, Math.sin(a)], k / 5, (i % 2) * 0.98, 0)); } if (last) for (let k = 0; k < 5; k++) index.push(last[k], ids[k], last[k + 1], last[k + 1], ids[k], ids[k + 1]); last = ids; });
  };
  // Card at c, spanned by half axes a (across) and b (up), its light normal n.
  const card = (c, a, b, n, which = 1) => { const id = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => corner(c, [0, 1, 2].map((q) => a[q] * i + b[q] * j), n, (i + 1) / 2, (j + 1) / 2, which)); index.push(id[0], id[1], id[2], id[0], id[2], id[3]); };
  if (kind === 'round') {
    trunk([[0, -0.04, 0.05], [0.03, 0.55, 0.025], [0.02, 0.55, 0.004, 0.24]]);
    for (let i = 0; i < 15; i++) {
      const t = (i + 0.5) / 15, a = i * 2.39996, r = 0.62 * Math.sqrt(Math.max(0.05, 1 - Math.pow(t, 2.6))) * (i % 3 === 0 ? 0.55 : 1), y = 0.36 + 0.48 * t, f = a + 0.5 * Math.sin(i * 7), w = 0.4 + 0.06 * Math.sin(i * 5);
      // Clusters of leaves turn to the eye: edge on they would be long blades.
      card([Math.cos(a) * r, y, Math.sin(a) * r], [w * (0.86 + 0.14 * Math.sin(f)), 0.02 * Math.sin(f * 3), 0], [0.05 * Math.sin(f * 2), 0.17, 0], [Math.cos(a) * 0.8, 0.25 + 0.7 * t, Math.sin(a) * 0.8], 3);
    }
  } else if (kind.startsWith('spire')) {
    const foot = kind === 'spire' ? 0.42 : 0.1, n = kind === 'spire' ? 15 : 20;
    trunk([[0, -0.02, 0.1], [0, 0.4, 0.06], [0, 0.4, 0.004, 0.36]]);
    // The painted crown twice crosswise for the body, then heavy boughs hanging all round.
    for (const a of [0.4, 1.97]) card([0, 0.5, 0], [Math.cos(a) * 0.86, 0, Math.sin(a) * 0.86], [0, 0.5, 0], [-Math.sin(a) * 0.3, 0.5, Math.cos(a) * 0.3], 2);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.4) / n, a = i * 2.39996 + 0.6 * Math.sin(i * 5.1), r = 0.94 * Math.pow(1 - t, 0.6) * (0.8 + 0.24 * Math.sin(i * 2.7)), w = 0.3 * r + 0.2;
      card([Math.cos(a) * r * 0.72, foot + (0.94 - foot) * t - 0.02, Math.sin(a) * r * 0.72], [w, 0, 0], [0, 0.034 + 0.07 * w, 0], [Math.cos(a), 0.3 + 0.5 * t, Math.sin(a)], 3);
    }
  } else {
    const { stem, pads, high } = PINES[kind], along = (y) => { let i = 1; while (i < stem.length - 1 && stem[i][1] < y) i++; const p = stem[i - 1], q = stem[i], k = Math.min(1, (y - p[1]) / (q[1] - p[1])); return p.map((v, j) => v + (q[j] - v) * k); };
    // Limbs and stem alike: rings of four or six corners lying across the way they go.
    const tube = (points, n) => {
      let last = null;
      points.forEach(([x, y, z, r], i) => {
        const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], dy = (b[1] - a[1]) * 1.6, flat = Math.hypot(dx, dz) || 1e-6, l = Math.hypot(flat, dy);
        const s = [-dz / flat, 0, dx / flat], u = [(-dx / flat) * (dy / l), flat / l, (-dz / flat) * (dy / l)], ids = [];
        for (let k = 0; k <= n; k++) { const e = (k / n) * TAU, c = Math.cos(e), q = Math.sin(e), m = [0, 1, 2].map((v) => s[v] * c + u[v] * q); ids.push(corner([x + m[0] * r, y + m[1] * r * 0.65, z + m[2] * r], [0, 0, 0], m, k / n, (i % 2) * 0.98, 0)); }
        if (last) for (let k = 0; k < n; k++) index.push(last[k], ids[k], last[k + 1], last[k + 1], ids[k], ids[k + 1]);
        last = ids;
      });
    };
    tube(stem, 6);
    for (const [x, y, z, w] of pads) {
      const s = along(Math.max(0.12, y - 0.07 - 0.12 * Math.hypot(x, z))), dx = x - s[0], dz = z - s[2];
      if (Math.hypot(dx, dz) > 0.2) tube([[s[0], s[1], s[2], 0.016], [s[0] + dx * 0.5, s[1] + (y - s[1]) * 0.25, s[2] + dz * 0.5, 0.012], [x, y - high * 0.45, z, 0.006]], 3);
      card([x, y, z], [w * 1.22, 0, 0], [0, high * (w / 0.34) * 1.12, 0], [x * 0.7, 0.8, z * 0.7], 3);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, array, n] of [['position', position, 3], ['offset', offset, 3], ['normal', normal, 3], ['uv', uv, 2], ['part', part, 1]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(array), n));
  g.setIndex(index);
  return g;
}

const TINT = /* glsl */`
  vec3 tintOf(float t) { return vec3(0.68, 0.64, 0.5) * mix(vec3(0.84, 0.93, 0.92), vec3(1.14, 1.05, 0.86), t) * (0.88 + 0.24 * fract(t * 7.31)); }`;

export function createLightNature(ctx) {
  const { camera, sun, quality } = ctx, tier = TIER[quality.tier] ?? TIER.low, timing = {};
  let mark = performance.now();
  const lap = (name) => { const now = performance.now(); timing[name] = Math.round(now - mark); mark = now; };
  const reach = quality.reach ?? 0.5, treesTo = tier.trees * reach, smallTo = tier.small * reach;
  const object3d = new THREE.Group();
  object3d.name = 'nature';

  const plain = (name) => (tier.near ? name : PLAIN[name] ?? name);
  const boughs = tier.near ? ['bark', ...new Set(Object.values(BOUGH))] : [];
  const names = [...new Set([...TREES.map((t) => t[4]), ...Object.values(SMALL), 'tall', 'ivy', ...boughs].map(plain))];
  const art = paintPlants(names, { scale: tier.paint });
  lap('pictures');

  const kinds = {}, variants = TREES.map(([kind, height, radius, crown, , , plan], id) => { (kinds[kind] ??= []).push(id); return { id, kind, height, radius, crown, plan }; });
  const props = placeProps(ctx);
  lap('props');
  const planted = plantTrees(ctx, { variants, kinds }, { sparse: tier.sparse, far: treesTo + 25 });
  lap('plant');
  const low = plantUndergrowth(ctx, FIELDS, props.beds, tier.density);
  lap('undergrowth');

  // Every plant as [x, y, z, sun, half width, height, tint + 2 * crowding, picture]; a
  // quarter on top of the picture: it has no other shape close by and stays a card.
  const pictureOf = new Map(names.map((name, i) => [name, i]));
  const trees = planted.trees.map(([x, y, z, size, , stretch, tone, v]) => [x, y, z, 1, variants[v].radius * size * 0.96, variants[v].height * size * stretch, tone, pictureOf.get(plain(TREES[v][4])) + (TREES[v][5] ? 0 : 0.25), v]);
  // The slope by the bay is in view from far off: its cover goes with the trees.
  for (const [x, y, z, , w, h, , t] of windCover(ctx, tier.cover)) trees.push([x, y - 0.03, z, 1, w * 0.62 * tier.bulk, h, t % 1, pictureOf.get(plain(SMALL[TILES[Math.floor(t)]])) + 0.25, SHRUB]);
  const tufts = [];
  for (const [x, y, z, , w, h, , t] of low.tufts) {
    const tile = TILES[Math.floor(t)], name = tile === 'grass' && h > 0.85 ? 'tall' : SMALL[tile];
    if (name) tufts.push([x, y - 0.06, z, 1, w * 0.62 * tier.bulk, h * (1 + (tier.bulk - 1) * 0.4), Math.min(0.99, t % 1), pictureOf.get(plain(name))]);
  }
  const shapes = TREES.map((t) => t[5]);

  // Shared by all cards: where each picture lies and its six corners.
  const uniforms = {
    uTime: { value: 0 },
    uPic: { value: names.map((name) => new THREE.Vector4(...art.pictures[name].rect)) },
    uHull: { value: names.flatMap((name) => [0, 4, 8].map((i) => new THREE.Vector4(...art.pictures[name].hull.slice(i, i + 4)))) },
  };
  const PARS = /* glsl */`
    attribute vec4 rootAt, trait;
    uniform float uTime;
    uniform vec2 uFar;
    uniform vec3 uNear;
    uniform vec4 uPic[${names.length}], uHull[${names.length * 3}];
    ${TINT}
    vec2 sway(vec3 root, float h) { return vec2(0.86, -0.51) * (h * h * (0.5 + 0.5 * sin(uTime * 1.1 - dot(root.xz, vec2(0.05, -0.03))) + 0.25 * sin(uTime * 2.3 + root.x))); }`;
  const CARD = /* glsl */`
    int pic = int(trait.w + 0.5), c = int(position.x + 0.5);
    vec4 pair = uHull[pic * 3 + c / 2];
    vec2 k = (c & 1) == 0 ? pair.xy : pair.zw;
    spot = uPic[pic].xy + k * uPic[pic].zw;
    vec3 view = cameraPosition - rootAt.xyz;
    float away = length(view.xz), tone = trait.z - 2.0 * floor(trait.z * 0.5), crowd = floor(trait.z * 0.5) / 7.0;
    vec2 dir = view.xz / max(away, 0.01), across = vec2(dir.y, -dir.x);
    // Seen from the other side the picture is the other way round.
    float side = (k.x - 0.5) * 2.0, turn = fract(rootAt.x * 3.7 + rootAt.z * 1.3) > 0.5 ? 1.0 : -1.0;
    // The far edge of the wood sinks into the ground; near trees take over from the card.
    float size = 1.0 - smoothstep(uFar.x, uFar.y, away);
    if (fract(trait.w) < 0.1) size *= mix(1.0, smoothstep(uNear.x, uNear.y, away), uNear.z);
    at = rootAt.xyz + vec3(across.x * side * turn * trait.x, k.y * trait.y, across.y * side * turn * trait.x) * vec3(1.0, size, 1.0);
    at.xz += sway(rootAt.xyz, k.y) * min(0.05 * trait.y, 0.22);
    // A round crown: light comes from the side the sun is on, and through the leaves
    // when the sun stands behind them.
    vec3 round3 = normalize(vec3(dir.x * 0.6 + across.x * side * turn, 0.1 + 0.55 * k.y, dir.y * 0.6 + across.y * side * turn));
    float behind = max(-dot(dir, normalize(ATM_SUN.xz)), 0.0);
    facing = normalize(round3 + ATM_SUN * (0.12 + 0.5 * behind * behind));
    tint *= tintOf(tone) * mix(vec3(1.0), vec3(1.12, 1.06, 0.8), behind * behind);
    float open = mix(1.0, smoothstep(0.05, 0.95, k.y), crowd);
    lit = vec4(rootAt.w * (0.2 + 0.8 * open), ${tier.near ? '0.34 + 0.44' : '0.46 + 0.5'} * open, 0.0, 0.0);`;
  const hull = new THREE.BufferGeometry();
  hull.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0, 4, 0, 0, 5, 0, 0]), 3));
  hull.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(18).fill(0.577), 3));
  hull.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(12), 2));
  hull.setIndex([5, 0, 1, 5, 1, 2, 5, 2, 3, 5, 3, 4]);
  const cardMaterial = (name, far, near) => {
    const m = liteMaterial(ctx, { name, map: art.map, alphaTest: 0.5, pars: PARS, vertex: CARD, uniforms: { ...uniforms, uFar: { value: new THREE.Vector2(far * 0.86, far) }, uNear: { value: new THREE.Vector3(near - 9, near - 4, near ? 1 : 0) } } });
    m.side = THREE.DoubleSide;
    return m;
  };

  const cells = createCells(trees, 32, (t) => [t[4], t[5]]), order = new Order(cells, 16), view = new View();
  const { data, start, ball, reach: size } = cells;
  // The variant travels outside the eight numbers that the card needs.
  const variantOf = Uint8Array.from(cells.sorted, (t) => t[8]);
  const cards = new Bucket(hull, cardMaterial('tree-card', treesTo, tier.near), tier.cards);
  // Before the ground and the houses: what trees hide then costs nothing, which on the
  // processor saves more than the trees themselves take.
  cards.mesh.name = 'trees'; cards.mesh.renderOrder = -2;
  const plots = createCells(tufts, 14, (t) => [t[4], t[5]]), plotOrder = new Order(plots, 6);
  const small = new Bucket(hull, cardMaterial('tuft-card', smallTo, 0), tier.tufts);
  small.mesh.name = 'undergrowth'; small.mesh.renderOrder = -3;
  object3d.add(cards.mesh, small.mesh);

  // Trees close by.
  const close = {};
  if (tier.near) {
    const rect = (name) => new THREE.Vector4(...art.pictures[name].rect);
    const extra = { uBark: { value: rect('bark') }, uBough: { value: names.map((name) => rect(BOUGH[name] ?? 'boughRound')) }, uNear: { value: new THREE.Vector3(tier.near - 4.5, tier.near, 1) } };
    const material = liteMaterial(ctx, {
      name: 'tree-near', map: art.map, alphaTest: 0.5, uniforms: { ...uniforms, ...extra, uFar: { value: new THREE.Vector2(1, 2) } },
      pars: `${PARS}\nattribute vec3 offset; attribute float part; uniform vec4 uBark, uBough[${names.length}];`,
      vertex: /* glsl */`
        vec4 tile = part < 0.5 ? uBark : part > 1.5 && part < 2.5 ? uPic[int(trait.w + 0.5)] : uBough[int(trait.w + 0.5)];
        spot = tile.xy + (uv * 0.96 + 0.02) * tile.zw;
        float turn = fract(rootAt.x * 0.37 + rootAt.z * 0.73) * 6.2832, yc = cos(turn), ys = sin(turn);
        float away = distance(cameraPosition.xz, rootAt.xz), tone = trait.z - 2.0 * floor(trait.z * 0.5), crowd = floor(trait.z * 0.5) / 7.0;
        // The boughs are all there before the card behind them begins to sink.
        vec3 spread = offset * (1.0 - smoothstep(uNear.x, uNear.y, away)), p = position + (part > 2.5 ? vec3(0.0) : spread), n = normal;
        p.xz = mat2(yc, -ys, ys, yc) * p.xz; n.xz = mat2(yc, -ys, ys, yc) * n.xz;
        vec2 dir = (cameraPosition.xz - rootAt.xz) / max(away, 0.01), own = cameraPosition.xz - rootAt.xz - p.xz * trait.x;
        if (part > 2.5) { own /= max(length(own), 0.01); p += vec3(own.y * spread.x, spread.y, -own.x * spread.x); }
        at = rootAt.xyz + p * vec3(trait.x, trait.y, trait.x);
        at.xz += sway(rootAt.xyz, p.y) * min(0.05 * trait.y, 0.22);
        float behind = max(-dot(normalize(cameraPosition - rootAt.xyz), ATM_SUN), 0.0);
        // Mostly the light of the flat card that stood here a moment ago.
        vec3 round3 = normalize(vec3(dir.x * 0.6 + p.x, 0.1 + 0.55 * p.y, dir.y * 0.6 + p.z));
        facing = part < 0.5 ? n : normalize(mix(normalize(n), round3, part > 1.5 && part < 2.5 ? 1.0 : 0.6) + ATM_SUN * (0.12 + 0.5 * behind * behind));
        tint *= part < 0.5 ? vec3(1.0) : tintOf(tone) * mix(vec3(1.0), vec3(1.12, 1.06, 0.8), behind * behind);
        float open = mix(1.0, smoothstep(0.0, 0.9, p.y), crowd);
        lit = vec4(0.2 + 0.8 * open, 0.34 + 0.44 * open, 0.0, 0.0);`,
    });
    material.side = THREE.DoubleSide;
    for (const kind of SHAPES) {
      const bucket = close[kind] = new Bucket(shape(kind), material, 420);
      bucket.mesh.name = `near-${kind}`; bucket.mesh.renderOrder = -4;
      object3d.add(bucket.mesh);
    }
  }

  // Shadows of all this are drawn once at load, from cards that face the sun.
  const round = new Bucket(hull, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 4000, { layer: 0 });
  const shade = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  shade.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { cardMap: { value: art.map }, uSun: { value: sun.direction.clone().normalize() } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 rootAt, trait; uniform vec3 uSun; uniform vec4 uPic[${names.length}], uHull[${names.length * 3}]; varying vec2 vSpot;`)
      .replace('#include <begin_vertex>', /* glsl */`
        int pic = int(trait.w + 0.5), c = int(position.x + 0.5);
        vec4 pair = uHull[pic * 3 + c / 2];
        vec2 k = (c & 1) == 0 ? pair.xy : pair.zw, dir = normalize(uSun.xz);
        vSpot = uPic[pic].xy + k * uPic[pic].zw;
        float side = (k.x - 0.5) * 2.0 * trait.x;
        vec3 transformed = rootAt.xyz + vec3(dir.y * side, k.y * trait.y, -dir.x * side);
        // Pushed back along the light, so that the crown itself stays in the sun.
        transformed -= uSun * (trait.x * 1.1 * smoothstep(0.0, 3.0, k.y * trait.y));`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D cardMap; varying vec2 vSpot;')
      .replace('#include <map_fragment>', 'if (texture2D(cardMap, vSpot).a < 0.5) discard;');
  };
  shade.customProgramCacheKey = () => 'nature-light-shade';
  round.mesh.name = 'trees-round'; round.mesh.castShadow = true; round.mesh.customDepthMaterial = shade;
  object3d.add(round.mesh);
  let casting = true;

  // Ivy hangs still: one mesh for the whole lap.
  if (low.curtains.length) {
    const position = [], normal = [], uv = [], index = [], [u0, v0, du, dv] = art.pictures.ivy.rect;
    for (const [x, y, z, yaw, w, h, hang] of low.curtains) {
      // Further out at the foot, because the walls lean back.
      const ox = Math.cos(yaw), oz = Math.sin(yaw), half = w * (tier.near ? 0.72 : 1), rise = -hang - 1, first = position.length / 3, turn = x % 1 > 0.5 ? 1 : -1;
      for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { const out = 0.28 - 0.14 * j; position.push(x - oz * i * half + ox * out, y + 0.1 - (1 - j) * h * 1.15 + i * half * rise, z + ox * i * half + oz * out); normal.push(ox, 0.45, oz); uv.push(u0 + du * (i * turn + 1) * 0.5, v0 + dv * j); }
      index.push(first, first + 2, first + 1, first, first + 3, first + 2);
    }
    const g = new THREE.BufferGeometry();
    for (const [name, array, n] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(array), n));
    g.setIndex(index); g.computeBoundingSphere();
    const m = liteMaterial(ctx, { name: 'ivy', map: art.map, alphaTest: 0.5, color: new THREE.Color(0.68, 0.64, 0.5) });
    m.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'ivy'; mesh.matrixAutoUpdate = false; mesh.layers.set(1);
    object3d.add(mesh);
  }
  object3d.add(props.object3d, groveFloor(ctx, props.paths));
  lap('buffers');

  // lite: how much of the sun each plant gets, once the shadows are known.
  ctx.modules.sky?.onShade?.((shadeAt) => {
    for (let o = 0; o < data.length; o += 8) data[o + 3] = 0.5 * (shadeAt(data[o], data[o + 1] + data[o + 5] * 0.5, data[o + 2]) + shadeAt(data[o], data[o + 1] + data[o + 5] * 0.85, data[o + 2]));
    for (let o = 0, d = plots.data; o < d.length; o += 8) d[o + 3] = shadeAt(d[o], d[o + 1] + Math.max(0.2, d[o + 5] * 0.6), d[o + 2]);
    view.x = 1e9; // pick again
  });

  const nearTo = tier.near;
  function pick() {
    cards.count = 0;
    for (const kind in close) close[kind].count = 0;
    const n = order.sort(view, treesTo);
    for (let i = 0; i < n; i++) {
      const c = order.list[i], o = c * 4, away = order.away[c], r = ball[o + 3], seen = view.test(ball[o], ball[o + 1], ball[o + 2], r, away);
      if (seen < 0) continue;
      const mixed = away - r < nearTo + 2;
      for (let k = start[c], e = start[c + 1]; k < e; k++) {
        if (mixed || seen === 0) {
          const q = k * 8, x = data[q], y = data[q + 1], z = data[q + 2], d = Math.hypot(x - view.x, z - view.z);
          if (seen === 0 && view.test(x, y + size[k], z, size[k] * 1.25, d) < 0) continue;
          const kind = shapes[variantOf[k]];
          if (kind && nearTo && d < nearTo + 2) { close[kind].put(data, k); if (d < nearTo - 11) continue; }
        }
        cards.put(data, k);
      }
    }
    cards.commit();
    for (const kind in close) close[kind].commit();
    small.count = 0;
    const m = plotOrder.sort(view, smallTo);
    for (let i = 0; i < m; i++) {
      const c = plotOrder.list[i], o = c * 4;
      if (view.test(plots.ball[o], plots.ball[o + 1], plots.ball[o + 2], plots.ball[o + 3], plotOrder.away[c]) < 0) continue;
      for (let k = plots.start[c], e = plots.start[c + 1]; k < e; k++) small.put(plots.data, k);
    }
    small.commit();
  }
  // While the sun map is drawn the camera visits the road: all trees round it cast.
  function cast() {
    round.count = 0;
    for (let c = 0; c < cells.count; c++) {
      if (order.away[c] - ball[c * 4 + 3] > tier.cast) continue;
      for (let k = start[c], e = start[c + 1]; k < e; k++) round.put(data, k);
    }
    round.commit();
  }

  const near = Object.values(close);
  const nature = {
    object3d, uniforms, frozen: false,
    stats: {
      timing, trees: cells.total, tufts: tufts.length, curtains: low.curtains.length, nearRoad: planted.near, cells: cells.count, textureMB: +(art.bytes / 1048576).toFixed(1), props: props.triangles,
      get drawn() { return { cards: cards.count, near: near.reduce((s, b) => s + b.count, 0), tufts: small.count, round: round.count }; },
    },
    update(dt) {
      uniforms.uTime.value += dt;
      if (casting && dt > 0) { casting = false; round.mesh.visible = round.mesh.castShadow = false; }
      if (nature.frozen || !view.moved(camera, tier.step, 0.9992)) return;
      pick();
      if (casting) cast();
    },
    dispose() {
      art.map.dispose();
      object3d.traverse((m) => { m.geometry?.dispose(); m.material?.dispose?.(); });
      shade.dispose();
    },
  };
  return nature;
}
