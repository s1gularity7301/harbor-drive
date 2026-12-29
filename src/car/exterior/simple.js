// The car for weak machines: one opaque mesh, one glass mesh, a shadow on the ground.
// Cut from the same surfaces as the full car, with small things painted (skin.js).
//   low   its own shader: the painted picture, one look at the environment, two shadow taps
//   lite  the shared cheap material, with the car's bones and lamps added to it
import * as THREE from 'three';
import { CAR } from '../../core/carSpec.js';
import { glslFloat, glslVec3 as v3, landLike, now, skyLike } from '../../core/daytime.js';
import { clamp, lerp, smoothstep } from '../../core/math.js';
import { LAMP_GLSL, lampUniforms } from '../../fx/lamps.js';
import { liteMap, liteMaterial } from '../../fx/lite.js';
import { PAINTS } from '../materials.js';
import { simpleWheel } from '../wheels.js';
import { createCaster } from './caster.js';
import { GLOW, glows } from './glow.js';
import { MIRROR_GLSL, MIRROR_ID } from './mirrorView.js';
import { Part, skin } from './mesher.js';
import { createMotion } from './motion.js';
import { FACE, HEX } from './picture.js';
import { contactShadow } from './pieces.js';
import { BONE, createRig, linear, Packer, RIG_VERTEX, drawFrom } from './rig.js';
import { PICTURE, WHITE } from './shape.js';
import { installSheet, studioEnvironment, studioFloor } from './studio.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;

// ---------------------------------------------------------------- shading
const PAINTED = 15;
// colour, gloss, metal: gloss scales every reflection, metal tints it
const LOOK = {
  paint: ['#ffffff', 1, 0.8, PAINTED], shell: ['#ffffff', 1, 0.8, PAINTED], black: ['#0b0c0d', 0.04, 0], gloss: ['#050607', 0.9, 0], carbon: ['#1d1e20', 0.40, 0], satin: ['#17181a', 0.34, 0],
  rubber: ['#1c1c1d', 0.08, 0], well: ['#060607', 0, 0], rim: ['#6a6e74', 0.62, 0.9], lip: ['#777b81', 0.75, 0.95], caliper: ['#d9a227', 0.5, 0], nut: ['#b5121c', 0.6, 0.6],
  disc: ['#6d6b69', 0.35, 0.5, GLOW.discF], discR: ['#6d6b69', 0.35, 0.5, GLOW.discR], chrome: ['#a7b1bd', 1, 1], titanium: ['#8d8078', 0.8, 1], picture: ['#ffffff', 0.12, 0], window: ['#ffffff', 0.8, 0],
  mirror: ['#10151c', 1, 0.45, MIRROR_ID],
  drl: ['#b9c2c8', 0.5, 0, GLOW.drl], low: ['#9aa2a8', 0.5, 0, GLOW.low], tail: ['#5a0306', 0.5, 0, GLOW.tail], brake: ['#5a0306', 0.5, 0, GLOW.brake], reverse: ['#9aa0a4', 0.4, 0, GLOW.reverse],
  tailL: ['#5a0306', 0.5, 0, GLOW.tailL], tailR: ['#5a0306', 0.5, 0, GLOW.tailR],
  indicatorL: ['#6b3c0c', 0.4, 0, GLOW.indicatorL], indicatorR: ['#6b3c0c', 0.4, 0, GLOW.indicatorR],
  cloth: ['#2a2b2f', 0.05, 0], trim: ['#141518', 0.06, 0], dash: ['#1d1e21', 0.06, 0], suit: ['#26282d', 0.05, 0], glove: ['#0f0f11', 0.08, 0], helmet: ['#a9adb0', 0.7, 0], stripe: ['#a80f1a', 0.7, 0], visor: ['#0a0b0d', 1, 0],
};
export const look = (table) => (name) => {
  const [color, gloss, metal, id = 0] = table[name] ?? (() => { throw new Error(`no look for ${name}`); })();
  return [...linear(color), gloss, metal, id / 255];
};

