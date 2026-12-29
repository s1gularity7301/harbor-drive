// One lit material for everything built from the kit, with variants for the fleet
// (palette and name per boat), see-through netting, ground decals and mooring lines.
import * as THREE from 'three';
import { LAYER } from './kit.js';
import { macroTexture, surfaceTextures } from './textures.js';
import { signAtlas } from './signs.js';

const f = (x) => Number(x).toFixed(1);

const VERTEX_PARS = /* glsl */`
attribute vec4 tint;
attribute vec4 fx;
uniform float thinLine; // half a line's width as a share of the picture's height
varying vec2 vKitUv;
varying vec3 vTint;
varying float vLayer;
varying vec3 vPlace;
varying vec3 vFacing;
varying vec4 vFx;
#ifdef FLEET
uniform sampler2D fleetPalette;
uniform vec2 nameStep;
varying vec3 vPlateBack;
#endif
`;

const VERTEX_BODY = /* glsl */`
#include <begin_vertex>
vKitUv = uv;
vTint = tint.rgb / 255.0;
vTint *= vTint;
vLayer = tint.a;
vPlace = position;
vFacing = normal;
vFx = fx;
int kitBits = int(fx.w * 255.0 + 0.5);
vFx.w = float(kitBits & 15) / 15.0;
if (kitBits > 15) {
  // Wires, rails and lines never get thinner than the picture can show steadily.
  vec4 at = vec4(position, 1.0);
#ifdef USE_INSTANCING
  at = instanceMatrix * at;
#endif
#ifdef USE_BATCHING
  at = batchingMatrix * at;
#endif
  float reach = distance((modelMatrix * at).xyz, cameraPosition);
  transformed += normal * clamp(reach * thinLine / projectionMatrix[1][1] - float(kitBits >> 4) * 0.002, 0.0, 0.12);
}
#ifdef USE_INSTANCING
vPlace = (instanceMatrix * vec4(position, 1.0)).xyz;
vFacing = mat3(instanceMatrix) * normal;
#endif
#if defined(FLEET) && defined(USE_BATCHING)
{
  int boat = int(getIndirectIndex(gl_DrawID));
  int slot = kitBits & 15;
  if (slot > 0) {
    vec3 c = texelFetch(fleetPalette, ivec2(min(slot, 14), boat), 0).rgb;
    vTint *= c * c;
  }
  vPlateBack = vec3(-1.0);
  if (slot == 13) { vec3 back = texelFetch(fleetPalette, ivec2(1, boat), 0).rgb; vPlateBack = back * back; }
  if (slot == 15) {
    vec4 row = texelFetch(fleetPalette, ivec2(15, boat), 0) * 255.0;
    vKitUv += vec2(row.x, -row.y) * nameStep;
    vec3 back = texelFetch(fleetPalette, ivec2(1, boat), 0).rgb;
    vPlateBack = back * back;
  }
  vPlace += vec3(float(boat) * 7.3, 0.0, float(boat) * 3.1);
}
#endif
`;

const FRAGMENT_PARS = /* glsl */`
uniform highp sampler2DArray kitColour;
uniform highp sampler2DArray kitDetail;
uniform sampler2D signMap;
uniform sampler2D macroMap;
varying vec2 vKitUv;
varying vec3 vTint;
varying float vLayer;
varying vec3 vPlace;
varying vec3 vFacing;
varying vec4 vFx;
#ifdef FLEET
varying vec3 vPlateBack;
#endif
`;

