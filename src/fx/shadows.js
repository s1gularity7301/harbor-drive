import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { Fullscreen } from './fullscreen.js';
import { now } from '../core/daytime.js';

// Sun shadows on three's own SunLight path: one light, one atlas, and the cascade
// chosen per pixel by where the point falls, not by view depth. That keeps the
// choice right for the reflection probe as well. The work is all in the shared
// shader chunks, so materials need no patching of their own.
//
// medium, high: cascade 0 is locked to the car, so its shadows do not crawl as it
// drives. The others follow the camera and snap to whole texels.
// low: neither the sun nor the scenery ever moves, so the scenery's shadows are drawn
// once, for the whole course, into one large tile: the "sun map". Only the car has a
// tile of its own that is redrawn every frame.
// lite: no shadow lookups. The same sun map is drawn once, read back and worked into
// the vertices (see lite.js).
const CASCADES = [
  { radius: 3.3, ahead: 0, reach: 260, behind: 14, every: 1, blend: 0.80 },
  { radius: 24, ahead: 17, reach: 320, behind: 60, every: 1, blend: 0.86 },
  { radius: 96, ahead: 72, reach: 420, behind: 190, every: 3, blend: 0.88 },
  { radius: 430, ahead: 300, reach: 1100, behind: 760, every: 10, blend: 0.90 },
];
// Where each cascade sits in the atlas strip. Clearing works on one run of tiles;
// in this order 0+1, 0+1+2 and 0+3 are each side by side.
const TILE = [2, 1, 0, 3];

const CAR_TILE = { radius: 3.3, ahead: 0, reach: 40, behind: 14, every: 1, blend: 0.9 };
// How far the sun map reaches beyond the road, and towards the sun for what casts.
const SUN_MAP = { margin: 75, towards: 420 };

// How a tier divides the atlas: `tile` is one unit in texels, `extents` the atlas in
// units, `view` each cascade's place in it.
function planFor(quality) {
  if (!(quality.detail < 2)) {
    return {
      tile: quality.shadowSize, extents: [4, 1],
      cascades: CASCADES.map((spec, i) => ({ ...spec, view: [TILE[i], 0, 1, 1] })),
    };
  }
  if (quality.shadowSize > 0) {
    return {
      still: true, tile: quality.shadowSize / 2, extents: [8, 6],
      cascades: [{ ...CAR_TILE, view: [0, 0, 1, 1] }, { still: true, view: [0, 1, 8, 5] }],
    };
  }
  return { still: true, baked: true, tile: 1024, extents: [2, 1], cascades: [{ still: true, view: [0, 0, 2, 1] }] };
}

const REJECT = new THREE.Frustum();
for (const plane of REJECT.planes) plane.set(new THREE.Vector3(0, 1, 0), -1e12);

const _center = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _matrix = new THREE.Matrix4();

// Leaves out what is too small to show at a cascade's resolution.
class SizedFrustum extends THREE.Frustum {
  constructor(least) {
    super();
    this.least = least;
  }
  intersectsObject(object) {
    if (this.least > 0 && !object.isInstancedMesh && !object.isBatchedMesh && !object.isSkinnedMesh) {
      const { geometry } = object;
      if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
      if (geometry.boundingSphere.radius * object.matrixWorld.getMaxScaleOnAxis() < this.least) return false;
    }
    return super.intersectsObject(object);
  }
}

// Draws only the parts of the car.
class OnlyFrustum extends THREE.Frustum {
  constructor(set) {
    super();
    this.least = 0;
    this.set = set;
  }
  intersectsObject(object) { return this.set.has(object); }
}

