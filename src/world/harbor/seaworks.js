// Everything that stands in the water: breakwaters, light towers, pontoons,
// mooring posts, fenders and growth on the quay wall, and the slipway.
import * as THREE from 'three';
import { addLamp } from '../../fx/lamps.js';
import { clamp, lerp, rng } from '../../core/math.js';
import { Kit, LAYER } from './kit.js';
import { coil } from './fittings.js';
import { BOLLARDS, BOLLARD_Z, DECK, EDGE, INNER, MARK, OUTER, PONTOONS, SLIPWAY } from './layout.js';

const { PLAIN, PAINT, GALV, RUST, WOOD, CONCRETE, ROPE, RUBBER } = LAYER;

// Walk a polyline: positions with heading and mitred offset direction.
function stationsAlong(points, pitch, side) {
  const list = [];
  let run = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, az] = points[i], [bx, bz] = points[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / pitch));
    for (let k = 0; k < n + (i + 2 === points.length ? 1 : 0); k++) list.push({ x: lerp(ax, bx, k / n), z: lerp(az, bz, k / n), s: run + (len * k) / n });
    run += len;
  }
  list.forEach((p, i) => {
    const a = list[Math.max(0, i - 1)], b = list[Math.min(list.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z);
    p.hx = (b.x - a.x) / l; p.hz = (b.z - a.z) / l;
    const c = list[Math.min(list.length - 1, i + 1)], d = list[Math.max(0, i - 1)];
    const la = Math.hypot(c.x - p.x, c.z - p.z) || 1, lb = Math.hypot(p.x - d.x, p.z - d.z) || 1;
    const u = i < list.length - 1 ? [(c.x - p.x) / la, (c.z - p.z) / la] : [p.hx, p.hz];
    const v = i ? [(p.x - d.x) / lb, (p.z - d.z) / lb] : u;
    const mitre = 1 / Math.max(0.5, Math.sqrt((1 + u[0] * v[0] + u[1] * v[1]) / 2));
    // Seaward direction, stretched at corners so the width stays true.
    p.ox = -p.hz * side * mitre; p.oz = p.hx * side * mitre;
  });
  return list;
}

function sweepWall(k, stations, section, tintAt) {
  for (let i = 0; i + 1 < stations.length; i++) {
    const a = stations[i], b = stations[i + 1], gap = 0.02;
    k.use(CONCRETE, tintAt(i), 0.8);
    let v = 0;
    for (let j = 0; j + 1 < section.length; j++) {
      const [d0, y0] = section[j], [d1, y1] = section[j + 1], len = Math.hypot(d1 - d0, y1 - y0);
      const no = -(y1 - y0) / len, ny = (d1 - d0) / len, id = [];
      for (const [p, e] of [[a, gap], [b, -gap]]) {
        const m = Math.hypot(p.ox, p.oz);
        for (const [d, y, w] of [[d0, y0, 0], [d1, y1, len]]) id.push(k.vert(p.x + p.ox * d + p.hx * e, y, p.z + p.oz * d + p.hz * e, (p.ox / m) * no, ny, (p.oz / m) * no, p.s / 3.6, (v + w) / 3.6));
      }
      k.quad(id[0], id[1], id[3], id[2]);
      v += len;
    }
  }
}

// H: height of the gallery. The lamp hangs 1.75 m above it.
function lightTower(k, x, z, y, colour, dark, glass, yaw, H) {
  k.push().move(x, y, z).yaw(yaw);
  k.use(CONCRETE, '#cfccc2', 0.6).lathe([[2.75, 0], [2.75, 0.6, 1], [2.25, 0.65, 1], [2.25, 1.1, 1], [1.62, 1.15]], 24);
  k.use(PAINT, colour, 0.55).lathe([[1.62, 1.15], [1.46, 1.9], [1.06, H - 0.3], [1.16, H - 0.1, 1], [1.85, H + 0.12, 1], [1.85, H + 0.32, 1], [0.9, H + 0.34]], 22);
  // Gallery rail, lantern and its roof.
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; k.post(Math.cos(a) * 1.74, H + 0.3, Math.sin(a) * 1.74, 0.028, 1.05, 5, 0); }
  for (const h of [0.55, 1.05]) k.ring(0, H + 0.3 + h, 0, 1.74, 0.032, 22, 4);
  k.lathe([[0.82, H + 0.32], [0.82, H + 1.05, 1], [0.9, H + 1.05], [0.9, H + 1.12, 1], [0.6, H + 1.12]], 14);
  k.use(PLAIN, glass, 0, 2.6).lathe([[0.62, H + 1.1], [0.66, H + 1.75], [0.62, H + 2.4]], 14);
  k.use(PAINT, dark, 0.5); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; k.post(Math.cos(a) * 0.7, H + 1.1, Math.sin(a) * 0.7, 0.03, 1.32, 4, 0); }
  k.lathe([[0.98, H + 2.36, 1], [0.95, H + 2.5], [0.5, H + 2.95], [0.12, H + 3.12], [0.07, H + 3.9], [0, H + 3.92]], 16);
  k.use(PAINT, dark, 0.7).box(0, 2.1, 1.5, 0.44, 0.95, 0.09).use(GALV, '#ffffff', 0.4).box(0.3, 2.05, 1.6, 0.02, 0.08, 0.03);
  k.use(PLAIN, '#232c33', 0); for (const [h, a] of [[4.4, 0.35], [6.7, -0.5]]) { const r = 1.5 - h * 0.045; k.push().yaw(a).box(0, h, r, 0.2, 0.34, 0.05).pop(); }
  k.use(GALV, '#ffffff', 0.5); for (const s of [1, -1]) k.tube([[1.56, 1.2, s * 0.24], [1.12, H - 0.1, s * 0.24]], 0.028, 4);
  for (let h = 1.5; h < H - 0.3; h += 0.42) { const r = 1.56 - (h - 1.2) * (0.44 / (H - 1.3)); k.tube([[r, h, -0.24], [r, h, 0.24]], 0.018, 4); }
  k.use(PLAIN, '#1b2530', 0.1).push().move(0, H + 2.0, -1.25).pitch(-0.7).box(0, 0, 0, 0.55, 0.02, 0.4).pop();
  k.proxy(() => k.post(0, 0, 0, 2.0, H, 7, 1, 1.2).post(0, H, 0, 0.8, 2.8, 5));
  k.pop();
}

