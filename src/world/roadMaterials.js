// Three materials cover everything hard: the asphalt (with its painted lines
// drawn in the shader), markings laid over it, and the hardscape array.
import * as THREE from 'three';
import { HARD } from './roadLayers.js';
import { glslFloat, glslVec3, now } from '../core/daytime.js';
import { DECK_PARS, DECK_SURFACE } from './harbor/deck.js';
import { asphaltTextures, hardscapeTextures, markingAtlas, wearTexture } from './roadTextures.js';

// Baked light for the tunnel: x sun, y sky, z lamp irradiance / 4, w glow / 8.
const LIT_PARS = /* glsl */`
varying vec4 vLit;
const vec3 LAMP = vec3(1.0, 0.81, 0.58); // the same as in src/fx/lite.js
`;
const LIT_APPLY = /* glsl */`
#include <lights_fragment_end>
reflectedLight.directDiffuse *= vLit.x;
reflectedLight.directSpecular *= vLit.x;
reflectedLight.indirectDiffuse *= vLit.y;
reflectedLight.indirectSpecular *= vLit.y * vLit.y;
reflectedLight.directDiffuse += LAMP * (vLit.z * 4.0) * diffuseColor.rgb;
`;

const ROAD_VERTEX = /* glsl */`
attribute vec2 along;   // plan heading
attribute vec4 lane;    // half width, centre line (0 dashed, 1 none, 2 yellow), anti-skid, edge line inset
attribute vec4 wear;    // repairs, skid marks, racing line (0.5 = centre), bridge deck
attribute vec4 light;   // sun, sky, lamps / 4, how light the surface is / 2
varying vec2 vRoad;     // plan lateral (+ = left), arc length
varying vec2 vAlong;
varying vec4 vLane;
varying vec4 vWear;
varying vec3 vPlace;
varying vec3 vFacing;
varying vec4 vLit;
#ifdef MARKING
attribute vec2 mark;
varying vec2 vMark;
#endif
`;