class CascadeShadow extends THREE.LightShadow {
  constructor(plan) {
    super(new THREE.OrthographicCamera());
    this.isSunLightShadow = true;
    this.plan = plan;
    const { cascades, tile, extents, still } = plan;
    this.mapSize.set(tile, tile);
    this.radius = 1;
    this._viewportCount = cascades.length;
    this._frameExtents.set(...extents);
    this._viewports = cascades.map(({ view }) => new THREE.Vector4(...view));
    this._cascadeData = [];
    // Casters that belong to the car, for the tile that shows nothing else.
    this.carParts = new Set();
    this.cascades = cascades.map((spec, i) => {
      const { radius = 1, reach = 1, behind = 0 } = spec;
      const camera = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0, reach + behind);
      camera.updateProjectionMatrix();
      const texel = (2 * radius) / (tile * spec.view[2]);
      // x: offset along the normal in metres, y: depth bias, z: where blending into
      // the next cascade starts, w: see update() in createSun.
      this._cascadeData.push(new THREE.Vector4(texel * 1.6, (-texel * 1.4) / (reach + behind), spec.blend ?? 0.97, 0));
      const frustum = still && !spec.still ? new OnlyFrustum(this.carParts) : new SizedFrustum(i < 2 ? 0 : texel * 4);
      return { spec, camera, texel, matrix: new THREE.Matrix4(), frustum, aim: new THREE.Vector3(1e9, 0, 0), due: true, drawn: 0 };
    });
    // Casters live on both layers, whatever the camera sees.
    this.camera.layers.enable(1);
    this.frame = 0;
    this.focus = new THREE.Vector3();
    this.carFocus = false;
    // Drawn only into cascade 0, which always contains the whole shadow of the car.
    this.nearOnly = null;
    this._light = new THREE.Matrix4();
    this._lightInverse = new THREE.Matrix4();
    this._nearVisible = true;
    this.baking = false;
    this.calm = false;
  }

  // Faces run from the far cascade to the near one, so that the near-only object
  // is hidden for the first ones and shown again by the last.
  _cascade(face) { return this.cascades[this.cascades.length - 1 - face]; }
  getCamera(face = 0) { return this._cascade(face).camera; }
  getViewport(face) { return this._viewports[this.cascades.length - 1 - face]; }
  getMatrix(i = 0) { return this.cascades[i].matrix; }
  getFrustum(face = 0) {
    const cascade = this._cascade(face);
    if (this.nearOnly) {
      if (face === 0) this._nearVisible = this.nearOnly.visible;
      this.nearOnly.visible = face === this.cascades.length - 1 && !cascade.spec.still && this._nearVisible;
    }
    return cascade.due ? cascade.frustum : REJECT;
  }

  // Has every tile drawn again.
  renew() { for (const cascade of this.cascades) cascade.aim.set(1e9, 0, 0); }

  setDirection(direction) {
    this._light.lookAt(direction, _center.set(0, 0, 0), new THREE.Vector3(0, 1, 0));
    this._lightInverse.copy(this._light).transpose();
  }

  // Fits the sun map around the given points, which run along the road.
  fitStill(points) {
    const last = this.cascades.length - 1, cascade = this.cascades[last], { camera, spec } = cascade;
    const { min, max } = new THREE.Box3();
    min.setScalar(Infinity); max.setScalar(-Infinity);
    for (const p of points) {
      _center.copy(p).applyMatrix4(this._lightInverse);
      min.min(_center); max.max(_center);
    }
    // Heights show almost in full in this view, distance along the light foreshortened.
    const { margin, towards } = SUN_MAP, up = this._light.elements[5], along = Math.sqrt(1 - up * up);
    min.x -= margin; max.x += margin;
    min.y -= margin * along + 8 * up; max.y += margin * along + 24 * up;
    min.z -= margin; max.z += towards;
    camera.left = min.x; camera.right = max.x; camera.bottom = min.y; camera.top = max.y;
    camera.near = 0; camera.far = max.z - min.z;
    camera.updateProjectionMatrix();
    camera.position.set(0, 0, max.z).applyMatrix4(this._light);
    camera.quaternion.setFromRotationMatrix(this._light);
    camera.updateMatrixWorld();
    const { tile } = this.plan;
    cascade.texel = Math.max((max.x - min.x) / (tile * spec.view[2]), (max.y - min.y) / (tile * spec.view[3]));
    this._cascadeData[last].set(cascade.texel * 1.15, (-cascade.texel * 1.3) / camera.far, 0.985, 0);
    this._updateMatrix(camera, cascade.matrix, cascade.frustum, this._viewports[last]);
    cascade.frustum.least = cascade.texel * 1.5;
  }

  // Limits the next draw into the sun map to what stands around a point.
  stopAt(point, radius) {
    const { camera: whole, frustum } = this.cascades.at(-1), camera = (this._stop ??= new THREE.OrthographicCamera());
    _center.copy(point).applyMatrix4(this._lightInverse);
    camera.left = _center.x - radius; camera.right = _center.x + radius;
    camera.bottom = _center.y - radius * 0.7; camera.top = _center.y + radius * 0.7;
    camera.near = 0; camera.far = whole.far;
    camera.updateProjectionMatrix();
    camera.position.copy(whole.position);
    camera.quaternion.copy(whole.quaternion);
    // The whole map's camera sits on the light's axis, so both share one origin.
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(_matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  }

  updateMatrices(light, viewCamera) {
    const { cascades } = this, n = cascades.length;
    if (this.baking) {
      for (const c of cascades) c.due = !!c.spec.still;
      this._scissor(n - 1, n - 1);
      return;
    }
    _forward.set(0, 0, -1).transformDirection(viewCamera.matrixWorld);
    // Looking steeply down or up, keep the coverage around what is in view.
    const flat = Math.hypot(_forward.x, _forward.z);
    // Near cascades are redrawn every frame. The far ones take turns, and the second
    // sits out the frame that draws the farthest, so no frame draws all four, unless
    // a camera cut or a look back has moved what they should cover.
    let far = false, cuts = 0;
    for (let i = n - 1; i >= 0; i--) {
      const cascade = cascades[i], { every, ahead, radius, still } = cascade.spec;
      if (still) { cascade.due = false; continue; }
      if (every === 1 && !(this.calm && i > 0)) { cascade.due = true; continue; }
      _center.setFromMatrixPosition(viewCamera.matrixWorld).addScaledVector(_forward, ahead);
      const cut = _center.distanceToSquared(cascade.aim) > (radius * 0.3) ** 2;
      cascade.due = cut || (!far && this.frame - cascade.drawn >= every * (this.calm ? 2 : 1));
      if (!cascade.due) continue;
      if (cut) cuts++;
      far = every > 1;
      cascade.aim.copy(_center);
      cascade.drawn = this.frame;
    }
    if (n > 3 && cascades[3].due && !cuts) cascades[1].due = false;
    let from = 0, to = 0;
    for (let i = 0; i < n; i++) {
      const cascade = cascades[i];
      const { spec, camera, texel } = cascade;
      if (!cascade.due) continue;
      const locked = i === 0 && (this.carFocus || this.plan.still);
      if (locked) _center.copy(this.focus);
      else {
        const ahead = i === 0 ? spec.radius * 0.9 : spec.ahead;
        _center.setFromMatrixPosition(viewCamera.matrixWorld);
        _center.x += _forward.x * ahead;
        _center.y += _forward.y * ahead * (flat < 0.5 ? 1 : 0.35);
        _center.z += _forward.z * ahead;
      }
      _center.applyMatrix4(this._lightInverse);
      if (!locked) {
        _center.x = Math.round(_center.x / texel) * texel;
        _center.y = Math.round(_center.y / texel) * texel;
      }
      _center.z += spec.reach;
      _center.applyMatrix4(this._light);
      camera.position.copy(_center);
      camera.quaternion.setFromRotationMatrix(this._light);
      camera.coordinateSystem = viewCamera.coordinateSystem;
      camera.updateMatrixWorld();
      this._updateMatrix(camera, cascade.matrix, cascade.frustum, this._viewports[i]);
      // Cascade 0 is always due.
      if (this._viewports[i].x < this._viewports[from].x) from = i;
      if (this._viewports[i].x > this._viewports[to].x) to = i;
    }
    this._scissor(from, to);
    this.frame++;
  }

  // Limits clearing and drawing to one run of tiles.
  _scissor(from, to) {
    const { x, y } = this.mapSize, a = this._viewports[from], b = this._viewports[to];
    this.map.scissorTest = true;
    this.map.scissor.set(x * a.x, y * a.y, x * (b.x + b.z - a.x), y * a.w);
  }
}

