// The town's materials: one for everything solid, one for clear shop glass and one
// for wires. The solid one picks its surface per vertex from an array of tiling
// layers, a sign atlas, or a window with a room behind the pane.
import * as THREE from 'three';
import { glslFloat, glslVec3, now } from '../../core/daytime.js';
import { L, REACH } from './mesher.js';
import { SURFACES } from './textures.js';

// The light on the houses across the street, as the panes mirror it.
const STREET = {
  sky: glslVec3([0.30, 0.34, 0.40].map((c) => c + 0.10 * now.lamps), now.ground),
  sun: !now.lamps ? 'vec3(1.72, 1.38, 0.95)' : glslVec3(now.light.color.map((c) => (c * now.light.intensity) / Math.PI)),
  toSun: !now.lamps ? 'vec3(-0.86, 0.29, 0.42)' : `normalize(${glslVec3(now.sun)})`,
  windows: now.lamps ? `  seen += vec3(1.0, 0.66, 0.34) * (dark * step(${glslFloat(1 - 0.5 * now.lamps)}, th(floor(along / 2.43) * 1.7 + floor(up / 2.7) * 5.1)) * 0.8);\n` : '',
};

const VERTEX = /* glsl */`
attribute vec4 tint;    // colour, layer / 255
attribute vec4 extra;   // sky seen, glow / 4, age, gloss (or what is behind the glass)
varying vec2 vTUv;
varying vec3 vTint;
flat varying int vLayer;
varying vec4 vExtra;
varying vec3 vPlace;
varying vec3 vFacing;
`;