const FRAGMENT_COLOUR = /* glsl */`
float kitLayer = floor(vLayer + 0.5);
bool cloth = kitLayer > ${f(LAYER.CLOTH - 0.5)};
if (cloth) kitLayer = ${f(LAYER.TARP)};
bool lettered = kitLayer > ${f(LAYER.SIGN - 0.5)};
vec4 kitC, kitD;
if (lettered) {
  kitC = vec4(texture2D(signMap, vKitUv).rgb, 0.0);
  kitD = vec4(0.5, 0.5, 0.5, 1.0);
} else {
  kitC = texture(kitColour, vec3(vKitUv, kitLayer));
  kitD = texture(kitDetail, vec3(vKitUv, kitLayer));
}
if (cloth) {
  // Canvas: no gloss, soft folds, and a double seam wherever two widths are sewn together.
  float across = (abs(fract(vKitUv.x * 2.6) - 0.5) - 0.007) * 0.92, wide = fwidth(vKitUv.x) * 2.4 + 1e-4;
  float seam = clamp((0.0025 + 0.5 * wide - abs(across)) / wide, 0.0, 1.0) * min(1.0, 0.005 / wide);
  kitC.rgb = mix(vec3(0.70), kitC.rgb, 0.4) * (1.0 - 0.30 * seam);
  kitD = vec4(mix(vec2(0.5), kitD.rg, 0.22), 0.94, 1.0);
}
vec3 kitN = vFacing / max(length(vFacing), 1e-4);
float wear = vFx.y;
vec3 kitTint = vTint;
#ifdef FLEET
// Names are painted on the planks themselves: only the strokes are drawn.
if (vPlateBack.x >= 0.0) {
  if (vFx.w < 0.93) { if (kitC.r < 0.02) discard; kitC.rgb = mix(vPlateBack, vec3(0.205, 0.088, 0.034), min(0.85, kitC.r * 2.2)); }
  else { if (kitC.r < 0.42) discard; kitC.rgb = mix(vPlateBack, kitTint, smoothstep(0.42, 0.62, kitC.r)); }
  kitTint = vec3(1.0);
}
#endif
vec3 albedo = kitC.rgb * kitTint;
float metal = kitLayer == ${f(LAYER.GALV)} ? 0.55 : 0.0;
float rough = kitD.b;
#ifndef NETTING
// No wear at all means polished: lamp glass, lenses, wet fish.
rough *= mix(0.32, 1.0, smoothstep(0.0, 0.05, wear));
#endif
{
  // Weather: long drips down upright faces, blotches on tops, rust where paint is thin.
#ifdef FLEET
  float upright = 1.0 - smoothstep(0.45, 0.85, kitN.y); // a flared bow leans out and still drips
#else
  float upright = 1.0 - smoothstep(0.35, 0.75, abs(kitN.y));
#endif
  // Two straight projections, mixed. Bending one with the normal would swirl on curves.
  vec2 fall = vec2(2.7, 21.0);
  vec4 drip = mix(texture2D(macroMap, vPlace.zy / fall + 0.13), texture2D(macroMap, vPlace.xy / fall + 0.13),
    smoothstep(-0.25, 0.25, abs(kitN.z) - abs(kitN.x)));
  vec4 blot = texture2D(macroMap, vPlace.xz / 13.0 + vPlace.y * 0.03);
  float dirt = mix(blot.g, drip.b, upright);
  float grime = wear * smoothstep(0.38, 0.8, dirt);
  albedo *= mix(vec3(1.0), vec3(0.62, 0.57, 0.49), grime * 0.85);
  rough = mix(rough, 0.75, grime * 0.5);
  // Where water runs decides which of the repeating spots have broken out.
  float chips = kitC.a + 0.8 * (dirt - 0.5) * wear;
  float bare = smoothstep(1.02 - 0.40 * wear, 1.16 - 0.40 * wear, chips) * step(0.02, wear);
  // Round every bare spot the paint is stained and lifting.
  float halo = smoothstep(0.84 - 0.40 * wear, 1.04 - 0.40 * wear, chips) * step(0.02, wear) * (1.0 - bare);
  albedo *= mix(vec3(1.0), vec3(0.84, 0.70, 0.55), halo * 0.55);
  float run = upright * smoothstep(0.60, 0.86, drip.a) * smoothstep(0.35, 0.95, wear) * step(0.01, kitC.a);
  vec3 rust = mix(vec3(0.190, 0.072, 0.028), vec3(0.092, 0.036, 0.018), bare * kitC.a) * (0.6 + 0.9 * blot.a);
  albedo = mix(albedo, rust, max(bare, run * 0.62));
  rough = mix(rough, 0.92, max(bare, run * 0.5));
  metal *= 1.0 - bare;
}
#ifdef FLEET
{
  // At the waterline of the hull: slime and a fringe of weed, a pale line of salt over it,
  // and antifouling that has gone chalky and been touched up below.
  float slot = vFx.w * 15.0;
  if (slot > 0.5 && (slot < 2.5 || abs(slot - 7.0) < 0.5 || abs(slot - 13.0) < 0.5) && vPlace.y < 0.5) {
    vec4 q = texture2D(macroMap, vec2(vPlace.x + vPlace.z, vPlace.y * 2.6) / 2.3), h = texture2D(macroMap, vec2(vPlace.x + vPlace.z, vPlace.y * 5.0) / 0.47);
    float up = vPlace.y + (q.g - 0.5) * 0.13 + (h.a - 0.5) * 0.08;
    if (slot > 6.5 && slot < 7.5) albedo *= mix(vec3(0.72), vec3(1.22, 1.16, 1.1), smoothstep(0.3, 0.7, q.r * 0.6 + h.g * 0.4));
    float salt = smoothstep(0.10, 0.17, up) * (1.0 - smoothstep(0.17, 0.34, up));
    albedo = mix(albedo, vec3(0.46, 0.45, 0.40), salt * 0.22);
    float slime = smoothstep(-0.30, -0.02, up) * (1.0 - smoothstep(0.03, 0.12, up)) * (0.35 + 0.65 * wear);
    albedo = mix(albedo, vec3(0.085, 0.092, 0.045) * (0.7 + 0.7 * h.b), slime * (0.25 + 0.75 * smoothstep(0.3, 0.75, q.b)) * 0.8);
    rough = mix(rough, 0.6, max(slime, salt));
  }
}
#else
if (vFx.w > 0.0) {
  // Standing in the sea: wet and weedy below, salt-white where gulls sit.
  vec4 q = texture2D(macroMap, vec2(vPlace.x + vPlace.z, vPlace.y * 1.7) / 3.3);
  float up = vPlace.y + (q.g - 0.5) * 0.55;
  float damp = 1.0 - smoothstep(0.55, 1.05, up);
  float weed = 1.0 - smoothstep(0.12, 0.48, up + (q.a - 0.5) * 0.4);
  float shell = smoothstep(0.42, 0.55, up) * (1.0 - smoothstep(0.62, 0.8, up)) * smoothstep(0.55, 0.68, q.a);
  albedo = mix(albedo, albedo * vec3(0.40, 0.41, 0.35), damp * vFx.w);
  albedo = mix(albedo, vec3(0.42, 0.40, 0.34), shell * vFx.w * 0.6);
  albedo = mix(albedo, vec3(0.040, 0.062, 0.018) * (0.5 + 1.2 * q.b), weed * vFx.w * 0.9);
  rough = mix(rough, 0.38, damp * vFx.w * (1.0 - weed * 0.5));
  float splat = step(0.95, vFx.w) * smoothstep(0.60, 0.74, texture2D(macroMap, vPlace.xz / 2.1).a) * smoothstep(0.45, 0.85, kitN.y) * smoothstep(1.2, 1.8, vPlace.y);
  albedo = mix(albedo, vec3(0.62, 0.61, 0.56), splat * vFx.w * 0.75);
}
#endif
#ifdef NETTING
diffuseColor.a *= min(1.0, kitC.a * NETTING);
#endif
diffuseColor.rgb = albedo;
totalEmissiveRadiance += albedo * (vFx.z * 8.0);
`;