// Soft shadows of the drifting clouds, for anything the sun lights. A slice through
// slow noise, slid along the sun's direction so slopes and sea agree about it.
// drift.xy moves it, drift.z is how dark it gets. Faint around the camera, where a
// passing cloud would only make the car and the road look flat.
export const cloudShadeGLSL = (sun) => /* glsl */`
#ifndef CLOUD_SHADE
#define CLOUD_SHADE
float cloudHash( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1130 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x ); }
float cloudNoise( vec2 p ) {
  vec2 i = floor( p ), u = p - i;
  u = u * u * u * ( u * ( u * 6.0 - 15.0 ) + 10.0 );
  return mix( mix( cloudHash( i ), cloudHash( i + vec2( 1.0, 0.0 ) ), u.x ),
    mix( cloudHash( i + vec2( 0.0, 1.0 ) ), cloudHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
float sunCloud( vec3 p, vec3 drift ) {
  vec2 q = ( p.xz - vec2( ${(sun.x / sun.y).toFixed(5)}, ${(sun.z / sun.y).toFixed(5)} ) * p.y ) / 430.0 + drift.xy;
  float n = cloudNoise( q ) * 0.66 + cloudNoise( q * 2.3 + 7.7 ) * 0.34;
  float near = 1.0 - 0.75 * ( 1.0 - smoothstep( 60.0, 380.0, distance( p, cameraPosition ) ) );
  return 1.0 - drift.z * near * smoothstep( 0.53, 0.72, n );
}
#endif
`;

