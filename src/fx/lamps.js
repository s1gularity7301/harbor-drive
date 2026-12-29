// Light that does not come from the sun: street lamps, the player's headlights and tail
// lamps. Nothing here is a light of three's: with dozens of those every shader would run a
// loop over all of them. Instead each department registers its lamps while it builds, they
// are sorted once into a grid of cells seen from above (at most four lamps to a cell), and
// every lit material reads the cell it stands in. The car's lamps are one formula.
//
// In the afternoon none of it exists: addLamp() drops everything and no shader is touched.
import * as THREE from 'three';
import { glslFloat as f, now } from '../core/daytime.js';
import { atmosphereGLSL } from './atmosphere.js';

const CELL = 8, COLS = 256, ROWS = 150, HEIGHT = 160;

const listed = new Map();
export const lamps = () => [...listed.values()];

// Registers a lamp; calling it again for another level of detail changes nothing.
//   x, y, z   where it hangs (world)
//   color     linear, [r, g, b]
//   power     radiance of a white card one metre away, times one square metre; 0 for a
//             lamp too far off to light anything
//   reach     metres to where its light ends
//   hood      0 shines all round, 1 only downwards
//   glow      size of the halo in metres, 0 for none; `glare` how bright
//   sea       leaves a streak on the water
export function addLamp({ x, y, z, color = LAMP.white, power = 26, reach = 17, hood = 1, glow = 0.5, glare = 5, sea = false }) {
  if (!now.lamps) return;
  const key = `${Math.round(x * 2)},${Math.round(y)},${Math.round(z * 2)}`;
  if (!listed.has(key)) listed.set(key, { x, y, z, color, power, reach, hood, glow, glare, sea });
}

// The colours in use: warm LED, sodium, cold flood light, paper lanterns, vending machines.
export const LAMP = {
  white: [1.0, 0.80, 0.54], sodium: [1.0, 0.55, 0.20], flood: [0.80, 0.92, 1.0], paper: [1.0, 0.42, 0.16], cold: [0.78, 0.90, 1.0], warm: [1.0, 0.68, 0.36],
};

// three copies the uniforms of its own materials with clone(); these stay the same object
// in all of them, so one write reaches every material.
const shared = (value) => { value.clone = () => value; return value; };
const grid = shared(new THREE.DataTexture(new Float32Array(COLS * HEIGHT * 4), COLS, HEIGHT, THREE.RGBAFormat, THREE.FloatType));
grid.name = 'lamps';
grid.needsUpdate = true;

export const lampUniforms = {
  tLamps: { value: grid },
  uLampGrid: { value: shared(new THREE.Vector4(0, 0, 1 / CELL, 0)) }, // corner, cells per metre, rows
  uCar: { value: shared(new THREE.Matrix4()) },        // world to car: x left, y up, z ahead
  uCarLamps: { value: shared(new THREE.Vector4()) },   // headlights, tail and brake, reversing
};