const ROAD_FRAGMENT = /* glsl */`
uniform sampler2D asphaltColour;
uniform sampler2D asphaltDetail;
uniform sampler2D wearMap;
uniform sampler2D macroMap;
varying vec2 vRoad;
varying vec2 vAlong;
varying vec4 vLane;
varying vec4 vWear;
varying vec3 vPlace;
varying vec3 vFacing;
#ifdef MARKING
uniform sampler2D markMap;
varying vec2 vMark;
#endif

struct Road { vec3 albedo; vec3 normal; float rough; float cavity; float alpha; float shine; }; // shine: glass beads in the paint

float hash1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
// Share of the pixel covered by a stripe, so lines thin out instead of shimmering.
float stripe(float x, float centre, float halfWidth, float px) {
  float f = max(px * 0.6, 0.004);
  return clamp((min(x + f, centre + halfWidth) - max(x - f, centre - halfWidth)) / (2.0 * f), 0.0, 1.0);
}

Road sampleRoad() {
  float l = vRoad.x, s = vRoad.y, hw = vLane.x;
  float al = abs(l), pl = fwidth(l), ps = fwidth(s);
  vec4 c = texture2D(asphaltColour, vRoad / 2.4);
  vec4 d = texture2D(asphaltDetail, vRoad / 2.4);
  vec4 broad = texture2D(macroMap, vPlace.xz / 97.0);
  vec4 fine = texture2D(macroMap, vRoad.yx / vec2(23.0, 9.0));

  // History of the surface: read twice at unrelated scales so nothing repeats in step.
  vec2 w0 = vec2(l / 12.8 + 0.5, s / 51.2);
  float turn = step(0.5, fract(s / 146.0));
  vec2 w1 = vec2(0.5 - l / 12.8 * 1.07 + turn * 0.31, s / 67.3 + 0.41);
  vec4 h0 = texture2D(wearMap, w0), h1 = texture2D(wearMap, w1);
  float tired = smoothstep(0.34, 0.62, broad.r + 0.25 * vWear.x);
  float crack = max(h0.r * tired, h1.r * smoothstep(0.5, 0.75, broad.g));
  float seal = max(h0.g * mix(0.45, 1.0, vWear.x), h1.g * tired * mix(0.25, 0.7, vWear.x)) * (1.0 - vWear.w);
  float patchTone = (h0.b - 0.502) * mix(0.25, 1.0, vWear.x) + (h1.b - 0.502) * 0.45 * tired * vWear.x;
  patchTone *= 1.0 - vWear.w;
  // How old the surface is: new and pale between the hairpins, rough under the trees.
  float age = clamp((1.12 - vLit.w * 2.0) * 3.0, 0.0, 1.0);
  crack *= (0.2 + 0.4 * age) * (1.0 - 0.8 * vWear.w);
  seal *= 0.25 + 0.75 * age;

  // Resurfacing changes tone at joints across each lane.
  float side = step(0.0, l);
  float along = s + side * 37.0;
  float bay = floor(along / 118.0), into = fract(along / 118.0) * 118.0;
  float tone = 0.93 + 0.17 * hash1(bay + side * 7.0);
  float joint = stripe(into, 0.06, 0.025, ps) * step(0.35, hash1(bay * 1.7 + 3.0));
  float seam = stripe(l + 0.03 * (fine.g - 0.5), 0.11, 0.012, pl) * 0.7;

  // Wheel paths: stone polished, binder darkened, a drip line between them.
  float laneMid = (hw - vLane.w) * 0.5;
  float q = al - laneMid;
  float wheels = exp(-pow((abs(q) - 0.78) / 0.3, 2.0));
  float drip = exp(-pow(q / 0.34, 2.0));
  float worn = wheels * (0.6 + 0.5 * fine.r);

  // Long repairs: a lane's width of trench or one wheel path, relaid and sealed at the edge.
  float strip = floor((s + side * 41.0) / 83.0), at83 = fract((s + side * 41.0) / 83.0) * 83.0;
  float luck = hash1(strip * 3.1 + side * 11.0), wide = 0.34 + 0.5 * hash1(strip * 5.3 + 1.0), off = l - sign(l) * laneMid - (hash1(strip * 7.7) - 0.5) * 1.7;
  float run = 14.0 + 58.0 * hash1(strip * 9.1 + 2.0);
  float relaid = step(0.62, luck) * step(4.0, at83) * (1.0 - step(run, at83)) * age * (1.0 - vWear.w);
  float inStrip = relaid * stripe(off, 0.0, wide, pl);
  float edgeSeal = relaid * max(stripe(abs(off), wide, 0.02, pl), step(abs(off), wide) * max(stripe(at83, 4.0, 0.03, ps), stripe(at83, run, 0.03, ps)));

  vec3 albedo = c.rgb * tone * mix(1.0, vLit.w * 2.0, 0.8) * (0.86 + 0.3 * broad.b) * (0.9 + 0.2 * fine.a);
  albedo *= 1.0 + inStrip * (hash1(strip * 2.3) > 0.4 ? -0.24 : 0.16);
  albedo *= 1.0 + patchTone * 1.15;
  albedo *= 1.0 - 0.27 * worn - 0.1 * drip * fine.b;
  float stain = max(h0.a, h1.a);
  albedo *= 1.0 - 0.26 * smoothstep(0.56, 0.78, stain) * (0.4 + 0.6 * drip);
  float rough = d.b - 0.1 * worn;

  // Rubber laid on the racing line and streaks where cars brake.
  float ideal = (vWear.z - 0.5) * 2.0 * hw;
  float rubber = exp(-pow((l - ideal) / (0.24 * hw), 2.0)) * (0.1 + 0.32 * vWear.y);
  float streak = texture2D(macroMap, vec2(l / 1.9, s / 190.0)).a;
  float streaks = smoothstep(0.6, 0.76, streak) * (1.0 - smoothstep(0.2 * hw, 1.15 * hw, abs(l - ideal))) * vWear.y;
  albedo *= 1.0 - rubber - 0.5 * streaks * (1.0 - 0.4 * c.a);
  rough -= 0.12 * streaks;

  // Tan anti-skid grit, laid thick enough to hide the old surface. Kept dull and
  // dark: the driving line's green, yellow and red must all read on top of it.
  float grit = step(0.5, vLane.z) * step(al, hw - vLane.w - 0.16);
  float gritWear = clamp(1.12 - 0.5 * worn - 0.9 * smoothstep(0.55, 0.8, fine.g), 0.25, 1.0);
  vec3 gritColour = vec3(0.138, 0.110, 0.074) * (0.62 + 1.7 * dot(c.rgb, vec3(0.6)) + 0.35 * c.a);
  albedo = mix(albedo, gritColour * (1.0 - 0.5 * streaks), grit * gritWear);
  rough = mix(rough, 0.95, grit * gritWear);

  vec3 tar = vec3(0.012, 0.012, 0.014);
  float bitumen = clamp(max(max(seal, edgeSeal * 0.85), joint * 0.9), 0.0, 1.0) * (1.0 - grit);
  albedo = mix(albedo, tar, bitumen * 0.8);
  rough = mix(rough, 0.66, bitumen);
  albedo *= 1.0 - 0.72 * max(crack, seam * (0.4 + 0.6 * fine.r)) * (1.0 - 0.6 * grit);

  // Dust and leaf crumbs collect where no tyre runs.
  float verge = smoothstep(hw - 0.75, hw - 0.02, al + 0.5 * (fine.r - 0.5)) * (1.0 - vWear.w * 0.7);
  albedo = mix(albedo, vec3(0.155, 0.122, 0.085) * (0.6 + 0.8 * fine.g), verge * 0.62 * smoothstep(0.25, 0.7, fine.b + 0.3 * c.a));

  // Painted lines, worn through to the stone where tyres cross them.
  float grain = c.a * 0.55 + fine.b * 0.45 + crack * 0.4;
  float hold = 1.0 - smoothstep(0.56, 0.86, grain + 0.3 * worn + 0.12 * (broad.r - 0.5));
  float unlined = step(0.5, vLane.y) * (1.0 - step(1.5, vLane.y));
  float white = stripe(al, hw - vLane.w - 0.08, 0.08, pl) * (1.0 - unlined);
  float period = 10.0, dash = fract(s / period) * period;
  float on = mix(clamp((2.5 - abs(dash - 2.5)) / max(ps, 0.01) + 0.5, 0.0, 1.0), 0.5, smoothstep(0.25, 0.8, ps / period));
  float middle = stripe(l, 0.0, 0.075, pl);
  float dashed = middle * on * (1.0 - step(0.5, vLane.y));
  float solid = middle * step(1.5, vLane.y);
  white = max(white, dashed);

  Road r;
  float alpha = 1.0;
  vec3 paint = mix(vec3(0.76, 0.76, 0.72), vec3(0.78, 0.36, 0.022), step(white, solid));
  float cover = max(white, solid) * mix(hold, 0.92, 0.35);
#ifdef MARKING
  vec4 m = texture2D(markMap, vMark);
  paint = m.rgb;
  cover = 1.0;
  alpha = m.a * mix(1.0, hold, vLane.z > 1.5 ? 0.0 : 0.72);
#endif
  paint *= (0.84 + 0.22 * c.a) * (0.86 + 0.2 * fine.b) * (1.0 - 0.45 * streaks) * (1.0 - 0.6 * rubber);
  albedo = mix(albedo, paint, cover);
  rough = mix(rough, 0.6, cover * 0.8);

  vec2 bump = (d.rg * 2.0 - 1.0) * mix(0.45 + 0.35 * age, 0.4, max(cover, bitumen));
  vec3 left = vec3(vAlong.y, 0.0, -vAlong.x), ahead = vec3(vAlong.x, 0.0, vAlong.y);
  r.albedo = albedo;
  r.normal = normalize(normalize(vFacing) + left * bump.x + ahead * bump.y);
  r.rough = clamp(rough, 0.3, 1.0);
  r.cavity = mix(d.a, 1.0, 0.4 * cover);
  r.alpha = alpha;
  r.shine = 0.30 * cover * (1.0 - rubber);
  return r;
}
`;