const FRAGMENT = /* glsl */`
uniform highp sampler2DArray townColour;
uniform highp sampler2DArray townDetail;
uniform sampler2D signMap;
uniform sampler2D macroMap;
uniform vec4 shelves[2];             // stocked shelves in the sign atlas
uniform vec4 surface[${SURFACES}];   // 1 / tile, kind (0 plain, 1 wall, 2 roof, 3 ground), relief
varying vec2 vTUv;
varying vec3 vTint;
flat varying int vLayer;
varying vec4 vExtra;
varying vec3 vPlace;
varying vec3 vFacing;

vec4 townC, townD;
float townGloss, townMirror, townAo, townF0;
vec3 townGlow, townFacing;
bool townBare;                      // glass inside a shop: nothing mirrors in it

float th(float n) { return fract(sin(n * 91.3458) * 47453.5453); }

// Distance along d to a box, and which of its faces is met.
float boxAt(vec3 p, vec3 d, vec3 lo, vec3 hi, out vec3 face) {
  vec3 a = (lo - p) / d, b = (hi - p) / d, n = min(a, b), f = max(a, b);
  float near = max(max(n.x, n.y), n.z), far = min(min(f.x, f.y), f.z);
  face = step(vec3(near - 1e-4), n);
  return near < far && near > 0.0 ? near : 1e6;
}

// A furnished room behind the pane, seen in true perspective.
vec3 roomBehind(vec3 p, vec3 d, float seed, float light) {
  vec3 q = vec3(1.9, 2.45, 3.4);
  d = mix(vec3(1e-3), d, step(vec3(1e-3), abs(d)));
  float tx = ((d.x > 0.0 ? q.x : -q.x) - p.x) / d.x, ty = ((d.y > 0.0 ? q.y : 0.0) - p.y) / d.y, tz = q.z / max(d.z, 1e-3);
  float t = max(min(min(tx, ty), tz), 0.0), a = th(seed * 31.0), b = th(seed * 47.0), low = step(0.45, th(seed * 23.0));
  vec3 h = p + d * t, wall = mix(vec3(0.62, 0.54, 0.42), vec3(0.62, 0.62, 0.58), th(seed * 7.0)), c, face, side = vec3(0.0, 0.0, 1.0);
  if (t == tz) {
    // Back wall: posts and a rail round the room, a sliding door, a picture.
    c = wall;
    float door = abs(h.x - 1.2 + 2.4 * a);
    if (door < 0.86 && h.y < 1.92) c = mix(vec3(0.66, 0.60, 0.47), vec3(0.10, 0.07, 0.05), max(step(0.82, door), step(1.87, h.y))) * (door < 0.012 ? 0.3 : 1.0);
    else if (abs(h.y - 1.95) < 0.045 || abs(abs(h.x) - 1.84) < 0.05) c = vec3(0.20, 0.13, 0.08);
    vec2 f = abs(h.xy - vec2(1.05 - 2.4 * a + (a > 0.5 ? 1.7 : -1.7) * 0.6, 1.55));
    if (f.x < 0.24 && f.y < 0.17 && door > 0.9) c = f.x < 0.21 && f.y < 0.14 ? mix(vec3(0.62, 0.60, 0.52), vec3(0.28, 0.36, 0.40), step(h.y, 1.52 + 0.05 * sin(h.x * 14.0))) : vec3(0.12, 0.08, 0.05);
  } else if (t == ty) {
    side = vec3(0.0, 1.0, 0.0);
    if (d.y > 0.0) c = wall * 1.1 * (abs(fract(h.x / 0.45) - 0.5) > 0.47 ? 0.6 : 1.0);
    else { // straw mats with their dark borders, or boards
      vec2 mat = abs(fract(h.xz / vec2(1.8, 0.9)) - 0.5);
      c = low > 0.5 ? vec3(0.46, 0.42, 0.24) * (mat.x > 0.482 || mat.y > 0.465 ? 0.3 : 1.0) : vec3(0.34, 0.21, 0.12) * (0.8 + 0.4 * th(floor(h.x / 0.11)));
    }
  } else { side = vec3(1.0, 0.0, 0.0); c = wall * (abs(h.y - 1.95) < 0.045 ? 0.35 : 0.9); }
  // A chest with its drawers, something standing on it, and a table on four legs.
  float wide = 0.45 + 0.35 * b, tall = 0.75 + 1.0 * th(seed * 61.0), at = (b > 0.5 ? 1.0 : -1.0) * (1.85 - wide);
  float hit = boxAt(p, d, vec3(at - wide, 0.0, 2.85), vec3(at + wide, tall, 3.4), face);
  if (hit < t) { t = hit; h = p + d * t; side = face; c = mix(vec3(0.24, 0.14, 0.08), vec3(0.50, 0.40, 0.28), a); if (face.z > 0.5) c *= abs(fract(h.y / 0.26) - 0.5) > 0.47 || abs(h.x - at) < 0.008 ? 0.35 : abs(fract(h.y / 0.26) - 0.5) < 0.06 && abs(abs(h.x - at) - wide * 0.5) < 0.05 ? 1.6 : 1.0; }
  hit = boxAt(p, d, vec3(at - 0.26, tall, 2.95), vec3(at + 0.22, tall + 0.36, 3.2), face);
  if (hit < t && tall < 1.2) { t = hit; h = p + d * t; side = face; c = face.z > 0.5 && abs(h.x - at + 0.02) < 0.2 && abs(h.y - tall - 0.19) < 0.13 ? vec3(0.03, 0.04, 0.05) : vec3(0.16); }
  float board = low > 0.5 ? 0.36 : 0.72, middle = 0.7 * (a - 0.5);
  hit = boxAt(p, d, vec3(middle - 0.62, board - 0.05, 1.25), vec3(middle + 0.62, board, 2.0), face);
  if (hit < t) { t = hit; h = p + d * t; side = face; c = vec3(0.36, 0.21, 0.11) * (0.85 + 0.3 * th(floor(h.z * 30.0))); }
  for (int i = 0; i < 2; i++) {
    float leg = middle + (i == 0 ? -0.55 : 0.55);
    hit = boxAt(p, d, vec3(leg - 0.028, 0.0, 1.3), vec3(leg + 0.028, board - 0.05, 1.36), face);
    if (hit < t) { t = hit; h = p + d * t; side = face; c = vec3(0.22, 0.13, 0.07); }
  }
  // Paper shade on its cord over the table.
  float ts = 1.62 / max(d.z, 1e-3);
  vec3 s = p + d * ts;
  vec2 shade = vec2(abs(s.x - middle), s.y - 1.78);
  if (ts < t && abs(shade.y) < 0.10 && shade.x < 0.21 - 0.35 * shade.y) return vec3(0.80, 0.71, 0.54) * (0.05 + 0.03 * smoothstep(0.2, 0.0, shade.x) + light * (1.2 - 0.4 * shade.x / 0.2));
  if (ts < t && shade.y > 0.0 && shade.x < 0.006) return vec3(0.02);
  // Daylight comes in from the pane and falls on floor and table tops; the lamp hangs overhead.
  float fall = 1.0 / (1.0 + 0.5 * h.z * h.z) + 0.12, day = side.y * 1.15 + side.z * 0.9 + side.x * 0.55;
  vec3 up = h - vec3(middle, 1.7, 1.62);
  float corner = smoothstep(0.0, 0.35, min(q.x - abs(h.x), min(h.y + 0.12, q.y - h.y + 0.1))) * 0.45 + 0.55;
  return c * corner * (${glslVec3([0.26, 0.28, 0.30], now.ground)} * fall * day + vec3(2.1, 1.40, 0.78) * light / (0.8 + 0.5 * dot(up, up)) * (0.8 + 0.2 * side.y));
}

// A shop floor behind the pane: stocked shelves round the walls, strip lights.
vec3 shopBehind(vec3 p, vec3 d, float half_, float seed, float light) {
  vec3 q = vec3(max(half_, 1.2), 2.5, 4.2);
  float tx = ((d.x > 0.0 ? q.x : -q.x) - p.x) / (abs(d.x) < 1e-3 ? (d.x < 0.0 ? -1e-3 : 1e-3) : d.x);
  float ty = ((d.y > 0.0 ? q.y : 0.0) - p.y) / (abs(d.y) < 1e-3 ? (d.y < 0.0 ? -1e-3 : 1e-3) : d.y);
  float tz = q.z / max(d.z, 1e-3), t = min(min(tx, ty), tz);
  // Low rack across the middle of the floor.
  float tr = 2.1 / max(d.z, 1e-3);
  vec3 r = p + d * tr;
  bool rack = tr < t && r.y < 1.25 && abs(r.x) < q.x - 1.3;
  if (rack) t = tr;
  vec3 h = p + d * max(t, 0.0), c;
  vec2 g = t == tx ? h.zy : h.xy;
  if (t == ty) c = d.y > 0.0 ? vec3(0.72, 0.70, 0.64) + light * 3.0 * smoothstep(0.10, 0.06, abs(abs(h.x) - q.x * 0.5)) : vec3(0.34, 0.30, 0.24);
  else if (g.y < 2.0 || rack) {
    vec4 s = shelves[th(seed * 5.0 + (rack ? 1.0 : 0.0)) > 0.5 ? 0 : 1];
    vec2 uv = vec2(fract(g.x / 3.1), clamp(g.y / (rack ? 1.25 : 2.0), 0.0, 1.0));
    c = textureLod(signMap, mix(s.xy, s.zw, uv), 1.5).rgb * vec3(0.95, 0.88, 0.78);
  } else c = vec3(0.60, 0.57, 0.49);
  float fall = 1.0 / (1.0 + 0.45 * h.z);
  return c * (${glslVec3([0.17, 0.18, 0.19], now.ground)} * fall + vec3(0.92, 0.78, 0.58) * light * (0.45 + 0.4 * h.y / q.y));
}

// Folds of hanging cloth, 0 in the creases to 1 on the crests: broad rounds, narrow creases,
// gathered at the top and wandering below. px: metres one pixel covers.
float folds(vec2 q, float often, float seed, float px) {
  float a = q.x * often + 1.7 * sin(q.x * often * 0.19 + seed * 40.0) + 0.9 * sin(q.x * often * 0.43 + seed * 17.0) + 0.5 * sin(q.y * 1.9 + q.x * 5.0 + seed * 9.0);
  float round_ = pow(abs(sin(a * 0.5)), 0.6), slant = 0.5 + 0.5 * cos(a * 0.5) * sign(sin(a * 0.5));
  return mix(0.72 * round_ + 0.28 * slant, 0.68, smoothstep(0.25, 1.0, px * often * 0.5));
}

void shopWindow(vec2 uv, vec3 facing, float px) {
  int raw = int(vExtra.w * 255.0 + 0.5), kind = raw & 31;
  bool net = (raw & 32) != 0;
  townBare = (raw & 64) != 0;
  float back = raw > 127 ? 0.88 : 0.0; // the room begins behind the window bed
  float half_ = max(vTint.r * 3.984, 0.1), hue = vTint.g, seed = floor(vTint.b * 255.0 + 0.5) / 255.0, light = vExtra.y * 4.0;
  vec3 toEye = cameraPosition - vPlace;
  toEye /= max(length(toEye), 1e-3);
  vec3 across = vec3(facing.z, 0.0, -facing.x);
  float len = length(across);
  across = len > 1e-3 ? across / len : vec3(1.0, 0.0, 0.0);
  vec3 d = vec3(-dot(toEye, across), -toEye.y, max(dot(toEye, facing), 0.05));
  vec3 p = vec3(uv + d.xy / d.z * back, 0.0);
  vec3 lit = vec3(0.0), glow = vec3(0.0);
  float cover = 0.0;
  // Curtains hang a hand behind the glass, so they shift against the frame.
  vec2 q = uv + d.xy / d.z * (back + 0.13);
  float top = vExtra.z * 4.0, pick = th(seed * 53.0);
  if (kind == 1) {              // lace drawn right across
    // or, in every other house, pushed aside and hanging in tight folds.
    float open = pick > 0.45 ? half_ * (0.35 + 0.55 * th(seed * 71.0)) : 0.0, lean = half_ * (pick > 0.72 ? 0.45 : -0.45);
    float gap = open > 0.0 ? 1.0 - smoothstep(-0.004, 0.004, abs(q.x - lean) - open * 0.62) : 0.0;
    float fold = folds(q, open > 0.0 ? 118.0 : 74.0, seed, px), net_ = 0.5 + 0.5 * sin(q.x * 1500.0) * sin(q.y * 1500.0);
    // Thin cloth lets the dark room show where it lies single, and a woven band runs along the hem.
    cover = (0.72 + 0.22 * (1.0 - fold)) * (1.0 - gap);
    cover *= 1.0 - 0.25 * net_ * (1.0 - smoothstep(0.0006, 0.002, px));
    lit = vec3(0.66, 0.66, 0.62) * (0.38 + 0.72 * fold);
  } else if (kind == 2) {       // heavier curtains, part open, lace between
    float edge = half_ * (0.25 + 0.6 * seed);
    vec3 cloth = mix(mix(vec3(0.46, 0.36, 0.22), vec3(0.24, 0.32, 0.30), smoothstep(0.2, 0.5, hue)), vec3(0.42, 0.22, 0.18), smoothstep(0.7, 0.8, hue));
    float drawn = step(edge, abs(q.x));
    // Lace between them in one house of three; the others leave the view into the room.
    float lace = step(0.66, pick), fold = mix(folds(q, 74.0, seed, px), folds(q, 62.0, seed + 3.0, px), drawn);
    // Some cloths carry a woven stripe or a small repeat.
    float weave = seed > 0.6 ? 0.88 + 0.12 * step(0.5, fract(q.y / 0.16)) : 1.0 - 0.18 * step(length(fract(vec2(q.x / 0.09, q.y / 0.12)) - 0.5), 0.2) * step(seed, 0.3);
    cover = mix(0.66 * lace, 1.0, drawn);
    lit = mix(vec3(0.60, 0.60, 0.56) * (0.40 + 0.70 * fold), cloth * weave * (0.22 + 0.95 * fold), drawn);
    // The edge of the cloth turns away from the light.
    lit *= 1.0 - 0.45 * drawn * (1.0 - smoothstep(0.0, 0.035, abs(q.x) - edge));
  } else if (kind == 3) {       // paper screens
    vec2 g = abs(fract(vec2(q.x / 0.235, q.y / 0.31)) - 0.5);
    float bars = townBare ? 0.0 : max(smoothstep(0.47 - px * 3.0, 0.47 + px * 3.0, g.x), smoothstep(0.478 - px * 2.0, 0.478 + px * 2.0, g.y));
    cover = 1.0;
    lit = mix(vec3(0.72, 0.67, 0.55), vec3(0.16, 0.10, 0.06), bars);
    glow = vec3(1.0, 0.74, 0.42) * light * 0.55 * (1.0 - bars);
  } else if (kind == 5) {       // frosted: pressed glass, dark shapes standing close behind it
    cover = 1.0;
    float cloud = texture2D(macroMap, uv * 0.35 + seed).r, shape = smoothstep(0.35, 0.75, texture2D(macroMap, q * vec2(0.22, 0.13) + seed * 3.0).g);
    lit = vec3(0.36, 0.40, 0.40) * (0.62 + 0.4 * cloud + 0.35 * shape) * (0.75 + 0.25 * smoothstep(0.0, 1.1, uv.y));
    glow = vec3(1.0, 0.80, 0.52) * light * 0.45 * (0.6 + 0.5 * cloud) * (1.0 - 0.5 * smoothstep(0.0, 1.6, abs(uv.y - 1.5)));
  } else if (kind == 6) {       // slatted blind
    float s = fract(q.y / 0.05), cord = step(abs(abs(q.x) - half_ * 0.6), 0.003);
    cover = 1.0;
    lit = vec3(0.60, 0.59, 0.54) * mix(0.30 + 0.75 * smoothstep(0.0, 0.18, s) * (0.6 + 0.4 * s), 0.72, smoothstep(0.006, 0.03, px)) * (1.0 - 0.4 * cord);
  } else if (kind == 7) {       // closed long ago: dust and brown paper
    cover = 1.0;
    float sheet = floor((q.x + 9.0) / 0.6);
    lit = mix(vec3(0.16, 0.13, 0.10), vec3(0.34, 0.29, 0.22), step(0.35, th(sheet + seed * 17.0))) * (0.75 + 0.5 * texture2D(macroMap, q * 0.4 + seed).a) * (abs(fract((q.x + 9.0) / 0.6) - 0.5) > 0.485 ? 0.6 : 1.0);
  }
  if (back > 0.0 && (abs(p.x) > half_ || p.y > top)) cover = 0.0; // the bed's own walls are in the way
  // Lintel and frame keep the light off what hangs close behind them.
  if (kind < 3 || kind == 6) {
    float under = top > 0.05 ? smoothstep(-0.04, 0.34, top - q.y) : 1.0, side = smoothstep(-0.02, 0.16, half_ - abs(q.x));
    lit *= mix(0.30, 1.0, under) * mix(0.55, 1.0, side);
    float rod = abs(top - 0.055 - q.y);
    lit = mix(lit, vec3(0.30, 0.29, 0.27) * (1.0 - rod / 0.03), step(rod, 0.013) * step(0.05, top) * step(0.5, float(kind)) * (kind == 6 ? 0.0 : 1.0)); // curtain rail
  }
  vec3 room = kind == 8 ? shopBehind(p, d, half_, seed, light) : cover < 0.99 ? roomBehind(p, d, seed, light) : vec3(0.0);
  if (back > 0.0) { // ceiling and pale side walls of the bed
    if (p.y <= top && abs(p.x) > half_) room = vec3(0.62, 0.57, 0.46) * (${glslVec3([0.30, 0.31, 0.31], now.ground)} + vec3(0.92, 0.78, 0.58) * light * 0.3);
    else room *= p.y > top ? 0.45 : 0.85;
  }
  glow = glow + room * (1.0 - cover) * (kind == 8 ? 0.8 : 0.6);
  // Lit rooms shine through thin curtains.
  if (kind == 1 || kind == 2) glow += cover * lit * vec3(1.0, 0.72, 0.42) * light * 0.32;
  // By day whatever hangs behind the pane gets a quarter of the light outside.
  townC = vec4(lit * cover * (kind == 5 ? 0.62 : kind == 3 ? 0.5 : 0.27), 1.0);
  // The two sashes never hang quite in one plane.
  float sash = step(0.0, uv.x);
  townD = vec4(0.5 + 0.06 * (th(seed * 13.0 + sash) - 0.5), 0.5 + 0.045 * (th(seed * 29.0 + sash) - 0.5), 0.045, 1.0);
  // Old float glass: the mirrored street swims a little.
  if (kind != 5) townD.xy += 0.0016 * vec2(sin(uv.y * 3.1 + 2.0 * sin(uv.x * 1.9 + seed * 40.0)), sin(uv.x * 2.7 + 2.0 * sin(uv.y * 1.7 + seed * 20.0)));
  townF0 = kind == 5 ? 0.05 : back > 0.0 ? 0.08 : 0.09;
  if (kind == 5) townD.z = 0.3;
  // Dust gathers in the lower corners of the pane.
  float dust = texture2D(macroMap, uv * 0.7 + seed * 5.0).b * (1.0 - smoothstep(0.0, 0.5, uv.y - 0.85)) * 0.10;
  if (!townBare) townC.rgb += dust * vec3(0.30, 0.27, 0.22);
  if (net) { // grey mesh of a fly screen: dims the room, keeps the mirrored street off
    float mesh = mix(step(0.62, max(abs(fract(uv.x * 700.0) - 0.5), abs(fract(uv.y * 700.0) - 0.5)) * 2.0), 0.55, smoothstep(0.0003, 0.0009, px));
    townC.rgb = mix(townC.rgb * 0.9, vec3(0.045, 0.048, 0.050), mesh * 0.75); glow *= 1.0 - 0.6 * mesh;
    townF0 = 0.03; townD.z = 0.55;
  }
  if (townBare) { townF0 = 0.0; townD.z = 1.0; }
  townGlow = glow;
}

void sampleTown() {
  vec3 facing = vFacing / max(length(vFacing), 1e-4);
  townFacing = facing;
  vec2 dx = dFdx(vTUv), dy = dFdy(vTUv);
  townGlow = vec3(0.0);
  townBare = false;
  townMirror = 0.0;
  townF0 = 0.04;
  townAo = vExtra.x;
  float age = vExtra.z;
  if (vLayer == ${L.glass}) {
    shopWindow(vTUv, facing, max(length(dx), length(dy)));
    return;
  }
  vec3 tint = pow(max(vTint, 0.0), vec3(2.2));
  if (vLayer == ${L.sign}) {
    townC = textureGrad(signMap, vTUv, dx, dy);
    townD = vec4(0.5, 0.5, 0.42, 1.0);
    float dust = texture2D(macroMap, vPlace.xy * 0.21 + vPlace.zy * 0.13).r;
    float faded = age * 0.5 * smoothstep(0.35, 0.75, dust) * (1.0 - min(vExtra.y * 4.0, 1.0));
    townC.rgb = mix(townC.rgb, vec3(dot(townC.rgb, vec3(0.33))) * vec3(0.92, 0.86, 0.76) + 0.03, faded) * tint;
    townGlow = townC.rgb * vExtra.y * 4.0;
    townC.rgb *= 1.0 / (1.0 + vExtra.y * 4.0);
#ifdef LAMP_LIGHT
    lampRetro = vExtra.w * 0.8;
#endif
    return;
  }
  float gloss = vExtra.w, shine = vExtra.y * 4.0, washed = 0.0;
  if (abs(gloss * 255.0 - 253.0) < 0.5) { washed = vExtra.y; gloss = shine = 0.0; } // a wall rain runs down
  vec4 info = surface[vLayer];
  vec2 uv = vTUv * info.xy;
  dx *= info.xy; dy *= info.xy;
  vec4 c = textureGrad(townColour, vec3(uv, float(vLayer)), dx, dy);
  townD = textureGrad(townDetail, vec3(uv, float(vLayer)), dx, dy);
  townD.xy = (townD.xy - 0.5) * info.w + 0.5;
  // From arm's length the pictures run out of grain: the same stuff again, much finer.
  float close = 1.0 - smoothstep(0.0009, 0.0032, max(length(dx / info.xy), length(dy / info.xy)));
  bool boards = vLayer == ${L.lap} || vLayer == ${L.vboard}, timber = boards || vLayer == ${L.wood};
  if (close > 0.01 && (timber || (info.z > 0.5 && info.z < 1.5 && vLayer != ${L.corr} && vLayer != ${L.shutter} && vLayer != ${L.ceramic}))) {
    vec2 fuv = vLayer == ${L.lap} ? vTUv.yx * vec2(5.2, 1.1) : timber ? vTUv * vec2(5.2, 1.1) : vTUv * 3.7, fx = vLayer == ${L.lap} ? dFdx(vTUv).yx * vec2(5.2, 1.1) : dFdx(vTUv) * (timber ? vec2(5.2, 1.1) : vec2(3.7)), fy = vLayer == ${L.lap} ? dFdy(vTUv).yx * vec2(5.2, 1.1) : dFdy(vTUv) * (timber ? vec2(5.2, 1.1) : vec2(3.7));
    float from = timber ? ${glslFloat(L.wood)} : ${glslFloat(L.lysin)};
    vec4 fc = textureGrad(townColour, vec3(fuv, from), fx, fy), fd = textureGrad(townDetail, vec3(fuv, from), fx, fy);
    c.rgb *= mix(1.0, clamp(fc.g / 0.50, 0.55, 1.5), close * (timber ? 0.55 : 0.45));
    vec2 tilt = (fd.xy - 0.5) * close * (timber ? 0.7 : 0.55);
    townD.xy += vLayer == ${L.lap} ? tilt.yx : tilt;
  }
  // Paint chips and plaster flakes only where things are old.
  if (vLayer == ${L.paint} || vLayer == ${L.plaster}) c = mix(vec4(vec3(0.573), 1.0), c, smoothstep(0.3, 0.85, age));
  if (boards) { // every board from another tree, over far more boards than the picture holds
    float row = vLayer == ${L.lap} ? floor(vTUv.y / 0.2275 + 0.001) : floor(vTUv.x / 0.182 + 0.001);
    float piece = vLayer == ${L.lap} ? floor((vTUv.x + floor(th(row * 0.71) * 8.0) * 0.455) / 3.64) : 0.0, tone = th(row * 1.7 + piece * 5.3 + 0.4);
    c.rgb *= 0.74 + 0.46 * tone; c.rgb = mix(c.rgb, c.rgb * vec3(1.10, 0.98, 0.84), th(tone * 7.0) * 0.6);
  }
  // Texture alpha marks where the paint shows; rust, moss and joints keep their own colour.
  vec3 albedo = c.rgb * mix(vec3(1.0), tint * 1.72, c.a);
  vec3 bounce = vec3(0.0);
  if (vLayer == ${L.corr}) {
    // No two sheets rust alike: each takes its rust from another place, and only where
    // water stays: at the foot, under the eaves, along a lap here and there.
    vec2 sheet = vec2(floor(vTUv.x / 0.761), floor(vTUv.y / 0.99));
    float no = th(sheet.x * 1.31 + sheet.y * 7.7 + 3.0);
    vec4 r = textureGrad(townColour, vec3(uv * vec2(no > 0.5 ? 0.61 : -0.61, 0.83) + vec2(no * 7.0, no * 13.0), float(vLayer)), dx * 0.61, dy * 0.83);
    vec4 big = texture2D(macroMap, vec2((vPlace.x + vPlace.z) / 21.0, vPlace.y / 33.0)), small = texture2D(macroMap, vTUv / vec2(2.3, 4.1) + no);
    float blur = clamp(length(vec2(dFdx(vTUv.x), dFdy(vTUv.x))) * 16.0, 0.0, 1.0), ridge = mix(0.5 + 0.5 * cos(uv.x * 163.363), 0.5, blur);
    float foot = 1.0 - smoothstep(0.0, 0.5 + 0.7 * small.b, vTUv.y), eaves = 1.0 - smoothstep(0.60, 0.92, vExtra.x), lap = fract(vTUv.y / 0.99);
    float want = age * (0.10 + 0.85 * foot + 0.55 * eaves * big.r + 0.9 * smoothstep(0.52, 0.80, big.g) + 0.30 * step(0.72, no) * smoothstep(0.55, 1.0, lap));
    float rust = smoothstep(1.0 - want, 1.35 - want, (1.0 - r.a) * 0.75 + small.r * 0.45);
    vec3 paint = tint * 1.72 * pow(0.784 * (0.74 + 0.30 * ridge), 2.2) * (0.86 + 0.26 * small.g) * (0.90 + 0.16 * no);
    vec3 iron = mix(vec3(0.085, 0.040, 0.022), vec3(0.265, 0.115, 0.045), clamp(small.g * 1.3 - 0.2, 0.0, 1.0)) * (0.65 + 0.6 * ridge);
    albedo = mix(paint, iron, rust * 0.94);
    // Stain washed down from the rust above.
    albedo = mix(albedo, albedo * vec3(0.80, 0.58, 0.42), (1.0 - rust) * smoothstep(0.4, 0.9, want + small.a * 0.4) * 0.6);
    townD.z = mix(0.5, 0.92, rust);
  }
  if (info.z > 0.5 && info.z < 1.5) {
    // Walls: rain streaks from above, splashed dirt at the foot, green on the shaded side.
    float along = vPlace.x + vPlace.z;
    vec4 m = texture2D(macroMap, vec2(along / 7.3, vPlace.y / 46.0));
    vec4 b = texture2D(macroMap, vec2((vPlace.x - vPlace.z) / 19.0, vPlace.y / 17.0));
    float streak = smoothstep(0.50, 0.82, m.a * 0.6 + b.r * 0.5) * age;
    albedo *= mix(vec3(1.0), vec3(0.60, 0.56, 0.50), streak * 0.75);
    albedo *= 1.0 + 0.22 * (b.g - 0.5) * (0.5 + age);
    if (washed > 0.004) {
      // Dust washed off sills and eaves: thin runs of uneven length, darker on pale walls
      // and pale on dark boards.
      vec4 thin = texture2D(macroMap, vec2(vTUv.x / 1.7, vTUv.y / 27.0)), wide = texture2D(macroMap, vec2(vTUv.x / 0.83 + 0.3, vTUv.y / 19.0));
      float least = 0.96 - washed * 0.52, runs = smoothstep(least, least + 0.20, thin.a * 0.62 + wide.g * 0.38);
      vec3 stain = mix(vec3(0.150, 0.138, 0.115), albedo * vec3(0.50, 0.47, 0.42), smoothstep(0.05, 0.18, dot(albedo, vec3(0.333))));
      albedo = mix(albedo, stain, runs * (0.40 + 0.35 * age));
    }
    float foot = 1.0 - smoothstep(0.0, 0.35 + 0.9 * b.b, vTUv.y);
    albedo = mix(albedo, albedo * vec3(0.50, 0.46, 0.38) + vec3(0.012, 0.011, 0.007), foot * (0.35 + 0.65 * age));
    // The last hand's breadth: rain splashes earth against every wall, and moss sits in it.
    float splash = 1.0 - smoothstep(0.03, 0.14 + 0.30 * b.b * m.b, vTUv.y);
    albedo = mix(albedo, vec3(0.062, 0.055, 0.040), splash * (0.50 + 0.35 * age));
    albedo = mix(albedo, vec3(0.055, 0.075, 0.026), smoothstep(0.50, 0.72, m.g) * (1.0 - smoothstep(0.0, 0.20, vTUv.y)) * (0.25 + 0.6 * age));
    // Sunlit paving throws warm light up the shaded side of the street.
    bounce = ${glslVec3([0.105, 0.080, 0.050], now.ground)} * (1.0 - smoothstep(0.0, 9.0, vTUv.y)) * vExtra.x;
    float shaded = smoothstep(0.1, 0.8, -facing.z * 0.8 - facing.x * -0.3);
    albedo = mix(albedo, vec3(0.07, 0.085, 0.045), shaded * smoothstep(0.55, 0.8, b.a) * age * 0.55 * (1.0 - smoothstep(0.3, 2.6, vTUv.y)));
  } else if (info.z > 1.5 && info.z < 2.5) {
    vec4 b = texture2D(macroMap, vPlace.xz / 13.0), f = texture2D(macroMap, vPlace.zx / 3.7);
    albedo *= 0.80 + 0.42 * b.r;
    float lichen = smoothstep(0.58, 0.78, b.g * 0.7 + f.a * 0.4) * age;
    albedo = mix(albedo, mix(vec3(0.20, 0.20, 0.16), vec3(0.085, 0.10, 0.045), f.r), lichen * 0.55);
    townD.z = mix(townD.z, 0.95, lichen * 0.6);
  } else if (info.z > 2.5) {
    vec4 b = texture2D(macroMap, vPlace.xz / 17.0), f = texture2D(macroMap, vPlace.zx / 4.3);
    albedo *= 0.74 + 0.5 * b.r;
    albedo = mix(albedo, albedo * vec3(0.55, 0.53, 0.48), smoothstep(0.55, 0.8, f.g) * age);
    albedo = mix(albedo, vec3(0.055, 0.075, 0.028), smoothstep(0.62, 0.78, b.b * 0.6 + f.a * 0.45) * age * 0.6);
  } else {
    float f = texture2D(macroMap, vPlace.xy * 0.33 + vPlace.zy * 0.27).r;
    albedo *= 1.0 - age * 0.30 * smoothstep(0.45, 0.8, f);
  }
  townC = vec4(albedo, 1.0);
  townMirror = step(0.965, gloss);
  if (gloss > 0.92 && gloss < 0.96) townF0 = 0.10; // car windows
  townD.z = mix(townD.z, 0.05, gloss);
  townGlow = albedo * (shine + bounce);
}

// What a pane mirrors besides the sky: the houses across the village street. On the
// harbour front the other side is open water.
vec3 streetBehind(vec3 r, vec3 sky, vec3 fresnel) {
  float across = max(dot(r, townFacing), 0.06), t = 9.0 / across;
  vec3 hit = r * t;
  float along = dot(vPlace + hit, vec3(townFacing.z, 0.0, -townFacing.x)), house = floor(along / 7.3), tone = th(house * 0.37 + 2.0);
  float top = 4.6 + 2.8 * th(house * 0.91) - vTUv.y, up = hit.y + vTUv.y;
  float shut = (1.0 - smoothstep(-0.25, 0.25, hit.y - top)) * smoothstep(330.0, 390.0, vPlace.x) * step(-0.15, r.y);
  vec2 g = fract(vec2(along / 2.43, up / 2.7));
  vec2 e = smoothstep(vec2(0.25, 0.30), vec2(0.31, 0.38), g) * (1.0 - smoothstep(vec2(0.71, 0.74), vec2(0.77, 0.82), g));
  float dark = e.x * e.y;
  vec3 wall = mix(vec3(0.30, 0.22, 0.15), vec3(0.66, 0.60, 0.48), tone) * mix(1.0, 0.25, dark);
  vec3 seen = wall * (${STREET.sky} + ${STREET.sun} * max(dot(-townFacing, ${STREET.toSun}), 0.0));
${STREET.windows}  return mix(sky, seen * fresnel, shut);
}
`;