const VERTEX = /* glsl */`
${RIG_VERTEX}
uniform vec3 uPaint;
uniform float uPaintMetal;
uniform vec3 uGlow[ 16 ];
varying vec3 vColor;
varying vec3 vGlow;
varying vec3 vNormal;
varying vec3 vRay;
varying vec4 vLook; // gloss, metal, sky seen, blur
varying vec2 vUv;
varying float vPlain;
varying float vPaint; // 1 paint, 2 glass of the door mirrors
#include <common>
#include <shadowmap_pars_vertex>
void main() {
  int id = int( surf.z + 0.5 );
  mat4 bone = uBones[ int( surf.w + 0.5 ) ];
  vec3 objectNormal = mat3( bone ) * normal;
  vec4 worldPosition = modelMatrix * ( bone * vec4( position, 1.0 ) );
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  vec3 transformedNormal = normalMatrix * objectNormal;
  bool painted = id == ${PAINTED};
  vColor = tint.rgb * tint.rgb * ( painted ? uPaint : vec3( 1.0 ) );
  vGlow = uGlow[ id ];
  vPaint = id == ${MIRROR_ID} ? 2.0 : float( painted );
  vLook = vec4( surf.xy / 255.0, tint.a, 0.0 );
  if ( painted ) vLook.y = uPaintMetal;
  vLook.w = 1.0 - vLook.x;
  vNormal = mat3( modelMatrix ) * objectNormal;
  vRay = worldPosition.xyz - cameraPosition;
  vUv = uv;
  // From a few metres on the honeycomb of the grilles is finer than the pixels: a dark tone
  vPlain = uv.x > ${(HEX.x / PICTURE.w).toFixed(5)} && uv.x < ${((HEX.x + HEX.w) / PICTURE.w).toFixed(5)} && uv.y > ${(HEX.y / PICTURE.h).toFixed(5)} ? smoothstep( 3.2, 5.0, length( vRay ) ) : 0.0;
  #include <shadowmap_vertex>
}`;