const FILTERS = /* glsl */`
#if defined( SHADOWMAP_TYPE_PCF ) || defined( SUN_LOOKUP )
  #define SUN_SAMPLER mediump sampler2DShadow
  #define SUN_TAP( u, v ) textureLod( map, vec3( base + vec2( u, v ) * texel, z ), 0.0 )
  // Fixed-weight bilinear kernels: five texels wide near, three far. No noise,
  // because nothing later in the frame would average it away.
  float sunPcf5( SUN_SAMPLER map, vec2 uv, float z, vec2 size ) {
    vec2 texel = 1.0 / size;
    vec2 p = uv * size, b = floor( p + 0.5 ), st = p + 0.5 - b;
    vec2 base = ( b - 0.5 ) * texel;
    vec2 w0 = 4.0 - 3.0 * st, w2 = 1.0 + 3.0 * st;
    vec2 o0 = ( 3.0 - 2.0 * st ) / w0 - 2.0, o1 = ( 3.0 + st ) / 7.0, o2 = st / w2 + 2.0;
    float s = w0.x * w0.y * SUN_TAP( o0.x, o0.y ) + 7.0 * w0.y * SUN_TAP( o1.x, o0.y ) + w2.x * w0.y * SUN_TAP( o2.x, o0.y )
      + w0.x * 7.0 * SUN_TAP( o0.x, o1.y ) + 49.0 * SUN_TAP( o1.x, o1.y ) + w2.x * 7.0 * SUN_TAP( o2.x, o1.y )
      + w0.x * w2.y * SUN_TAP( o0.x, o2.y ) + 7.0 * w2.y * SUN_TAP( o1.x, o2.y ) + w2.x * w2.y * SUN_TAP( o2.x, o2.y );
    return s / 144.0;
  }
  float sunPcf3( SUN_SAMPLER map, vec2 uv, float z, vec2 size ) {
    vec2 texel = 1.0 / size;
    vec2 p = uv * size, b = floor( p + 0.5 ), st = p + 0.5 - b;
    vec2 base = ( b - 0.5 ) * texel;
    vec2 w0 = 3.0 - 2.0 * st, w1 = 1.0 + 2.0 * st;
    vec2 o0 = ( 2.0 - st ) / w0 - 1.0, o1 = st / w1 + 1.0;
    return ( w0.x * w0.y * SUN_TAP( o0.x, o0.y ) + w1.x * w0.y * SUN_TAP( o1.x, o0.y )
      + w0.x * w1.y * SUN_TAP( o0.x, o1.y ) + w1.x * w1.y * SUN_TAP( o1.x, o1.y ) ) / 16.0;
  }
#else
  #define SUN_SAMPLER sampler2D
  float sunPcf5( SUN_SAMPLER map, vec2 uv, float z, vec2 size ) { return step( z, textureLod( map, uv, 0.0 ).r ); }
  #define sunPcf3 sunPcf5
#endif
`;

// Each cascade's place in the atlas, 0 to 1: corner and size.
const rectGLSL = ({ cascades, extents: [w, h] }) => {
  const list = cascades.map(({ view: [x, y, u, v] }) => `vec4( ${[x / w, y / h, u / w, v / h].map((k) => k.toFixed(7)).join(', ')} )`);
  return `const vec4 SUN_RECT[ ${list.length} ] = vec4[ ${list.length} ]( ${list.join(', ')} );`;
};