// `lampLight( place, normal, toEye, roughness, shine )`: radiance of a white card there;
// `shine` is what a mirror-like surface adds, before its own colour. Set `lampRetro` before
// (0 to 1) for paint and signs with glass beads in them, and in three's own materials
// `lampOpen` (1 to 0) for what lies under a roof.
export const LAMP_GLSL = /* glsl */`
#ifndef LAMP_LIGHT
#define LAMP_LIGHT
uniform highp sampler2D tLamps;
uniform highp vec4 uLampGrid, uCarLamps;
uniform highp mat4 uCar;
float lampRetro = 0.0, lampOpen = 1.0;

// One headlamp at the origin: x left, y up, z ahead. A flat cut-off just below the horizon,
// lifted on the side of the verge, a hot middle and wide skirts.
float headBeam( vec3 v ) {
  float a = v.x / v.z, e = v.y / v.z;
  float edge = 0.004 + clamp( ( a - 0.03 ) * 0.25, 0.0, 0.055 );
  float below = smoothstep( edge + 0.016, edge - 0.030, e );
  float across = 0.80 * exp( - a * a * 26.0 ) + 0.42 * exp( - a * a * 2.6 );
  // Close to the car the road would burn out; a lamp maker aims less light there.
  float down = exp( min( e + 0.03, 0.0 ) * 5.5 );
  float spill = 0.055 * exp( - a * a * 3.0 - e * e * 9.0 );
  return below * across * down + spill;
}

vec3 lampLight( vec3 p, vec3 n, vec3 v, float rough, out vec3 shine ) {
  vec3 sum = vec3( 0.0 );
  shine = vec3( 0.0 );
  #ifndef LAMPS_BAKED // else the street lamps are in the vertices already
  float a2 = max( rough * rough, 0.002 ); a2 *= a2;
  vec2 cell = ( p.xz - uLampGrid.xy ) * uLampGrid.z;
  if ( cell.x > 0.0 && cell.y > 0.0 && cell.x < ${f(COLS)} && cell.y < uLampGrid.w ) {
    vec4 ids = texelFetch( tLamps, ivec2( cell ), 0 );
    if ( ids.x > 0.5 ) for ( int i = 0; i < 4; i ++ ) {
      if ( ids[ i ] < 0.5 ) break;
      int k = int( ids[ i ] - 0.5 );
      ivec2 at = ivec2( ( k * 2 ) & ${COLS - 1}, ${ROWS} + ( k >> 7 ) );
      vec4 lamp = texelFetch( tLamps, at, 0 );
      vec3 l = lamp.xyz - p;
      float d2 = dot( l, l ), far = d2 * lamp.w;
      if ( far > 1.0 ) continue;
      vec4 light = texelFetch( tLamps, at + ivec2( 1, 0 ), 0 );
      l *= inversesqrt( d2 );
      far = 1.0 - far * far;
      // The shade throws the light down and outwards, so the pool is flat in the middle.
      float open = mix( 1.0, smoothstep( 0.02, 0.42, l.y ) * ( 1.75 - 0.9 * l.y * l.y ), light.a );
      vec3 e = light.rgb * ( far * far * open / ( d2 + 1.0 ) );
      float nl = dot( n, l );
      sum += e * max( nl * 0.9 + 0.1, 0.0 );
      vec3 h = l + v;
      h /= max( length( h ), 1e-3 );
      float nh = max( dot( n, h ), 0.0 ), lh = max( dot( l, h ), 0.1 ), q = nh * nh * ( a2 - 1.0 ) + 1.0;
      shine += e * ( max( nl, 0.0 ) * min( a2 / ( q * q ), 400.0 ) * 0.25 / ( lh * lh * ( rough + 0.5 ) ) );
    }
  }
  #endif
  if ( uCarLamps.x + uCarLamps.y > 0.0 ) {
    vec3 c = ( uCar * vec4( p, 1.0 ) ).xyz;
    if ( c.z > 2.2 && c.z < 170.0 && uCarLamps.x > 0.0 ) {
      vec3 m = mat3( uCar ) * n, r = c - vec3( 0.0, 0.66, 1.9 );
      float d = length( r );
      // Two lamps close by, one from where they can not be told apart.
      float beam = 0.5 * ( headBeam( r - vec3( 0.70, 0.0, 0.0 ) ) + headBeam( r + vec3( 0.70, 0.0, 0.0 ) ) );
      float nl = max( - dot( m, r ) / d, 0.0 );
      // The road takes the light at a glancing angle and still shows it: its stones stand up.
      nl = 1.05 * nl / ( nl + 0.05 );
      float fall = 1.0 / ( 1.0 + d * d * 0.0005 ) * ( 1.0 - smoothstep( 90.0, 168.0, d ) );
      vec3 white = vec3( 1.0, 0.95, 0.85 ) * ( uCarLamps.x * beam * fall );
      sum += white * ( nl * 5.5 );
      if ( lampRetro > 0.0 ) {
        // Beads and prisms throw the light back to the lamps, so also what the beam only grazes shines.
        vec3 q = r / d;
        sum += vec3( 1.0, 0.96, 0.88 ) * ( uCarLamps.x * fall * lampRetro * ( beam * 9.0 + 1.6 * smoothstep( 0.72, 0.97, q.z ) ) );
      }
    } else if ( c.z < - 1.9 && c.z > - 14.0 ) {
      // Tail lamps on the road behind the car
      vec3 r = vec3( c.x, c.y - 0.72, c.z + 2.25 );
      float d2 = dot( r, r ) + 0.35, out2 = ( 1.0 - smoothstep( 6.0, 60.0, d2 ) ) * smoothstep( - 1.9, - 3.1, c.z );
      float nl = max( - dot( mat3( uCar ) * n, r ) * inversesqrt( d2 ), 0.0 );
      sum += ( vec3( 1.0, 0.045, 0.02 ) * uCarLamps.y + vec3( 0.95, 0.97, 1.0 ) * uCarLamps.z ) * ( ( 0.25 * nl / ( nl + 0.25 ) + nl ) * out2 / d2 );
    }
  }
  return sum;
}
#endif
`;