const FRAGMENT = /* glsl */`
uniform sampler2D uSkin;
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform float uSky;
uniform float uIndoor;
uniform float uTravel;
uniform float uAlpha;
uniform vec4 uTravelAxis;
varying vec3 vColor;
varying vec3 vGlow;
varying vec3 vNormal;
varying vec3 vRay;
varying vec4 vLook;
varying vec2 vUv;
varying float vPlain;
varying float vPaint;
#include <common>
uniform samplerCube uEnv;
uniform float uEnvLods;
${MIRROR_GLSL}
${now.lamps ? LAMP_GLSL : ''}
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
  float oneTap( sampler2DShadow map, vec2 uv, float z, vec2 size ) { return textureLod( map, vec3( uv, z ), 0.0 ); }
  float carShadow( sampler2DShadow shadowMap, vec3 position, vec3 normal, vec2 size ) {
    float lit = 0.0, rest = 1.0;
    SUN_CASCADE( 0, oneTap )
    float own = lit + rest;
    // Houses and hills are in a second map that was drawn once for the whole course
    lit = 0.0; rest = 1.0;
    SUN_CASCADE( 1, oneTap )
    return own * ( lit + rest );
  }
#endif
void main() {
  vec3 skin = mix( texture2D( uSkin, vUv ).rgb, vec3( 0.012 ), vPlain );
  vec3 base = vColor * skin, N = normalize( vNormal ), D = normalize( vRay ), R = reflect( D, N );
  float gloss = vLook.x * min( 1.0, 0.12 + skin.g ), metal = vLook.y, open = vLook.z;
  float lit = 1.0;
  #if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
    lit = vSunShadowWorldPosition.w * carShadow( sunShadowMap[ 0 ], vSunShadowWorldPosition.xyz, normalize( vSunShadowWorldNormal ), sunLightShadows[ 0 ].shadowMapSize );
  #endif
  lit *= smoothstep( 0.08, 0.5, open );
  vec3 sun = uSunColor * ( lit * ( 1.0 - uIndoor ) ); // the sun map does not know the tunnel
  float up = N.y * 0.5 + 0.5, toSun = dot( N, uSun );
  // Sky from above, warm road light from below, both a little stronger on the sun's side
  vec3 fill = mix( ${v3(landLike([0.105, 0.098, 0.092]))}, ${v3(skyLike([0.235, 0.330, 0.480]))}, up * up ) * ( 1.0 + 0.35 * dot( N.xz, normalize( uSun.xz ) ) );
  fill = fill * uSky + vec3( 0.21, 0.175, 0.125 ) * ( uIndoor * ( 0.45 + 0.55 * up ) );
  vec3 color = base * ( 1.0 - 0.85 * metal ) * ( fill * open + sun * max( toSun, 0.0 ) * RECIPROCAL_PI );

  // Mirrored surroundings: horizon and sky, with houses and trees sliding past
  vec3 seen = textureLod( uEnv, R, 0.6 + ( uEnvLods - 1.0 ) * vLook.w ).rgb;
  vec2 aside = vec2( dot( R.xz, uTravelAxis.xy ), dot( R.xz, uTravelAxis.zw ) );
  float along = aside.x / max( abs( aside.y ), 0.60 ) * 2.2 + uTravel, roof = ( 0.10 + 0.055 * sin( along ) + 0.04 * sin( along * 2.7 + 1.3 ) ) * smoothstep( 0.02, 0.30, abs( aside.y ) );
  roof *= 1.0 - 0.95 * smoothstep( 0.72, 0.94, N.y ); // bonnet and roof see the sky above the houses
  seen = mix( ${v3(landLike([0.085, 0.088, 0.080]))} + 0.05 * seen, seen, smoothstep( roof - 0.02 - 0.12 * vLook.w, roof + 0.03 + 0.12 * vLook.w, R.y + 0.35 * step( R.y, 0.0 ) ) );
  // In the tunnel: its bright walls, the dark vault, and the lamps passing overhead
  vec3 lined = vec3( 0.27, 0.225, 0.155 ) * ( 0.25 + 0.75 * smoothstep( -0.25, 0.10, R.y ) * ( 1.0 - 0.7 * smoothstep( 0.35, 0.75, R.y ) ) )
    + vec3( 2.6, 2.1, 1.3 ) * ( smoothstep( 0.55, 0.62, R.y ) * ( 1.0 - smoothstep( 0.72, 0.80, R.y ) ) * smoothstep( 0.80, 0.97, sin( along * 1.7 ) ) );
  seen = mix( seen * uSky, lined, uIndoor ) * open;

  float face = max( -dot( D, N ), 0.0 ), g = 1.0 - face, edge = g * g; edge *= edge * g;
  bool painted = vPaint > 0.5 && vPaint < 1.5;
  float clear = ( 0.045 + ( painted ? 0.32 : 0.955 ) * edge ) * gloss;
  #ifdef GLASS
    float a = mix( uAlpha, 1.0, clear );
    color = ( base * fill * ( a - clear ) + seen * clear ) / a;
  #else
    // Paint keeps its colour: its flakes gather light from all around, whatever the sky's
    // colour is, and the lacquer over them never becomes a mirror (as in materials.js)
    float bright = dot( seen, vec3( 0.2126, 0.7152, 0.0722 ) );
    color += painted ? mix( seen, vec3( bright ), 0.6 ) * base * ( 1.25 * metal * gloss ) + seen * ( clear / ( 1.0 + 0.5 * bright ) ) : seen * ( base * metal * gloss + clear );
  #endif
  // The sun: a broad sheen in the metal flakes, a hard point in the lacquer
  float shine = max( dot( R, uSun ), 0.0 ), wide = shine * shine; wide *= wide; wide *= wide; float mid = wide * wide; mid *= mid;
  color += sun * gloss * ( base * metal * ( 0.10 * wide + 0.55 * mid ) + vec3( 0.9 ) * pow( shine, 700.0 ) * gloss );
  color += vGlow * skin;
  ${now.lamps ? /* glsl */`{
    vec3 lampShine, near = lampLight( cameraPosition + vRay, N, - D, 0.42, lampShine );
    color += base * near * ( 1.0 - 0.6 * metal ) * open + lampShine * gloss * ( base * metal + 0.05 ) * open;
  }` : ''}
  #ifndef GLASS
    if ( vPaint > 1.5 ) color = 0.9 * mirrorView( R, uSun, 1.0 - uIndoor ) + 0.12 * seen;
  #endif
  #ifdef GLASS
    gl_FragColor = vec4( color, min( 1.0, a + 0.4 * pow( shine, 700.0 ) ) );
  #else
    gl_FragColor = vec4( color, 1.0 );
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// lite: the same vertex data on the shared material. `shineOf` bends its formula so that
// each vertex has its own gloss instead of one for the whole mesh.
const LITE_PARS = /* glsl */`
${RIG_VERTEX}
uniform vec3 uPaint;
uniform vec3 uGlow[ 16 ];
varying float vFlake; // painted: 1 seen squarely, 0 at a flat angle; anything else: -1
float glossy = 0.0, strength = 0.0;
// Paint keeps its colour at a flat angle, or the bonnet turns pink before the driver.
float shineOf( float e ) { if ( vFlake > 0.5 ) { vFlake = 1.0 - smoothstep( 0.03, 0.16, e ); e = min( e, 0.55 ) * 0.28; } return ( strength * ( glossy + ( 1.0 - glossy ) * e ) - e ) / ( 1.0 - e ); }
vec4 ownTint() { return tint; }`;
// Painted grilles and vents reflect less than the paint around them.
const LITE_PIXEL_PARS = /* glsl */`
varying float vFlake;
vec3 shineIn() { return vShine; }
#define vShine shineHere`;
// The flakes under the lacquer mirror the surroundings in the colour of the paint: bright
// where the sky is seen, dark towards the ground. That is what makes it look like metal.
const LITE_PIXEL = /* glsl */`
  vec3 shineHere = shineIn();
  shineHere.z *= min( 1.0, 0.15 + texel.g );
  // From a blurred copy: with corners this far apart a sharp skyline tears into teeth
  float around = dot( texture2D( uShine, shineHere.xy, 3.0 ).rgb, vec3( 0.33 ) );
  texel.rgb *= mix( 1.0, 0.38 + 0.78 * smoothstep( 0.38, 0.86, around ), max( vFlake, 0.0 ) );
  // The sheen that every surface gets would wash the paint out
  if ( vFlake > -0.5 ) {
    vec3 pure = max( 1.0 - 0.48 * vAir / max( vLight, vec3( 0.05 ) ), 0.0 );
    texel.rgb *= pure * ( 1.12 / max( pure.r, max( pure.g, max( pure.b, 0.1 ) ) ) );
    // Between corners this far apart the mirrored horizon would run in waves over the bonnet
    shineHere.z *= 0.25 + 0.75 * vFlake;
  }`;