// `sunShadowAt( map, position, normal, size )`: how much of the sun reaches a point.
const shadeGLSL = (plan) => /* glsl */`
  ${FILTERS}
  ${rectGLSL(plan)}
  // The cabin materials use this macro too, with cascades 1 and 2: keep its arguments.
  #define SUN_AT( i ) ( i > ${plan.cascades.length - 1} ? ${plan.cascades.length - 1} : i )
  #define SUN_CASCADE( i, filterFn ) if ( rest > 0.001 ) { \\
    vec4 data = sunShadowCascade[ SUN_AT( i ) ]; \\
    vec3 c = ( sunShadowMatrix[ SUN_AT( i ) ] * vec4( position + normal * data.x, 1.0 ) ).xyz; \\
    vec2 local = abs( ( c.xy - SUN_RECT[ SUN_AT( i ) ].xy ) / SUN_RECT[ SUN_AT( i ) ].zw * 2.0 - 1.0 ); \\
    float w = 1.0 - smoothstep( data.z, 0.985, max( local.x, local.y ) ); \\
    if ( w > 0.0 && c.z < 1.0 && c.z > 0.0 ) { \\
      lit += rest * w * filterFn( shadowMap, c.xy, c.z + data.y, size ); \\
      rest *= 1.0 - w; \\
    } \\
  }
  float sunShadowAt( SUN_SAMPLER shadowMap, vec3 position, vec3 normal, vec2 size ) {
    float lit = 0.0, rest = 1.0;
    ${plan.still ? /* glsl */`
    vec4 data = sunShadowCascade[ 1 ];
    vec3 c = ( sunShadowMatrix[ 1 ] * vec4( position + normal * data.x, 1.0 ) ).xyz;
    vec2 local = abs( ( c.xy - SUN_RECT[ 1 ].xy ) / SUN_RECT[ 1 ].zw * 2.0 - 1.0 );
    lit = max( local.x, local.y ) < 0.99 && c.z < 1.0 && c.z > 0.0 ? sunPcf3( shadowMap, c.xy, c.z + data.y, size ) : 1.0;
    // On top of that the car's own shadow.
    data = sunShadowCascade[ 0 ];
    c = ( sunShadowMatrix[ 0 ] * vec4( position + normal * data.x, 1.0 ) ).xyz;
    local = abs( ( c.xy - SUN_RECT[ 0 ].xy ) / SUN_RECT[ 0 ].zw * 2.0 - 1.0 );
    if ( max( local.x, local.y ) < 0.98 && c.z < 1.0 && c.z > 0.0 ) lit *= sunPcf3( shadowMap, c.xy, c.z + data.y, size );
    return lit;` : /* glsl */`
    SUN_CASCADE( 0, sunPcf5 )
    SUN_CASCADE( 1, sunPcf5 )
    SUN_CASCADE( 2, sunPcf3 )
    SUN_CASCADE( 3, sunPcf3 )
    return lit + rest;`}
  }
`;

function installShadowChunks(sun, plan) {
  const { ShaderChunk } = THREE, key = 'shadowmap_pars_fragment', n = plan.cascades.length;
  let chunk = ShaderChunk[key];
  if (plan.baked || chunk.includes('sunShadowAt')) return;
  if (!chunk.includes('#define SUN_LIGHT_CASCADES 2') || !chunk.includes('float getSunShadow(')) {
    throw new Error('three.js shadow chunk changed: check src/fx/shadows.js against this version');
  }
  chunk = chunk.replace('#define SUN_LIGHT_CASCADES 2', `#define SUN_LIGHT_CASCADES ${n}`);
  chunk = chunk.replace('float getSunShadow(', 'float getSunShadowStock(');
  ShaderChunk[key] = `${chunk}
#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
  ${shadeGLSL(plan)}
  float getSunShadow( SUN_SAMPLER shadowMap, SunLightShadow sunLightShadow, int shadowIndex ) {
    // The fourth component is the clouds' share, from the vertex shader.
    return vSunShadowWorldPosition.w * sunShadowAt( shadowMap, vSunShadowWorldPosition.xyz, normalize( vSunShadowWorldNormal ), sunLightShadow.shadowMapSize );
  }
#endif
`;

  // The clouds' shadows are far wider than any triangle, so they are worked out per
  // vertex: per pixel they cost 2 to 3 ms among overlapping leaves. They travel in the
  // slot of the view depth, which only the replaced function above would have read,
  // and their drift in the unused fourth components of the cascade data.
  const pars = 'shadowmap_pars_vertex', main = 'shadowmap_vertex', depth = 'vec4( worldPosition.xyz, - mvPosition.z )';
  if (!ShaderChunk[main].includes(depth)) throw new Error('three.js shadow chunk changed: check src/fx/shadows.js against this version');
  if (plan.still) {
    ShaderChunk[main] = ShaderChunk[main].replace(depth, 'vec4( worldPosition.xyz, 1.0 )');
    return;
  }
  ShaderChunk[pars] += /* glsl */`
#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
  uniform vec4 sunShadowCascade[ ${n} ];
  ${cloudShadeGLSL(sun)}
#endif
`;
  ShaderChunk[main] = ShaderChunk[main].replace(depth,
    'vec4( worldPosition.xyz, sunCloud( worldPosition.xyz, vec3( sunShadowCascade[ 0 ].w, sunShadowCascade[ 1 ].w, sunShadowCascade[ 2 ].w ) ) )');
}

