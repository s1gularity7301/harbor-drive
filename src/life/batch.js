// Shared drawing for everything in src/life: one multi-draw batch for whatever has
// bones, one for rigid things, one for glass. A batch keeps, per slot, the mesh to
// draw and a second, much simpler closed mesh to cast the shadow with.
import * as THREE from 'three';
import { REGIONS } from './regions.js';

export const BONES = 24;
export const INFO = 11; // texels per slot, see createInfo

const _m = new THREE.Matrix4();
const planes = new Float64Array(24);

function readPlanes(camera) {
  const e = _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
  for (let k = 0; k < 6; k++) {
    const row = k >> 1, sign = k & 1 ? -1 : 1, o = k * 4;
    let l = 0;
    for (let c = 0; c < 4; c++) planes[o + c] = e[c * 4 + 3] + sign * e[c * 4 + row];
    l = 1 / Math.hypot(planes[o], planes[o + 1], planes[o + 2]);
    for (let c = 0; c < 4; c++) planes[o + c] *= l;
  }
}

const seen = (x, y, z, r) => {
  for (let o = 0; o < 24; o += 4) if (planes[o] * x + planes[o + 1] * y + planes[o + 2] * z + planes[o + 3] < -r) return false;
  return true;
};

export class Batch extends THREE.BatchedMesh {
  constructor(name, geometries, slots, material, depthMaterial) {
    let vertices = 0, indices = 0;
    for (const g of geometries) { vertices += g.attributes.position.count; indices += g.index.count; }
    super(slots, vertices, indices, material);
    this.name = name;
    this.ids = new Map();
    for (const g of geometries) { this.ids.set(g, this.addGeometry(g)); g.dispose(); }
    this.start = Int32Array.from(this._geometryInfo, (g) => g.start * (vertices > 65535 ? 4 : 2));
    this.length = Int32Array.from(this._geometryInfo, (g) => g.count);
    this.slots = 0;
    this.mesh = new Int16Array(slots).fill(-1);   // mesh drawn in the picture, -1 = none
    this.caster = new Int16Array(slots).fill(-1); // mesh drawn into the shadow map, -1 = none
    this.ball = new Float32Array(slots * 4);      // bounding sphere in the world
    this.depth = new Float32Array(slots);
    this.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.frustumCulled = false;
    this.matrixAutoUpdate = false;
    this.sorted = false;
    const index = this._indirectTexture.image.data;
    for (let i = 0; i < index.length; i++) index[i] = i;
    this._indirectTexture.needsUpdate = true;
    if (depthMaterial) {
      this.customDepthMaterial = depthMaterial;
      this.castShadow = true;
    }
  }

  slot() { return this.slots++; }
  meshOf(geometry) { return this.ids.get(geometry); }

  // Column-major matrix store of all slots; set `moved` after writing.
  get matrices() { return this._matricesTexture.image.data; }
  set moved(_) { this._matricesTexture.needsUpdate = true; }

  // Every slot keeps its own draw number and hidden ones draw nothing, so the table
  // from draw to slot never changes and need not be sent again for each pass. Only
  // glass, which must go far to near, is sorted.
  fill(camera, list, least) {
    readPlanes(camera);
    const { ball, start, length, slots } = this, starts = this._multiDrawStarts, counts = this._multiDrawCounts;
    if (this.sorted) { this.sort(camera, list); return; }
    let top = 0;
    for (let i = 0, o = 0; i < slots; i++, o += 4) {
      const g = list[i];
      counts[i] = 0;
      if (g < 0 || ball[o + 3] < least || !seen(ball[o], ball[o + 1], ball[o + 2], ball[o + 3])) continue;
      starts[i] = start[g];
      counts[i] = length[g];
      top = i + 1;
    }
    this._multiDrawCount = top;
  }

  sort(camera, list) {
    const { ball, depth, start, length, slots } = this, index = this._indirectTexture.image.data, at = camera.matrixWorld.elements;
    let n = 0;
    for (let i = 0; i < slots; i++) {
      const o = i * 4, x = ball[o], y = ball[o + 1], z = ball[o + 2];
      if (list[i] < 0 || !seen(x, y, z, ball[o + 3])) continue;
      const d = (x - at[12]) ** 2 + (y - at[13]) ** 2 + (z - at[14]) ** 2;
      let j = n++;
      for (; j > 0 && depth[j - 1] < d; j--) { depth[j] = depth[j - 1]; index[j] = index[j - 1]; }
      depth[j] = d;
      index[j] = i;
    }
    for (let j = 0; j < n; j++) {
      const g = list[index[j]];
      this._multiDrawStarts[j] = start[g];
      this._multiDrawCounts[j] = length[g];
    }
    this._multiDrawCount = n;
    if (n) this._indirectTexture.needsUpdate = true;
  }