const LITE_VERTEX = /* glsl */`
  int id = int( surf.z + 0.5 );
  mat4 bone = uBones[ int( surf.w + 0.5 ) ];
  at = ( bone * vec4( position, 1.0 ) ).xyz;
  facing = mat3( bone ) * normal;
  vec4 own = ownTint();
  tint *= own.rgb * own.rgb;
  strength = surf.x / 255.0;
  vFlake = -1.0;
  glossy = mix( 0.07, 0.55, surf.y / 255.0 );
  lit.x *= smoothstep( 0.08, 0.5, own.a );
  lit.y *= own.a;
  if ( id == ${PAINTED} ) {
    // The broad gleam of the flakes around the sun
    tint *= uPaint;
    glossy = 0.07;
    vFlake = 1.0;
    float gleam = max( dot( reflect( normalize( ( modelMatrix * vec4( at, 1.0 ) ).xyz - cameraPosition ), normalize( mat3( modelMatrix ) * facing ) ), ATM_SUN ), 0.0 );
    gleam *= gleam; gleam *= gleam; gleam *= gleam;
    lit.w += gleam * ${glslFloat(0.20 * Math.min(1, now.light.intensity / 5.4))} * lit.x;
  }
  vec3 glow = uGlow[ id ];
  if ( id == ${MIRROR_ID} ) {
    // Too few corners for the picture of the other tiers: its four bands, by height
    vec2 back = - normalize( ( modelMatrix * vec4( 0.0, 0.0, 1.0, 0.0 ) ).xz );
    float warm = 0.5 + 0.5 * dot( back, ATM_SUN_AZ ), up = own.a; warm *= warm;
    glow = up > 0.5 ? mix( mix( ${v3(skyLike([0.56, 0.70, 0.88], 'away'))}, ${v3(skyLike([0.98, 0.86, 0.72], 'toward'))}, warm ), ${v3(skyLike([0.24, 0.41, 0.74]))}, smoothstep( 0.55, 1.0, up ) ) : mix( ${v3(landLike([0.13, 0.14, 0.155]))}, ${v3(landLike([0.21, 0.235, 0.25]))}, up * 2.0 );
    glow = mix( vec3( 0.12, 0.10, 0.07 ) * ( 0.5 + up ), glow, lit.y );
    tint = glow / max( glow.r, max( glow.g, glow.b ) );
    lit = vec4( 0.0 ); strength = 0.0; glossy = 0.0;
  }
  float most = max( glow.r, max( glow.g, glow.b ) );
  if ( most > 0.01 ) { tint = mix( tint, glow / most, min( 1.0, most ) ); lit.w = most / 8.0; }`;