// The sun's shadow for shaders outside three's lighting. Shared by reference, so
// materials that use them may be made before the sky is.
export const sunUniforms = {
  sunShadowMap: { value: null },
  sunShadowMatrix: { value: [] },
  sunShadowCascade: { value: [] },
  sunShadowSize: { value: new THREE.Vector2(1, 1) },
  sunCloudDrift: { value: new THREE.Vector3(3.1, 8.4, 0.66) },
};

// Filtered, per pixel: `sunShade( position, normal )`. Empty where nothing is looked up.
export function sunLookupGLSL(quality) {
  const plan = planFor(quality), n = plan.cascades.length;
  return plan.baked ? '' : /* glsl */`
#define SUN_LOOKUP
uniform mediump sampler2DShadow sunShadowMap;
uniform mat4 sunShadowMatrix[ ${n} ];
uniform vec4 sunShadowCascade[ ${n} ];
uniform vec2 sunShadowSize;
${shadeGLSL(plan)}
float sunShade( vec3 position, vec3 normal ) { return sunShadowAt( sunShadowMap, position, normal, sunShadowSize ); }
`;
}

// For sprites. The vertex shader picks a cascade for the whole sprite and the fragment
// shader takes one tap: comparison sampling in a vertex shader does not exist on D3D11,
// and trying it there loses the WebGL context. Null in lite.
export function sunSpriteGLSL(quality) {
  const plan = planFor(quality), n = plan.cascades.length;
  return plan.baked ? null : {
    vertex: /* glsl */`
uniform mat4 sunShadowMatrix[ ${n} ];
${rectGLSL(plan)}
vec3 sunCoord( vec3 center, vec3 position, float radius ) {
  for ( int i = 1; i < ${n}; i ++ ) {
    vec3 c = ( sunShadowMatrix[ i ] * vec4( center, 1.0 ) ).xyz;
    vec2 local = abs( ( c.xy - SUN_RECT[ i ].xy ) / SUN_RECT[ i ].zw * 2.0 - 1.0 );
    float reach = radius * length( vec3( sunShadowMatrix[ i ][ 0 ][ 1 ], sunShadowMatrix[ i ][ 1 ][ 1 ], sunShadowMatrix[ i ][ 2 ][ 1 ] ) ) * 2.0 / SUN_RECT[ i ].w;
    if ( max( local.x, local.y ) + reach < 0.99 ) return ( sunShadowMatrix[ i ] * vec4( position, 1.0 ) ).xyz;
  }
  return vec3( 0.0, 0.0, -1.0 );
}
`,
    fragment: /* glsl */`
uniform mediump sampler2DShadow sunShadowMap;
float sunVisibility( vec3 c ) { return c.z > 0.0 && c.z < 1.0 ? textureLod( sunShadowMap, c, 0.0 ) : 1.0; }
`,
  };
}

// A layer nothing else is on: a camera that sees only this draws shadow maps and no more.
const UNSEEN = 30;