function roadMaterial(uniforms, marking) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.name = marking ? 'road-markings' : 'road';
  if (marking) {
    material.defines = { ...material.defines, MARKING: '' };
    material.transparent = true;
    material.depthWrite = false;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -6;
  }
  material.onBeforeCompile = (shader) => {
    for (const [name, value] of Object.entries(uniforms)) shader.uniforms[name] = { value };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${ROAD_VERTEX}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vRoad = uv; vAlong = along; vLane = lane; vWear = wear; vPlace = position; vFacing = normal; vLit = light;
#ifdef MARKING
vMark = mark;
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${LIT_PARS}${ROAD_FRAGMENT}`)
      .replace('#include <map_fragment>', 'Road road = sampleRoad();\ndiffuseColor.rgb = road.albedo * road.cavity;\ndiffuseColor.a *= road.alpha;\n#ifdef LAMP_LIGHT\nlampRetro = road.shine;\n#endif')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = road.rough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(road.normal, 0.0)).xyz);')
      .replace('#include <lights_fragment_end>', LIT_APPLY);
  };
  material.customProgramCacheKey = () => `harbor-road-${marking ? 'marking' : 'surface'}-2`;
  return material;
}

// Drain pipes in retaining walls: roadBarriers.js puts them where the stains begin. High
// walls have a row every `rise` metres, each moved along by `shift` against the one below.
export const WEEP = { gap: 2.7, height: 0.72, rise: 2.7, shift: 0.9 };
// Cast walls are made in lifts of 2.7 m and bays of 10.8, which is three by six sheets of plywood.
export const BAY = 10.8;

const HARD_VERTEX = /* glsl */`
attribute vec4 tint;    // rgb / 127.5, texture layer
attribute vec4 light;
varying vec2 vHardUv;
varying vec3 vTint;
varying float vLayer;
varying vec3 vPlace;
varying vec3 vFacing;
varying vec4 vLit;
`;

const HARD_FRAGMENT = /* glsl */`
#define WEEP ${WEEP.gap.toFixed(3)}
#define WEEP_HEIGHT ${WEEP.height.toFixed(3)}
#define WEEP_RISE ${WEEP.rise.toFixed(3)}
#define WEEP_SHIFT ${WEEP.shift.toFixed(3)}
#define BAY ${BAY.toFixed(3)}
uniform highp sampler2DArray hardColour;
uniform highp sampler2DArray hardDetail;
uniform sampler2D macroMap;
varying vec2 vHardUv;
varying vec3 vTint;
varying float vLayer;
varying vec3 vPlace;
varying vec3 vFacing;
vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(12.9898, 78.233)), dot(p, vec2(39.346, 11.135)))) * 43758.5453); }
${DECK_PARS}
`;

const HARD_ALBEDO = /* glsl */`
float hardLayer = floor(vLayer + 0.5);
bool holds = hardLayer > 63.5; // a wall with earth behind it: v counts up from its foot
if (holds) hardLayer -= 64.0;
bool formed = holds && hardLayer == 0.0; // concrete that shows the formwork it was cast in
if (hardLayer > 31.5) { hardLayer -= 32.0; formed = true; }
vec2 hardAt = vHardUv, hardX = dFdx(vHardUv), hardY = dFdy(vHardUv);
if (hardLayer == 9.0) {
  // Which age this guardrail panel is of; the joint lies between two.
  float luck = fract(sin(floor(vHardUv.x) * 12.9898) * 43758.5453);
  hardAt.y += luck < 0.66 ? 0.0 : luck < 0.94 ? 0.25 : luck < 0.985 ? 0.5 : 0.75;
}
vec4 hardC = textureGrad(hardColour, vec3(hardAt, hardLayer), hardX, hardY);
vec4 hardD = textureGrad(hardDetail, vec3(hardAt, hardLayer), hardX, hardY);
vec3 hardN = normalize(vFacing);
bool raw = hardLayer != 5.0 && hardLayer != 7.0 && hardLayer != 9.0;
if (raw) {
  // Weathering at building scale: long drips on faces, blotches on tops.
  vec2 q = abs(hardN.y) > 0.6 ? vPlace.xz / 31.0 : vec2((vPlace.x + vPlace.z) / 11.0, vPlace.y / 43.0);
  vec4 age = texture2D(macroMap, q), blot = texture2D(macroMap, vPlace.xz / 57.0);
  hardC.rgb *= 0.74 + 0.36 * age.r + 0.2 * blot.g;
  hardC.rgb *= mix(vec3(1.0), vec3(0.72, 0.74, 0.62), smoothstep(0.58, 0.8, age.b) * 0.7);
  float tide = 1.0 - smoothstep(0.5, 1.5, vPlace.y + (age.a - 0.5) * 0.6);
  hardC.rgb = mix(hardC.rgb, hardC.rgb * vec3(0.3, 0.35, 0.26), tide);
  hardD.b = mix(hardD.b, 0.4, tide);
}
// Relief worked out here, on top of what the texture has: how the face leans along u and v.
vec2 hardLean = vec2(0.0);
float hardDepth = 1.0;
if (holds || formed) {
  // In metres: 3.6, 2.6 and 2.5 are the repeats in roadMesher.js. Every lookup in here brings its
  // own gradients, so that only these walls pay for it.
  float repeat = hardLayer == 0.0 ? 3.6 : hardLayer == 4.0 ? 2.6 : 2.5, fall = vLit.w * 16.0;
  vec2 m = vHardUv * repeat, mx = hardX * repeat, my = hardY * repeat, px = abs(mx) + abs(my) + 1e-4;
  vec4 column = textureGrad(macroMap, m / vec2(6.1, 71.0), mx / vec2(6.1, 71.0), my / vec2(6.1, 71.0));
  vec4 cloud = textureGrad(macroMap, m / 13.7, mx / 13.7, my / 13.7);
  hardDepth = 1.35;
  if (formed) {
    // Sheets of plywood, 1.8 by 0.9 m. Each took up the cement in its own way and stood a hair
    // out of line with the next.
    vec2 luck = hash2(floor(m / vec2(1.8, 0.9)));
    float seen = 1.0 - smoothstep(0.2, 0.6, max(px.x / 1.8, px.y / 0.9));
    hardC.rgb *= 1.10 + seen * (0.36 * luck.x - 0.18);
    hardLean += seen * (luck - 0.5) * vec2(0.05, 0.09);
    // The arris below a joint looks up to the sky, the one above it down to the road.
    float rib = m.y - 0.9 * floor(m.y / 0.9 + 0.5), fine = 1.0 - smoothstep(0.008, 0.020, px.y);
    hardC.rgb *= 1.0 + fine * (0.40 * smoothstep(0.022, 0.012, abs(rib + 0.018)) - 0.30 * smoothstep(0.014, 0.006, abs(rib - 0.012)));
    // The texture's own pits, a hand apart everywhere, are filled in; only its joints stay.
    vec2 joint = abs(m - vec2(1.8, 0.9) * floor(m / vec2(1.8, 0.9) + 0.5));
    float pit = step(0.02, min(joint.x, joint.y)) * smoothstep(0.60, 0.50, hardC.a);
    hardC.rgb /= 1.0 - 0.95 * pit * clamp(0.64 - hardC.a, 0.0, 0.5);
    hardD.rg = mix(hardD.rg, vec2(0.5), 0.85 * pit);
    hardC.a = max(hardC.a, 0.6 * pit);
    // Holes of the ties that held the two sides together, plugged with mortar a finger deep.
    vec2 t = (fract(m / vec2(0.6, 0.45)) - 0.5) * vec2(0.6, 0.45);
    float r = length(t), p = max(px.x, px.y), near = 1.0 - smoothstep(0.012, 0.035, p);
    if (near > 0.0) {
      float hole = 1.0 - smoothstep(0.016, 0.018 + p, r), rim = hole * smoothstep(0.009 - p, 0.013, r);
      hardC.rgb *= 1.0 - near * (0.20 * hole + 0.42 * rim);
      hardLean -= near * rim * 1.1 * t / max(r, 1e-3);
    }
    // Between two lifts runs a groove, its lower lip turned up to the sky. Lime seeps out of it.
    float q = m.y - 2.7 * floor(m.y / 2.7 + 0.5), lift = step(1.0, m.y) * step(0.25, fall);
    float cover = lift * clamp((0.026 + 0.5 * px.y - abs(q)) / px.y, 0.0, 1.0) * min(1.0, 0.052 / px.y);
    hardC.rgb *= 1.0 - cover * (0.25 + 0.45 * smoothstep(0.022, 0.0, abs(q)));
    hardLean.y -= cover * sign(q) * smoothstep(0.03, 0.006, px.y);
    float under = -q, lime = lift * step(0.0, under) * exp(-under * (1.2 + 5.0 * column.r)) * smoothstep(0.50, 0.72, column.a) * smoothstep(0.52, 0.72, cloud.g);
    // One bay in two has cracked as it dried: a hair line with a damp, limy edge.
    vec2 fate = hash2(vec2(floor(m.x / BAY), 7.0));
    float line = (fract(m.x / BAY) - 0.3 - 0.4 * fate.x) * BAY + 0.10 * sin(m.y * 1.7 + 9.0 * fate.x) + 0.05 * sin(m.y * 5.3) + 0.012 * sin(m.y * 23.0) + 0.05 * (hardC.a - 0.6) + 0.007 * sin(m.y * 71.0);
    float crack = step(0.5, fate.y) * smoothstep(0.0, 0.8, 5.0 * fate.x + 1.2 - m.y) * smoothstep(0.38, 0.55, column.b);
    hardC.rgb *= 1.0 - 0.6 * crack * clamp((0.002 + 0.5 * px.x - abs(line)) / px.x, 0.0, 1.0) * min(1.0, 0.004 / px.x);
    lime = max(lime, 0.8 * crack * smoothstep(0.07, 0.0, abs(line)) * smoothstep(0.45, 0.7, cloud.r));
    hardC.rgb = mix(hardC.rgb, vec3(0.50, 0.485, 0.44), 0.55 * lime);
  } else if (hardLayer == 8.0) {
    // No two blocks of the pattern are of one colour, or lie quite in one plane.
    vec2 luck = hash2(floor(vec2(vHardUv.x + vHardUv.y, vHardUv.x - vHardUv.y) * 5.0));
    float seen = 1.0 - smoothstep(0.12, 0.4, max(px.x, px.y));
    hardC.rgb *= mix(vec3(1.0), (0.80 + 0.36 * luck.x) * mix(vec3(1.04, 1.0, 0.93), vec3(0.97, 1.0, 1.03), luck.y), seen);
    hardLean += seen * (luck - 0.5) * 0.24;
  }
  // Rain runs off the coping in streaks, some short, some almost to the ground.
  float shed = step(0.01, fall) * (1.0 - smoothstep(0.0, 1.0, fall / (0.25 + 5.5 * column.g * column.g)));
  shed *= 0.30 + 0.70 * smoothstep(0.40, 0.62, column.a);
  hardC.rgb *= mix(vec3(1.0), vec3(0.46, 0.48, 0.42), 0.8 * shed);
  if (holds) {
    // Water comes out of a drain every few metres and leaves its mark below: dark in the
    // middle, edged with lime. The foot never dries.
    float row = max(floor((m.y - WEEP_HEIGHT) / WEEP_RISE) + 1.0, 0.0), below = WEEP_HEIGHT + row * WEEP_RISE - m.y;
    float x = m.x - WEEP_SHIFT * mod(row, 3.0), drain = floor(x / WEEP), side = (fract(x / WEEP) - 0.5) * WEEP;
    vec2 luck = hash2(vec2(drain, row));
    float there = row < 0.5 ? 1.0 : step(below + 0.47, fall), far = mix(0.8 + 2.0 * luck.y, 9.0, step(row, 0.5));
    float wide = 0.035 + 0.075 * smoothstep(0.0, 0.9, below) + 0.07 * (cloud.a - 0.5), off = abs(side + 0.07 * (cloud.b - 0.5) * smoothstep(0.0, 0.5, below));
    float ends = there * (1.0 - smoothstep(0.45 * far, far, below)) * smoothstep(0.08, 0.4, luck.x) * step(0.0, below);
    float wept = ends * (1.0 - smoothstep(0.4 * wide, wide + 0.04, off)), edge = ends * smoothstep(wide - 0.02, wide + 0.03, off) * (1.0 - smoothstep(wide + 0.03, wide + 0.12, off));
    hardC.rgb = mix(hardC.rgb, vec3(0.50, 0.485, 0.44), 0.28 * edge * column.b);
    hardC.rgb *= mix(vec3(1.0), vec3(0.34, 0.37, 0.28), 0.85 * wept);
    // The pipes above the first row, which roadBarriers.js builds.
    float mouth = length(vec2(side, below)), soft = max(max(px.x, px.y), 0.002);
    float pipe = step(0.5, row) * there * (1.0 - smoothstep(0.05, 0.05 + soft, mouth)) * min(1.0, 0.05 / soft);
    hardC.rgb = mix(hardC.rgb, vec3(mix(0.012, 0.16, smoothstep(0.038 - 0.5 * soft, 0.038 + 0.5 * soft, mouth))), pipe);
    hardLean *= 1.0 - pipe;
    hardD.b = mix(hardD.b, 0.38, wept * 0.8);
    float up = m.y + 0.8 * (cloud.r - 0.5) + 0.35 * (hardC.a - 0.5);
    float foot = 1.0 - smoothstep(0.05, 0.65, up), damp = 1.0 - smoothstep(0.3, 1.7, up + 0.5 * (column.b - 0.5));
    hardC.rgb *= 1.0 - 0.22 * damp;
    hardC.rgb = mix(hardC.rgb, dot(hardC.rgb, vec3(0.33)) * vec3(0.62, 0.74, 0.34), 0.72 * foot);
    // Moss holds on in the joints, which lie lower than the faces, as far up as the damp goes.
    float joint = 1.0 - smoothstep(0.16, 0.42, hardC.a);
    hardC.rgb = mix(hardC.rgb, vec3(0.080, 0.092, 0.040), 0.6 * joint * max(damp, smoothstep(0.55, 0.75, cloud.g)));
  }
}
if (hardLayer == ${HARD.slab}.0 && !formed) { // the quay
${DECK_SURFACE}
}
diffuseColor.rgb = hardC.rgb * vTint;
if (!holds && !formed) totalEmissiveRadiance += hardC.rgb * vTint * (vLit.w * 8.0);
#ifdef LAMP_LIGHT
if (hardLayer == ${HARD.signs}.0) lampRetro = 0.8;
#endif
`;

// By night a rock face was a black slab. Two things did it: standing upright it sees half the
// sky, the other half being dark ground; and warm stone under blue light comes out a neutral
// grey, of which the tone curve (src/fx/tonemap.js), which takes the smallest of the three
// colours off everything this dark, leaves a quarter. Grass and sky keep their colour and stay.
// So what stands beside the road gets back what the sky model leaves out, the shine of the moon
// on the road and the sea in front of it and the glow around the moon, and gets it as an eye
// used to the dark sees it: without the colour of the stone. Ledges take the most of it.
// Where water runs down the rock it is smooth and glints.
const nightLight = () => {
  const [x, , z] = now.sun, flat = Math.hypot(x, z);
  return /* glsl */`
