// One set of parked vehicles for the whole game, whoever parks them.
//
//   import { parkedCars } from '../props/parked.js';
//   const cars = parkedCars(ctx);                 // always the same set
//   cars.place('truck' | 'van' | 'hatch' | 'wagon' | ..., x, y, z, yaw, { colour: 0 | 1 | 2 });
//
// y is the ground, yaw as everywhere (0 faces +z). `colour` may also be 0xrrggbb. Place
// them while the game is being built. Collider, claimed ground and what lies on a truck's
// bed (floor 0.665, x -0.69..0.69, z -1.65..0.26) stay with the caller.
//
// The shapes come from models.bin, which tools/models/make.mjs bakes. Each has three
// versions: near (instanced: one call for the body, one for the panes, per type), far and
// least, which sit in one plain mesh drawn with one call. The weak tiers never load a
// near one or a detail picture. What the sun sees is the least version, a few vehicles at a time.
// The set hangs in the scene, or in the town once that exists, which also updates it.
import * as THREE from 'three';
import { liteMaterial } from '../../fx/lite.js';

const bytes = await (await fetch(new URL('./models.bin', import.meta.url))).arrayBuffer();
const size = new DataView(bytes).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, size))), base = 4 + size;
export const TYPES = Object.keys(head.models);
const DIRT = [0.36, 0.31, 0.25], FINE = 1024;

// How every surface looks: colour, roughness, metal. Paint takes the vehicle's colour.
const LOOK = {
  paint: [0xffffff, 0.2, 0], trim: [0x1c1e20, 0.5, 0], rubber: [0x101112, 0.55, 0], tyre: [0x17181a, 0.9, 0], steel: [0x9a9d9f, 0.42, 0.6], cover: [0xb0b4b6, 0.36, 0.55], chrome: [0xc8cccd, 0.12, 1],
  red: [0x8c0a08, 0.1, 0], amber: [0xc9580a, 0.12, 0], seat: [0x33353a, 0.9, 0], dash: [0x1b1d1f, 0.75, 0], under: [0x0b0b0c, 0.95, 0], plate: [0xe9ebe4, 0.4, 0], deck: [0x55524c, 0.85, 0.1], accent: [0x2a2c2f, 0.3, 0],
  mirror: [0x9fb0ba, 0.02, 1], engine: [0x8d9092, 0.45, 0.7], reflector: [0x868c8f, 0.24, 0.6], clear: [0xc9cccb, 0.1, 0], white: [0xd2d0c4, 0.34, 0], crate: [0x2c6db5, 0.45, 0], glass: [0x1a2226, 0.03, 0], lens: [0xffffff, 0.02, 0],
};
export const COLOURS = {
  truck: [0xdedfd9, 0x9fb3b8, 0x7f9a86],
  van: [0xd8dad6, 0xcdbf9f, 0x86a9bd],
  hatch: [0xa02a22, 0xe3d8ba, 0x3d5a70],
  wagon: [0xdfe0dc, 0x7d9a8c, 0xc9b3b0],
  scooter: [0x8a2f2a, 0x3b5a78, 0xd8d4c6],
  cub: [0x2f4f3f, 0x33526e, 0x7a2a26],
  motorcycle: [0x1b1c1f, 0x7c1f1c, 0x26405c],
  bicycle: [0x9aa0a4, 0x8a3a34, 0x3f5f78],
};
// Two-wheelers are small: their near look ends earlier.
const SMALL = new Set(['scooter', 'cub', 'motorcycle', 'bicycle']), WHITE_PLATE = new Set(['hatch', 'motorcycle', 'scooter', 'cub']);
const RANGE = [0, 0, 42, 55], RANGE_SMALL = [0, 0, 24, 32], MOST = 24;
const PLOT = 48; // metres: vehicles whose shadows are drawn together
const sets = new WeakMap();

// Seen by the sun only.
class Shade extends THREE.Mesh {
  intersectsFrustum(frustum) { return frustum.least !== undefined && super.intersectsFrustum(frustum); }
}

export function parkedCars(ctx) {
  let set = sets.get(ctx.scene);
  if (!set) sets.set(ctx.scene, (set = createSet(ctx)));
  return set;
}

function model(type, lod) {
  const o = head.models[type][lod], look = new Uint8Array(bytes, base + o.look, o.count * 2);
  return { count: o.count, position: new Int16Array(bytes, base + o.position, o.count * 3), normal: new Int8Array(bytes, base + o.normal, o.count * 3), look, uv: new Uint16Array(bytes, base + o.uv, o.count * 2), index: new Uint16Array(bytes, base + o.index, o.indices), cls: (i) => head.classes[look[i * 2]], open: (i) => look[i * 2 + 1] };
}

