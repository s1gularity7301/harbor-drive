// The quay's concrete deck. The grain of it is a layer of the hardscape textures, painted by the
// workers of roadPainter.js, so nothing here may touch three.js or the page. All that is larger
// than a hand is worked out in the hardscape shader (roadMaterials.js), in metres.
import { cellField, hex, mix3, valueField } from '../roadPixels.js';

const PALE = hex(0xb1aea4), GREY = hex(0x918e85), STONES = [hex(0x7d7b76), hex(0xc4bfb3), hex(0x8a7d6e), hex(0x696c6e)];

// Slabs come 5 m square and the texture repeats after 2.73, which no joint ever meets twice.
export const DECK_TILE = 2.73;
// Where fish boxes, nets and boats are hosed down (gear.js, scenes.js): x, z and how far the
// water runs. The slab there never quite dries.
const WASH = [[-455, 615, 8, 4], [-430, 614, 13, 2.6], [-290, 629, 6, 3.2], [-261, 613, 7, 2.6], [-217, 626, 9, 3.4], [-196, 625, 6, 2.8], [-125, 613, 7, 2.6], [10, 614, 10, 3.4], [47, 613, 8, 2.4], [184, 614, 8, 3], [215, 613, 7, 2.6]];

// Broomed concrete with the sand worn off its high spots. The strokes are uneven noise drawn
// out sideways: even lines made a pattern of their own with the rows of the screen.
export const deckPixels = ({ n, grain, cloud, fine }) => {
  const c = [0, 0, 0], broom = valueField(n, 9, 471, 170), sweep = valueField(n, 5, 472, 61), stones = cellField(n, 118, 473);
  return (i, out) => {
    const stone = stones.id[i] > 0.62 ? Math.max(0, Math.min(1, (0.36 - stones.near[i]) * 7)) : 0, worn = Math.max(0, Math.min(1, (cloud[i] - 0.42) * 5));
    const stroke = 0.65 * broom[i] + 0.35 * sweep[i] - 0.5;
    mix3(GREY, PALE, 0.35 + 0.5 * (cloud[i] - 0.5) + 0.7 * stroke * (1 - 0.6 * worn), c);
    mix3(c, STONES[(stones.id[i] * 997 | 0) & 3], 0.6 * stone * worn, c);
    const pore = Math.max(0, fine[i] - 0.86) * 5, v = (0.88 + 0.2 * grain[i]) * (1 - 0.4 * pore);
    out[0] = c[0] * v; out[1] = c[1] * v; out[2] = c[2] * v;
    out[3] = 0.5 + 0.07 * (grain[i] - 0.5) + 0.12 * stroke * (1 - 0.7 * worn) + 0.035 * stone * worn - 0.16 * pore;
    out[4] = 0.86 + 0.1 * grain[i] - 0.1 * stone * worn;
  };
};

// Goes in ahead of main().
export const DECK_PARS = /* glsl */`
const vec4 WASH[${WASH.length}] = vec4[${WASH.length}](${WASH.map((w) => `vec4(${w.map((v) => v.toFixed(1)).join(', ')})`).join(', ')});
vec4 deckNoise(vec2 p, vec2 dx, vec2 dy, float size) { return textureGrad(macroMap, p / size, dx / size, dy / size); }
// How much of a pixel a line covers whose middle is d away.
float deckLine(float d, float half_, float px) { return clamp((half_ + 0.5 * px - abs(d)) / px, 0.0, 1.0) * min(1.0, 2.0 * half_ / px); }
`;