const FRAGMENT_NORMAL = /* glsl */`{
  // Tangent frame from the texture gradient, since every piece maps differently.
  vec3 p1 = dFdx(-vViewPosition), p2 = dFdy(-vViewPosition);
  vec2 t1 = dFdx(vKitUv), t2 = dFdy(vKitUv);
  vec3 a = cross(p2, normal), b = cross(normal, p1);
  vec3 T = a * t1.x + b * t2.x, B = a * t1.y + b * t2.y;
  float m = max(dot(T, T), dot(B, B));
  vec2 bump = kitD.rg * 2.0 - 1.0;
  if (m > 1e-20) normal = normalize(normal + (T * bump.x + B * bump.y) * inversesqrt(m));
}`;

// Seen from below, a sheet with the sun on it glows in its own colour.
const LIGHT_THROUGH = /* glsl */`#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
if (cloth) reflectedLight.directDiffuse += 0.5 * RECIPROCAL_PI * diffuseColor.rgb * sqrt(diffuseColor.rgb) * directionalLights[0].color * max(0.0, -dot(normal, directionalLights[0].direction));
#endif`;

function kitMaterial(name, uniforms, options = {}, defines = {}) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, side: THREE.DoubleSide, ...options });
  material.name = name;
  // Hulls cast from the far side: the simpler shapes used for shadows would
  // otherwise poke through the ones on show and streak them.
  material.shadowSide = defines.FLEET ? THREE.BackSide : THREE.DoubleSide;
  material.defines = { ...material.defines, ...defines };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
      .replace('#include <begin_vertex>', VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
      .replace('#include <map_fragment>', FRAGMENT_COLOUR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', FRAGMENT_NORMAL)
      .replace('#include <lights_fragment_end>', LIGHT_THROUGH)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vFx.x * kitD.a; reflectedLight.indirectSpecular *= vFx.x * vFx.x * kitD.a;');
  };
  material.customProgramCacheKey = () => `harbor-${name}-7`;
  return material;
}

