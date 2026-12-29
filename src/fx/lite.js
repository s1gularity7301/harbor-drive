// One cheap material for everything the weak tiers draw, so that town, nature, harbour,
// road and car share the same light, haze and shade. See "The shared cheap material" in
// docs/ARCHITECTURE.md.
//
//   lite  one texture lookup and three sums per pixel. Light, shade and haze are worked
//         out at the vertices, already as display values, so the texture is read as it
//         is stored and nothing is converted per pixel.
//   low   one lookup for the colour, real shadows, light and haze from the vertices,
//         then the same tone curve as every other material.
//   Works in medium and high too, for things far away.
import * as THREE from 'three';
import { atmosphereGLSL } from './atmosphere.js';
import { sunLookupGLSL, sunUniforms } from './shadows.js';
import { LAMP_GLSL, lampLightAt, lampUniforms } from './lamps.js';
import { now } from '../core/daytime.js';

// The light of the whole scene. The sky fills these in; the materials share them by
// reference, so they can be made before the sky exists.
export const lightUniforms = {
  // Radiance of a white surface facing the sun.
  uSunLight: { value: new THREE.Color(1.72, 1.38, 0.95) },
  // ( uSkyLight * vec4( normal, 1 ) ).rgb: radiance of a white surface under the open sky.
  uSkyLight: { value: new THREE.Matrix4() },
  uExposure: { value: 1 },
  uAir: { value: 0.00021 },
  // Everything around the course as seen from the road, for reflections.
  uShine: { value: null },
  // Light where the car is: sun, sky, lamps / 4, unused.
  uHere: { value: new THREE.Vector4(1, 1, 0, 0) },
};

const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
white.needsUpdate = true;

// Prepares a colour texture for a tier. In lite it is read as stored, without the
// conversion to linear light, from one mip level: a third of the usual cost when the
// processor does the drawing.
export function liteMap(texture, quality) {
  if (!texture || texture.userData.lite) return texture;
  texture.userData.lite = true;
  if (quality.detail === 0) {
    texture.colorSpace = THREE.NoColorSpace;
    texture.anisotropy = 1;
    if (texture.minFilter === THREE.LinearMipmapLinearFilter) texture.minFilter = THREE.LinearMipmapNearestFilter;
    if (texture.version > 0) texture.needsUpdate = true;
  }
  return texture;
}

// Where `gloss` looks up the reflection: a mirror ball seen from above.
const SHINE_UV = /* glsl */`
vec2 shineUv( vec3 r ) { return r.xz / sqrt( 2.0 * max( 1.0 + r.y, 0.02 ) ) * 0.5 + 0.5; }
`;

/**
 * options
 *   map            colour texture, or an array texture (set `layer` in the vertex hook)
 *   color          multiplied with it
 *   vertexColors   multiplied by the geometry's `color`
 *   baked          the geometry has `light` (normalised bytes): sun, sky, lamps / 4, own glow / 8
 *   moving         belongs to the car: lit by what reaches the car, not by baked shade
 *   gloss          0 none, 0.04 glass or wet, 0.07 car paint, 0.6 chrome: adds one lookup
 *   pars, vertex   GLSL: declarations, and code that may change
 *                    vec3 at, facing, tint;  vec2 spot;  float layer;  vec4 lit
 *                  (position and normal before the model matrix, colour, map coordinates,
 *                  array layer, and the four numbers of `light`)
 *   pixelPars, pixel   GLSL after the lookup; may change `vec4 texel`. Stored values in
 *                  lite, linear ones elsewhere. Every lookup here counts.
 *   uniforms       for the hooks
 * and any material property: name, side, alphaTest, transparent, opacity, depthWrite...
 */