if (raw) {
  float stands = 1.0 - smoothstep(0.75, 0.95, abs(hardN.y)), share = hardLayer == 10.0 ? 1.0 : 0.8;
  vec3 facing = normal * mat3(viewMatrix);
  float ledge = max(facing.y, 0.0), glow = 0.5 + 0.5 * dot(facing.xz, vec2(${glslFloat(x / flat)}, ${glslFloat(z / flat)}));
  float seen = 0.30 + 0.45 * glow * glow + 1.7 * ledge * ledge + 0.25 * max(-facing.y, 0.0);
  reflectedLight.indirectDiffuse += ${glslVec3(now.sky.middleToward)} * (1.55 * share * (0.35 + 0.65 * stands) * seen * vLit.y * dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)));
}
`;
};
const SEEPING = /* glsl */`
if (hardLayer == 10.0) {
  float seep = smoothstep(0.52, 0.70, texture2D(macroMap, vec2((vPlace.x + vPlace.z) / 17.0, vPlace.y / 90.0)).b);
  hardD.b = mix(hardD.b, 0.44, seep);
}
`;

function hardscapeMaterial(uniforms) {
  const night = now.stars > 0;
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide });
  material.name = 'hardscape';
  material.shadowSide = THREE.DoubleSide;
  material.onBeforeCompile = (shader) => {
    for (const [name, value] of Object.entries(uniforms)) shader.uniforms[name] = { value };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${HARD_VERTEX}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vHardUv = uv; vTint = tint.rgb / 127.5; vLayer = tint.a; vPlace = position; vFacing = normal; vLit = light;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${LIT_PARS}${HARD_FRAGMENT}`)
      .replace('#include <map_fragment>', night ? HARD_ALBEDO + SEEPING : HARD_ALBEDO)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(hardD.b, 0.15, 1.0);')
      .replace('#include <normal_fragment_maps>', /* glsl */`{
  // Tangent frame from the texture gradient: every element maps differently.
  vec3 p1 = dFdx(-vViewPosition), p2 = dFdy(-vViewPosition);
  vec2 t1 = dFdx(vHardUv), t2 = dFdy(vHardUv);
  vec3 a = cross(p2, normal), b = cross(normal, p1);
  vec3 T = a * t1.x + b * t2.x, B = a * t1.y + b * t2.y;
  float m = max(dot(T, T), dot(B, B));
  vec2 bump = (hardD.rg * 2.0 - 1.0) * hardDepth + hardLean;
  if (m > 0.0) normal = normalize(normal + (T * bump.x + B * bump.y) * inversesqrt(m));
}`)
      .replace('#include <lights_fragment_end>', night ? LIT_APPLY + nightLight() : LIT_APPLY)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= hardD.a; reflectedLight.indirectSpecular *= hardD.a;');
  };
  material.customProgramCacheKey = () => 'harbor-hardscape-5';
  return material;
}

export function createRoadMaterials(macroMap, anisotropy) {
  const [asphaltColour, asphaltDetail, asphaltJob] = asphaltTextures(anisotropy);
  const wearMap = wearTexture(anisotropy);
  const atlas = markingAtlas(anisotropy);
  const [hardColour, hardDetail, hardJob] = hardscapeTextures(Math.min(anisotropy, 8));
  const shared = { asphaltColour, asphaltDetail, wearMap, macroMap };
  return {
    road: roadMaterial(shared, false),
    marking: roadMaterial({ ...shared, markMap: atlas.texture }, true),
    hardscape: hardscapeMaterial({ hardColour, hardDetail, macroMap }),
    rects: atlas.rects,
    jobs: [asphaltJob, hardJob],
    textures: [asphaltColour, asphaltDetail, wearMap, atlas.texture, hardColour, hardDetail],
  };
}