// Puts the lamps into three's own lit materials, whatever a department has done to them:
// the chunks used here run after everybody's patches.
export function installLamps() {
  if (!now.lamps) return;
  const { ShaderChunk, ShaderLib } = THREE;
  if (ShaderChunk.common.includes('LAMP_LIGHT')) return;
  ShaderChunk.common += LAMP_GLSL;
  const place = /* glsl */`
    vec3 lampAt = cameraPosition - vViewPosition * mat3( viewMatrix ), lampShine;
    vec3 lampFacing = normal * mat3( viewMatrix ), lampEye = normalize( cameraPosition - lampAt );`;
  ShaderChunk.transmission_fragment += /* glsl */`
  {
    ${place}
    vec3 lampSeen = lampLight( lampAt, lampFacing, lampEye, material.roughness, lampShine );
    totalDiffuse += lampSeen * lampOpen * material.diffuseContribution;
    totalSpecular += lampShine * lampOpen * material.specularColorBlended;
    #ifdef USE_CLEARCOAT
      vec3 lampGloss;
      lampLight( lampAt, geometryClearcoatNormal * mat3( viewMatrix ), lampEye, material.clearcoatRoughness, lampGloss );
      clearcoatSpecularDirect += lampGloss * lampOpen * 0.05;
    #endif
  }
`;
  ShaderChunk.envmap_fragment += /* glsl */`
#ifdef LAMBERT
  {
    ${place}
    outgoingLight += lampLight( lampAt, lampFacing, lampEye, 1.0, lampShine ) * diffuseColor.rgb;
  }
#endif
`;
  for (const name of ['physical', 'standard', 'lambert']) Object.assign(ShaderLib[name].uniforms, lampUniforms);
}

// The same light worked out here, for the vertices of lite: how bright a white surface at
// a place is, whatever the colour of the lamps. Works after bakeLamps().
let lookup = null;
export function lampLightAt(x, y, z, nx, ny, nz) {
  const list = lookup?.cells.get(Math.floor((z - lookup.z0) / CELL) * COLS + Math.floor((x - lookup.x0) / CELL));
  let sum = 0;
  if (list) for (let i = 0; i < list.length && i < 4; i++) {
    const l = lookup.all[list[i][1] - 1], dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz, far = d2 / (l.reach * l.reach);
    if (far > 1) continue;
    const k = 1 / Math.sqrt(d2 + 1e-6), up = dy * k, t = Math.min(1, Math.max(0, (up - 0.02) / 0.40)), open = 1 + (t * t * (3 - 2 * t) * (1.75 - 0.9 * up * up) - 1) * l.hood;
    const [r, g, b] = l.color;
    sum += l.power * now.lamps * (0.3 * r + 0.55 * g + 0.15 * b) * (1 - far * far) ** 2 * open / (d2 + 1) * Math.max(0, (nx * dx + ny * dy + nz * dz) * k * 0.9 + 0.1);
  }
  return sum;
}

// Sorts the registered lamps into the grid. Called once, when everything stands.
export function bakeLamps() {
  const all = lamps().filter((l) => l.power > 0).slice(0, (HEIGHT - ROWS) * COLS / 2), { data } = grid.image;
  data.fill(0);
  if (!all.length) return 0;
  const x0 = Math.min(...all.map((l) => l.x - l.reach)), z0 = Math.min(...all.map((l) => l.z - l.reach));
  const rows = Math.min(ROWS, Math.ceil((Math.max(...all.map((l) => l.z + l.reach)) - z0) / CELL) + 1);
  const cells = new Map(), k = now.lamps;
  all.forEach((l, i) => {
    data.set([l.x, l.y, l.z, 1 / (l.reach * l.reach), l.color[0] * l.power * k, l.color[1] * l.power * k, l.color[2] * l.power * k, l.hood], (ROWS * COLS + i * 2) * 4);
    const from = Math.floor((l.x - l.reach - x0) / CELL), to = Math.floor((l.x + l.reach - x0) / CELL);
    for (let c = Math.max(0, from); c <= Math.min(COLS - 1, to); c++) for (let r = Math.floor((l.z - l.reach - z0) / CELL); r <= Math.floor((l.z + l.reach - z0) / CELL); r++) {
      if (r < 0 || r >= rows) continue;
      // Distance from the lamp to the nearest point of the cell
      const dx = Math.max(x0 + c * CELL - l.x, 0, l.x - x0 - (c + 1) * CELL), dz = Math.max(z0 + r * CELL - l.z, 0, l.z - z0 - (r + 1) * CELL), d2 = dx * dx + dz * dz;
      if (d2 >= l.reach * l.reach) continue;
      const key = r * COLS + c, list = cells.get(key) ?? cells.set(key, []).get(key);
      list.push([l.power * (1 - d2 / (l.reach * l.reach)) ** 2 / (d2 + 9), i + 1]);
    }
  });
  let crowded = 0;
  lookup = { all, cells, x0, z0 };
  for (const [key, list] of cells) {
    if (list.length > 4) crowded++;
    list.sort((a, b) => b[0] - a[0]).slice(0, 4).forEach(([, id], i) => { data[key * 4 + i] = id; });
  }
  lampUniforms.uLampGrid.value.set(x0, z0, 1 / CELL, rows);
  grid.needsUpdate = true;
  console.info(`[lamps] ${all.length} lamps in ${cells.size} cells, ${crowded} with more than four`);
  return all.length;
}