export function liteMaterial(ctx, options = {}) {
  const {
    map = null, color = 0xffffff, vertexColors = false, baked = false, moving = false, gloss = 0,
    pars = '', vertex = '', pixelPars = '', pixel = '', uniforms = {}, name = 'lite', opacity = 1, alphaTest = 0, ...rest
  } = options;
  const { quality, sun } = ctx, cheapest = quality.detail === 0, lamps = now.lamps > 0;
  const array = !!(map?.isDataArrayTexture || map?.isWebGLArrayRenderTarget || map?.isCompressedArrayTexture || map?.image?.depth > 1);
  liteMap(map, quality);

  const defines = {};
  if (map) defines.MAPPED = 1;
  if (array) defines.LAYERS = 1;
  // In lite the shade is always in the vertices; the sky adds `light` where it is missing.
  if (!moving && (baked || cheapest)) defines.BAKED = 1;
  if (moving) defines.MOVING = 1;
  if (gloss) defines.GLOSS = Number(gloss).toFixed(3);
  if (alphaTest) defines.CUT = Number(alphaTest).toFixed(3);
  if (rest.side === THREE.DoubleSide) defines.TWO_SIDED = 1;

  const material = new THREE.ShaderMaterial({
    name, defines, vertexColors, opacity, ...rest,
    toneMapped: !cheapest,
    uniforms: {
      ...lightUniforms, ...(cheapest ? {} : sunUniforms), ...(lamps ? lampUniforms : {}),
      uMap: { value: map ?? white }, uTint: { value: new THREE.Color(color) }, opacity: { value: opacity },
      ...uniforms,
    },
    vertexShader: /* glsl */`
      uniform vec3 uTint, uSunLight;
      uniform mat4 uSkyLight;
      uniform float uAir, uExposure;
      uniform vec4 uHere;
      #ifdef BAKED
        attribute vec4 light;
      #endif
      #ifdef MAPPED
        varying vec2 vSpot;
      #endif
      #ifdef LAYERS
        flat varying float vLayer;
      #endif
      #ifdef GLOSS
        varying vec3 vShine;
      #endif
      varying vec3 vLight, vAir;
      ${cheapest ? '' : 'varying vec3 vSky, vLeft, vPlace, vFacing;'}
      ${lamps ? (cheapest ? `#define LAMPS_BAKED\n${LAMP_GLSL}` : 'varying vec3 vTone;') : ''}
      ${atmosphereGLSL(sun.direction)}
      ${SHINE_UV}
      vec3 shown( vec3 c ) { return pow( max( c * uExposure - 0.005, vec3( 0.0 ) ), vec3( 0.4545 ) ); }
      ${pars}
      void main() {
        vec3 at = position, facing = normal, tint = uTint;
        vec2 spot = vec2( 0.0 );
        float layer = 0.0;
        #ifdef MAPPED
          spot = uv;
        #endif
        #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
          tint *= color.rgb;
        #endif
        vec4 lit = vec4( 1.0, 1.0, 0.0, 0.0 );
        #ifdef BAKED
          lit = light;
        #endif
        #ifdef MOVING
          lit = uHere;
        #endif
        ${vertex}
        // In a block of its own, so that the names above never collide with these.
        {
        #ifdef USE_INSTANCING
          at = ( instanceMatrix * vec4( at, 1.0 ) ).xyz;
          facing = mat3( instanceMatrix ) * facing;
          #ifdef USE_INSTANCING_COLOR
            tint *= instanceColor.rgb;
          #endif
        #endif
        vec3 place = ( modelMatrix * vec4( at, 1.0 ) ).xyz;
        vec3 ray = place - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * vec4( place, 1.0 );
        vec3 n = normalize( mat3( modelMatrix ) * facing );
        #ifdef TWO_SIDED
          if ( dot( n, ray ) > 0.0 ) n = - n;
        #endif
        vec3 fromSun = uSunLight * max( dot( n, ATM_SUN ), 0.0 );
        vec3 fromSky = max( ( uSkyLight * vec4( n, 1.0 ) ).rgb, vec3( 0.0 ) ) * lit.y
          + vec3( 1.0, 0.81, 0.58 ) * ( lit.z * 4.0 );
        ${lamps && cheapest ? 'vec3 lampShine;\nfromSky += lampLight( place, n, - normalize( ray ), 1.0, lampShine );' : ''}
        // The faint sheen every surface has, whatever its colour. Dark things need it.
        vec3 sheen = fromSky * 0.032 + fromSun * ( lit.x * 0.012 );
        fromSky += lit.w * 8.0;
        #ifdef MAPPED
          vSpot = spot;
        #endif
        #ifdef LAYERS
          vLayer = layer;
        #endif
        #ifdef GLOSS
          vec3 toEye = - normalize( ray );
          float edge = 1.0 - clamp( dot( n, toEye ), 0.0, 1.0 );
          edge *= edge;
          vShine = vec3( shineUv( reflect( - toEye, n ) ), GLOSS + ( 1.0 - GLOSS ) * edge * edge * 0.8 );
          vShine.z *= lit.y;
        #endif
        ${cheapest ? /* glsl */`
          // A quicker haze than atmHaze and atmAir, equal to them near the horizon.
          float away = length( ray );
          vec3 left = exp( - away * uAir * vec3( 0.95, 1.32, 1.85 ) );
          vec3 air = atmHorizon( 0.5 + 0.5 * dot( ray.xz, ATM_SUN_AZ ) / max( away, 0.001 ) ) * ( 1.0 - left ) + sheen * left;
          // The straight line from black to the texture's brightest value that is exact
          // for a stored value of 0.58, which is a middling wall or leaf.
          vec3 whole = ( fromSun * lit.x + fromSky ) * tint * left;
          vAir = shown( air );
          #ifdef MAPPED
            vLight = ( shown( whole * 0.30 + air ) - vAir ) * 1.724;
          #else
            vLight = shown( whole + air );
          #endif` : /* glsl */`
          vLight = fromSun * lit.x * tint;
          vSky = fromSky * tint;
          vLeft = atmAir( ray, uAir );
          vAir = atmHaze( ray / max( length( ray ), 0.001 ) ) * ( 1.0 - vLeft ) + sheen * vLeft;
          vPlace = place;
          vFacing = n;
          ${lamps ? 'vTone = tint;' : ''}`}
        }
      }`,
    fragmentShader: /* glsl */`
      uniform float opacity;
      #ifdef LAYERS
        uniform mediump sampler2DArray uMap;
        flat varying float vLayer;
      #else
        uniform sampler2D uMap;
      #endif
      #ifdef MAPPED
        varying vec2 vSpot;
      #endif
      #ifdef GLOSS
        varying vec3 vShine;
        uniform sampler2D uShine;
      #endif
      varying vec3 vLight, vAir;
      ${cheapest ? '' : `varying vec3 vSky, vLeft, vPlace, vFacing;\n${sunLookupGLSL(quality)}${lamps ? `varying vec3 vTone;\n${LAMP_GLSL}` : ''}`}
      ${pixelPars}
      void main() {
        #if defined( LAYERS )
          vec4 texel = texture( uMap, vec3( vSpot, vLayer ) );
        #elif defined( MAPPED )
          vec4 texel = texture2D( uMap, vSpot );
        #else
          vec4 texel = vec4( 1.0 );
        #endif
        #ifdef CUT
          if ( texel.a < CUT ) discard;
        #endif
        ${pixel}
        {
        ${cheapest ? /* glsl */`
          #ifdef MAPPED
            vec3 seen = texel.rgb * vLight + vAir;
          #else
            vec3 seen = texel.rgb * vLight;
          #endif
          #ifdef GLOSS
            seen += texture2D( uShine, vShine.xy ).rgb * vShine.z;
          #endif
          // Bright things ease towards white instead of stopping at it.
          seen -= max( seen - 0.82, 0.0 ) * 0.6;
          gl_FragColor = vec4( seen, texel.a * opacity );` : /* glsl */`
          float open = max( vLight.r, vLight.g ) > 0.002 ? sunShade( vPlace, vFacing ) : 0.0;
          vec3 seen = texel.rgb * ( vLight * open + vSky );
          ${lamps ? 'vec3 lampShine;\nseen += texel.rgb * vTone * lampLight( vPlace, normalize( vFacing ), normalize( cameraPosition - vPlace ), 1.0, lampShine );' : ''}
          #ifdef GLOSS
            seen += texture2D( uShine, vShine.xy ).rgb * ( vShine.z * ( 0.55 + 0.45 * open ) );
          #endif
          gl_FragColor = vec4( seen * vLeft + vAir, texel.a * opacity );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>`}
        }
      }`,
  });
  // Read by three's shadow pass, so that leaves cast leaves.
  if (map && !array) { material.map = map; material.alphaTest = alphaTest; }
  material.userData.lite = { baked: !!defines.BAKED };
  return material;
}

const UP = new THREE.Vector3(0, 0.8, 0), _p = new THREE.Vector3(), _n = new THREE.Vector3(), _normals = new THREE.Matrix3();

// lite: works the sun's shadows into the `light` of every vertex that has such a material.
// `shadeAt` comes from the sun map. Things placed by instanceMatrix get one value each.
export function bakeShade(root, shadeAt) {
  let vertices = 0;
  const taken = new Set();
  const lit = now.lamps > 0, { min, round } = Math;
  // Lamps go where the tunnel's lamps are: the third number, a quarter of the light.
  const lamplight = (light, i, normal) => { if (lit) light.setZ(i, min(1, light.getZ(i) + lampLightAt(_p.x, _p.y, _p.z, normal.x, normal.y, normal.z) / 4)); };
  const fresh = (count, Type) => new Type(new Uint8Array(count * 4).fill(255).map((v, i) => (i % 4 > 1 ? 0 : v)), 4, true);
  root.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.material?.userData?.lite?.baked) return;
    let { geometry } = mesh;
    const { position, normal } = geometry.attributes;
    // One geometry standing in several places needs its light once for each.
    if (taken.has(geometry)) {
      const twin = new THREE.BufferGeometry();
      twin.setIndex(geometry.index);
      for (const [name, attribute] of Object.entries(geometry.attributes)) twin.setAttribute(name, name === 'light' ? attribute.clone() : attribute);
      twin.boundingBox = geometry.boundingBox; twin.boundingSphere = geometry.boundingSphere;
      twin.drawRange = geometry.drawRange;
      geometry = mesh.geometry = twin;
    }
    taken.add(geometry);
    mesh.updateWorldMatrix(true, false);
    if (geometry.isInstancedBufferGeometry) {
      if (!geometry.attributes.light) geometry.setAttribute('light', fresh(position.count, THREE.BufferAttribute));
      return;
    }
    if (mesh.isInstancedMesh) {
      const light = fresh(mesh.count, THREE.InstancedBufferAttribute), matrix = new THREE.Matrix4();
      if (geometry.boundingBox === null) geometry.computeBoundingBox();
      const middle = geometry.boundingBox.getCenter(new THREE.Vector3());
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        _p.copy(middle).applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld);
        light.array[i * 4] = round(255 * (shadeAt(_p.x, _p.y, _p.z, 0, 1, 0) ?? 1));
        lamplight(light, i, UP);
      }
      geometry.setAttribute('light', light);
      return;
    }
    if (!geometry.attributes.light) geometry.setAttribute('light', fresh(position.count, THREE.BufferAttribute));
    const { light } = geometry.attributes;
    if (!light.array || light.isInterleavedBufferAttribute) return;
    _normals.setFromMatrix4(mesh.matrixWorld);
    for (let i = 0; i < position.count; i++) {
      _p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      if (normal) _n.fromBufferAttribute(normal, i).applyMatrix3(_normals).normalize(); else _n.set(0, 1, 0);
      const shade = shadeAt(_p.x, _p.y, _p.z, _n.x, _n.y, _n.z);
      if (shade !== null && shade < 1) light.setX(i, light.getX(i) * shade);
      lamplight(light, i, _n);
    }
    light.needsUpdate = true;
    vertices += position.count;
  });
  return vertices;
}