// Runs in main() for the slab layer only, once hardC, hardD, hardN and hardLean are known.
export const DECK_SURFACE = /* glsl */`
vec2 at = vPlace.xz, ax = dFdx(at), ay = dFdy(at), px = abs(ax) + abs(ay) + 1e-4;
float fat = max(px.x, px.y), close = 1.0 - smoothstep(0.006, 0.02, fat);
vec4 wide = deckNoise(at, ax, ay, 19.0), mid = deckNoise(at + 3.7, ax, ay, 3.1), small = deckNoise(at + 1.3, ax, ay, 0.71);
if (close > 0.0) {
  // The same grain once more, four times as fine, for eyes near the ground.
  vec4 sand = textureGrad(hardColour, vec3(hardAt * 3.7 + 0.31, 1.0), hardX * 3.7, hardY * 3.7);
  hardC.rgb *= mix(1.0, 0.62 + 0.76 * sand.a, close);
  hardD.rg += close * 0.35 * (textureGrad(hardDetail, vec3(hardAt * 3.7 + 0.31, 1.0), hardX * 3.7, hardY * 3.7).rg - 0.5);
}
if (vTint.r > 1.2) {
  // Wheel stop: yellow paint on concrete, gone first where the blue of the tint says so.
  vec2 s = vHardUv * ${DECK_TILE}, sx = dFdx(s), sy = dFdy(s);
  vec4 flake = deckNoise(s + 5.1, sx, sy, 0.83), age = deckNoise(s, sx, sy, 3.7);
  float hold = 0.62 * flake.a + 0.38 * flake.g + 0.35 * (age.g - 0.5) + 0.18 * (hardC.a - 0.5) - 0.34 * vTint.b;
  float soft = 0.02 + 2.0 * fat, bare = 1.0 - smoothstep(0.30 - soft, 0.30 + soft, hold), lip = bare * smoothstep(0.24, 0.31, hold);
  vec3 paint = vec3(0.50, 0.315, 0.032) * (0.66 + 0.5 * hardC.a + 0.35 * (age.r - 0.5));
  // Black rubber on the side the wheels come from, moss and grime along the foot.
  float scuff = step(0.5, -hardN.z) * smoothstep(0.50, 0.68, deckNoise(s * vec2(0.35, 1.0), sx, sy, 0.9).a) * smoothstep(0.35, 0.6, age.b);
  paint = mix(paint, vec3(0.03), 0.55 * scuff);
  hardC.rgb = mix(paint, hardC.rgb * 0.92, bare) * (1.0 - 0.35 * lip);
  hardC.rgb *= mix(0.62, 1.0, smoothstep(0.0, 0.07, vPlace.y - 2.925 + 0.05 * (flake.g - 0.5)));
  hardC.rgb /= vTint;
  hardD.b = mix(0.55 + 0.2 * age.g, hardD.b, bare);
} else {
  // The edge beam along the water was cast by itself, in longer pieces.
  bool beam = at.y > 630.0;
  vec2 size = beam ? vec2(10.0, 2.4) : vec2(5.0), from = beam ? vec2(2.5, 630.0) : vec2(0.0);
  vec2 cell = floor((at - from) / size), in_ = at - from - cell * size, luck = hash2(cell + 0.37), fate = hash2(cell * 1.7 + 11.9);
  float gone = 1.0 - smoothstep(0.5, 2.0, fat); // from how far off one slab is told from the next
  hardC.rgb *= (1.0 + gone * (beam ? 0.10 : 0.36 * (luck.x - 0.5))) * mix(0.70, 1.08, smoothstep(0.34, 0.62, 0.6 * wide.b + 0.4 * mid.r));
  hardC.rgb *= mix(vec3(1.0), mix(vec3(1.05, 1.0, 0.92), vec3(0.95, 1.0, 1.05), luck.y), gone);
  hardLean += close * (luck - 0.5) * 0.02;

  // Mended places: a rectangle sawn out and filled, with cement or now and then with tar.
  if (!beam && fate.x > 0.66) {
    vec2 mendAt = vec2(1.0) + 3.0 * fract(luck * 7.13), half_ = 0.35 + vec2(0.9, 0.6) * fract(luck.yx * 5.31), q = abs(in_ - mendAt) - half_;
    float out_ = max(q.x, q.y), in_mend = clamp(0.5 - out_ / fat, 0.0, 1.0), tar = step(0.91, fate.x);
    vec3 fill = mix(vec3(0.36, 0.35, 0.33) * (0.75 + 0.5 * hardC.a) * (0.9 + 0.3 * mid.g), vec3(0.085, 0.084, 0.084) * (0.5 + 1.1 * small.a), tar);
    hardC.rgb = mix(hardC.rgb, fill, in_mend * 0.8);
    hardD.rg = mix(hardD.rg, vec2(0.5), 0.6 * in_mend * (1.0 - tar));
    hardC.rgb *= 1.0 - 0.6 * deckLine(out_, 0.006 + 0.012 * small.g, fat);
  }
  // One slab in four has cracked across.
  if (luck.y > 0.74 && fat < 0.08) {
    float turn = 6.2832 * fate.y, off = dot(in_ - 0.5 * size, vec2(cos(turn), sin(turn))) + 0.5 * (mid.g - 0.5) + 0.12 * (small.g - 0.5);
    hardC.rgb *= (1.0 - 0.75 * deckLine(off, 0.0022 + 0.003 * small.b, fat)) * (1.0 - 0.16 * exp(-abs(off) * 28.0));
  }

  // Joints: arrises broken off here and there down to the stones, sand and weeds in between.
  vec2 near_ = min(in_, size - in_), way = sign(in_ - 0.5 * size);
  if (beam) near_.y = in_.y;
  bool across = near_.x < near_.y;
  float j = min(near_.x, near_.y), side = across ? way.x : way.y;
  float broke = smoothstep(0.50, 0.70, 0.55 * mid.b + 0.45 * small.a), lipAt = 0.009 + 0.075 * broke * small.g;
  float gap = deckLine(j, 0.0065, fat), spall = (1.0 - smoothstep(lipAt - 0.004, lipAt + 0.004 + fat, j)) * min(1.0, 0.05 / fat);
  float grass = smoothstep(0.56, 0.66, 0.6 * wide.b + 0.4 * mid.g) * (1.0 - smoothstep(0.004, 0.012 + 0.05 * small.r * small.r, j));
  hardC.rgb *= 1.0 - 0.18 * exp(-j * 9.0) * (0.4 + mid.r);
  hardC.rgb = mix(hardC.rgb, hardC.rgb * (0.55 + 0.7 * small.b), spall);
  hardC.rgb = mix(hardC.rgb, mix(vec3(0.022, 0.021, 0.02), vec3(0.17, 0.145, 0.10), smoothstep(0.45, 0.6, mid.a)), 0.9 * gap);
  hardC.rgb = mix(hardC.rgb, vec3(0.055, 0.085, 0.018) * (0.5 + 1.4 * small.a), 0.85 * grass * min(1.0, 0.03 / fat));
  float tip = close * side * (1.0 - smoothstep(0.4 * lipAt, lipAt + 0.006, j)) * 0.55;
  if (across) hardLean.x += tip; else hardLean.y += tip;

  // Rubber along the two lines the forklifts and lorries take, in long uneven streaks.
  float lane = at.y - 619.6 + 1.6 * (wide.r - 0.5), track = exp(-pow((abs(lane) - 0.72) / 0.24, 2.0));
  float drag = deckNoise(at * vec2(0.04, 1.0), ax * vec2(0.04, 1.0), ay * vec2(0.04, 1.0), 1.7).a;
  float rubber = track * (0.25 + 0.75 * smoothstep(0.40, 0.66, drag)) * (0.5 + 0.5 * smoothstep(0.35, 0.6, wide.g));
  hardC.rgb *= 1.0 - 0.42 * rubber;
  hardD.b -= 0.10 * rubber;

  // Oil: single drops, thick where something has stood for long.
  float drips = smoothstep(0.42, 0.66, wide.g);
  if (fat < 0.05) {
    vec2 o = at / 0.29, id = floor(o), spot = hash2(id + 0.71), way2 = (o - id - 0.12 - 0.76 * spot) * 0.29;
    float one = fract(spot.x * 13.7 + spot.y * 5.1), r = 0.004 + 0.03 * one * one * one, drop = step(0.93 - 0.55 * drips * drips, fract(one * 7.3));
    hardC.rgb *= 1.0 - (0.35 + 0.35 * spot.y) * drop * (1.0 - smoothstep(0.5 * r, r + 0.004 + fat, length(way2) + 0.02 * (small.a - 0.5))) * min(1.0, 2.0 * r / fat);
  }
  // What stands on the deck keeps the sky off it: here the wheel stops.
  vec2 stopAt = max(abs(vec2(mod(at.x + 497.0, 5.0) - 2.0, at.y - 631.68)) - vec2(1.9, 0.1), 0.0);
  float under = exp(-length(stopAt) * 16.0);
  hardD.a *= 1.0 - 0.7 * under; hardC.rgb *= 1.0 - 0.35 * under;
  // Rust: rings left by drums and frames, and a brown bed round every bollard.
  vec2 rk = at / 4.3, rid = floor(rk), rl = hash2(rid + 5.3), rv = (rk - rid - 0.3 - 0.4 * rl) * 4.3;
  float ring = step(0.70, fract(rl.x * 9.7)) * exp(-pow((length(rv) - 0.29) / (0.018 + 0.5 * fat), 2.0)) * smoothstep(0.38, 0.62, small.g * 0.5 + mid.b * 0.5) * min(1.0, 0.04 / fat);
  vec2 post = vec2(at.x + 494.0 - 12.0 * floor((at.x + 500.0) / 12.0), at.y - 631.12);
  float bed = (1.0 - smoothstep(0.22, 0.75, length(post) + 0.5 * (mid.g - 0.5) + 0.25 * (small.g - 0.5)));
  hardC.rgb = mix(hardC.rgb, hardC.rgb * vec3(0.62, 0.34, 0.17), clamp(0.9 * ring + 0.75 * bed, 0.0, 1.0));

  // Spray dries towards the edge and leaves its salt, and so do the gulls.
  float shore = smoothstep(627.5, 631.6, at.y + 1.5 * (wide.r - 0.5));
  float crust = shore * smoothstep(0.50, 0.70, 0.5 * mid.g + 0.5 * small.g) * (0.35 + 0.65 * smoothstep(0.42, 0.6, mid.a));
  hardC.rgb = mix(hardC.rgb, vec3(0.50, 0.49, 0.46), 0.42 * crust);
  if (fat < 0.05) {
    vec2 g = at / 0.62, id = floor(g), spot = hash2(id + 2.9), way2 = (g - id - 0.25 - 0.5 * spot) * 0.62 * vec2(1.0, 0.7 + 0.8 * spot.y);
    float r = 0.012 + 0.03 * spot.y, there = step(0.93 - 0.16 * shore, fract(spot.x * 11.3 + spot.y * 7.7));
    hardC.rgb = mix(hardC.rgb, vec3(0.56, 0.55, 0.51), 0.8 * there * (1.0 - smoothstep(0.5 * r, r + fat, length(way2) + 0.05 * (small.a - 0.5))));
  }

  // Where things are washed the slab stays wet: pools in the hollows, dark concrete round
  // them, and a faint white line where the last of it dried.
  float zone = 0.0;
  for (int i = 0; i < ${WASH.length}; i++) { vec2 w = (at - WASH[i].xy) / WASH[i].zw; zone = max(zone, 1.0 - dot(w, w)); }
  float low_ = 0.75 * zone + 1.15 * (wide.g - 0.5) + 0.5 * (mid.r - 0.5) + 0.12 * (small.g - 0.5) + 0.10 * exp(-j * 5.0);
  float damp = smoothstep(0.30, 0.46, low_), pool = smoothstep(0.58, 0.66, low_ + 0.10 * (0.5 - hardC.a));
  float dried = smoothstep(0.22, 0.28, low_) * (1.0 - smoothstep(0.28, 0.34, low_)) * step(0.001, zone);
  hardC.rgb = mix(hardC.rgb, vec3(0.46, 0.45, 0.42), 0.22 * dried);
  hardC.rgb *= mix(vec3(1.0), vec3(0.47, 0.47, 0.49), damp * (0.8 + 0.2 * pool));
  hardD.b = mix(mix(hardD.b, 0.40, damp * 0.85), 0.06, pool);
  hardD.rg = mix(hardD.rg, vec2(0.5), pool * 0.94);
  hardLean *= 1.0 - pool;

  // Channel under a steel grating, a metre to the piece, where the slabs fall to.
  float c = at.y - 625.0;
  if (abs(c) < 0.24) {
    float piece = floor(at.x), kind = hash2(vec2(piece, 3.1)).x, u = at.x - piece, soft = px.y;
    vec3 look = cameraPosition - vPlace;
    float bed_ = clamp((0.175 + 0.5 * soft - abs(c)) / soft, 0.0, 1.0), gapped = deckLine(abs(c) - 0.147, 0.003, soft), ends = deckLine(min(u, 1.0 - u), 0.003, px.x);
    // Flat bars 32 mm apart and 30 deep: seen aslant their sides close the gaps.
    float bar = 0.0065, step_ = 0.032, b = (fract(at.x / step_) - 0.5) * step_, lean_ = clamp(0.03 * look.x / max(look.y, 0.05), -step_, step_);
    float top_ = deckLine(b, 0.5 * bar, px.x), flank = clamp(abs(lean_) / (step_ - bar), 0.0, 1.0), seen = 1.0 - smoothstep(0.010, 0.032, px.x);
    float beside = clamp((0.5 * bar + abs(lean_) - (lean_ > 0.0 ? -b : b)) / max(px.x, 0.003) + 0.5, 0.0, 1.0) * step(0.0, lean_ > 0.0 ? -b : b);
    top_ = mix(0.24, top_, seen); beside = mix(flank, beside, seen);
    float ties = max(deckLine(c - 0.07, 0.003, soft), max(deckLine(c, 0.003, soft), deckLine(c + 0.07, 0.003, soft)));
    float inner = clamp((0.140 + 0.5 * soft - abs(c)) / soft, 0.0, 1.0);
    vec3 steel = mix(vec3(0.30, 0.31, 0.31) * (0.7 + 0.5 * small.g), vec3(0.17, 0.075, 0.032) * (0.6 + 0.8 * small.a), smoothstep(0.42, 0.62, 0.45 * mid.b + 0.25 * small.g + 0.45 * kind * kind));
    vec3 below_ = mix(vec3(0.006), vec3(0.060, 0.052, 0.036), smoothstep(0.55, 0.7, mid.g) * 0.8);
    vec3 grate = mix(mix(below_, steel * 0.22, beside), steel, max(top_, ties * 0.9));
    vec3 lid = hardC.rgb * 0.92;
    float solid_ = step(0.86, kind);
    vec3 filled = mix(steel * 1.05, mix(grate, lid, solid_), inner);
    filled *= (1.0 - 0.8 * gapped) * (1.0 - 0.8 * ends * inner);
    hardC.rgb = mix(hardC.rgb, filled, bed_);
    hardC.rgb *= 1.0 - 0.7 * deckLine(abs(c) - 0.178, 0.004, soft);
    float metal = bed_ * (1.0 - solid_ * inner);
    hardD.rg = mix(hardD.rg, vec2(0.5), metal * 0.7); hardLean *= 1.0 - bed_;
    hardD.b = mix(hardD.b, 0.5 + 0.3 * small.g, metal);
    hardD.a = mix(hardD.a, mix(1.0, 0.25, inner * (1.0 - max(top_, ties)) * seen), metal);
  }
}
`;