// Panes one can look through: the tint covers part of what is behind, more of it at a flat
// angle, and the reflections come on top. fx.y is how much a pane covers seen straight on.
function glassMaterial(macro) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  material.name = 'harbor-panes';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.macroMap = { value: macro };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 tint;\nattribute vec4 fx;\nvarying vec4 vPane;\nvarying vec2 vSpot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPane = vec4(tint.rgb / 255.0, fx.y);\nvSpot = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D macroMap;\nvarying vec4 vPane;\nvarying vec2 vSpot;')
      // Salt dried on the panes, thicker towards the foot.
      .replace('#include <map_fragment>', `float salt = 0.015 + smoothstep(0.35, 0.95, texture2D(macroMap, vSpot / 1.7).g * 0.7 + texture2D(macroMap, vSpot / vec2(0.6, 2.3)).a * 0.35) * 0.07;
diffuseColor.rgb = mix(vPane.rgb * vPane.rgb * 0.12, vec3(0.5), salt / (salt + vPane.a));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.05 + salt;')
      .replace('#include <opaque_fragment>', `float graze = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 4.0);
float cover = clamp(vPane.a + salt + 0.6 * graze, 0.0, 1.0);
gl_FragColor = vec4(totalDiffuse * cover + totalSpecular, cover);`);
  };
  material.customProgramCacheKey = () => 'harbor-panes-1';
  return material;
}

// Thin things lying on the deck or running down a wall. The kit's layer number is
// read as the kind, uv runs 0..1 across the piece.
export const MARK = { PUDDLE: 0, DAMP: 1, OIL: 2, RUST: 3, WEED: 4, PAINT: 5, GUANO: 6, LINE: 7, FILM: 8, TYRE: 9, SCALES: 10 };

function decalMaterial(uniforms) {
  const material = new THREE.MeshStandardMaterial({
    roughness: 1, metalness: 0, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -12,
  });
  material.name = 'harbor-marks';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
      .replace('#include <begin_vertex>', VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
      .replace('#include <map_fragment>', /* glsl */`