  // The faces of a reflection cube have a negative field of view. They get the plain
  // closed volumes of whatever is near, which is all a car door can show.
  onBeforeRender(renderer, scene, camera) { this.fill(camera, camera.fov < 0 ? this.caster : this.mesh, 0); }

  onBeforeShadow(renderer, object, camera, shadowCamera) {
    const reach = shadowCamera.right;
    // The widest cascade is far too coarse for a person or a car.
    if (reach > (this.reach ?? 200)) this._multiDrawCount = 0;
    else this.fill(shadowCamera, this.caster, reach > 60 ? 0.5 : 0);
  }
}

const texture = (data, w, h) => {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
};

// Per slot: 0 [visibility 0..1, bone row, cell u, cell v], 1 [brake, left, right,
// head lamps], 2 [pattern, scale, 0, 0], 3..10 palette [r, g, b, roughness].
export function createInfo(slots) {
  const data = new Float32Array(slots * INFO * 4);
  const info = {
    data,
    texture: texture(data, INFO, slots),
    set(slot, texel, x, y = 0, z = 0, w = 0) {
      const o = (slot * INFO + texel) * 4;
      data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = w;
      info.texture.needsUpdate = true;
    },
    put(slot, texel, channel, value) {
      const o = (slot * INFO + texel) * 4 + channel;
      if (data[o] === value) return;
      data[o] = Math.fround(value);
      info.texture.needsUpdate = true;
    },
    // palette: up to eight [THREE.Color, roughness].
    palette(slot, list) {
      list.forEach((c, i) => c && info.set(slot, 3 + i, c[0].r, c[0].g, c[0].b, c[1]));
    },
  };
  return info;
}

export function createBones(rows) {
  const data = new Float32Array(rows * BONES * 3 * 4);
  for (let r = 0; r < rows; r++) for (let b = 0; b < BONES; b++) for (let c = 0; c < 3; c++) data[((r * BONES + b) * 3 + c) * 4 + c] = 1;
  return { data, texture: texture(data, BONES * 3, rows) };
}

const VERTEX_PARS = /* glsl */`
attribute vec4 mat;
uniform highp sampler2D tInfo;
#ifdef LIFE_BONES
  attribute vec4 bone;
  attribute vec4 weight;
  uniform highp sampler2D tBones;
  void lifeSkin( int row, out vec4 a, out vec4 b, out vec4 c ) {
    a = vec4( 0.0 ); b = vec4( 0.0 ); c = vec4( 0.0 );
    for ( int k = 0; k < 4; k ++ ) {
      float w = weight[ k ];
      if ( w <= 0.0 ) continue;
      int x = int( bone[ k ] + 0.5 ) * 3;
      a += w * texelFetch( tBones, ivec2( x, row ), 0 );
      b += w * texelFetch( tBones, ivec2( x + 1, row ), 0 );
      c += w * texelFetch( tBones, ivec2( x + 2, row ), 0 );
    }
  }
#endif
`;

const VERTEX_SLOT = /* glsl */`
  int lifeSlot = int( getIndirectIndex( gl_DrawID ) );
  vec4 lifeState = texelFetch( tInfo, ivec2( 0, lifeSlot ), 0 );
  #ifdef LIFE_BONES
    vec4 lifeA, lifeB, lifeC;
    lifeSkin( int( lifeState.y + 0.5 ), lifeA, lifeB, lifeC );
  #endif
`;

const VERTEX_MOVE = /* glsl */`
  #ifdef LIFE_BONES
    { vec4 q = vec4( transformed, 1.0 ); transformed = vec3( dot( lifeA, q ), dot( lifeB, q ), dot( lifeC, q ) ); }
  #endif
`;

const FADE = /* glsl */`
  // Interleaved gradient noise: a clean screen-door fade without sorting.
  if ( vLifeFade < 0.995 && fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) >= vLifeFade ) discard;
`;

