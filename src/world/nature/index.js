// Trees and undergrowth of the whole circuit. See docs/ARCHITECTURE.md.
import * as THREE from 'three';
import { warmUp } from './bake.js';
import { createLeafAtlas, leafMaterial } from './leaves.js';
import { growTrees } from './trees.js';
import { createImpostors, pictureMaterial } from './impostors.js';
import { createFoliage } from './foliage.js';
import { FIELDS, plantTrees } from './planting.js';
import { curtainGeometry, layLitter, plantUndergrowth, PLANT_GLOW, PLANT_TILES, tuftGeometry, windCover } from './undergrowth.js';
import { createLightNature } from './light.js';
import { groveFloor, placeProps } from './props.js';
import { Bucket, createCells, Order, View } from './stream.js';

const REACH = {
  medium: { detail: [9, 18], cards: [40, 47], far: [360, 440], cast: 95, small: [40, 66] },
  high: { detail: [24, 52], cards: [80, 88], far: [430, 520], cast: 105, small: [55, 95] },
};

const LOW = new Set(['citrus', 'shrub', 'scrub', 'tussock', 'cover', 'susuki']);

export function createNature(ctx) {
  if ((ctx.quality?.detail ?? 3) < 2) return createLightNature(ctx);
  const { renderer, camera, sun, quality } = ctx;
  const timing = {};
  let mark = performance.now();
  const lap = (name) => { const now = performance.now(); timing[name] = Math.round(now - mark); mark = now; };
  const reach = REACH[quality?.tier] ?? REACH.high;

  const object3d = new THREE.Group();
  object3d.name = 'nature';

  const cool = warmUp(renderer, [leafMaterial(), pictureMaterial()]);
  const { variants, kinds } = growTrees();
  lap('grow');
  const props = placeProps(ctx);
  lap('props');
  const planted = plantTrees(ctx, { variants, kinds });
  lap('plant');
  const low = plantUndergrowth(ctx, FIELDS, props.beds);
  low.tufts.push(...windCover(ctx, 1.15));
  lap('undergrowth');
  const leaves = createLeafAtlas(renderer);
  lap('leaves');
  const impostors = createImpostors(renderer, variants, leaves);
  cool();
  lap('pictures');
  const foliage = createFoliage({ leaves, impostors, sun, tiles: PLANT_TILES, glow: PLANT_GLOW });
  const { uniforms } = foliage;
  uniforms.uRange.value.set(...reach.detail, ...reach.cards);
  uniforms.uFar.value.set(...reach.far);
  uniforms.uSmall.value.set(...reach.small);

  // Nearest to the sun first: most of a wood is then rejected early in the shadow maps.
  const { x: sx, y: sy, z: sz } = sun.direction, sunward = (x, y, z) => x * sx + y * sy + z * sz;
  planted.trees.sort((a, b) => sunward(b[0], b[1], b[2]) - sunward(a[0], a[1], a[2]));
  const cells = createCells(planted.trees, 36, (t) => { const v = variants[t[7]]; return [v.radius * t[3], v.height * t[3] * t[5]]; });
  const order = new Order(cells, 24), view = new View();
  const { data, start, ball, reach: size } = cells;
  const depthOf = (c) => sunward(ball[c * 4], ball[c * 4 + 1], ball[c * 4 + 2]);
  const bySun = Int32Array.from(Array.from({ length: cells.count }, (_, c) => c).sort((a, b) => depthOf(b) - depthOf(a)));
  const quad = new THREE.PlaneGeometry(2, 2);
  // Low plants hide little of each other: one draw a kind, without the depth pass before it
  // and without a shorter version.
  const full = variants.map((v) => (LOW.has(v.kind) ? new Bucket(v.geometry, foliage.low, 2600) : new Bucket(v.geometry, foliage.tree, 260)));
  const plain = variants.map((v, i) => (LOW.has(v.kind) ? full[i] : new Bucket(v.geometry, foliage.tree, 900, { indices: v.simple })));
  const far = new Bucket(quad, foliage.card, 12000);
  // Everything around the car, for shadows, mirrors and the reflection probe only.
  const round = new Bucket(quad, foliage.card, 5000, { layer: 0 });
  for (const b of new Set([...full, ...plain, far, round])) object3d.add(b.mesh);
  for (const b of new Set([...full, ...plain])) if (b.mesh.material === foliage.tree) object3d.add(b.twin(foliage.treeDepth));
  plain.forEach((b, i) => { b.mesh.name = `tree-${i}-simple`; });
  full.forEach((b, i) => { b.mesh.name = `tree-${i}`; });
  far.mesh.name = 'trees-far';
  round.mesh.name = 'trees-round';
  round.mesh.castShadow = true;
  round.mesh.customDepthMaterial = foliage.shade;
  round.mesh.onBeforeRender = (r, s, eye) => { round.mesh.geometry.instanceCount = eye === camera ? 0 : round.count; };
  round.mesh.onAfterRender = () => { round.mesh.geometry.instanceCount = round.count; };
  // Undergrowth: tufts and hanging curtains.
  const plots = [[low.tufts, tuftGeometry(), 9000], [low.curtains, curtainGeometry(), 700]].map(([rows, geometry, capacity], i) => {
    const list = createCells(rows, 13, (t) => [t[4], t[5]]), bucket = new Bucket(geometry, foliage.small, capacity);
    bucket.mesh.name = i ? 'ivy' : 'undergrowth';
    object3d.add(bucket.mesh);
    return { list, bucket, order: new Order(list, 5) };
  });
  const litter = layLitter(ctx, foliage.litter, planted.trees.filter((t) => ['persimmon', 'cherry'].includes(variants[t[7]].kind)).map((t) => [t[0], t[2], variants[t[7]].radius]));
  litter.layers.set(1);
  object3d.add(litter, props.object3d, groveFloor(ctx, props.paths));
  lap('buffers');

  const inner = reach.cast * 0.45, detailTo = reach.detail[1] + 3, cardsFrom = reach.cards[0] - 3, cardsTo = reach.cards[1] + 3;
  const lowly = variants.map((v) => LOW.has(v.kind));
  function pick() {
    for (const b of full) b.count = 0;
    for (const b of plain) b.count = 0;
    far.count = round.count = 0;
    const n = order.sort(view, reach.far[1]);
    for (let i = 0; i < n; i++) {
      const c = order.list[i], o = c * 4, away = order.away[c], r = ball[o + 3];
      const seen = view.test(ball[o], ball[o + 1], ball[o + 2], r, away);
      if (seen < 0) continue;
      for (let k = start[c], e = start[c + 1]; k < e; k++) {
        const q = k * 8, x = data[q], y = data[q + 1], z = data[q + 2], v = data[q + 7];
        const dx = x - view.x, dy = y - view.y, dz = z - view.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const card = impostors.has[v], deep = data[q + 6] > 13.5; // surrounded on all sides
        const e2 = deep ? d * 1.5 : d; // as in the shader
        if (e2 < cardsTo) {
          if (seen === 0 && view.test(x, y + size[k], z, size[k] * 1.25, d) < 0) continue;
          if (e2 < detailTo && full[v].put(data, k)) { /* near */ } else plain[v].put(data, k);
        }
        if (e2 > cardsFrom && card) far.put(data, k);
      }
    }
    // Shadows and reflections. Inside a wood every second tree is enough, and only close by.
    for (let i = 0; i < bySun.length; i++) {
      const c = bySun[i];
      if (order.away[c] - ball[c * 4 + 3] > reach.cast) continue;
      for (let k = start[c], e = start[c + 1]; k < e; k++) {
        const q = k * 8, deep = data[q + 6] > 13.5, to = deep || lowly[data[q + 7]] ? inner : reach.cast;
        if ((deep && k % 3) || !impostors.has[data[q + 7]]) continue;
        if ((data[q] - view.x) ** 2 + (data[q + 1] - view.y) ** 2 + (data[q + 2] - view.z) ** 2 < to * to) round.put(data, k);
      }
    }
    for (const b of full) b.commit();
    for (const b of plain) b.commit();
    far.commit();
    round.commit();
    for (const { list, bucket, order: near } of plots) {
      bucket.count = 0;
      const m = near.sort(view, reach.small[1]);
      for (let i = 0; i < m; i++) {
        const c = near.list[i], o = c * 4;
        if (view.test(list.ball[o], list.ball[o + 1], list.ball[o + 2], list.ball[o + 3], near.away[c]) < 0) continue;
        for (let k = list.start[c], e = list.start[c + 1]; k < e; k++) bucket.put(list.data, k);
      }
      bucket.commit();
    }
  }

  // The car drags air along; three spots behind it keep shaking for a moment. The
  // last one fades out completely before it is dropped.
  const wake = uniforms.uWake.value, force = [0, 0, 0, 0];
  let since = 0;
  function blow(dt, state) {
    const p = state?.position;
    if (!p) return;
    const speed = Math.abs(state.speed ?? 0), fade = Math.exp(-dt * 1.7), gap = Math.max(3.5, speed * 0.22);
    for (let i = 1; i < 4; i++) force[i] *= fade;
    since += speed * dt;
    if (since > gap) {
      since = 0;
      for (let i = 3; i > 0; i--) { wake[i].copy(wake[i - 1]); force[i] = force[i - 1]; }
    }
    force[0] = Math.min(1.1, speed / 26);
    wake[0].set(p.x, p.y, p.z, 0);
    for (let i = 0; i < 4; i++) wake[i].w = force[i];
    wake[3].w *= 1 - since / gap;
  }

  const stats = {
    timing, trees: cells.total, tufts: low.tufts.length, curtains: low.curtains.length, nearRoad: planted.near, cells: cells.count, variants: variants.length,
    textureMB: +((leaves.bytes + impostors.bytes) / 1048576).toFixed(1),
    get drawn() {
      const sum = (l) => l.reduce((s, b) => s + b.count, 0);
      return { full: sum(full), simple: sum(plain.filter((b, i) => b !== full[i])), far: far.count, round: round.count, tufts: plots[0].bucket.count, curtains: plots[1].bucket.count };
    },
  };

  const nature = {
    object3d, stats, uniforms,
    frozen: false, // development: leave the draw lists as they are
    update(dt, state) {
      uniforms.uTime.value += dt;
      blow(dt, state);
      if (!nature.frozen && view.moved(camera, 2, 0.9994)) pick();
    },
    dispose() {
      leaves.dispose();
      impostors.dispose();
      foliage.dispose();
      object3d.traverse((m) => m.geometry?.dispose());
    },
  };
  return nature;
}
