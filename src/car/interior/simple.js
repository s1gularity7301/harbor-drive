// The cockpit for weak machines. The same pieces as the full one, but one mesh with one
// cheap shader, without what the driver can not see, and built a slice at a time after
// the game has started. From outside the exterior shows a dark stand-in (cabin.js).
import * as THREE from 'three';
import { damp, clamp } from '../../core/math.js';
import { CAR } from '../../core/carSpec.js';
import { lightUniforms, liteMaterial } from '../../fx/lite.js';
import { assemble } from './assemble.js';
import { Baker } from './bake.js';
import { bladeMatrix, CLUSTER, clusterMatrix, PASSENGER, screenPart } from './dash.js';
import { createDisplays } from './display.js';
import { Kit, toGeometry } from './geo.js';
import { EYE, HULL_GLSL } from './layout.js';
import { mirrorPane } from './mirror.js';
import { createShiftLights } from './leds.js';
import { boneOf, createPose, FLIP, PARTS } from './pose.js';
import { createLegends, WEAR, wearMap } from './textures.js';
import { merge, Sight } from './weed.js';

// Surfaces: colour, gloss, blur, grain. The order is the number the shader sees.
const LOOK = {
  leather: ['#4b4a4a', 0.16, 0.6, 1], perf: ['#403f43', 0.10, 0.75, 0.6], suede: ['#404045', 0, 1, 0.5], carbon: ['#28272a', 0.75, 0.15, 0], alu: ['#77777a', 1.5, 0.4, 0],
  matte: ['#ffffff', 0.10, 0.8, 0], gloss: ['#ffffff', 0.7, 0.1, 0], cloth: ['#ffffff', 0, 1, 1], carpet: ['#232327', 0, 1, 1], strip: ['#ffffff', 0, 1, 0], mirror: ['#05070a', 3.4, 0.3, 0],
};
const NAMES = Object.keys(LOOK), LED = 16;

const PARS = /* glsl */`
attribute vec4 dye; // colour, open sky
attribute vec4 mark; // glow of the strips, of the screens, surface or shift light, rigid part
uniform mat4 uParts[ ${PARTS.length} ];
uniform mat4 uToCar;
uniform vec3 uCarSun;
uniform vec3 uGlow, uGlow2, uStrip;
uniform vec4 uLeds[ 24 ];
uniform vec3 uGloss[ ${NAMES.length} ];
`;
// Sun that has bounced once inside the cabin: from the far side and from below
const BOUNCE = 'float( 0.82 + 0.42 * dot( N, normalize( vec3( - uCarSun.x, - 0.35, - uCarSun.z ) ) ) )';
const POSED = /* glsl */`
  mat4 part = uParts[ int( mark.w + 0.5 ) ];
  vec3 P = ( part * vec4( position, 1.0 ) ).xyz, N = normalize( mat3( part ) * normal );
  int look = int( mark.z + 0.5 );
  vec3 paint = dye.rgb * dye.rgb;
  float sky = dye.a * dye.a;
  vec2 lamps = mark.xy / 255.0; lamps *= lamps;
  vec3 own = ( paint + 0.015 ) * ( lamps.x * uGlow + lamps.y * uGlow2 );
  if ( look == ${NAMES.indexOf('strip')} ) { own = paint * uStrip; paint = vec3( 0.0 ); }
  if ( look >= ${LED} ) { own = uLeds[ look - ${LED} ].rgb; paint = vec3( 0.012 ); look = ${NAMES.indexOf('gloss')}; }
  vec3 gloss = uGloss[ look ];
`;