const NORMAL = /* glsl */`{
  // Tangent frame from the texture gradient: every element maps differently.
  vec3 p1 = dFdx(-vViewPosition), p2 = dFdy(-vViewPosition);
  vec2 t1 = dFdx(vTUv), t2 = dFdy(vTUv);
  vec3 a = cross(p2, normal), b = cross(normal, p1);
  vec3 T = a * t1.x + b * t2.x, B = a * t1.y + b * t2.y;
  float m = max(dot(T, T), dot(B, B));
  vec2 bump = townD.xy * 2.0 - 1.0;
  if (m > 1e-20) {
    vec3 bent = normal + (T * bump.x + B * bump.y) * inversesqrt(m);
    float k = length(bent);
    if (k > 1e-3) normal = bent / k;
  }
}`;

export function createTownMaterial({ colour, detail, signs, macro, surface, shelves }) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.name = 'town';
  const uniforms = {
    townColour: { value: colour }, townDetail: { value: detail }, signMap: { value: signs }, macroMap: { value: macro },
    surface: { value: surface }, shelves: { value: shelves },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vTint = tint.rgb; vLayer = int(tint.a * 255.0 + 0.5); vTUv = uv * (vLayer == ${L.sign} ? ${glslFloat(REACH.sign)} : vLayer == ${L.glass} ? ${glslFloat(REACH.glass)} : ${glslFloat(REACH.wall)}); vExtra = extra; vPlace = (modelMatrix * vec4(position, 1.0)).xyz; vFacing = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT}`)
      .replace('#include <map_fragment>', 'sampleTown();\ndiffuseColor.rgb = townC.rgb;\ntotalEmissiveRadiance += townGlow;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(townD.z, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = townMirror;')
      .replace('#include <normal_fragment_maps>', NORMAL)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
material.specularColor = vec3(townF0);
material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);`)
      .replace('#include <aomap_fragment>', /* glsl */`{
  float open = townAo * townD.a;
  reflectedLight.indirectDiffuse *= open;
  reflectedLight.indirectSpecular *= mix(open, 1.0, townMirror * 0.7);
  if (vLayer == ${L.kawara}) {
    // Against the sun one looks at the dark side of every roll of the tiles, which this
    // flat version of them does not have.
    vec3 s = normalize(${glslVec3(now.sun)}), v = normalize(cameraPosition - vPlace);
    float dark_ = max(0.0, -dot(s - townFacing * dot(s, townFacing), v - townFacing * dot(v, townFacing)));
    reflectedLight.directDiffuse *= 1.0 - 0.6 * dark_; reflectedLight.directSpecular *= 1.0 - 0.8 * dark_;
  }
  // Shop panes with a bed behind them mirror what the clear glass of the close level does.
  if (vLayer == ${L.glass} && vExtra.w > 0.5) reflectedLight.indirectSpecular *= 0.55;
  else if (vLayer == ${L.glass} && !townBare) {
    vec3 toEye = normalize(vViewPosition), r = (vec4(reflect(-toEye, normal), 0.0) * viewMatrix).xyz;
    float rim = 1.0 - clamp(dot(normal, toEye), 0.0, 1.0);
    reflectedLight.indirectSpecular = streetBehind(r, reflectedLight.indirectSpecular, vec3(townF0 + (1.0 - townF0) * rim * rim * rim * rim * rim)) * (1.0 + 1.1 * rim * rim);
  }
}`);
  };
  material.customProgramCacheKey = () => 'harbor-town-14';
  return material;
}