// The two lamps, green on the white tower and red on the red one as rules want it: a glow
// that keeps its size in the picture, with a flash every few seconds.
function createLamps(lamps) {
  const n = lamps.length, at = new Float32Array(n * 12), corner = new Float32Array(n * 12), colour = new Float32Array(n * 12), index = [];
  lamps.forEach(([x, y, z, c, phase], i) => { for (let j = 0; j < 4; j++) { at.set([x, y, z], (i * 4 + j) * 3); corner.set([j & 1 ? 1 : -1, j & 2 ? 1 : -1, phase], (i * 4 + j) * 3); colour.set(c, (i * 4 + j) * 3); } index.push(i * 4, i * 4 + 1, i * 4 + 3, i * 4, i * 4 + 3, i * 4 + 2); });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('corner', new THREE.BufferAttribute(corner, 3)); g.setAttribute('tint', new THREE.BufferAttribute(colour, 3)); g.setIndex(index);
  const material = new THREE.ShaderMaterial({
    name: 'harbour-lamps', transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: { time: { value: 0 } },
    vertexShader: /* glsl */`attribute vec3 corner; attribute vec3 tint; uniform float time; varying vec2 vAt; varying vec3 vTint;
      void main() {
        float beat = fract(time / 4.0 + corner.z), flash = 0.16 + smoothstep(0.0, 0.05, beat) * (1.0 - smoothstep(0.12, 0.34, beat));
        vec4 p = viewMatrix * vec4(position, 1.0);
        vAt = corner.xy; vTint = tint * flash;
        p.xy += corner.xy * clamp(-p.z * 0.011, 1.0, 9.0) * (0.55 + 0.45 * flash); p.z += 1.2;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */`varying vec2 vAt; varying vec3 vTint;
      void main() {
        float d = length(vAt), glow = max(0.0, 1.0 - d);
        gl_FragColor = vec4(vTint * (glow * glow * 0.5 + (1.0 - smoothstep(0.10, 0.24, d)) * 2.2), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'harbour-lamps'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 950;
  return mesh;
}

export function buildSeaworks(yard, tetrapods) {
  const { ctx } = yard, { world } = ctx;
  const group = new THREE.Group(), parts = [], lamps = [], { cheap } = yard.tier;
  let glow = null;
  let random;
  const pile = (x, z, y, size) => { if (yard.live) tetrapods.add(x, y, z, size, random); };

  const arm = (points, side, { deck, step, crest, wide, rows, cells, name }) => {
    const stations = stationsAlong(points, cheap ? 20 : 10, side), section = cheap ? [[0, -1.5], [0, deck], [wide, deck], [wide, crest], [wide + 1.2, crest], [wide + 1.7, -1.5]] : [
      [0, -7], [0, deck - 0.12], [0.1, deck], [wide, deck], [wide, step], [wide + 0.55, step], [wide + 0.62, crest], [wide + 1.2, crest + 0.05], [wide + 1.75, -7],
    ];
    const tints = stations.map(() => { return random.pick(['#c9c5b8', '#bfbbaf', '#d0ccc0', '#b8b4a8', '#c6c0b0']); });
    const per = Math.ceil(stations.length / cells);
    for (let c = 0; c < cells; c++) {
      const part = stations.slice(c * per, Math.min(stations.length, (c + 1) * per + 1));
      if (part.length < 2) continue;
      const m = cheap && parts.length ? parts[0][0] : new Kit(1200, cheap ? 'lite' : 'high').marine(1);
      if (yard.live) sweepWall(m, part, section, (i) => tints[c * per + i]);
      if (c === cells - 1) {
        // Round head for the light.
        const e = stations[stations.length - 1], cx = e.x + e.ox * (wide * 0.5 + 0.4) + e.hx * 1.5, cz = e.z + e.oz * (wide * 0.5 + 0.4) + e.hz * 1.5;
        m.use(CONCRETE, '#cbc7ba', 0.7).post(cx, -7, cz, wide * 0.5 + 2.4, 7 + deck + 0.02, 28);
        const H = name === 'outer' ? 10.2 : 8.8;
        lightTower(yard.big(cx), cx, cz, deck, ...(name === 'outer' ? ['#efeee8', '#d8d7d0', '#a9e8c6', 2.4] : ['#c4382b', '#a92f25', '#ff9a86', -2.2]), H);
        if (yard.live) addLamp({ x: cx, y: deck + H + 1.75, z: cz, color: name === 'outer' ? [0.12, 1.0, 0.45] : [1.0, 0.12, 0.07], power: 3, reach: 9, hood: 0, glow: 0, glare: 2.5, sea: true });
        if (yard.live) lamps.push([cx, deck + H + 1.75, cz, name === 'outer' ? [0.35, 2.2, 1.0] : [2.6, 0.32, 0.18], name === 'outer' ? 0 : 0.55]);
        yard.claim(cx, cz, wide * 0.5 + 2.4, wide * 0.5 + 2.4);
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * 6.283, r = wide * 0.5 + 4 + (i % 2) * 1.8, tx = cx + Math.cos(a) * r, tz = cz + Math.sin(a) * r;
          // Not on the side boats come past, nor on top of the wall itself.
          if (Math.cos(a) * -e.hx + Math.sin(a) * -e.hz > 0.75) continue;
          pile(tx, tz, 0.9 - (i % 2) * 0.9 + 0.3 * random(), 2.35);
        }
      }
      if (yard.live && !(cheap && parts.length)) parts.push([m, `breakwater-${name}-${c}`]);
    }
    // Armour against the sea.
    const total = stations[stations.length - 1].s;
    for (let r = 0; r < rows; r++) {
      for (let s = 14 + r * 1.1; s < total - 3; s += 2.35) {
        const i = Math.min(stations.length - 2, stations.findIndex((p, q) => q + 1 < stations.length && stations[q + 1].s > s)), a = stations[Math.max(0, i)], b = stations[Math.max(0, i) + 1];
        const t = clamp((s - a.s) / (b.s - a.s), 0, 1), d = wide + 2.6 + r * 1.75 + (random() - 0.5) * 0.7;
        const x = lerp(a.x, b.x, t) + a.ox * d, z = lerp(a.z, b.z, t) + a.oz * d;
        if (world.terrainHeight(x, z) > 0.6) continue;
        pile(x, z, 1.35 - r * 1.05 + (random() - 0.5) * 0.5, 2.3 + 0.25 * random());
      }
    }
    // Rings, ladders and lamps along the inner side, and somewhere for gulls.
    for (let i = 2; i < stations.length - 1; i++) {
      const p = stations[i], yaw = Math.atan2(-p.ox, -p.oz), k = yard.big(p.x);
      if (i % 3 === 0) k.at(p.x + p.ox * 0.45, deck, p.z + p.oz * 0.45, yaw, () => { k.use(RUST, '#b9a89a', 0.2).lathe([[0.2, 0, 1], [0.2, 0.03, 1], [0.13, 0.05], [0.1, 0.12], [0.1, 0.24], [0.17, 0.3], [0.175, 0.34], [0.14, 0.385], [0, 0.4]], 18); });
      if (i % 5 === 1) k.at(p.x, 0, p.z, yaw, () => {
        k.use(RUST, '#c9b7a5', 0.2).marine(1);
        for (const s of [1, -1]) k.cyl(s * 0.22, -0.5, 0.1, s * 0.22, deck + 0.5, 0.1, 0.025, 0.025, 7, 0);
        for (let q = 0; q < 8; q++) k.cyl(-0.22, -0.2 + q * 0.3, 0.1, 0.22, -0.2 + q * 0.3, 0.1, 0.016, 0.016, 4, 0);
      });
      if (i % 4 === 2) yard.wallMark(MARK.RUST, p.x - p.ox * 0.02, p.z - p.oz * 0.02, yaw, 0.7, 0.4, deck - 0.1);
      const q = stations[i - 1], mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, l = Math.hypot(p.x - q.x, p.z - q.z) / 2;
      const facing = Math.atan2((p.z - q.z) * side, -(p.x - q.x) * side);
      yard.wallMark(MARK.WEED, mx + Math.sin(facing) * 0.03, mz + Math.cos(facing) * 0.03, facing, l, -0.35, 1.1, { colour: '#4c5d24', strength: 1 });
    }
    for (let i = 0; i + 1 < stations.length; i++) {
      const p = stations[i], q = stations[i + 1], d = wide / 2 + 0.8;
      yard.claim((p.x + q.x) / 2 + p.ox * d, (p.z + q.z) / 2 + p.oz * d, d, Math.hypot(p.x - q.x, p.z - q.z) / 2, Math.atan2(q.x - p.x, q.z - p.z), 'breakwater');
    }
    return stations;
  };
  const describe = () => {
    random = rng(911);
    arm(OUTER, 1, { deck: 1.85, step: 2.3, crest: 2.95, wide: 3.8, rows: 2, cells: 3, name: 'outer' });
    arm(INNER, -1, { deck: 1.75, step: 2.15, crest: 2.7, wide: 3.0, rows: 2, cells: 1, name: 'inner' });
    quayWall(yard);
    for (const p of PONTOONS) pontoon(yard, p);
    mooringPosts(yard);
    slipway(yard);
  };
  return {
    group, describe,
    get triangles() { return parts.reduce((n, [k]) => n + k.triangles, 0); },
    build(material) {
      for (const [k, name] of parts) group.add(k.mesh(name, material, { shadow: false, cheap }));
      if (yard.tier.near) group.add(glow = createLamps(lamps));
    },
    update(dt) { if (glow) glow.material.uniforms.time.value += dt; },
  };
}

// Grass that has taken root in the joints between the slabs, where neither wheels nor nets go.
function weeds(yard) {
  const random = rng(808);
  for (let i = 0; i < 150; i++) {
    const along = random() < 0.6, x = along ? random.range(-495, 325) : Math.round(random.range(-98, 64)) * 5, z = along ? random.pick([610, 615, 620, 630, 630]) : random.range(607, 631), k = yard.big(x);
    const blades = 5 + Math.floor(random() * 9), tone = random.pick(['#6f7f3a', '#7f8444', '#5c7030', '#8d8450']), high = random.range(0.05, 0.17);
    if (!k.plain) k.use(PLAIN, tone, 0);
    for (let b = 0; b < blades; b++) {
      const a = random() * 6.283, r = random() * 0.05, lean = random.range(0.2, 0.9), h = high * random.range(0.5, 1), w = random.range(0.003, 0.007);
      if (k.plain) continue;
      // Each blade bends over: a strip that narrows, then its tip.
      k.push().move(x + (along ? r * 2 * Math.cos(a) : 0), DECK, z + (along ? 0 : r * 2 * Math.sin(a))).yaw(a);
      const at = (t, s) => k.vert(s * w * (1 - t), h * (t - 0.35 * lean * t * t), h * lean * t * t, 0, 0.75, 0.66, 0, t), p = [at(0, -1), at(0, 1), at(0.55, 1), at(0.55, -1), at(1, 0)];
      k.quad(p[0], p[1], p[2], p[3]); k.tri(p[3], p[2], p[4]);
      k.pop();
    }
  }
}

function quayWall(yard) {
  if (yard.tier.cheap) for (const x of BOLLARDS) { const k = yard.small(x).use(PAINT, '#33383a', 0.85); if (k.least) k.box(x, DECK + 0.24, BOLLARD_Z, 0.22, 0.24, 0.22, 'Z'); else k.turned(x, DECK, BOLLARD_Z, [[0.2, 0], [0.16, 0.25], [0.26, 0.42], [0, 0.52]], 6); }
  const { x0, x1, gaps } = yard.ctx.world.quay, random = rng(55), face = EDGE + 0.1;
  for (let x = x0 + 5; x < x1; x += 10) yard.wallMark(MARK.WEED, x, face, 0, 5, -0.4, 1.25, { colour: '#4a5b22', strength: 1 });
  const nuts = (k, places, y, z, r = 0.026) => { for (const [px, py] of places) k.push().move(px, py + y, z).pitch(Math.PI / 2).lathe([[r, 0, 1], [r, r * 0.8, 1], [0, r * 0.8]], 6).pop(); };
  for (let x = x0 + 3; x < x1 - 2; x += yard.tier.cheap ? 12 : 6) {
    const k = yard.small(x);
    // Rubber fenders bolted to the face, and what the bolts leave behind.
    if (k.plain) {
      k.use(RUBBER, '#ffffff', 0.35).marine(0.8).open(0.8).box(x, 1.55, EDGE + 0.2, 0.16, 1.05, 0.12, 'z').open(1);
      k.use(RUST, '#ffffff', 0).marine(0.6).box(x, 2.3, EDGE + 0.13, 0.24, 0.05, 0.05, 'z').box(x, 0.85, EDGE + 0.13, 0.24, 0.05, 0.05, 'z');
    } else {
      // Arched section: flat flanges on the wall, legs that lean in, a blunt face worn grey.
      const half = [[0, 0.25], [0.034, 0.25], [0.042, 0.185], [0.19, 0.13], [0.235, 0.115], [0.262, 0.075]];
      k.use(PLAIN, '#2a2b2c', 0.22).marine(0.8).open(0.85).push().move(x, 1.55, EDGE + 0.09).roll(Math.PI / 2).extrude([...half, ...half.map(([z, y]) => [z, -y]).reverse()], 1.05, 0.018, 0.55).pop();
      k.use(PLAIN, '#454544', 0.3).marine(0.8).box(x, 1.55, EDGE + 0.353, 0.052, 0.98, 0.0015, 'xXyYz').open(1);
      const rows = [-0.88, 0, 0.88], at = rows.flatMap((q) => [[x - 0.215, q], [x + 0.215, q]]);
      k.use(RUST, '#c9b8a8', 0.2).marine(0.6); nuts(k, at, 1.55, EDGE + 0.124); for (const [px, py] of at) k.box(px, 1.55 + py, EDGE + 0.126, 0.034, 0.034, 0.003, 'z');
    }
    if (random() < 0.7) yard.wallMark(MARK.RUST, x + random.range(-0.2, 0.2), face + 0.005, 0, random.range(0.25, 0.7), random.range(0.3, 1), 2.55, { strength: random.range(0.5, 1) });
  }
  if (!yard.tier.cheap) for (let x = x0 + 1; x < x1 - 5; x += 5) {
    // Steel angle that saves the edge of the coping, in lengths with a gap between.
    const k = yard.big(x), mid = x + 2.5;
    k.use(GALV, '#b4aea2', 0.85);
    if (k.plain) { k.box(mid, DECK + 0.002, EDGE + 0.045, 2.485, 0.006, 0.05, 'y').box(mid, DECK - 0.045, EDGE + 0.093, 2.485, 0.05, 0.005, 'z'); continue; }
    k.push().move(mid, DECK, EDGE).extrude([[-0.005, -0.004], [-0.005, 0.008], [0.08, 0.008], [0.092, 0.003], [0.098, -0.009], [0.098, -0.095], [0.088, -0.095], [0.088, -0.01]], 2.485).pop();
    const n = Math.round((x - x0 - 1) / 5);
    // Every other bay a mooring ring in the wall, or the mouth of a drain.
    if (n % 4 === 1) {
      const y = 2.12;
      k.use(RUST, '#c2b0a0', 0.2).box(mid + 1, y, EDGE + 0.1, 0.11, 0.11, 0.012, 'z').push().move(mid + 1, y + 0.02, EDGE + 0.12).pitch(Math.PI / 2).lathe([[0.035, 0, 1], [0.035, 0.05], [0.02, 0.065], [0, 0.065]], 10).pop();
      k.push().move(mid + 1, y - 0.1, EDGE + 0.15).pitch(Math.PI / 2 - 0.14).ring(0, 0, 0, 0.115, 0.016, 20, 6).pop(); nuts(k, [[mid + 0.92, 0.08], [mid + 1.08, 0.08], [mid + 0.92, -0.08], [mid + 1.08, -0.08]], y, EDGE + 0.112, 0.016);
      yard.wallMark(MARK.RUST, mid + 1, face + 0.004, 0, 0.17, 1.05, y - 0.05, { strength: 0.9 });
    } else if (n % 4 === 3) {
      const y = 2.3;
      k.use(PLAIN, '#8b8d8c', 0.6).push().move(mid + 1, y, EDGE + 0.06).pitch(Math.PI / 2).lathe([[0.075, 0], [0.075, 0.15, 1], [0.064, 0.15, 1], [0.062, 0.02]], 14).use(PLAIN, '#0d0e0f', 0.2).lathe([[0.063, 0.06], [0, 0.06]], 14).pop();
      yard.wallMark(MARK.WEED, mid + 1, face + 0.004, 0, 0.14, 0.4, 0.75, { colour: '#3f5220', strength: 1 }); yard.wallMark(MARK.RUST, mid + 1, face + 0.004, 0, 0.16, 0.7, y - 0.04, { colour: '#2c2f22', strength: 1 });
    }
  }
  // Feet of the wheel stops, which roadBridge.js draws: a plate bolted down, two ears that hold the concrete.
  if (!yard.tier.cheap) for (let x = -497; x < x1 - 4; x += 5) for (const s of [0.62, 3.38]) {
    const k = yard.big(x + s), z = EDGE - 0.32;
    if (k.plain) break;
    k.use(RUST, '#b9ab9c', 0.2).box(x + s, DECK + 0.006, z, 0.07, 0.006, 0.175, 'y');
    for (const q of [1, -1]) {
      k.push().move(x + s, DECK + 0.05, z + q * 0.11).pitch(q * -0.155).box(0, 0, 0, 0.05, 0.042, 0.004, 'y').pop();
      k.turned(x + s, DECK + 0.012, z + q * 0.148, [[0.017, 0, 1], [0.017, 0.013, 1], [0.009, 0.013, 1], [0.009, 0.026, 1], [0, 0.026]], 6);
    }
  }
  if (!yard.tier.cheap) weeds(yard);
  for (let i = 0; i < BOLLARDS.length; i++) if (i % 5 === 2) {
    const x = BOLLARDS[i] + 3.3, k = yard.small(x), z = EDGE + 0.24;
    k.use(RUST, '#cdbba8', 0.2).marine(0.9);
    if (k.plain) {
      for (const s of [1, -1]) k.cyl(x + s * 0.22, -0.6, EDGE + 0.2, x + s * 0.22, DECK + 0.05, EDGE + 0.2, 0.024, 0.024, 4, 0).cyl(x + s * 0.22, DECK + 0.05, EDGE + 0.2, x + s * 0.22, DECK + 0.02, EDGE - 0.35, 0.024, 0.024, 4, 0);
      for (let q = 0; q < 11; q++) k.cyl(x - 0.22, -0.4 + q * 0.3, EDGE + 0.2, x + 0.22, -0.4 + q * 0.3, EDGE + 0.2, 0.015, 0.015, 4, 0);
      continue;
    }
    // Stringers of flat bar on brackets, rungs let through them, and grips that arch back
    // over the wheel stop to the deck.
    for (const s of [1, -1]) {
      const X = x + s * 0.23;
      k.box(X, (DECK - 0.75) / 2 + 0.05, z, 0.006, (DECK + 0.75) / 2, 0.034);
      for (const y of [-0.3, 0.6, 1.5, 2.4]) k.box(X, y, EDGE + 0.16, 0.03, 0.005, 0.07).box(X, y, EDGE + 0.096, 0.045, 0.05, 0.005, 'z');
      k.tube([[X, DECK - 0.1, z], [X, DECK + 0.3, z], [X, DECK + 0.4, z - 0.05], [X, DECK + 0.43, z - 0.18], [X, DECK + 0.43, EDGE - 0.42], [X, DECK + 0.4, EDGE - 0.54], [X, DECK + 0.3, EDGE - 0.59], [X, DECK, EDGE - 0.59]], 0.018, 7).box(X, DECK + 0.005, EDGE - 0.59, 0.05, 0.006, 0.05, 'y');
    }
    for (let q = 0; q < 12; q++) k.cyl(x - 0.245, -0.45 + q * 0.29, z, x + 0.245, -0.45 + q * 0.29, z, 0.0125, 0.0125, 6, 0);
  }
  // The wheel stops: twice as tall to a car as they look, because physics lets the
  // body pass over anything under 16 cm.
  const { colliders } = yard.ctx.world;
  if (yard.live) for (let x = x0 + 21; x < x1; x += 40) colliders.add({ cx: x, cy: DECK + 0.16, cz: EDGE - 0.32, hx: 20.1, hy: 0.16, hz: 0.12, yaw: 0, kind: 'barrier', dynamic: false });
  // Worn lettering where cars come through the parapet.
  const { rects } = yard.signs;
  for (const [a, b] of gaps) {
    const x = ((a > 4000 ? a - yard.ctx.world.track.length : a) + (b > 4000 ? b - yard.ctx.world.track.length : b)) / 2 - 430;
    yard.mark(MARK.PAINT, x, 612.6, 2.1, 0.9, { colour: '#dcdad0', uv: rects.slow, strength: 0.9 });
    for (const s of [1, -1]) yard.mark(MARK.LINE, x + s * 5.6, 616, 0.07, 6, { colour: '#d9d7cc', strength: 0.8 });
    yard.mark(MARK.LINE, x, 622, 5.6, 0.07, { colour: '#d9d7cc', strength: 0.8 });
  }
  yard.mark(MARK.LINE, (x0 + x1) / 2, 627.8, (x1 - x0) / 2 - 3, 0.075, { colour: '#c9a02c', strength: 0.75 });
}

function pontoon(yard, { x, z0, z1, width }) {
  const k = yard.big(x), y = 0.62, hx = width / 2, mid = (z0 + z1) / 2, half = (z1 - z0) / 2;
  k.use(WOOD, '#e6ddcb', 0.4).push().move(x, y, mid);
  // Planks run across, so turn the texture with them.
  k.yaw(Math.PI / 2).face([-half, 0, hx], [half, 0, hx], [half, 0, -hx], [-half, 0, -hx]).pop();
  k.use(CONCRETE, '#b7b4a9', 0.5).marine(1).box(x, y - 0.42, mid, hx, 0.42, half, 'Yy');
  k.use(RUBBER, '#ffffff', 0.4).box(x, y - 0.1, mid, hx + 0.09, 0.08, half + 0.09, 'y');
  for (let z = z0 + 2; z < z1; z += 4) for (const s of [1, -1]) {
    const c = x + s * (hx - 0.16);
    k.use(GALV, '#ffffff', 0.4);
    if (k.plain) k.box(c, y + 0.05, z, 0.03, 0.05, 0.05).box(c, y + 0.11, z, 0.025, 0.02, 0.16);
    else {
      k.rbox(c, y + 0.008, z, 0.045, 0.008, 0.11, 0.006).post(c, y, z + 0.045, 0.017, 0.1, 8, 0).post(c, y, z - 0.045, 0.017, 0.1, 8, 0).tube([[c, y + 0.13, z - 0.19], [c, y + 0.112, z - 0.1], [c, y + 0.11, z + 0.1], [c, y + 0.13, z + 0.19]], 0.018, 8);
      // Hoops of rubber where boats rub, bolted between the cleats.
      k.use(PLAIN, '#29292a', 0.35).marine(0.6).push().move(x + s * (hx + 0.11), y - 0.16, z + 2).roll(Math.PI / 2).ring(0, 0, 0, 0.21, 0.07, 22, 8).pop();
    }
  }
  for (const z of [z0 + 3, z1 - 1.5]) for (const s of [1, -1]) {
    k.use(PAINT, '#4c5a60', 0.75).marine(1).post(x + s * (hx + 0.32), -3, z, 0.17, 6.1, 18);
    k.use(PLAIN, '#e9e7df', 0.4).turned(x + s * (hx + 0.32), 3.1, z, [[0.2, 0], [0.2, 0.05, 1], [0.05, 0.3], [0, 0.31]], 18);
    const c = x + s * (hx + 0.32);
    k.use(GALV, '#ffffff', 0.5);
    if (k.plain) { k.box(c, y - 0.02, z, 0.25, 0.05, 0.25, 'y'); continue; }
    // Frame round the pile with rollers, so that the float can ride the tide.
    for (const q of [1, -1]) k.box(c, y + 0.03, z + q * 0.29, 0.29, 0.05, 0.025).box(c + q * 0.29, y + 0.03, z, 0.025, 0.05, 0.27, 'zZ').use(PLAIN, '#2b2c2d', 0.3).cyl(c - 0.09, y + 0.03, z + q * 0.215, c + 0.09, y + 0.03, z + q * 0.215, 0.044, 0.044, 10).use(GALV, '#ffffff', 0.5);
  }
  // Power and water posts, a lifebuoy, a hose.
  const small = yard.small(x);
  for (let z = z0 + 7; z < z1 - 2; z += 12) {
    const c = x + hx - 0.25;
    small.use(PAINT, '#e4e6e2', 0.4).rbox(c, y + 0.5, z, 0.12, 0.5, 0.1, 0.02);
    small.use(PLAIN, '#2f7fc0', 0.2).box(c, y + 0.85, z + 0.102, 0.08, 0.06, 0.006);
    if (!small.plain) {
      // Hood, sockets under their flaps, tap with a hose on it, base plate.
      small.use(PLAIN, '#c9ccca', 0.3).rbox(c, y + 1.015, z, 0.14, 0.02, 0.12, 0.012).box(c, y + 0.006, z, 0.16, 0.006, 0.14, 'y').use(PLAIN, '#2b3035', 0.25);
      for (const q of [-0.05, 0.05]) small.rbox(c + q, y + 0.68, z + 0.106, 0.036, 0.045, 0.012, 0.008);
      small.use(GALV, '#e9d9a8', 0.2).tube([[c, y + 0.42, z + 0.09], [c, y + 0.42, z + 0.16], [c, y + 0.38, z + 0.175]], 0.014, 7).box(c, y + 0.45, z + 0.13, 0.035, 0.008, 0.01).use(PLAIN, '#3f8f57', 0.3).tube([[c, y + 0.38, z + 0.175], [c, y + 0.2, z + 0.19], [c - 0.02, y + 0.03, z + 0.28], [c + 0.1, y + 0.02, z + 0.42]], 0.013, 5);
    }
    coil(small, c - 0.05, y, z + 0.5, 0.2, '#3f8f57', 3);
  }
  // Gangway down from the quay.
  const z = EDGE - 0.4, rise = DECK + 0.06 - (y + 0.05), run = z0 + 1.2 - z, len = Math.hypot(rise, run);
  k.push().move(x, DECK + 0.06, z).pitch(Math.atan2(rise, run));
  k.use(GALV, '#ffffff', 0.35).box(0, 0, len / 2, 0.6, 0.035, len / 2);
  // Cleats across the walkway, side channels, wheels at the foot.
  if (!k.plain) {
    for (let q = 0.4; q < len; q += 0.4) k.box(0, 0.042, q, 0.55, 0.007, 0.016, 'yxX');
    for (const s of [1, -1]) k.box(s * 0.615, 0.015, len / 2, 0.012, 0.075, len / 2).push().move(s * 0.5, -0.06, len - 0.05).roll(Math.PI / 2).use(PLAIN, '#2b2c2d', 0.3).lathe([[0, -0.03], [0.07, -0.03, 1], [0.07, 0.03, 1], [0, 0.03]], 14).pop().use(GALV, '#ffffff', 0.35);
  }
  for (const s of [1, -1]) {
    k.tube([[s * 0.6, 0.05, 0.1], [s * 0.6, 1.0, 0.1], [s * 0.6, 1.0, len - 0.1], [s * 0.6, 0.05, len - 0.1]], 0.024, 7);
    k.tube([[s * 0.6, 0.52, 0.1], [s * 0.6, 0.52, len - 0.1]], 0.016, 4);
    for (let q = 1.6; q < len; q += 1.6) k.post(s * 0.6, 0, q, 0.018, 1.0, 6, 0);
  }
  k.pop();
  k.proxy(() => k.box(x, y - 0.2, mid, hx, 0.2, half, 'y'));
  yard.claim(x, mid, hx + 0.6, half + 1, 0, 'pontoon');
}

// Steel piles that stern lines go out to.
export const POSTS = [];
for (const [from, to, z] of [[-270, -228, 647.4], [-80, -22, 647], [150, 196, 646], [256, 300, 642.5]]) for (let x = from; x <= to; x += 4.6) POSTS.push([x, z]);

function mooringPosts(yard) {
  POSTS.forEach(([x, z], i) => {
    const k = yard.big(x), top = 2.0 + (i % 3) * 0.17, lean = ((i * 7) % 5 - 2) * 0.03;
    const wood = i % 3 !== 1;
    k.use(wood ? WOOD : PAINT, wood ? '#8d7f6a' : '#5b6266', 0.7).marine(1).cyl(x, -4, z, x + lean, top, z + lean, 0.16, 0.14, 18, 1);
    if (wood && !k.plain) k.use(GALV, '#a9a49a', 0.8).turned(x + lean, top - 0.16, z + lean, [[0.146, 0, 1], [0.151, 0.002, 1], [0.151, 0.07, 1], [0.146, 0.072, 1]], 18);
    if (!wood) k.use(PAINT, '#d8a51c', 0.6).marine(0.4).cyl(x + lean, top - 0.5, z + lean, x + lean, top - 0.1, z + lean, 0.15, 0.15, 18, 0);
    k.use(ROPE, '#c9bf9e', 0.4);
    if (k.plain) k.turned(x + lean * 0.7, top - 0.75, z + lean * 0.7, [[0.15, 0], [0.19, 0.04], [0.16, 0.08], [0.19, 0.12], [0.15, 0.16]], 9);
    else { const p = []; for (let q = 0; q <= 30; q++) { const a = (q / 10) * Math.PI * 2; p.push([x + lean * 0.7 + Math.cos(a) * 0.165, top - 0.75 + q * 0.0045 + 0.004 * Math.sin(a * 1.7), z + lean * 0.7 + Math.sin(a) * 0.165]); } k.tube(p, 0.019, 4); }
  });
}

// The ramp's line, needed before anything is drawn: a boat stands on it.
export function planSlipway(yard) {
  const { world } = yard.ctx, { x, half, z0, z1 } = SLIPWAY;
  // One even grade that clears the beach beneath it.
  const n = 19, ground = [];
  for (let i = 0; i <= n; i++) {
    const z = lerp(z0, z1, i / n);
    let top = -9;
    for (let q = -half - 1; q <= half + 1; q += 1) top = Math.max(top, world.terrainHeight(x + q, z));
    ground.push(top);
  }
  let from = ground[0] + 0.05, slope = -1;
  for (let i = 1; i <= n; i++) slope = Math.max(slope, (ground[i] + 0.05 - from) / (z1 - z0) / (i / n));
  slope = Math.min(slope, -0.1);
  const lift = Math.max(...ground.map((g, i) => g + 0.05 - (from + slope * (z1 - z0) * (i / n))), 0);
  from += lift;
  yard.slip = { yAt: (z) => from + slope * (z - z0), tilt: Math.atan(-slope), from };
}

function slipway(yard) {
  const { x, half, z0, z1 } = SLIPWAY, k = yard.big(x), { yAt, tilt, from } = yard.slip;
  k.use(CONCRETE, '#bdb9ad', 0.7).marine(0.9); // short of 1, so no gulls have sat here
  k.patch(4, 14, (u, v) => [x + lerp(-half, half, u), yAt(lerp(z0, z1, v)), lerp(z0, z1, v)], [half * 2, z1 - z0], true);
  for (const s of [1, -1]) k.patch(1, 10, (u, v) => { const z = lerp(z0 - 0.3, z1, v); return [x + s * (half + u * 0.35), yAt(z) + 0.28 - u * 1.8, z]; }, [2, z1 - z0], s > 0);
  for (const s of [1, -1]) k.patch(1, 10, (u, v) => { const z = lerp(z0 - 0.3, z1, v); return [x + s * (half - 0.28 + u * 0.28), yAt(z) + 0.28, z]; }, [0.3, z1 - z0], true);
  for (const s of [1, -1]) k.patch(1, 10, (u, v) => { const z = lerp(z0 - 0.3, z1, v); return [x + s * (half - 0.28), yAt(z) + 0.28 * u - 0.05, z]; }, [0.3, z1 - z0], s > 0);
  k.use(CONCRETE, '#bdb9ad', 0.6).box(x, from - 0.6, z0 - 0.2, half + 0.3, 0.62, 0.25);
  // Rails on timber sleepers, ending under water.
  for (const track of [-2.6, 2.6]) {
    for (const s of [-0.75, 0.75]) {
      const l = (z1 - z0) / 2 - 1;
      k.use(RUST, '#cdb9a8', 0).marine(0.8).push().move(x + track + s, yAt(z0 + 1) + 0.1, z0 + 1).pitch(tilt);
      // Foot, web and a head polished by the wheels.
      if (k.plain) k.box(0, 0, l, 0.035, 0.06, l);
      else k.box(0, -0.052, l, 0.055, 0.008, l, 'y').box(0, -0.01, l, 0.009, 0.036, l, 'yY').box(0, 0.04, l, 0.032, 0.02, l).use(GALV, '#a8a49c', 0.75).marine(0.8).box(0, 0.0605, l, 0.022, 0.001, l, 'xXy');
      k.pop();
    }
    for (let z = z0 + 1.5; z < z1 - 6; z += 1.6) k.whole(() => k.use(WOOD, '#8b7d69', 0.5).marine(0.9).push().move(x + track, yAt(z) + 0.02, z).pitch(tilt).box(0, 0, 0, 1.05, 0.05, 0.11).pop());
    if (!k.plain) for (let z = z0 + 1.5; z < z1 - 6; z += 1.6) for (const s of [-0.75, 0.75]) for (const q of [1, -1]) k.use(RUST, '#b8a596', 0.2).marine(0.8).push().move(x + track + s + q * 0.06, yAt(z) + 0.075, z).pitch(tilt).box(0, 0, 0, 0.02, 0.012, 0.035, 'y').pop();
  }
  yard.claim(x, (z0 + z1) / 2, half + 0.6, (z1 - z0) / 2 + 1, 0, 'slipway');
}