function materials(ctx, own, rich) {
  if (!rich) {
    const m = liteMaterial(ctx, {
      name: 'cabin-lite', moving: true, gloss: 0.07, uniforms: own, pars: `${PARS}\n${HULL_GLSL}\nfloat glossy = 0.0;\nfloat shineOf( float e ) { return ( glossy - e ) / ( 1.0 - e ); }`,
      vertex: /* glsl */`${POSED}
        at = P; facing = N; tint = paint;
        lit.x *= kzWindow( P, uCarSun, 0.05 );
        lit.y *= sky * 1.35 + 0.20 * ${BOUNCE};
        vec3 car = ( uToCar * vec4( cameraPosition, 1.0 ) ).xyz;
        glossy = gloss.x * 0.12 * ( 0.15 + kzWindow( P, reflect( normalize( P - car ), N ), 0.25 ) );
        float most = max( own.r, max( own.g, own.b ) );
        if ( most > 0.004 ) { tint = mix( tint, own / most, clamp( most * 4.0, 0.0, 1.0 ) ); lit.w = most / 8.0; }`,
    });
    m.defines.GLOSS = 'shineOf( edge * edge * 0.8 )';
    return m;
  }
  return new THREE.ShaderMaterial({
    name: 'cabin-low', lights: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...lightUniforms, ...own },
    vertexShader: /* glsl */`
      ${PARS}
      varying vec3 vPaint, vOwn, vP, vN, vNWorld, vRay;
      varying vec4 vLook; // open sky, gloss, blur, grain
      varying vec3 vGrain; // place on the part, so that the grain turns with the wheel
      #include <common>
      #include <shadowmap_pars_vertex>
      void main() {
        ${POSED}
        vec4 worldPosition = modelMatrix * vec4( P, 1.0 );
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
        vec3 transformedNormal = normalMatrix * N;
        vPaint = paint; vOwn = own; vP = P; vN = N;
        vNWorld = mat3( modelMatrix ) * N;
        vRay = worldPosition.xyz - cameraPosition;
        vLook = vec4( sky, gloss );
        vGrain = position * ${(1 / WEAR).toFixed(3)};
        #include <shadowmap_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform mat4 uToCar, uSkyLight;
      uniform vec3 uCarSun, uSunLight;
      uniform float uIndoor;
      uniform vec4 uHere;
      uniform samplerCube uEnv;
      uniform float uEnvLods;
      varying vec3 vPaint, vOwn, vP, vN, vNWorld, vRay;
      varying vec4 vLook;
      varying vec3 vGrain;
      uniform sampler2D uWear;
      #include <common>
      #include <packing>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      ${HULL_GLSL}
      #if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
        float oneTap( sampler2DShadow map, vec2 uv, float z, vec2 size ) { return textureLod( map, vec3( uv, z ), 0.0 ); }
        float street( sampler2DShadow shadowMap, vec3 position, vec3 normal, vec2 size ) {
          float lit = 0.0, rest = 1.0;
          SUN_CASCADE( 1, oneTap )
          return lit + rest;
        }
      #endif
      void main() {
        // Laid on along the axis the surface faces most
        vec3 face = abs( cross( dFdx( vGrain ), dFdy( vGrain ) ) );
        vec4 worn = texture2D( uWear, face.x > face.y && face.x > face.z ? vGrain.zy : face.y > face.z ? vGrain.xz : vGrain.xy );
        vec3 bump = vec3( worn.rg - 0.5, 0.5 - worn.r ) * ( 0.36 * vLook.w );
        vec3 N = normalize( vN + bump ), W = normalize( vNWorld + bump ), D = normalize( vRay ), R = reflect( D, W );
        float free = 1.0;
        #if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
          free = vSunShadowWorldPosition.w * street( sunShadowMap[ 0 ], vSunShadowWorldPosition.xyz, W, sunLightShadows[ 0 ].shadowMapSize );
        #endif
        vec3 fromSun = uSunLight * ( free * uHere.x * ( 1.0 - uIndoor ) );
        vec3 light = max( ( uSkyLight * vec4( W, 1.0 ) ).rgb, vec3( 0.0 ) ) * ( pow( vLook.x, 0.8 ) * 2.0 * uHere.y );
        light += mix( fromSun, uSunLight * uHere.y, 0.4 ) * vec3( 0.93, 1.0, 1.15 ) * ( 0.29 * ${BOUNCE} * ( 0.25 + 0.75 * sqrt( vLook.x ) ) );
        light += vec3( 1.0, 0.72, 0.42 ) * uHere.z + vec3( 0.105, 0.085, 0.06 ) * ( uIndoor * ( 0.25 + 0.75 * vLook.x ) );
        light += fromSun * ( max( dot( N, uCarSun ), 0.0 ) * kzWindow( vP, uCarSun, 0.012 ) );
        vec3 color = vPaint * light * ( 1.0 + 0.24 * vLook.w * ( worn.b - 0.5 ) ) + vOwn;
        // What is not window is trim: a little brighter overhead than in the wells
        vec3 inCar = ( uToCar * vec4( R, 0.0 ) ).xyz;
        float see = kzWindow( vP, inCar, 0.04 + 0.38 * vLook.z ), edge = 1.0 - max( - dot( D, W ), 0.0 );
        edge *= edge; edge *= edge;
        vec3 seen = textureLod( uEnv, R, ( uEnvLods - 1.0 ) * vLook.z ).rgb * uHere.y;
        color += seen * ( vLook.y * ( 1.0 - 0.6 * vLook.w * ( 1.0 - worn.a ) ) * ( 0.06 + 0.5 * edge ) * mix( 0.06 + 0.07 * smoothstep( - 0.6, 0.9, inCar.y ), 1.0, see ) * min( 1.0, 0.25 + vLook.x * 2.2 ) );
        gl_FragColor = vec4( color, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

const legendMaterial = (map, own) => new THREE.ShaderMaterial({
  name: 'cabin-legends', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false,
  uniforms: { uMap: { value: map }, uBright: own.uBright, uParts: own.uParts },
  vertexShader: `attribute vec4 dye; attribute vec4 mark; uniform mat4 uParts[ ${PARTS.length} ]; varying vec2 vUv; varying vec3 vColor;
    void main() { vUv = uv; vColor = dye.rgb; gl_Position = projectionMatrix * modelViewMatrix * uParts[ int( mark.w + 0.5 ) ] * vec4( position, 1.0 ); }`,
  fragmentShader: `uniform sampler2D uMap; uniform float uBright; varying vec2 vUv; varying vec3 vColor;
    void main() { gl_FragColor = vec4( vColor * ( texture2D( uMap, vUv ).r * uBright ), 1.0 ); }`,
});

// One geometry from many small pieces: position, normal and the shader's own bytes.
class Pile {
  constructor(uv) { this.p = []; this.n = []; this.dye = []; this.mark = []; this.i = []; this.t = uv ? [] : null; }

  add(part, name, bone, bake) {
    const base = this.p.length / 3, id = NAMES.indexOf(name), tint = new THREE.Color(LOOK[name]?.[0] ?? '#ffffff'), k = [tint.r, tint.g, tint.b], { pos, nrm, col, uv } = part;
    for (let i = 0; i < pos.length; i += 3) {
      this.p.push(pos[i], pos[i + 1], pos[i + 2]);
      this.n.push(nrm[i] * 32767, nrm[i + 1] * 32767, nrm[i + 2] * 32767, 0);
      for (let c = 0; c < 3; c++) this.dye.push(Math.min(255, Math.round(255 * Math.sqrt(k[c] * (col ? col[i + c] : 1)))));
      const o = (i / 3) * 4;
      this.dye.push(bake ? bake.sky[o + 3] : 255);
      this.mark.push(bake ? bake.glow[o] : 0, bake ? bake.glow[o + 1] : 0, Math.max(0, id), bone);
      if (this.t) this.t.push(uv[(i / 3) * 2], uv[(i / 3) * 2 + 1]);
    }
    for (const i of part.idx) this.i.push(i + base);
  }

  quad(points, n, id, bone, shade = 255) {
    const base = this.p.length / 3;
    for (const p of points) { this.p.push(...p); this.n.push(...n.map((v) => v * 32767), 0); this.dye.push(shade, shade, shade, shade); this.mark.push(0, 0, id, bone); }
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  build() {
    const g = new THREE.BufferGeometry(), a = (name, Type, list, size, normalized) => g.setAttribute(name, new THREE.BufferAttribute(new Type(list), size, normalized));
    a('position', Float32Array, this.p, 3); a('normal', Int16Array, this.n, 4, true); a('dye', Uint8Array, this.dye, 4, true); a('mark', Uint8Array, this.mark, 4);
    if (this.t) a('uv', Float32Array, this.t, 2);
    g.setIndex(new THREE.BufferAttribute(this.p.length / 3 < 65536 ? new Uint16Array(this.i) : new Uint32Array(this.i), 1));
    return g;
  }
}

// The eye moves a little with the car's acceleration
const EYES = [[0, 0, 0], [0.07, 0.03, -0.05], [-0.07, 0.03, -0.05], [0, -0.06, 0.05]].map(([x, y, z]) => [EYE.x + x, EYE.y + y, EYE.z + z]);
const TURNS = [-1.9, -1.2, -0.6, 0, 0.6, 1.2, 1.9];

export function* buildCabin({ rich, legends, pose, matrices }) {
  // Slices of a few milliseconds: long ones would be felt while driving
  let since = performance.now();
  const due = () => performance.now() - since > 5, begun = () => { since = performance.now(); };
  const jobs = [], put = (name, kit) => jobs.push({ name, kit });
  const make = assemble(legends, put, { fine: false, sparse: !rich, hand: rich ? 0.0095 : 0.0165 });
  let step = make.next();
  for (; !step.done; step = make.next()) yield;
  const { lamps, leds, dial, pivots } = step.value;
  pose.seat({ dial, pivots });
  yield;

  const moving = (name) => /wheel|hand|arm|fore|upper|paddle|dial|column/.test(name), spare = new THREE.Vector3();
  const each = function* (thin) { for (const { name, kit } of jobs) for (const [material, parts] of kit.groups) for (const part of parts) if (material !== 'legend' && (thin || !part.thin)) yield { name, material, part }; };
  // Merge what is finer than a few pixels
  if (!rich) {
    const cell = (k) => (x, y, z) => (Math.hypot(x - CLUSTER.x, y - CLUSTER.y, z - CLUSTER.z) < 0.21 ? 0.0075 : k * clamp(Math.hypot(x - EYE.x, y - EYE.y, z - EYE.z) / 0.6, 0.8, 2.4));
    const soft = cell(0.034), hard = cell(0.0172), fine = cell(0.021), broad = new Set(['leather', 'suede', 'perf', 'cloth', 'carpet']);
    for (const { name, part, material } of each(true)) merge(part, material === 'strip' ? () => 0.0075 : /fore|upper|hand/.test(name) ? () => 0.0155 : name === 'cabin' ? (broad.has(material) ? soft : material === 'alu' || material === 'matte' ? fine : hard) : /alu|gloss/.test(material) ? () => 0.0095 : () => 0.018);
    yield;
  }
  // What the cabin itself hides from every place of the eye
  const sights = EYES.map((e) => new Sight(e)), tri = new Float64Array(9);
  const read = (part, m, k) => { for (let c = 0; c < 3; c++) { spare.fromArray(part.pos, part.idx[k + c] * 3).applyMatrix4(m); tri[c * 3] = spare.x; tri[c * 3 + 1] = spare.y; tri[c * 3 + 2] = spare.z; } };
  const baker = new Baker();
  for (const { name, part } of each(false)) {
    const m = matrices[boneOf(name)];
    if (/hand|fore|upper/.test(name)) continue;
    baker.occupy(part, m);
    if (!moving(name)) for (let k = 0; k < part.idx.length; k += 3) {
      if (k % 90 === 0 && due()) { yield; begun(); }
      read(part, m, k);
      for (const s of sights) s.hide(tri);
    }
  }
  yield;
  const axis = new THREE.Matrix4(), turned = new THREE.Matrix4(), column = matrices[boneOf('column')], inverse = column.clone().invert();
  const poses = TURNS.map((a) => new THREE.Matrix4().multiplyMatrices(column, axis.makeRotationZ(a)).multiply(inverse));
  const facing = (e) => {
    const ux = tri[3] - tri[0], uy = tri[4] - tri[1], uz = tri[5] - tri[2], vx = tri[6] - tri[0], vy = tri[7] - tri[1], vz = tri[8] - tri[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    return nx * (e[0] - tri[0]) + ny * (e[1] - tri[1]) + nz * (e[2] - tri[2]) > 0;
  };
  // The view turns 17 degrees either way; beyond a very wide screen's edges is nothing
  const ahead = (e) => {
    for (let c = 0; c < 9; c += 3) { const x = tri[c] - e[0], y = tri[c + 1] - e[1], z = tri[c + 2] - e[2]; if (Math.abs(x) < z * 7 && y < 1.1 * Math.hypot(x, z) && y > -1.25 * Math.hypot(x, z)) return true; }
    return false;
  };
  for (const { name, part } of each(true)) {
    const rest = matrices[boneOf(name)], turns = name === 'wheel', keep = [];
    for (let k = 0; k < part.idx.length; k += 3) {
      if (k % 90 === 0 && due()) { yield; begun(); }
      let seen = /hand|fore|upper/.test(name);
      for (const p of turns ? poses : [null]) {
        if (seen) break;
        read(part, p ? turned.multiplyMatrices(p, rest) : rest, k);
        for (const s of sights) if (facing(s.eye) && ahead(s.eye) && (turns || s.sees(tri[0], tri[1], tri[2]) || s.sees(tri[3], tri[4], tri[5]) || s.sees(tri[6], tri[7], tri[8]) || s.sees((tri[0] + tri[3] + tri[6]) / 3, (tri[1] + tri[4] + tri[7]) / 3, (tri[2] + tri[5] + tri[8]) / 3))) { seen = true; break; }
      }
      if (seen) keep.push(part.idx[k], part.idx[k + 1], part.idx[k + 2]);
    }
    // Only the vertices still in use
    const to = new Map(), pick = (a, w) => { const out = new Float32Array(to.size * w); for (const [from, i] of to) for (let c = 0; c < w; c++) out[i * w + c] = a[from * w + c]; return out; };
    part.idx = new Uint32Array(keep.map((v) => { if (!to.has(v)) to.set(v, to.size); return to.get(v); }));
    part.pos = pick(part.pos, 3); part.nrm = pick(part.nrm, 3); part.uv = pick(part.uv, 2);
    if (part.col) part.col = pick(part.col, 3);
    part.stride = 1;
  }
  yield;

  const solid = new Pile(false), print = new Pile(true), stats = {};
  let n = 0;
  for (const { name, kit } of jobs) {
    const bone = boneOf(name), m = matrices[bone];
    for (const [material, parts] of kit.groups) for (const part of parts) {
      if (!part.idx.length) continue;
      if (material === 'legend') { print.add(part, material, bone); continue; }
      const bake = { sky: new Uint8Array(part.count * 4).fill(210), glow: new Uint8Array(part.count * 4) };
      if (!/hand|fore|upper/.test(name) && material !== 'strip') baker.light(part, m, lamps, bake.sky, bake.glow, 0);
      solid.add(part, material, bone, bake);
      stats[`${name} ${material}`] = (stats[`${name} ${material}`] ?? 0) + part.idx.length / 3;
      if ((n += part.count) > 1200) { n = 0; yield; }
    }
  }
  // Shift lights: small tiles on the crown of the rim
  leds.forEach(({ p, angle }, i) => {
    const c = Math.cos(angle), s = Math.sin(angle), at = ([a, b]) => spare.set(p[0] + c * a - s * b, p[1] + s * a + c * b, p[2] + 0.0012).applyMatrix4(FLIP).toArray();
    solid.quad([[-0.0034, -0.0017], [0.0034, -0.0017], [0.0034, 0.0017], [-0.0034, 0.0017]].map(at), [0, 0, -1], LED + i, boneOf('wheel'));
  });
  // Behind the merged frame of the instruments nothing may shine through, nor the road
  // between the pedals
  if (!rich) {
    solid.quad([[0.75, 0.16, -0.3], [-0.75, 0.16, -0.3], [-0.75, 0.16, 0.9], [0.75, 0.16, 0.9]], [0, 1, 0], NAMES.indexOf('carpet'), 0, 14);
    solid.quad([[0.75, 0.16, 0.9], [-0.75, 0.16, 0.9], [-0.75, 0.62, 1.1], [0.75, 0.62, 1.1]], [0, 0, -1], NAMES.indexOf('carpet'), 0, 14);
    const m = clusterMatrix(), w = CLUSTER.w / 2 + 0.012, h = CLUSTER.h / 2 + 0.014, n = spare.set(0, 0, 1).transformDirection(m).toArray();
    for (const k of [0, 1, 2, 3]) {
      const at = (x) => (y) => spare.set(x, y, 0.62 - Math.sqrt(0.62 ** 2 - x * x) - 0.0035).applyMatrix4(m).toArray(), a = at(-w + (k * w) / 2), b = at(-w + ((k + 1) * w) / 2);
      solid.quad([a(-h), b(-h), b(h), a(h)], n, NAMES.indexOf('mirror'), 0, 6);
    }
  }
  const pane = mirrorPane(rich ? 4 : 1);
  solid.add(pane, 'mirror', 0);
  return { solid: solid.build(), print: print.build(), stats };
}

export function createSimpleInterior(ctx) {
  const rich = ctx.quality.detail > 0, object3d = new THREE.Group();
  object3d.name = 'interior';
  const pose = createPose(ctx);
  const own = {
    uParts: { value: pose.matrices }, uToCar: { value: new THREE.Matrix4() }, uCarSun: { value: new THREE.Vector3(0, 1, 0) }, uGlow: { value: new THREE.Color() }, uGlow2: { value: new THREE.Color() }, uStrip: { value: new THREE.Color() },
    uLeds: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) }, uGloss: { value: NAMES.map((k) => new THREE.Vector3(LOOK[k][1] * (rich ? 1 : k === 'mirror' ? 0.6 : k === 'alu' ? 0.33 : 1), LOOK[k][2], LOOK[k][3])) }, uEnv: { value: null }, uEnvLods: { value: 6 }, uBright: { value: 0.42 }, uIndoor: { value: 0 },
  };
  if (rich) own.uWear = { value: wearMap(4, 160) };
  const shift = createShiftLights((i, color) => own.uLeds.value[i].set(color.r, color.g, color.b, 1));
  // All materials exist from the start and are on an empty triangle until the cabin is there,
  // so the loading screen covers the making of their shaders, not the first look inside.
  const displays = createDisplays(ctx, { scale: rich ? 0.6 : 0.45, rate: rich ? 20 : 12, plain: true });
  const skin = materials(ctx, own, rich), print = legendMaterial(null, own), blank = new THREE.BufferGeometry();
  // The driver makes its shaders for the exact number types, so these are those of the real parts.
  const plain = new THREE.BufferGeometry(), F = Float32Array;
  for (const [name, size, Type, unit] of [['position', 3, F], ['normal', 4, Int16Array, true], ['uv', 2, F], ['dye', 4, Uint8Array, true], ['mark', 4, Uint8Array]]) blank.setAttribute(name, new THREE.BufferAttribute(new Type(3 * size), size, unit));
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) plain.setAttribute(name, new THREE.BufferAttribute(new F(3 * size), size));
  const first = [skin, print, displays.mainMat, displays.sideMat].map((m) => { const mesh = new THREE.Mesh(m === skin || m === print ? blank : plain, m); mesh.frustumCulled = false; mesh.receiveShadow = rich && m === skin; return mesh; });
  object3d.add(...first);
  let making = null, done = false, ready = false, mode = 'chase', last = 0, spent = 0, night = 0, nightOn = (ctx.daytime?.lamps ?? 0) > 0;
  const off = ctx.bus.on('action', (name) => { if (name === 'lights') nightOn = !nightOn; });
  const trash = [], turn = new THREE.Quaternion();

  function* build() {
    const legends = createLegends(0.5);
    print.uniforms.uMap.value = legends;
    yield;
    const { solid, print: letters, stats } = yield* buildCabin({ rich, legends, pose, matrices: pose.matrices });
    const body = new THREE.Mesh(solid, skin), text = new THREE.Mesh(letters, print);
    body.name = 'cabin'; text.name = 'legends';
    body.receiveShadow = rich;
    text.renderOrder = 2;
    const panel = (part, material, m) => { const mesh = new THREE.Mesh(toGeometry(part.apply(m)), material); mesh.name = 'display'; return mesh; };
    const screens = [panel(screenPart(CLUSTER.w, CLUSTER.h, 0.009, -0.0008, true, rich ? 8 : 5, rich ? 2 : 1), displays.mainMat, clusterMatrix()), panel(screenPart(PASSENGER.w, PASSENGER.h, 0.006, 0.0034, false, 1, 1), displays.sideMat, bladeMatrix(PASSENGER.x, 0.5))];
    for (const mesh of [body, text, ...screens]) { mesh.frustumCulled = false; mesh.visible = false; object3d.add(mesh); trash.push(mesh.geometry, mesh.material); }
    trash.push(legends);
    api.stats = stats;
  }
  // Slices of a few milliseconds until everything stands, for as long as `budget` allows.
  const advance = (budget) => {
    const t = performance.now();
    making ??= build();
    do { done = !!making.next().done; } while (!done && performance.now() - t < budget);
    spent += performance.now() - t;
    if (!done) return;
    console.info(`[interior] built in ${spent.toFixed(0)} ms`);
    // The driver makes the shaders in the background; the plain cabin stays until they are there
    const open = () => {
      ready = true;
      object3d.remove(...first);
      blank.dispose(); plain.dispose();
      for (const mesh of object3d.children) mesh.visible = true;
      object3d.visible = mode === 'cockpit';
    };
    if (budget === Infinity) open(); else ctx.renderer.compileAsync(object3d, ctx.camera, ctx.scene).then(open, open);
  };

  const api = {
    object3d,
    buildMs: 0,
    get displays() { return displays; },
    get ready() { return ready; }, // until then the exterior shows its plain cabin
    setView(m) {
      mode = m;
      if (m === 'cockpit' && !done && ctx.params?.has('studio')) advance(Infinity);
      object3d.visible = !ready || m === 'cockpit';
    },
    update(dt, state) {
      if (!done) {
        // Quickly while the title, the countdown or the plain cabin is on, for half a frame's
        // time; a slice at a time when someone is driving and would feel it.
        const now = performance.now(), frame = Math.min(100, now - last);
        last = now;
        advance(ctx.modules?.hud?.onTitle || ctx.modules?.race?.counting || mode === 'cockpit' ? Math.max(8, frame * 0.4) : 1);
        return;
      }
      if (!ready || mode !== 'cockpit') return;
      night = damp(night, nightOn ? 1 : 0, 3.5, dt);
      object3d.updateWorldMatrix(true, false);
      own.uToCar.value.copy(object3d.matrixWorld).invert();
      own.uCarSun.value.copy(ctx.sun.direction).applyQuaternion(object3d.getWorldQuaternion(turn).invert());
      own.uGlow.value.setRGB(2.3 * night, 0.23 * night, 0.13 * night);
      own.uGlow2.value.setRGB(0.55, 0.75, 1).multiplyScalar(0.05 + night * 0.9);
      own.uStrip.value.setRGB(0.22 + night * 2.6, 0.02 + night * 0.2, 0.012 + night * 0.11);
      own.uBright.value = 0.62 + night * 0.38;
      own.uIndoor.value = ctx.modules?.sky?.indoor ?? 0;
      const env = ctx.scene.environment;
      if (env !== own.uEnv.value) { own.uEnv.value = env; own.uEnvLods.value = Math.max(1, (env?.mipmaps?.length ?? 7) - 1); }
      displays.update(dt, state, night);
      pose.update(dt, state);
      shift.update(dt, state?.rpm ?? 0, !!state?.limiter);
    },
    dispose() {
      off?.();
      pose.dispose();
      displays.dispose();
      own.uWear?.value.dispose();
      trash.forEach((x) => x.dispose());
    },
  };
  return api;
}