// The lamps themselves as the eye sees them from afar: a small bright core with a halo,
// always turned to the camera and never smaller than a couple of pixels. One draw call.
export function createGlow(ctx) {
  const all = lamps().filter((l) => l.glow > 0), plain = !ctx.quality.post;
  if (!all.length) return null;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('lampAt', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((l) => [l.x, l.y, l.z, l.glow])), 4));
  geometry.setAttribute('lampLook', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((l) => [...l.color.map((c) => c * l.glare), l.hood])), 4));
  geometry.instanceCount = all.length;
  const material = new THREE.ShaderMaterial({
    name: 'lamp-glow', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uHaze: { value: now.haze }, uPixel: { value: 0.002 } },
    vertexShader: /* glsl */`
      attribute vec4 lampAt, lampLook;
      uniform float uHaze, uPixel;
      varying vec2 vAt;
      varying vec3 vTint;
      ${atmosphereGLSL(ctx.sun.direction)}
      void main() {
        vec3 ray = lampAt.xyz - cameraPosition;
        float d = length(ray), least = uPixel * d * 2.4, size = max(lampAt.w * (1.0 + min(d, 260.0) * 0.012), least);
        // Under its shade a lamp is only seen from below; from above a faint rim is left.
        float seen = mix(1.0, 0.16 + 0.84 * smoothstep(-0.10, 0.16, ray.y / d), lampLook.a);
        vTint = lampLook.rgb * ${f(now.lamps ** 0.5)} * seen * atmAir(ray, uHaze) * mix(1.0, 0.45, smoothstep(0.0, 14.0, 14.0 - d)) / (1.0 + d * 0.0012);
        vAt = position.xy;
        vec4 v = viewMatrix * vec4(lampAt.xyz - ray / d * min(0.35, d * 0.2), 1.0);
        v.xy += position.xy * size;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vAt;
      varying vec3 vTint;
      void main() {
        float r = length(vAt), k = max(1.0 - r, 0.0);
        ${plain ? /* glsl */`
        // Straight to the screen, without the bloom that would do this: a white core in a tinted halo
        float most = max(vTint.r, max(vTint.g, vTint.b)), strong = min(most * 0.45, 1.0);
        vec3 hue = sqrt(vTint / max(most, 0.001)), col = strong * (hue * 0.72 * k * k * k + mix(hue, vec3(1.0), 0.55) * smoothstep(0.27, 0.10, r));` : /* glsl */`
        vec3 col = vTint * (0.22 * k * k * k + smoothstep(0.30, 0.10, r));`}
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'lamp-glow';
  mesh.frustumCulled = false;
  mesh.renderOrder = 960; // after the sea
  mesh.onBeforeRender = (renderer, scene, camera) => {
    const target = renderer.getRenderTarget(), height = target ? target.height : renderer.domElement.height;
    material.uniforms.uPixel.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(height, 1));
    material.uniformsNeedUpdate = true;
  };
  return mesh;
}

// What the lamps by the water leave on it: a trembling streak from where a still sea would
// mirror them towards the eye, as long as the slopes of the waves allow. One draw call.
export function createStreaks(ctx) {
  const all = lamps().filter((l) => l.sea), plain = !ctx.quality.post;
  if (!all.length) return null;
  const geometry = new THREE.InstancedBufferGeometry(), at = [], index = [], N = 12;
  for (let i = 0; i <= N; i++) at.push(-1, i / N, 0, 1, i / N, 0);
  for (let i = 0; i < N; i++) { const q = i * 2; index.push(q, q + 1, q + 3, q, q + 3, q + 2); }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.setIndex(index);
  geometry.setAttribute('lampAt', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((l) => [l.x, l.y, l.z, 0.3 + 0.35 * l.glow])), 4));
  geometry.setAttribute('lampLook', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((l) => l.color.map((c) => c * (l.power ? l.glare : l.glare * 0.22)))), 3));
  geometry.instanceCount = all.length;
  const material = new THREE.ShaderMaterial({
    name: 'lamp-streaks', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    uniforms: { uHaze: { value: now.haze }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
      attribute vec4 lampAt;
      attribute vec3 lampLook;
      uniform float uHaze;
      varying vec4 vAt; // across, metres from the eye, distance and height of the lamp
      varying vec3 vTint;
      varying vec2 vPlace;
      ${atmosphereGLSL(ctx.sun.direction)}
      void main() {
        vec2 way = lampAt.xz - cameraPosition.xz;
        float D = max(length(way), 0.1), e = max(cameraPosition.y, 0.3), h = lampAt.y;
        way /= D;
        // The far end is where the waves would have to lean too much, the near end likewise.
        float from = min(e * 1.7, D * 0.9), to = max(D - h * 1.6, from + 0.1);
        float mid = clamp(D * e / (e + h), from, to);
        // Rows in equal steps of the picture, not of the water
        float t = 1.0 / mix(1.0 / from, 1.0 / to, position.y);
        float wide = min(lampAt.w, 0.6) * (0.6 + 0.4 * t / D) + t * 0.0042;
        vec2 p = cameraPosition.xz + way * t + vec2(-way.y, way.x) * (position.x * wide * 2.0);
        vAt = vec4(position.x * 2.0, t, D, h);
        vPlace = vec2(position.x * wide * 2.0, t);
        vTint = lampLook * atmAir(vec3(p.x, 0.0, p.y) - cameraPosition, uHaze);
        gl_Position = projectionMatrix * viewMatrix * vec4(p.x, 0.02, p.y, 1.0);
        // A little nearer than it is, so that the swell does not cut it to pieces
        gl_Position.z -= gl_Position.w * (0.0004 + 0.02 / (1.0 + t));
        if (cameraPosition.y < 0.3) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime;
      varying vec4 vAt;
      varying vec3 vTint;
      varying vec2 vPlace;
      void main() {
        float t = vAt.y, e = max(cameraPosition.y, 0.3);
        float up = e / t, away = vAt.w / max(vAt.z - t, 0.5), lean = 0.5 * (atan(up) - atan(away));
        // Ripples: bands across the streak, finer near the eye, that break it into dashes
        float q = 150.0 * log(t), clear = smoothstep(2.6, 0.8, fwidth(q));
        float w = sin(q + 1.7 * uTime + 1.3 * sin(vPlace.x * 1.9 + uTime * 0.7)) + 0.7 * sin(q * 0.43 - 1.1 * uTime + vPlace.x * 1.1) + 0.5 * sin(q * 2.3 + 2.9 * uTime - vPlace.x * 2.7);
        float dash = mix(0.5, smoothstep(-0.9, 1.7, w), clear);
        float calm = smoothstep(3.0, 1.0, fwidth(q));
        float aside = vAt.x + calm * 0.20 * sin(q * 0.31 + 1.3 * uTime) + calm * 0.12 * sin(q * 0.83 - 2.1 * uTime);
        float F = 0.02 + 0.98 * pow(1.0 - min(up / sqrt(1.0 + up * up), 1.0), 4.0);
        float light = exp(-lean * lean * 42.0) * exp(-aside * aside * 2.6) * F * (0.18 + 0.82 * dash);
        vec3 col = vTint * light * ${f(0.55 * now.lamps ** 2)};
        ${plain ? 'col = 1.0 - exp(-col * 0.8); col = sqrt(col) * smoothstep(0.0, 0.10, light);' : ''}
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'lamp-streaks';
  mesh.frustumCulled = false;
  mesh.renderOrder = 955; // on the sea, under the halos
  mesh.onBeforeRender = () => { material.uniforms.uTime.value = (performance.now() / 1000) % 1000; material.uniformsNeedUpdate = true; };
  return mesh;
}