export function simpleMaterials(ctx, map, rig, rich) {
  const own = {
    uBones: rig.uniform, uSkin: { value: map }, uPaint: { value: new THREE.Color() }, uPaintMetal: { value: 0.8 }, uGlow: { value: Array.from({ length: 16 }, () => new THREE.Color(0)) },
    uSun: { value: ctx.sun.direction }, uSunColor: { value: ctx.sun.color.clone().multiplyScalar(ctx.sun.intensity) }, uSky: { value: 1 }, uIndoor: { value: 0 },
    uTravel: { value: 0 }, uTravelAxis: { value: new THREE.Vector4(0, 1, 1, 0) }, uEnv: { value: null }, uEnvLods: { value: 6 },
  };
  if (!rich) {
    const { uBones, uPaint, uGlow } = own;
    const make = (name, options) => {
      const m = liteMaterial(ctx, { name, moving: true, gloss: 0.07, pars: LITE_PARS, vertex: LITE_VERTEX, pixelPars: LITE_PIXEL_PARS, pixel: LITE_PIXEL, uniforms: { uBones, uPaint, uGlow }, ...options });
      m.defines.GLOSS = 'shineOf( edge * edge * 0.8 )';
      return m;
    };
    const body = make('car-lite', { map });
    own.uSkin = body.uniforms.uMap;
    return { uniforms: own, body, glass: make('car-lite-glass', { transparent: true, depthWrite: false, opacity: 0.55 }), follow() {} };
  }
  const make = (glass) => new THREE.ShaderMaterial({
    name: glass ? 'simpleGlass' : 'simpleCar', lights: true, defines: glass ? { GLASS: 1 } : {},
    vertexShader: VERTEX, fragmentShader: FRAGMENT,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...own, ...(now.lamps ? lampUniforms : {}), uAlpha: { value: 0.55 } },
    transparent: glass, depthWrite: !glass,
  });
  return {
    uniforms: own, body: make(false), glass: make(true),
    // Where the light comes from at this moment; cheap enough for every frame.
    follow(dt, state, object) {
      const env = ctx.scene.environment;
      if (env !== own.uEnv.value) { own.uEnv.value = env; own.uEnvLods.value = Math.max(1, (env?.mipmaps?.length ?? 7) - 1); }
      own.uSky.value = ctx.scene.environmentIntensity ?? 1;
      own.uIndoor.value = ctx.modules?.sky?.indoor ?? 0;
      const m = object.matrixWorld.elements;
      own.uTravelAxis.value.set(m[8], m[10], m[0], m[2]);
      own.uTravel.value = (own.uTravel.value + (state?.speed ?? 0) * dt * 0.35) % (TAU * 10);
    },
  };
}