export function createSun(ctx) {
  const { sun, quality, renderer } = ctx;
  const plan = planFor(quality);
  installShadowChunks(sun.direction, plan);
  const light = new SunLight(sun.color, sun.intensity);
  light.name = 'sun';
  light.position.copy(sun.direction);
  light.castShadow = !plan.baked;
  light.shadow.dispose();
  const cascades = () => {
    const made = new CascadeShadow(plan);
    made.setDirection(sun.direction);
    made.matrices = made.cascades.map((c) => c.matrix);
    return made;
  };
  let shadow = cascades();
  light.shadow = shadow;
  light.updateMatrixWorld();

  const uniforms = sunUniforms;
  uniforms.sunShadowMatrix.value = shadow.matrices;
  uniforms.sunShadowCascade.value = shadow._cascadeData;
  uniforms.sunCloudDrift.value.z = 0.66 * now.cloudShade;
  uniforms.sunShadowSize.value.copy(shadow.mapSize).multiply(shadow.getFrameExtents());

  // Draws the scenery's shadows once, for the whole course. Trees and houses near the
  // camera may only exist while it is there, so it visits the road stop by stop;
  // `visit()` lets the scenery follow.
  function drawSunMap(scene, camera, track, visit) {
    const at = { pos: new THREE.Vector3(), tangent: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3() };
    const points = [];
    for (let s = 0; s < track.length; s += 10) points.push((track.sample(s, at) ?? at).pos.clone());
    const stops = points.filter((_, i) => i % 6 === 0);
    shadow.fitStill(points);
    const viewer = new THREE.PerspectiveCamera();
    viewer.layers.set(UNSEEN);
    light.layers.enable(UNSEEN);
    const nothing = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    const { shadowMap } = renderer, { nearOnly } = shadow;
    const before = {
      target: renderer.getRenderTarget(), enabled: shadowMap.enabled, autoUpdate: shadowMap.autoUpdate, clear: renderer.clear,
      castShadow: light.castShadow, position: camera.position.clone(), quaternion: camera.quaternion.clone(), near: nearOnly?.visible,
    };
    if (plan.baked) {
      // Read as plain numbers afterwards, not compared.
      const { x, y } = uniforms.sunShadowSize.value;
      shadow.map = new THREE.WebGLRenderTarget(x, y, { depthTexture: new THREE.DepthTexture(x, y, THREE.UnsignedIntType) });
    }
    shadowMap.enabled = shadowMap.autoUpdate = light.castShadow = shadow.baking = true;
    try {
      for (let i = 0; i < stops.length; i++) {
        camera.position.copy(stops[i]);
        camera.position.y += 1.5;
        camera.lookAt(stops[(i + 1) % stops.length]);
        camera.updateMatrixWorld();
        visit();
        shadow.stopAt(stops[i], 130);
        renderer.setRenderTarget(nothing);
        renderer.render(scene, viewer);
        // Each stop adds to the last.
        renderer.clear = () => {};
      }
    } finally {
      renderer.clear = before.clear;
      shadowMap.enabled = before.enabled;
      shadowMap.autoUpdate = before.autoUpdate;
      light.castShadow = before.castShadow;
      light.layers.disable(UNSEEN);
      shadow.baking = false;
      if (nearOnly) nearOnly.visible = before.near;
      renderer.setRenderTarget(before.target);
      camera.position.copy(before.position);
      camera.quaternion.copy(before.quaternion);
      camera.updateMatrixWorld();
      nothing.dispose();
    }
  }

  // lite: takes the sun map over as numbers. Returns a function that says how much of
  // the sun reaches a point, 0 to 1, or null outside the course.
  function readSunMap() {
    const { map } = shadow, w = map.width, h = map.height;
    const target = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
    const copy = new Fullscreen({
      uniforms: { tDepth: { value: map.depthTexture } },
      fragmentShader: `varying vec2 vUv; uniform highp sampler2D tDepth;
        void main() { float z = texture2D(tDepth, vUv).r * 255.0; gl_FragColor = vec4(floor(z) / 255.0, fract(z), 0.0, 1.0); }`,
    });
    const previous = renderer.getRenderTarget();
    copy.render(renderer, target);
    const bytes = new Uint8Array(w * h * 4), depth = new Uint16Array(w * h);
    renderer.readRenderTargetPixels(target, 0, 0, w, h, bytes);
    renderer.setRenderTarget(previous);
    for (let i = 0; i < depth.length; i++) depth[i] = bytes[i * 4] * 255 + bytes[i * 4 + 1];
    copy.dispose();
    target.dispose();
    map.depthTexture.dispose();
    map.dispose();
    shadow.map = null;
    const m = shadow.cascades.at(-1).matrix.elements, { x: offset, y: bias } = shadow._cascadeData.at(-1);
    return (px, py, pz, nx = 0, ny = 0, nz = 0) => {
      const x = px + nx * offset, y = py + ny * offset, z = pz + nz * offset;
      const u = (m[0] * x + m[4] * y + m[8] * z + m[12]) * w - 0.5, v = (m[1] * x + m[5] * y + m[9] * z + m[13]) * h - 0.5;
      const far = (m[2] * x + m[6] * y + m[10] * z + m[14] + bias) * 65025;
      const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
      if (!(i >= 1 && j >= 1 && i < w - 2 && j < h - 2)) return null;
      let sum = 0;
      for (let q = -1; q < 3; q++) {
        const row = (j + q) * w + i, k = q < 0 ? 1 - b : q > 1 ? b : 1;
        sum += k * ((depth[row - 1] >= far ? 1 - a : 0) + (depth[row] >= far) + (depth[row + 1] >= far) + (depth[row + 2] >= far ? a : 0));
      }
      return sum / 9;
    };
  }

  // How much of the course lies in the sun: one number for every 10 m of road, taken
  // from points beside and above it and spread over what the driver looks at. Weak
  // machines open the exposure with it instead of measuring the picture.
  function sunAlong(track, shadeAt) {
    const at = { pos: new THREE.Vector3(), tangent: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3() };
    const spots = [[-9, 2.5], [-5, 0.4], [0, 0.4], [5, 0.4], [9, 2.5], [0, 5]], n = Math.floor(track.length / 10), rows = spots.length;
    const lit = new Float32Array(n), places = new Float32Array(n * rows * 4);
    for (let i = 0; i < n; i++) {
      const p = track.sample(i * 10, at) ?? at;
      spots.forEach(([across, up], j) => {
        const x = p.pos.x + p.right.x * across, y = p.pos.y + up, z = p.pos.z + p.right.z * across;
        places.set([x, y, z, 1], (j * n + i) * 4);
        if (shadeAt) lit[i] += (shadeAt(x, y, z) ?? 1) / rows;
      });
    }
    if (!shadeAt) {
      const where = new THREE.DataTexture(places, n, rows, THREE.RGBAFormat, THREE.FloatType);
      where.needsUpdate = true;
      uniforms.sunShadowMap.value = shadow.map?.depthTexture ?? null;
      const pass = new Fullscreen({
        uniforms: { ...uniforms, tWhere: { value: where } },
        fragmentShader: `uniform highp sampler2D tWhere;\n${sunLookupGLSL(ctx.quality)}
          void main() { vec3 p = texelFetch(tWhere, ivec2(gl_FragCoord.xy), 0).xyz; gl_FragColor = vec4(vec3(sunShade(p, vec3(0.0, 1.0, 0.0))), 1.0); }`,
      });
      const target = new THREE.WebGLRenderTarget(n, rows, { depthBuffer: false }), bytes = new Uint8Array(n * rows * 4), previous = renderer.getRenderTarget();
      pass.render(renderer, target);
      renderer.readRenderTargetPixels(target, 0, 0, n, rows, bytes);
      renderer.setRenderTarget(previous);
      for (let i = 0; i < n * rows; i++) lit[i % n] += bytes[i * 4] / 255 / rows;
      pass.dispose(); target.dispose(); where.dispose();
    }
    return lit.map((_, i) => { let sum = 0; for (let k = -1; k < 6; k++) sum += lit[(i + k + n) % n]; return sum / 7; });
  }

  return {
    light,
    get shadow() { return shadow; },
    plan,
    // Further views of the same frame: each has cascades of its own, or the far ones would
    // have to be drawn again for every view. Where the scenery's shadows are drawn once for
    // the whole course, all views share them.
    lend: () => (plan.still ? shadow : cascades()),
    use(next) {
      if (next === shadow) return;
      light.shadow = shadow = next;
      uniforms.sunShadowMatrix.value = next.matrices;
      uniforms.sunShadowCascade.value = next._cascadeData;
    },
    sunAlong,
    // Shared by reference: effect materials put these in their own uniforms.
    uniforms,
    drawSunMap,
    readSunMap,
    update(dt = 0) {
      uniforms.sunShadowMap.value = shadow.map?.depthTexture ?? null;
      if (plan.still) return;
      const drift = uniforms.sunCloudDrift.value;
      // About 8 m/s, the way the cirrus is combed.
      drift.x -= dt * 0.0172; drift.y += dt * 0.0073;
      shadow._cascadeData[0].w = drift.x;
      shadow._cascadeData[1].w = drift.y;
      shadow._cascadeData[2].w = drift.z;
    },
  };
}
