// Ground material: grass, soil, rock, woodland canopy and gravel blended by
// vertex weights and texture height. Rock is triplanar, so cliffs never stretch.
import * as THREE from 'three';
import { groundTextures } from './roadTextures.js';

const VERTEX = /* glsl */`
attribute vec4 ground;   // soil, rock, canopy, gravel; grass takes the rest
varying vec4 vGround;
varying vec3 vPlace;
varying vec3 vFacing;
`;

const FRAGMENT = /* glsl */`
uniform highp sampler2DArray groundColour;
uniform highp sampler2DArray groundDetail;
uniform sampler2D macroMap;
uniform vec3 sunward;
varying vec4 vGround;
varying vec3 vPlace;
varying vec3 vFacing;

struct Ground { vec3 albedo; vec3 normal; float rough; float cavity; float sheen; };

void blendGround(inout vec4 colour, inout vec4 detail, inout float total, vec4 c, vec4 d, float w) {
  colour += c * w; detail += d * w; total += w;
}

Ground sampleGround() {
  vec3 p = vPlace;
  vec3 n = normalize(vFacing);
  vec4 broad = texture2D(macroMap, p.xz / 410.0);
  vec4 local = texture2D(macroMap, p.zx / 73.0 + 0.37);

  // Turn the weights into crisp, interlocking borders with the texture heights.
  float grass = max(0.0, 1.0 - dot(vGround, vec4(1.0)));
  vec4 w = vGround;
  float ragged = (local.r - 0.5) * 0.5;
  vec3 px = dFdx(p), py = dFdy(p);
  // Tussocks and dips half a metre to two metres across; they fade out with the distance.
  float steep = smoothstep(0.985, 0.86, n.y), seen = 1.0 - smoothstep(0.1, 0.5, length(px) + length(py));
  vec4 tuft = texture2D(macroMap, p.xz / 7.3), tuftX = texture2D(macroMap, p.xz / 7.3 + vec2(0.021, 0.0)), tuftZ = texture2D(macroMap, p.xz / 7.3 + vec2(0.0, 0.021));
  // Where the turf is torn, earth shows between them: more of it on a slope.
  w.x = min(1.0, w.x + grass * (0.15 + 0.6 * steep) * smoothstep(0.58, 0.74, 0.55 * local.g + 0.45 * tuft.g + 0.05 * steep));
  w.x = clamp(w.x + ragged * 4.0 * w.x * grass, 0.0, 1.0);
  grass = max(0.0, 1.0 - dot(w, vec4(1.0)));

  vec4 cGrass = vec4(0.0), cSoil = vec4(0.0), cRock = vec4(0.0), cCanopy = vec4(0.0), cGravel = vec4(0.0);
  vec4 dGrass = vec4(0.0), dSoil = vec4(0.0), dGravel = vec4(0.0), dCanopy = vec4(0.0), dRock = vec4(0.0);
  vec3 nGrass = n, nSoil = n, nRock = n, nCanopy = n, nGravel = n;
  if (grass > 0.004) {
    vec2 a = p.xz / 3.1, b = mat2(0.8, 0.6, -0.6, 0.8) * p.xz / 9.7;
    vec4 near4 = textureGrad(groundColour, vec3(a, 0.0), px.xz / 3.1, py.xz / 3.1);
    vec4 wide = textureGrad(groundColour, vec3(b, 0.0), (mat2(0.8, 0.6, -0.6, 0.8) * px.xz) / 9.7, (mat2(0.8, 0.6, -0.6, 0.8) * py.xz) / 9.7);
    cGrass = mix(near4, wide, 0.42);
    dGrass = textureGrad(groundDetail, vec3(a, 0.0), px.xz / 3.1, py.xz / 3.1);
    // Green, going to straw on the dry spots, with darker patches of low herbs.
    vec3 straw = vec3(1.26, 1.2, 0.76), lush = vec3(0.68, 0.98, 0.58);
    cGrass.rgb *= mix(lush, straw, smoothstep(0.36, 0.84, broad.g * 0.6 + local.g * 0.4));
    cGrass.rgb *= 0.78 + 0.34 * smoothstep(0.3, 0.6, local.b);
    cGrass.rgb *= mix(1.0, 0.5 + 1.0 * smoothstep(0.2, 0.8, tuft.b * 0.7 + tuft.a * 0.3), 0.3 + 0.5 * seen);
    nGrass = n + vec3(dGrass.x * 2.0 - 1.0, 0.0, dGrass.y * 2.0 - 1.0) * 0.9;
    nGrass.xz += vec2(tuft.b - tuftX.b, tuft.b - tuftZ.b) * 2.6 * seen;
  }
  if (w.x > 0.004) {
    cSoil = textureGrad(groundColour, vec3(p.xz / 2.7, 1.0), px.xz / 2.7, py.xz / 2.7);
    dSoil = textureGrad(groundDetail, vec3(p.xz / 2.7, 1.0), px.xz / 2.7, py.xz / 2.7);
    cSoil.rgb *= 0.8 + 0.45 * local.b;
    nSoil = n + vec3(dSoil.x * 2.0 - 1.0, 0.0, dSoil.y * 2.0 - 1.0);
  }
  if (w.y > 0.004) {
    vec3 t = pow(abs(n), vec3(5.0));
    t /= t.x + t.y + t.z;
    float k = 1.0 / 3.6;
    vec4 cx = vec4(0.0), cy = vec4(0.0), cz = vec4(0.0), dx = vec4(0.5), dy = vec4(0.5), dz = vec4(0.5);
    if (t.x > 0.02) { cx = textureGrad(groundColour, vec3(p.zy * k, 2.0), px.zy * k, py.zy * k); dx = textureGrad(groundDetail, vec3(p.zy * k, 2.0), px.zy * k, py.zy * k); }
    if (t.y > 0.02) { cy = textureGrad(groundColour, vec3(p.xz * k, 2.0), px.xz * k, py.xz * k); dy = textureGrad(groundDetail, vec3(p.xz * k, 2.0), px.xz * k, py.xz * k); }
    if (t.z > 0.02) { cz = textureGrad(groundColour, vec3(p.xy * k, 2.0), px.xy * k, py.xy * k); dz = textureGrad(groundDetail, vec3(p.xy * k, 2.0), px.xy * k, py.xy * k); }
    cRock = cx * t.x + cy * t.y + cz * t.z;
    dRock = dx * t.x + dy * t.y + dz * t.z;
    // Second, much larger reading keeps far cliffs from looking flat.
    vec2 q = abs(n.x) > abs(n.z) ? p.zy : p.xy;
    vec3 big = texture2D(macroMap, q / vec2(47.0, 23.0)).rgb;
    cRock.rgb *= 0.66 + 0.68 * big.r;
    cRock.rgb = mix(cRock.rgb, cRock.rgb * vec3(1.12, 0.96, 0.76), smoothstep(0.45, 0.8, big.g));
    vec3 bump = vec3(0.0, dx.y * 2.0 - 1.0, dx.x * 2.0 - 1.0) * t.x
      + vec3(dy.x * 2.0 - 1.0, 0.0, dy.y * 2.0 - 1.0) * t.y
      + vec3(dz.x * 2.0 - 1.0, dz.y * 2.0 - 1.0, 0.0) * t.z;
    // Lava flows with upright cooling joints, parted by thin beds of ash that
    // weather back and leave the flow above them overhanging.
    float cliff = 1.0 - smoothstep(0.5, 0.82, n.y);
    float lay = p.y / 4.2 + (p.x * 0.6 - p.z) / 190.0 + 2.4 * broad.r + 0.5 * big.b;
    lay += 0.62 * sin(lay * 1.9) + 0.2 * sin(lay * 5.3); // no two beds alike
    float bed = floor(lay), f = lay - bed;
    vec2 luck = fract(sin(bed * vec2(12.9898, 78.233)) * 43758.5453);
    float ash = step(0.68, luck.x);
    cliff *= 1.0 - smoothstep(0.3, 0.9, fwidth(lay));
    vec3 joint = vec3(0.0);
    float crease = 0.0;
    vec2 tall = vec2(1.0 / 7.5, 1.0 / 16.0);
    float remote = smoothstep(0.05, 0.16, length(px) + length(py)); // upright joints are for the far cliffs
    if (t.x > 0.02) { vec4 j = textureGrad(groundDetail, vec3(p.zy * tall, 2.0), px.zy * tall, py.zy * tall); joint.z += (j.x * 2.0 - 1.0) * t.x; crease += (1.0 - j.w) * t.x; }
    if (t.z > 0.02) { vec4 j = textureGrad(groundDetail, vec3(p.xy * tall, 2.0), px.xy * tall, py.xy * tall); joint.x += (j.x * 2.0 - 1.0) * t.z; crease += (1.0 - j.w) * t.z; }
    float hard = cliff * (1.0 - ash) * remote;
    float parted = smoothstep(0.15, 0.6, luck.y); // some beds are welded to the next
    float under = (1.0 - smoothstep(0.0, 0.2, f)) * parted, lip = smoothstep(0.78, 0.98, f) * parted;
    bump += joint * 1.5 * hard;
    bump.y += cliff * (0.75 * lip - 0.8 * under);
    cRock.rgb *= mix(1.0, (0.82 + 0.36 * luck.y) * (1.0 - 0.42 * under) * (1.0 + 0.14 * lip), cliff);
    cRock.rgb *= 1.0 - 0.5 * clamp(crease * 1.6, 0.0, 1.0) * hard;
    cRock.rgb = mix(cRock.rgb, dot(cRock.rgb, vec3(0.45)) * mix(vec3(1.15, 0.82, 0.6), vec3(1.12, 0.98, 0.76), luck.y), ash * cliff * 0.75);
    nRock = n + bump * 1.25;
  }
  if (w.z > 0.004) {
    // Read from above, and from the side where a wood ends in a wall of leaves.
    bool side = abs(n.x) > abs(n.z);
    vec2 q = side ? p.zy : p.xy, qx = side ? px.zy : px.xy, qy = side ? py.zy : py.xy;
    float t = 1.0 - smoothstep(0.45, 0.68, abs(n.y));
    cCanopy = textureGrad(groundColour, vec3(p.xz / 24.0, 3.0), px.xz / 24.0, py.xz / 24.0);
    dCanopy = textureGrad(groundDetail, vec3(p.xz / 24.0, 3.0), px.xz / 24.0, py.xz / 24.0);
    if (t > 0.01) {
      cCanopy = mix(cCanopy, textureGrad(groundColour, vec3(q / 17.0, 3.0), qx / 17.0, qy / 17.0), t);
      dCanopy = mix(dCanopy, textureGrad(groundDetail, vec3(q / 17.0, 3.0), qx / 17.0, qy / 17.0), t);
    }
    vec2 leaf = dCanopy.xy * 2.0 - 1.0;
    // Hard-edged cedar blocks among mixed broadleaf woods.
    float cedar = smoothstep(0.52, 0.56, broad.b + 0.12 * (local.a - 0.5));
    vec3 mixed = mix(vec3(0.95, 1.0, 0.9), vec3(1.35, 1.18, 0.88), smoothstep(0.35, 0.8, local.b));
    cCanopy.rgb *= mix(mixed, vec3(0.55, 0.74, 0.72), cedar) * (0.8 + 0.5 * broad.r);
    vec3 flank = side ? vec3(0.0, leaf.y, leaf.x) : vec3(leaf.x, leaf.y, 0.0);
    vec3 relief = mix(vec3(leaf.x, 0.0, leaf.y), flank, t) * 1.1;
    // Crowns stand in each other's shade where the sun only grazes a wood.
    relief -= sunward * max(dot(relief, sunward), 0.0) * (1.0 - smoothstep(0.05, 0.5, dot(n, sunward)));
    nCanopy = n + relief;
  }
  if (w.w > 0.004) {
    cGravel = textureGrad(groundColour, vec3(p.xz / 1.9, 4.0), px.xz / 1.9, py.xz / 1.9);
    dGravel = textureGrad(groundDetail, vec3(p.xz / 1.9, 4.0), px.xz / 1.9, py.xz / 1.9);
    cGravel.rgb *= 0.78 + 0.45 * local.r;
    nGravel = n + vec3(dGravel.x * 2.0 - 1.0, 0.0, dGravel.y * 2.0 - 1.0) * 0.8;
  }

  vec4 lift = vec4(cSoil.a, cRock.a, cCanopy.a, cGravel.a) * 0.55;
  vec4 e = w + lift * step(0.004, w);
  float eg = grass + cGrass.a * 0.55 * step(0.004, grass);
  float top = max(max(max(e.x, e.y), max(e.z, e.w)), eg) - 0.22;
  e = max(e - top, 0.0) * step(0.004, w);
  eg = max(eg - top, 0.0);
  float inv = 1.0 / (e.x + e.y + e.z + e.w + eg);

  Ground g;
  g.albedo = (cGrass.rgb * eg + cSoil.rgb * e.x + cRock.rgb * e.y + cCanopy.rgb * e.z + cGravel.rgb * e.w) * inv;
  vec4 d = (dGrass * eg + dSoil * e.x + dRock * e.y + dCanopy * e.z + dGravel * e.w) * inv;
  g.normal = normalize(nGrass * eg + nSoil * e.x + nRock * e.y + nCanopy * e.z + nGravel * e.w);
  g.rough = d.z;
  g.cavity = d.w;
  // Blades, leaves and crumbs hide the glancing light that a smooth face throws back.
  g.sheen = mix(0.12, 1.0, e.y * inv);

  // Tide line: dark, weedy and damp just above the water.
  float wet = 1.0 - smoothstep(0.35, 1.5, p.y + (local.a - 0.5) * 0.9);
  g.albedo = mix(g.albedo, g.albedo * vec3(0.36, 0.4, 0.33), wet);
  g.rough = mix(g.rough, 0.42, wet * 0.8);
  g.sheen = max(g.sheen, wet);
  return g;
}
`;

export function createTerrainMaterial(macroMap, anisotropy, sun) {
  const [colour, detail, job] = groundTextures(anisotropy);
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.name = 'terrain';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.groundColour = { value: colour };
    shader.uniforms.groundDetail = { value: detail };
    shader.uniforms.macroMap = { value: macroMap };
    shader.uniforms.sunward = { value: sun };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = ground; vPlace = position; vFacing = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT}`)
      .replace('#include <map_fragment>', 'Ground groundHere = sampleGround();\ndiffuseColor.rgb = groundHere.albedo * groundHere.cavity;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(groundHere.rough, 0.2, 1.0);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(groundHere.normal, 0.0)).xyz);')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.specularColor *= groundHere.sheen; material.specularColorBlended *= groundHere.sheen; material.specularF90 = groundHere.sheen;`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= groundHere.cavity; reflectedLight.indirectSpecular *= groundHere.cavity * 0.6 * groundHere.sheen;');
  };
  material.customProgramCacheKey = () => 'harbor-terrain-5';
  material.userData.job = job;
  material.userData.dispose = () => { colour.dispose(); detail.dispose(); };
  return material;
}