// ---------------------------------------------------------------- shape
function pack(model, full) {
  const { half, one, moving = [], cabin, driver, steering } = model.simple(full);
  const P = new Packer(look({ ...LOOK, ...model.plainLook })), G = new Packer(look({ glass: ['#0a1210', 1, 0] }));
  const plain = (part) => { for (let k = 0; k < part.t.length; k += 2) { part.t[k] = WHITE[0]; part.t[k + 1] = WHITE[1]; } return part; };
  const keep = new Set(['paint', 'window', 'picture']); // these carry places in the picture
  const { glass, indicator, tailEnd, paint, ...rest } = half;
  P.add(paint, 'paint', { side: 0 });
  for (const s of [1, -1]) P.add(plain(indicator), s > 0 ? 'indicatorL' : 'indicatorR', { side: s }).add(plain(tailEnd), s > 0 ? 'tailL' : 'tailR', { side: s });
  for (const [name, part] of Object.entries(rest)) P.add(keep.has(name) ? part : plain(part), name, { side: 0 });
  for (const [name, part] of Object.entries(one)) P.add(keep.has(name) ? part : plain(part), name);
  for (const [bone, set] of moving) for (const [name, part] of Object.entries(set)) P.add(plain(part), name, { bone });
  for (const front of [true, false]) {
    const w = simpleWheel(model.spec, front, full, model.wheels, FACE);
    for (const [name, both] of Object.entries(w)) for (const right of [0, 1]) {
      const part = (right && both.right) || both;
      if (name !== 'face') plain(part);
      P.add(part, name === 'face' ? 'picture' : name === 'disc' && !front ? 'discR' : name, { bone: BONE.spin + (front ? 0 : 2) + right });
    }
    if (full) for (const right of [0, 1]) {
      const R = model.spec.brakeDisc[front ? 'front' : 'rear'], mid = front ? -Math.PI / 2 - 0.12 : Math.PI / 2 + 0.12, h = front ? 0.59 : 0.40, rows = [];
      for (let k = 0; k <= 6; k++) { const a = mid + lerp(-h, h, k / 6); rows.push([[0.018, R + 0.022], [0.022, R - 0.004], [0.022, R - 0.072], [0.010, R - 0.080]].map(([x, r]) => [x, r * Math.cos(a), r * Math.sin(a)])); }
      const c = new Part();
      skin(c, rows.reverse(), { closed: false, caps: false });
      P.add(plain(c), 'caliper', { bone: BONE.corner + (front ? 0 : 2) + right, side: right ? -1 : 1 });
    }
  }
  for (const [name, part] of Object.entries(driver)) P.add(plain(part), name, { where: 'out' });
  for (const [name, part] of Object.entries(cabin)) P.add(plain(part), name, { side: 0, where: 'cabin' });
  P.add(plain(steering), 'trim', { bone: BONE.wheel, where: 'cabin' });
  G.add(plain(glass), 'glass', { side: 0 });
  return { body: P, glass: G };
}