// Clear panes in front of modelled interiors. Drawn after everything solid.
export function createGlassMaterial() {
  const material = new THREE.MeshStandardMaterial({
    color: 0x9fb4b0, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false,
  });
  material.name = 'shop-glass';
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      // Reflections stay at full strength however clear the pane is.
      .replace('#include <opaque_fragment>', /* glsl */`
float shine = max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b));
diffuseColor.a = clamp(opacity + shine * 0.9, 0.0, 0.92);
#include <opaque_fragment>`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
material.specularColor = vec3(0.08);
material.specularColorBlended = material.specularColor;`);
  };
  material.customProgramCacheKey = () => 'harbor-shop-glass-1';
  return material;
}

// Cables as ribbons turned to the eye. Far away they keep a little over one pixel of
// width and lose strength instead, so they never crawl or break up. The pixel is that of
// the picture being drawn, whatever its height. `sharp`: no smoothing of edges follows.
export function createWireMaterial({ sharp = false } = {}) {
  const material = new THREE.MeshBasicMaterial({ color: 0x15161a, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  material.name = 'wires';
  const lines = { value: 1080 }, view = new THREE.Vector4();
  // Read before each draw: the resolution follows the pace of the machine.
  material.userData.measure = (renderer) => { const target = renderer.getRenderTarget(); lines.value = target ? target.height : renderer.getDrawingBufferSize(view).y; };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wireLines = lines;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 along;   // direction, signed radius
uniform float wireLines;
varying float vThin;`)
      .replace('#include <project_vertex>', /* glsl */`
vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
vec3 wireDir = (modelViewMatrix * vec4(along.xyz, 0.0)).xyz;
vec3 side = cross(wireDir, mvPosition.xyz);
float sideLength = length(side);
side = sideLength > 1e-5 ? side / sideLength : vec3(1.0, 0.0, 0.0);
// Half a pixel at this depth.
float pixel = max(-mvPosition.z, 0.05) / (projectionMatrix[1][1] * wireLines);
float radius = abs(along.w), drawn = max(radius, pixel * ${sharp ? '1.5' : '1.25'});
vThin = clamp(radius / drawn, 0.0, 1.0);
// A cable a third of a pixel wide still reads as a dark line against the sky.
vThin = max(vThin, 0.30 * smoothstep(0.02, 0.12, vThin));
mvPosition.xyz += side * sign(along.w) * drawn;
gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vThin;')
      .replace('#include <map_fragment>', 'diffuseColor.a *= vThin;');
  };
  material.customProgramCacheKey = () => `harbor-wires-2${sharp}`;
  return material;
}