// Four numbers on yellow and four on white plates.
function paintPlates() {
  const c = document.createElement('canvas'), W = 256, H = 128, g = c.getContext('2d');
  c.width = W * 4; c.height = H * 2;
  ['12-07', '38-61', '7-15', '54-20'].forEach((no, i) => [['#e6bb39', '#17191b'], ['#eceee6', '#1f6a45']].forEach(([ground, ink], j) => {
    g.save(); g.translate(i * W, (1 - j) * H); g.scale(2, 2);
    g.fillStyle = ground; g.fillRect(0, 0, 128, 64); g.strokeStyle = ink; g.globalAlpha = 0.45; g.strokeRect(2.5, 2.5, 123, 59); g.globalAlpha = 1;
    g.fillStyle = ink; g.textAlign = 'center'; g.font = '14px sans-serif'; g.fillText('汐見 58' + (i + 1), 64, 18);
    g.font = 'bold 34px sans-serif'; g.fillText(no, 72, 54); g.font = '14px sans-serif'; g.fillText('さすねほ'[i], 13, 46);
    g.fillStyle = 'rgba(40,40,40,0.7)'; for (const x of [28, 100]) { g.beginPath(); g.arc(x, 10, 2.4, 0, 7); g.fill(); }
    g.restore();
  }));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// The picture with the panel gaps: slope across and along, how open, dust. Neutral until it is unpacked.
function finePicture(type) {
  const packed = head.models[type].picture, data = packed ? new Uint8Array(FINE * FINE * 4) : new Uint8Array(4);
  new Uint32Array(data.buffer).fill(0x00ff8080);
  const t = new THREE.DataTexture(data, packed ? FINE : 1, packed ? FINE : 1);
  t.generateMipmaps = !!packed; t.minFilter = packed ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  if (packed) new Response(new Blob([new Uint8Array(bytes, base + packed[0], packed[1])]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer().then((raw) => { data.set(new Uint8Array(raw)); t.needsUpdate = true; });
  return t;
}

function bodyMaterial(type, plates) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, normalMap: finePicture(type) });
  material.name = 'parked';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.plates = { value: plates };
    shader.uniforms.row = { value: WHITE_PLATE.has(type) ? 0.5 : 0 };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 tint;    // colour, how much of it is the vehicle's own
attribute vec4 surface; // sky seen, roughness, metal, number plate
attribute vec4 dye;     // the vehicle's colour, then which plate + how dirty
varying vec3 vTint;
varying vec4 vSurface;
varying vec2 vOwn;`).replace('#include <begin_vertex>', `#include <begin_vertex>
vTint = mix( pow( tint.rgb, vec3( 2.2 ) ), dye.rgb, tint.a );
vSurface = surface;
vOwn = vec2( floor( dye.w ), fract( dye.w ) );`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D plates;
uniform float row;
varying vec3 vTint;
varying vec4 vSurface;
varying vec2 vOwn;`)
      .replace('#include <map_fragment>', `vec2 at = vNormalMapUv;
vec4 fine = texture2D( normalMap, at );
float drawn = step( 0.0001, at.x + at.y ) * ( 1.0 - step( 0.5, vSurface.w ) );
fine = mix( vec4( 0.5019, 0.5019, 1.0, 0.1 ), fine, drawn );
float dust = clamp( fine.a * ( 0.35 + 1.3 * vOwn.y ), 0.0, 1.0 );
vec3 number = texture2D( plates, vec2( ( at.x + vOwn.x ) * 0.25, at.y * 0.5 + row ) ).rgb;
diffuseColor.rgb = mix( vSurface.w > 0.5 ? number : vTint, vec3( ${DIRT.join()} ), dust * 0.55 ) * mix( 0.12, 1.0, fine.b );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( vSurface.y, 0.8, dust * 0.85 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.z * ( 1.0 - dust * 0.6 );')
      .replace('#include <normal_fragment_maps>', `vec3 slope = vec3( fine.xy * 2.0 - 1.0, 0.0 );
if ( abs( slope.x ) + abs( slope.y ) > 0.02 ) { slope.z = sqrt( max( 0.05, 1.0 - dot( slope.xy, slope.xy ) ) ); normal = normalize( tbn * slope ); }`)
      .replace('#include <aomap_fragment>', `float seen = vSurface.x * fine.b;
reflectedLight.indirectDiffuse *= seen;
reflectedLight.indirectSpecular *= clamp( seen * 1.2, 0.0, 1.0 );`);
  };
  material.customProgramCacheKey = () => 'harbor-parked-2';
  return material;
}

// Panes that mirror the sky and let the seats be guessed; the glass of a lamp is clear.
function paneMaterial() {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, depthWrite: false });
  material.name = 'parked-glass';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tint;\nvarying vec4 vTint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = tint;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTint;')
      .replace('#include <map_fragment>', 'diffuseColor = vec4( vTint.rgb * vTint.rgb, vTint.a );')
      .replace('#include <opaque_fragment>', `float shine = max( totalSpecular.r, max( totalSpecular.g, totalSpecular.b ) );
// Drawn at full strength although the pane is thin.
diffuseColor.a = clamp( vTint.a + shine * 0.8, 0.02, 0.96 );
outgoingLight /= diffuseColor.a;
#include <opaque_fragment>`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
material.specularColor = vec3( 0.08 );
material.specularColorBlended = material.specularColor;`);
  };
  material.customProgramCacheKey = () => 'harbor-parked-glass-2';
  return material;
}

// Geometry of the near version: the solid parts, or the panes.
function nearGeometry(type, panes) {
  const m = model(type, 'near'), g = new THREE.BufferGeometry(), names = panes ? ['glass', 'lens'] : null;
  const wanted = (i) => { const c = m.cls(i); return panes ? names.includes(c) : c !== 'glass' && c !== 'lens'; };
  const to = new Int32Array(m.count).fill(-1); let n = 0; for (let i = 0; i < m.count; i++) if (wanted(i)) to[i] = n++;
  const P = new Float32Array(n * 3), N = new Int8Array(n * 4), T = new Uint8Array(n * 4), S = new Uint8Array(n * 4), U = new Uint16Array(n * 2);
  for (let i = 0; i < m.count; i++) {
    const k = to[i]; if (k < 0) continue;
    const cls = m.cls(i), [colour, rough, metal] = LOOK[cls];
    for (let j = 0; j < 3; j++) { P[k * 3 + j] = m.position[i * 3 + j] / head.scale; N[k * 4 + j] = m.normal[i * 3 + j]; T[k * 4 + j] = (colour >> (16 - 8 * j)) & 255; }
    U[k * 2] = m.uv[i * 2]; U[k * 2 + 1] = m.uv[i * 2 + 1];
    if (panes) { T[k * 4 + 3] = cls === 'lens' ? 14 : 132; if (cls === 'glass') T.fill(50, k * 4, k * 4 + 3); continue; }
    T[k * 4 + 3] = cls === 'paint' ? 255 : 0;
    S[k * 4] = cls === 'reflector' ? 128 + m.open(i) / 2 : m.open(i); S[k * 4 + 1] = rough * 255; S[k * 4 + 2] = metal * 255; S[k * 4 + 3] = cls === 'plate' ? 255 : 0;
  }
  const put = (name, array, items, normalized = false) => g.setAttribute(name, new THREE.BufferAttribute(array, items, normalized));
  put('position', P, 3); put('normal', N, 4, true); put('tint', T, 4, true);
  if (!panes) { put('surface', S, 4, true); put('uv', U, 2, true); }
  const index = []; for (let i = 0; i < m.index.length; i += 3) if (to[m.index[i]] >= 0) index.push(to[m.index[i]], to[m.index[i + 1]], to[m.index[i + 2]]);
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(index), 1));
  return g;
}

function createSet(ctx) {
  const { detail, reach } = ctx.quality, rich = detail > 1, level = detail ? 'far' : 'least';
  const group = new THREE.Group(), cars = [], shapes = {}, models = {}, colour = new THREE.Color();
  group.name = 'parked';
  // The plain mesh grows as vehicles are placed.
  let room = 8192, count = 0, index = [], sorted = false;
  const grow = (old, Type, items) => { const next = new Type(room * items); if (old) next.set(old); return next; };
  const data = { position: [Float32Array, 3], normal: [Int8Array, 4], color: [Uint16Array, 4], light: [Uint8Array, 4], ...(rich ? { seat: [Float32Array, 3] } : {}) }, arrays = {};
  const geometry = new THREE.BufferGeometry(), close4 = { value: new THREE.Vector4(0, 0, 0, 0) };
  function reserve() {
    for (const [name, [Type, items]] of Object.entries(data)) { arrays[name] = grow(arrays[name], Type, items); geometry.setAttribute(name, new THREE.BufferAttribute(arrays[name], items, Type !== Float32Array)); }
  }
  reserve();
  const plain = new THREE.Mesh(geometry, liteMaterial(ctx, {
    name: 'parked-plain', vertexColors: true, baked: true, gloss: 0.05,
    // seat: where the vehicle stands, and the square of the distance from which on it is plain
    ...(rich ? { pars: 'attribute vec3 seat; uniform vec4 uClose;', vertex: 'vec2 off = seat.xy - uClose.xz; if ( dot( off, off ) < seat.z ) at = vec3( 0.0, -9000.0, 0.0 );', uniforms: { uClose: close4 } } : {}),
  }));
  plain.name = 'parked plain'; plain.receiveShadow = true; plain.matrixAutoUpdate = false; plain.frustumCulled = false; plain.visible = false;
  plain.layers.set(1);
  group.add(plain);
  ctx.scene.add(group);

  // Colours of a version, ready for the plain mesh: with dust low down and a glimpse of sky in the panes.
  function simple(type) {
    const m = model(type, level), T = new Float32Array(m.count * 3), own = new Float32Array(m.count);
    for (let i = 0; i < m.count; i++) {
      const cls = m.cls(i), y = m.position[i * 3 + 1] / head.scale, dust = (cls === 'paint' ? 0.28 : cls === 'glass' ? 0 : 0.12) * Math.max(0, 1 - y / 0.7);
      colour.set(cls === 'glass' ? 0x20292e : cls === 'reflector' ? 0xb9bfc0 : cls === 'plate' && !WHITE_PLATE.has(type) ? 0xd2a72e : LOOK[cls][0]); own[i] = cls === 'paint' ? 1 - dust : 0;
      T.set([colour.r, colour.g, colour.b].map((v, j) => (cls === 'paint' ? 0 : v * (1 - dust)) + DIRT[j] * dust), i * 3);
    }
    return { ...m, T, own };
  }
  function write(car) {
    const m = (shapes[car.type] ??= simple(car.type)), c = Math.cos(car.yaw), s = Math.sin(car.yaw), first = count, k = 1 / head.scale;
    if (count + m.count > room) { while (count + m.count > room) room *= 2; reserve(); }
    const { position, normal, color, light, seat } = arrays;
    for (let i = 0; i < m.count; i++, count++) {
      const x = m.position[i * 3] * k, z = m.position[i * 3 + 2] * k, a = m.normal[i * 3], b = m.normal[i * 3 + 2];
      position[count * 3] = car.x + x * c + z * s; position[count * 3 + 1] = car.y + m.position[i * 3 + 1] * k; position[count * 3 + 2] = car.z - x * s + z * c;
      normal[count * 4] = a * c + b * s; normal[count * 4 + 1] = m.normal[i * 3 + 1]; normal[count * 4 + 2] = -a * s + b * c;
      for (let j = 0; j < 3; j++) color[count * 4 + j] = 65535 * Math.min(1, m.T[i * 3 + j] + car.dye[j] * m.own[i]);
      color[count * 4 + 3] = 65535;
      light[count * 4] = 255; light[count * 4 + 1] = m.open(i);
      if (rich) { seat[count * 3] = car.x; seat[count * 3 + 1] = car.z; seat[count * 3 + 2] = car.range; }
    }
    car.index = Array.from(m.index, (i) => i + first);
    for (const name in data) geometry.attributes[name].needsUpdate = true;
  }

  // A little smaller than the vehicle, so that it does not shade its own skin.
  const plots = new Map(), shapesOfShade = {}, caster = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); caster.shadowSide = THREE.DoubleSide;
  function shade(car) {
    const key = `${Math.floor(car.x / PLOT)},${Math.floor(car.z / PLOT)}`, m = (shapesOfShade[car.type] ??= model(car.type, 'least')), c = Math.cos(car.yaw), s = Math.sin(car.yaw), k = 1 / head.scale;
    let plot = plots.get(key); if (!plot) { plots.set(key, (plot = { P: [], T: [], mesh: new Shade(new THREE.BufferGeometry(), caster) })); plot.mesh.name = `parked shadow ${key}`; plot.mesh.castShadow = true; plot.mesh.matrixAutoUpdate = false; group.add(plot.mesh); }
    const first = plot.P.length / 3;
    for (let i = 0; i < m.count; i++) { const x = m.position[i * 3] * k * 0.955, y = m.position[i * 3 + 1] * k * 0.985, z = m.position[i * 3 + 2] * k * 0.98; plot.P.push(car.x + x * c + z * s, car.y + y, car.z - x * s + z * c); }
    for (const i of m.index) plot.T.push(first + i);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(plot.P), 3)); g.setIndex(plot.T); g.computeBoundingSphere(); g.computeBoundingBox();
    plot.mesh.geometry.dispose(); plot.mesh.geometry = g;
  }

  const set = {
    group, cars, stats: { near: {}, plain: 0 },
    place(type, x, y, z, yaw = 0, { colour: which = 0 } = {}) {
      if (!head.models[type]) throw new Error(`parked: no vehicle called ${type}`);
      colour.set(COLOURS[type]?.[which] ?? which);
      const roll = Math.abs(Math.round(x * 7 + z * 3)), range = (SMALL.has(type) ? RANGE_SMALL : RANGE)[detail];
      const car = { type, x, y, z, yaw, dye: [colour.r, colour.g, colour.b, (roll % 4) + 0.15 + ((roll * 0.618) % 1) * 0.8], range: range * range, close: false, index: null };
      cars.push(car); write(car); shade(car); sorted = false;
      return car;
    },
    // Called by the town once per frame, and only by the town.
    update(camera) {
      if (!cars.length) return;
      if (!sorted) sort();
      camera.getWorldPosition(eye); camera.getWorldDirection(ahead);
      span(eye.x, ahead.x);
      if (!rich) return;
      close4.value.set(eye.x, 0, eye.z, 0);
      let changed = false;
      for (const car of cars) {
        const dx = car.x - eye.x, dz = car.z - eye.z, close = dx * dx + dz * dz < car.range && dx * ahead.x + dz * ahead.z > -9;
        if (close !== car.close) { car.close = close; changed = true; }
      }
      if (changed) fill();
    },
    dispose() {
      group.removeFromParent(); sets.delete(ctx.scene); geometry.dispose(); plain.material.dispose(); caster.dispose(); for (const { mesh } of plots.values()) mesh.geometry.dispose(); plates?.dispose(); pane?.dispose();
      for (const { body, glass } of Object.values(models)) for (const m of [body, glass]) if (m) { m.geometry.dispose(); m.dispose(); if (m === body) { m.material.normalMap.dispose(); m.material.dispose(); } }
    },
  };
  const eye = new THREE.Vector3(), ahead = new THREE.Vector3(), matrix = new THREE.Matrix4();
  let plates = null, pane = null, starts = null;

  // Indices in the order of x: what is drawn is one stretch round the camera.
  function sort() {
    sorted = true;
    cars.sort((a, b) => a.x - b.x);
    index = []; starts = new Float64Array(cars.length + 1);
    cars.forEach((car, i) => { starts[i] = index.length; for (const q of car.index) index.push(q); });
    starts[cars.length] = index.length;
    geometry.setIndex(new THREE.BufferAttribute(count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
    set.stats.plain = index.length / 3;
  }
  const far = [170, 260, 420, 600][detail] * (reach > 0.99 ? 1 : 0.9);
  function span(x, look) {
    // Looking along the row, nothing behind the camera can be in the picture.
    const west = look > 0.85 ? 10 : far, east = look < -0.85 ? 10 : far;
    let a = 0, b = cars.length;
    while (a < b && cars[a].x < x - west) a++;
    while (b > a && cars[b - 1].x > x + east) b--;
    geometry.setDrawRange(starts[a], starts[b] - starts[a]);
    plain.visible = b > a;
  }
  // Made at once, not with the first vehicle in sight: the shaders are compiled and the
  // shadows wired into them while the game loads.
  function build() {
    plates = paintPlates(); pane = paneMaterial();
    for (const type of TYPES) {
      const dye = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
      const make = (panes) => {
        const shape = nearGeometry(type, panes); if (!shape.index.count) return null;
        const mesh = new THREE.InstancedMesh(shape, panes ? pane : bodyMaterial(type, plates), MOST);
        mesh.name = `parked ${type}${panes ? ' glass' : ''}`; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.count = 0; mesh.visible = false; mesh.receiveShadow = true; mesh.renderOrder = panes ? 3 : 0;
        mesh.layers.set(1); group.add(mesh);
        return mesh;
      };
      const body = make(false), glass = make(true); body.geometry.setAttribute('dye', dye); models[type] = { body, glass, dye };
      set.stats.near[type] = (body.geometry.index.count + (glass?.geometry.index.count ?? 0)) / 3;
    }
  }
  function fill() {
    for (const type in models) {
      const { body, glass, dye } = models[type];
      let n = 0;
      for (let i = 0; i < cars.length && n < MOST; i++) {
        const car = cars[i];
        if (!car.close || car.type !== type) continue;
        matrix.makeRotationY(car.yaw).setPosition(car.x, car.y, car.z);
        body.setMatrixAt(n, matrix); glass?.setMatrixAt(n, matrix); dye.setXYZW(n++, ...car.dye);
      }
      for (const m of [body, glass]) if (m) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
      dye.needsUpdate = true;
    }
  }
  if (rich) build();
  group.userData.cars = cars; // for looking at them while developing
  return set;
}