// ---------------------------------------------------------------- the car
export function createSimpleExterior(ctx) {
  const full = ctx.quality.detail > 0;
  const object3d = new THREE.Group(), rig = createRig(), shadow = contactShadow();
  object3d.name = 'exterior';
  const motion = createMotion(ctx, rig, shadow);
  const mats = simpleMaterials(ctx, new THREE.Texture(), rig, full), { uGlow, uPaint, uPaintMetal } = mats.uniforms;
  // From the seat only what lies ahead of it is drawn
  const eye = CAR.eye, seats = [V(eye.x, eye.y + 0.05, eye.z), V(eye.x - 0.1, eye.y - 0.04, eye.z - 0.1), V(eye.x + 0.1, eye.y, eye.z - 0.05), V(0, 0.95, 0.98)];
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mats.body), pane = new THREE.Mesh(new THREE.BufferGeometry(), mats.glass);
  mesh.name = 'body';
  pane.name = 'glass';
  pane.renderOrder = 4;
  mesh.receiveShadow = full;
  object3d.add(mesh, pane, shadow);
  const caster = full ? createCaster(rig, false) : null;
  if (caster) object3d.add(caster);

  const setPaint = (color) => {
    const p = PAINTS.find((q) => q.color === String(color).toLowerCase());
    if (!p) return false;
    uPaint.value.set(p.base);
    uPaintMetal.value = p.metal;
    return true;
  };
  setPaint(PAINTS[0].color);
  if (!ctx.modules?.sky && !ctx.scene.environment) {
    ctx.scene.environment = studioEnvironment(ctx.renderer, ctx.sun);
    if (!ctx.modules?.world) object3d.add(studioFloor());
  }
  if (ctx.params?.has('studio')) installSheet(ctx);

  let view = 'chase', place = 'outside', model = null;
  // The cockpit is made in slices after the start. Until then the seat has the plain cabin.
  const show = () => {
    const cabin = ctx.modules?.car?.interior, next = view === 'hood' ? 'seat' : view !== 'cockpit' ? 'outside' : cabin && !cabin.ready ? 'waiting' : 'seat';
    if (next !== place) drawFrom(mesh, (place = next));
  };
  return {
    object3d,
    paints: PAINTS.map(({ name, color }) => ({ name, color })),
    setPaint,
    setIndicators: motion.setIndicators,
    lamp: motion.lamp, // 0 to 1: what is lit just now, for the light it throws
    get exhausts() { return model.exhausts.map(({ position, direction }) => ({ position: V(...position), direction: V(...direction) })); },
    // Puts another body on the same materials.
    wear(next) {
      const started = performance.now();
      model = next;
      motion.wear(model);
      const { body, glass } = pack(model, full), { uSkin } = mats.uniforms;
      for (const o of [mesh, pane]) o.geometry.dispose();
      mesh.geometry = body.sort(seats, rig.bones, (p) => p.z > 0.45).build();
      pane.geometry = glass.build();
      drawFrom(mesh, place);
      uSkin.value.dispose();
      uSkin.value = model.picture(full ? 'low' : 'lite');
      const { uAlpha, opacity } = pane.material.uniforms;
      (uAlpha ?? opacity).value = model.glass ? model.glass + 0.09 : 0.55;
      if (!full) liteMap(uSkin.value, ctx.quality);
      caster?.wear(model);
      shadow.wear(model);
      console.info(`[exterior] built in ${(performance.now() - started).toFixed(0)} ms`);
    },
    get view() { return view; },
    update(dt, state) {
      motion.update(dt, state);
      mats.follow(dt, state, object3d);
      glows(uGlow.value, motion.lamp, full ? 0.62 : 0.5);
      if (view === 'cockpit') show();
    },
    setView(mode) {
      view = mode;
      const inside = mode === 'cockpit';
      show();
      pane.visible = !inside && mode !== 'hood';
      if (caster) caster.userData.inside = inside;
    },
    dispose() {
      for (const o of [mesh, pane, caster, shadow]) { o?.geometry.dispose(); o?.material.dispose(); }
      mats.uniforms.uSkin.value.dispose();
    },
  };
}