int kind = int(vLayer + 0.5);
vec2 q = vKitUv;
vec2 plan = abs(vFacing.y) > 0.5 ? vPlace.xz : vec2(vPlace.x + vPlace.z, vPlace.y);
vec4 wide = texture2D(macroMap, plan / 7.0), fine = texture2D(macroMap, plan / 1.9 + 0.31);
float cover = 0.0, rough = 0.8;
vec3 albedo = vTint;
if (kind <= 2 || kind == 6) {
  vec2 e = q * 2.0 - 1.0;
  float body = 1.0 - dot(e, e) + (wide.g - 0.5) * 1.1 + (fine.g - 0.5) * 0.45;
  // Whatever the noise says, nothing reaches the edge of the piece.
  body -= 1.4 * smoothstep(0.72, 0.98, max(abs(e.x), abs(e.y)));
  if (kind == 0) {
    // Water stands in the hollows only; around them the slab is merely damp.
    vec4 grain = texture2D(macroMap, plan / 0.83 + 0.57);
    float pool = smoothstep(0.50, 0.66, body * 0.62 + wide.r * 0.34 + (grain.g - 0.5) * 0.55 - 0.1);
    cover = max(pool * 0.8, 0.42 * smoothstep(0.05, 0.55, body));
    rough = mix(0.5, 0.13, pool);
  }
  else if (kind == 1) { cover = 0.5 * smoothstep(0.05, 0.6, body) * (0.55 + 0.45 * wide.r); rough = 0.34; }
  else if (kind == 2) { cover = 0.7 * smoothstep(0.35, 0.75, body) * (0.5 + 0.5 * fine.r); rough = 0.42; }
  else { cover = 0.85 * smoothstep(0.55, 0.75, body) * smoothstep(0.45, 0.62, fine.a); rough = 0.9; }
} else if (kind == 3) {
  float s = texture2D(macroMap, vec2(plan.x / 0.9, plan.y / 11.0)).a;
  cover = smoothstep(0.40, 0.78, s) * smoothstep(0.0, 0.25, q.y) * (0.35 + 0.65 * q.y) * smoothstep(0.0, 0.2, q.x) * smoothstep(0.0, 0.2, 1.0 - q.x);
  rough = 0.9;
} else if (kind == 4) {
  float y = plan.y + (wide.g - 0.5) * 0.5 + (fine.a - 0.5) * 0.5;
  cover = 0.92 * (1.0 - smoothstep(0.18, 0.62, y));
  albedo *= 0.55 + 1.1 * fine.b;
  float shell = smoothstep(0.40, 0.55, y) * (1.0 - smoothstep(0.72, 0.95, y)) * smoothstep(0.56, 0.7, fine.a);
  albedo = mix(albedo, vec3(0.36, 0.34, 0.29), shell);
  cover = max(cover, shell * 0.75);
  rough = 0.45;
} else if (kind == 8) {
  // Water left by the hose, thicker in some places than others.
  vec2 e = abs(q * 2.0 - 1.0);
  float edge = 1.0 - smoothstep(0.86, 1.0, max(e.x * 1.02, e.y) + (fine.g - 0.5) * 0.12);
  float depth = smoothstep(0.36, 0.62, wide.g * 0.65 + fine.g * 0.35);
  cover = edge * mix(0.30, 0.72, depth);
  rough = mix(0.42, 0.10, depth);
} else if (kind == 9) {
  // Rubber left by a tyre: two darker shoulders, broken where the concrete is rough.
  float e = abs(q.x * 2.0 - 1.0);
  cover = (1.0 - smoothstep(0.8, 1.0, e)) * (0.55 + 0.45 * smoothstep(0.25, 0.7, e)) * smoothstep(0.30, 0.62, fine.g * 0.5 + wide.g * 0.5);
  rough = 0.75;
} else if (kind == 10) {
  // Fish scales, stuck where they dried.
  vec2 e = q * 2.0 - 1.0;
  float near = 1.0 - smoothstep(0.35, 1.0, dot(e, e) + (wide.g - 0.5));
  cover = 0.55 * near * smoothstep(0.57, 0.63, 0.5 * (texture2D(macroMap, plan / 0.29).a + texture2D(macroMap, plan.yx / 0.41 + 0.2).a)) * smoothstep(0.42, 0.62, fine.b);
  rough = 0.18;
} else {
  // Road paint: it comes off in flakes, from the edges first, and greys where it is thin.
  float ink = kind == 5 ? texture2D(signMap, q).r : 1.0, soft = 0.03 + 3.0 * max(fwidth(plan.x), fwidth(plan.y));
  float e = kind == 5 ? 0.0 : abs((fwidth(q.x) > fwidth(q.y) ? q.x : q.y) * 2.0 - 1.0); // across the line
  float flake = 0.5 * texture2D(macroMap, plan / 0.53 + 0.11).a + 0.3 * fine.a + 0.35 * wide.g + 0.10 * e * e * e;
  cover = ink * (1.0 - smoothstep(0.66 - soft, 0.66 + soft, flake)) * (0.62 + 0.38 * fine.r);
  rough = 0.7;
}
cover *= vFx.y;
if (cover < 0.004) discard;
diffuseColor = vec4(albedo, cover);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vFx.x; reflectedLight.indirectSpecular *= vFx.x * 0.62;');
  };
  material.customProgramCacheKey = () => 'harbor-marks-7';
  return material;
}

export function createMaterials(ctx) {
  const most = ctx.renderer?.capabilities.getMaxAnisotropy() ?? 8;
  const anisotropy = Math.min(most, ctx.quality?.tier === 'low' ? 2 : 8);
  const [kitColour, kitDetail] = surfaceTextures(anisotropy);
  const signs = signAtlas(anisotropy);
  const macro = macroTexture();
  const uniforms = { kitColour: { value: kitColour }, kitDetail: { value: kitDetail }, signMap: { value: signs.texture }, macroMap: { value: macro }, thinLine: { value: 0.0013 } };
  const fleetUniforms = { ...uniforms, fleetPalette: { value: null }, nameStep: { value: new THREE.Vector2(...signs.step) } };
  const kit = kitMaterial('kit', uniforms);
  const fleet = kitMaterial('fleet', fleetUniforms, {}, { FLEET: 1 });
  const net = kitMaterial('net', uniforms, { transparent: true, depthWrite: false }, { NETTING: '1.7' });
  const marks = decalMaterial(uniforms), panes = glassMaterial(macro);
  const textures = [kitColour, kitDetail, signs.texture, macro];
  return {
    kit, fleet, net, marks, panes, signs, uniforms, fleetUniforms, macro,
    // Bytes on the card, mip chain included.
    get memory() {
      return textures.reduce((sum, t) => { const i = t.image; return sum + (i.width * i.height * (i.depth ?? 1) * 4 * 4) / 3; }, 0);
    },
    dispose() { for (const t of textures) t.dispose(); for (const m of [kit, fleet, net, marks, panes]) m.dispose(); },
  };
}