// info: one table per batch, { skinned, rigid, glass }.
export function createLifeMaterials({ bones, info, faces, cloth, livery }) {
  const list = REGIONS;
  const table = list.map((r) => new THREE.Vector4(r.color.r, r.color.g, r.color.b, r.rough));
  const extra = list.map((r, i) => new THREE.Vector4(r.metal ?? 0, r.lamp ?? 0, r.cloth ?? 0, (r.art ? 1 : 0) + 2 * ((r.palette ?? (i < 8 ? i : -1)) + 1)));

  const patch = (material, key, skinned, glass) => {
    material.defines = { ...material.defines };
    if (skinned) material.defines.LIFE_BONES = 1;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        tInfo: { value: info[key].texture }, tBones: { value: bones?.texture ?? null },
        uTable: { value: table }, uExtra: { value: extra },
        tCloth: { value: cloth }, tArt: { value: skinned ? faces : livery },
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform vec4 uTable[ ${list.length} ];
          uniform vec4 uExtra[ ${list.length} ];
          varying float vLifeFade;
          varying vec4 vLifeColor;
          varying vec4 vLifeSurface;
          varying vec4 vLifeUv;
          varying vec3 vLifePattern;`)
        .replace('#include <batching_pars_vertex>', `#include <batching_pars_vertex>\n${VERTEX_PARS}`)
        .replace('#include <batching_vertex>', `#include <batching_vertex>\n${VERTEX_SLOT}
          {
            int region = int( mat.x + 0.5 );
            vec4 base = uTable[ region ], more = uExtra[ region ];
            float art = mod( more.w, 2.0 );
            int own = int( more.w * 0.5 ) - 1;
            if ( own >= 0 ) base = texelFetch( tInfo, ivec2( 3 + own, lifeSlot ), 0 );
            // A negative roughness marks metallic paint.
            if ( base.a < 0.0 ) { base.a = - base.a; more.x = 0.55; }
            vec4 lamps = texelFetch( tInfo, ivec2( 1, lifeSlot ), 0 );
            int lamp = int( more.y + 0.5 );
            float glow = lamp == 1 ? lamps.x : lamp == 2 ? lamps.y : lamp == 3 ? lamps.z : lamp == 4 ? lamps.w : 0.0;
            vLifeFade = lifeState.x;
            vLifeColor = base;
            vLifeSurface = vec4( more.x, glow, more.z, mat.y / 255.0 );
            vLifeUv = vec4( uv, art, float( region ) );
            #ifdef LIFE_BONES
              if ( art > 0.5 ) vLifeUv.xy = lifeState.zw + clamp( uv, 0.004, 0.996 ) * vec2( 0.125, 0.5 );
            #else
              if ( region == ${list.findIndex((r) => r.name === 'PLATE')} ) vLifeUv.xy += lifeState.zw;
            #endif
            vLifePattern = region == 2 || region == 3 ? texelFetch( tInfo, ivec2( 2, lifeSlot ), 0 ).xyz : vec3( 0.0 );
            if ( region == 3 ) vLifePattern.x = vLifePattern.z;
          }`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          #ifdef LIFE_BONES
            objectNormal = vec3( dot( lifeA.xyz, objectNormal ), dot( lifeB.xyz, objectNormal ), dot( lifeC.xyz, objectNormal ) );
          #endif`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_MOVE}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D tCloth;
          uniform sampler2D tArt;
          varying float vLifeFade;
          varying vec4 vLifeColor;
          varying vec4 vLifeSurface;
          varying vec4 vLifeUv;
          varying vec3 vLifePattern;
          // Woven and printed patterns, in metres on the cloth; fade out before they shimmer.
          vec3 lifePattern( vec3 c, vec3 p, vec2 at ) {
            vec2 q = at * p.y;
            float px = max( length( fwidth( q ) ), 1e-4 ), keep = 1.0 - smoothstep( 0.18, 0.5, px );
            vec2 f = abs( fract( q ) - 0.5 );
            float k = 0.0;
            if ( p.x < 1.5 ) k = smoothstep( 0.25 - px, 0.25 + px, f.y );
            else if ( p.x < 2.5 ) k = 0.5 * smoothstep( 0.25 - px, 0.25 + px, f.y ) + 0.5 * smoothstep( 0.25 - px, 0.25 + px, f.x );
            else if ( p.x < 3.5 ) k = 1.0 - smoothstep( 0.06, 0.06 + px, f.x );
            else if ( p.x > 4.5 ) {
              // Tabby: thin wavering lines, close to the colour of the coat.
              float line = abs( fract( q.y + 0.2 * sin( q.x * 2.3 ) + 0.07 * sin( q.x * 6.1 + 1.0 ) ) - 0.5 );
              k = ( 1.0 - smoothstep( 0.07, 0.24 + px, line ) ) * ( 0.75 + 0.25 * sin( q.x * 3.7 ) );
              return c * mix( vec3( 1.0 ), vec3( 0.5, 0.44, 0.4 ), k * keep + 0.25 * ( 1.0 - keep ) );
            }
            else k = 1.0 - smoothstep( 0.16 - px, 0.16 + px, length( f - vec2( 0.25 * step( 0.5, fract( floor( q.y ) * 0.5 ) ), 0.0 ) ) );
            vec3 other = dot( c, vec3( 0.333 ) ) > 0.25 ? c * vec3( 0.30, 0.34, 0.45 ) : mix( c, vec3( 0.75 ), 0.6 );
            return mix( c, other, k * keep + 0.35 * ( 1.0 - keep ) );
          }`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FADE}`)
        .replace('#include <map_fragment>', `diffuseColor.rgb = vLifeColor.rgb;
          // The inside of a panel, seen through the glass or an open sleeve.
          if ( ! gl_FrontFacing ) diffuseColor.rgb = ${skinned ? 'diffuseColor.rgb * 0.5' : 'vec3( 0.025 )'};
          else if ( vLifePattern.x > 0.5 ) diffuseColor.rgb = lifePattern( diffuseColor.rgb, vLifePattern, vLifeUv.xy );
          if ( vLifeUv.z > 0.5 && gl_FrontFacing ) {
            vec4 art = texture2D( tArt, vLifeUv.xy );
            diffuseColor.rgb = diffuseColor.rgb * ( 1.0 - art.a ) + art.rgb;
          }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vLifeColor.a;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vLifeSurface.x;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          if ( vLifeSurface.z > 0.01 ) {
            vec2 at = vLifeUv.xy * 2.3;
            vec3 fold = texture2D( tCloth, at ).xyz * 2.0 - 1.0;
            vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
            vec2 s0 = dFdx( at ), s1 = dFdy( at );
            vec3 q1p = cross( q1, normal ), q0p = cross( normal, q0 );
            vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
            float det = max( dot( T, T ), dot( B, B ) );
            float scale = det > 1e-16 ? faceDirection * inversesqrt( det ) : 0.0;
            normal = normalize( normal * max( fold.z, 0.2 ) + ( T * fold.x + B * fold.y ) * scale * vLifeSurface.z );
          }`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vLifeSurface.y;')
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          {
            float shade = vLifeSurface.w;
            reflectedLight.indirectDiffuse *= shade;
            reflectedLight.indirectSpecular *= shade * shade;
            reflectedLight.directDiffuse *= mix( shade, 1.0, 0.6 );
            reflectedLight.directSpecular *= shade;
            #ifdef LIFE_BONES
              // Light bleeds through skin at the edge of the shadow.
              if ( vLifeUv.w < 0.5 || vLifeUv.z > 0.5 ) reflectedLight.indirectDiffuse *= vec3( 1.12, 0.99, 0.95 );
            #endif
          }`);
      if (glass) {
        // Reflections keep their full strength however thin the tint.
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <opaque_fragment>', `float lifeAlpha = clamp( diffuseColor.a * 1.0, 0.02, 1.0 );
            vec3 lifeMirror = totalSpecular;
            lifeAlpha = clamp( max( lifeAlpha, max( lifeMirror.r, max( lifeMirror.g, lifeMirror.b ) ) * 0.6 ), 0.02, 0.97 );
            gl_FragColor = vec4( ( totalDiffuse * diffuseColor.a + lifeMirror ) / lifeAlpha, lifeAlpha );`);
      }
    };
    material.customProgramCacheKey = () => `life|${key}`;
    return material;
  };

  const depth = (skinned) => {
    const material = new THREE.MeshDepthMaterial({ side: THREE.FrontSide });
    material.defines = skinned ? { LIFE_BONES: 1 } : {};
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { tInfo: { value: info[skinned ? 'skinned' : 'rigid'].texture }, tBones: { value: bones?.texture ?? null } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <batching_pars_vertex>', `#include <batching_pars_vertex>\n${VERTEX_PARS}\nvarying float vLifeFade;`)
        .replace('#include <batching_vertex>', `#include <batching_vertex>\n${VERTEX_SLOT}\nvLifeFade = lifeState.x;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_MOVE}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vLifeFade;')
        .replace('#include <clipping_planes_fragment>', FADE);
    };
    material.customProgramCacheKey = () => `life|depth|${skinned}`;
    return material;
  };

  return {
    skinned: patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, shadowSide: THREE.FrontSide }), 'skinned', true),
    rigid: patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, shadowSide: THREE.FrontSide }), 'rigid', false),
    glass: patch(new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, opacity: 0.38, side: THREE.FrontSide }), 'glass', false, true),
    skinnedDepth: depth(true),
    rigidDepth: depth(false),
  };
}
