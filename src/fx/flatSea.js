// The sea of low and lite: a flat sheet of a few thousand triangles or fewer, and one
// tile of waves. The mirrored sky, the depth of colour and the haze come from the
// vertices; the slope read from the tile tilts the mirror, thins the reflection and
// catches the sun. low reads the shore map as well, for shallows and surf.
import * as THREE from 'three';
import { bake } from './fullscreen.js';
import { atmosphereGLSL } from './atmosphere.js';
import { lightUniforms } from './lite.js';
import { rng } from '../core/math.js';
import { glslFloat, glslVec3, now } from '../core/daytime.js';

// Metres covered by the tile, and the slope its colours reach from the middle.
const TILE = 58, RANGE = 4;

// Slope of the line from the water to the top of what stands where the mirrored ray
// leaves the basin.
const WALL_GLSL = /* glsl */`
uniform vec4 uWalls[4];
float basinWall(vec2 p, vec2 ray) {
  vec2 dir = ray / max(length(ray), 0.001);
  dir += vec2(equal(dir, vec2(0.0))) * 0.001;
  float most = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 b = uBasins[i], h = uWalls[i];
    float tx = ((dir.x > 0.0 ? b.y : b.x) - p.x) / dir.x, tz = ((dir.y > 0.0 ? b.w : b.z) - p.y) / dir.y;
    float height = tx < tz ? (dir.x > 0.0 ? h.y : h.x) : (dir.y > 0.0 ? h.w : h.z);
    if (tx > 0.0 && tz > 0.0) most = max(most, height / max(min(tx, tz), 2.0));
  }
  return most;
}
`;

export function createFlatSea({ renderer, sun, quality, uniforms, basinGLSL, span }) {
  const cheapest = quality.detail === 0, look = now.sea;
  const waves = bakeTile(renderer, cheapest);
  const material = new THREE.ShaderMaterial({
    name: 'sea',
    toneMapped: !cheapest,
    uniforms: { ...uniforms, ...lightUniforms, tTile: { value: waves.texture } },
    vertexShader: /* glsl */`
      uniform float uTime, uAir, uExposure;
      uniform vec3 uSunLight;
      varying vec2 vTile, vTarget;
      varying vec4 vEye;    // towards the eye, strength of the reflection
      varying vec4 vWave;   // slope of the tile, sharpness of the glint, its strength; height of what the water mirrors
      varying vec3 vBody, vLow, vHigh, vLeft, vAir;
      ${cheapest ? '' : 'varying vec2 vShore;\nvarying float vOpen;\nuniform sampler2D tShore;'}
      ${basinGLSL}
      ${WALL_GLSL}
      ${atmosphereGLSL(sun.direction)}
      void main() {
        vec3 p = vec3(position.x + cameraPosition.x, 0.0, position.z + cameraPosition.z);
        vec3 toEye = cameraPosition - p;
        float dist = length(toEye);
        vec3 V = toEye / dist;
        float calm = basinCalm(p.xz);
        // Mean square slope: all of it, and what the tile no longer shows at this distance.
        float all = mix(0.026, 0.0030, calm)${cheapest ? '' : ';\nfloat lee = leeOf(tShore, p.xz);\nall *= mix(0.3, 1.0, lee * lee)'};
        float footprint = dist * dist * 0.0011 / max(abs(toEye.y), 0.6);
        float seen = exp(-footprint * footprint * 0.55);
        float lost = all * (1.0 - seen) + mix(0.0016, 0.0003, calm);
        float sigma = sqrt(lost);

        vTile = p.xz / ${TILE.toFixed(1)} + vec2(0.90, -0.43) * uTime * ${(1.9 / TILE).toFixed(5)};
        // Rough water mirrors higher sky than a flat sheet would.
        vEye = vec4(V.x, V.y + sigma * 0.5 * (1.0 - V.y), V.z, 1.0 / (1.0 + 20.0 * pow(sigma, 1.5)));
        float s = 0.5 - 0.5 * dot(V.xz, ATM_SUN_AZ) / max(length(V.xz), 0.001);
        vLow = atmHorizon(s);
        vHigh = atmSky(normalize(vec3(-V.x, 0.55, -V.z)));
        vBody = mix(${glslVec3([0.0105, 0.052, 0.080], look.body)}, ${glslVec3([0.0115, 0.044, 0.042], look.body)}, calm);
        float through = max(dot(V, -ATM_SUN), 0.0);
        vBody += ${glslVec3([0.002, 0.012, 0.011], look.body)} * through * through * (1.0 - calm);

        // Sun glitter from the slope statistics (Cox and Munk), as in the full sea.
        vec3 H = normalize(V + ATM_SUN);
        vTarget = -H.xz / H.y;
        float h2 = H.y * H.y, f = 1.0 - max(dot(H, V), 0.0), f2 = f * f;
        vWave = vec4(sqrt(all * 0.5) * ${(RANGE * 2).toFixed(1)}, 1.0 / (8.0 * lost),
          (0.02 + 0.98 * f2 * f2 * f) / (4.0 * (V.y + 0.45 * sqrt(all)) * h2 * h2 * 6.2832 * lost), basinWall(p.xz, -V.xz));

        vLeft = atmAir(-toEye, uAir);
        vAir = atmHaze(-V) * (1.0 - vLeft);
        ${cheapest ? '' : `vShore = p.xz / ${span.toFixed(1)} + 0.5;\nvOpen = (1.0 - 0.9 * calm) / (1.0 + dist * dist * 0.00004);`}
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        // The sheet reaches past the far plane, out to the true horizon.
        gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9999995);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tTile, tShore;
      uniform vec3 uSunLight;
      uniform float uExposure, uTime;
      varying vec2 vTile, vTarget;
      varying vec4 vEye;
      varying vec4 vWave;
      varying vec3 vBody, vLow, vHigh, vLeft, vAir;
      ${cheapest ? '' : 'varying vec2 vShore;\nvarying float vOpen;'}
      void main() {
        vec3 tile = texture2D(tTile, vTile).rgb;
        vec2 slope = (tile.xy - 0.5) * vWave.x;
        float lean = dot(slope, vEye.xz);
        float up = abs(vEye.y - 2.0 * lean);
        vec3 sky = mix(vLow, vHigh, up / (up + 0.17));
        // Houses and quays round a basin, as a dark band that the waves fray.
        sky = mix(${glslVec3(look.wall)}, sky, smoothstep(0.55, 1.25, (up + 0.004) / (vWave.w + 0.004)));
        float f = clamp(1.0 - vEye.y + lean, 0.0, 1.0), f2 = f * f;
        float mirror = (0.02 + 0.98 * f2 * f2 * f) * vEye.w;
        vec3 body = vBody;
        ${cheapest ? '' : /* glsl */`
        vec2 shore = texture2D(tShore, vShore).rg;
        body = mix(body, ${glslVec3([0.050, 0.160, 0.145], look.body)}, exp(-max(shore.r, 0.0) * 0.42) * (0.5 + 0.5 * vOpen));`}
        vec3 col = mix(body, sky, mirror);
        vec2 off = slope - vTarget;
        float g = 1.0 / (1.0 + dot(off, off) * vWave.y);
        g *= g;
        col += uSunLight * min(g * g * vWave.z * 3.1416, ${glslFloat(look.glint)});
        ${cheapest ? '' : /* glsl */`
        // Surf that runs in and breaks, and a thin line along every shore.
        float reach = shore.g;
        if (reach < 24.0) {
          float band = 0.5 + 0.5 * sin(reach * 0.42 + uTime * 0.55 + tile.r * 7.0);
          band *= band * band;
          float foam = max(band * (1.0 - smoothstep(5.0, 13.0, reach + tile.g * 5.0)) * smoothstep(0.35, 0.7, tile.b),
            (1.0 - smoothstep(0.6, 4.2 + tile.g * 3.0, reach)) * (0.4 + 0.6 * tile.b)) * vOpen;
          col = mix(col, ${glslVec3(look.foam)} + uSunLight * 0.45, min(foam, 0.92));
        }`}
        col = col * vLeft + vAir;
        ${cheapest ? /* glsl */`
        // Close enough to the tone curve and display encoding, for the price of a root.
        col = sqrt(max(col * uExposure - 0.003, 0.0));
        col -= max(col - 0.82, 0.0) * 0.6;
        gl_FragColor = vec4(col, 1.0);` : /* glsl */`
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>`}
      }`,
  });
  return {
    geometry: buildSheet(cheapest ? 32 : 56, cheapest ? 1.7 : 1.34), material,
    dispose() { waves.dispose(); },
  };
}

// Rings around the camera whose width grows with distance.
function buildSheet(around, grow) {
  const radii = [0];
  for (let r = 3; r < 90000; r *= grow) radii.push(r);
  radii.push(120000);
  const position = [0, 0, 0], index = [];
  for (let i = 1; i < radii.length; i++) for (let j = 0; j < around; j++) {
    const a = ((j + (i % 2) * 0.5) / around) * Math.PI * 2, k = (j + 1) % around, here = 1 + (i - 1) * around, before = here - around;
    position.push(Math.cos(a) * radii[i], 0, Math.sin(a) * radii[i]);
    if (i === 1) index.push(0, here + k, here + j);
    else if (i % 2) index.push(before + j, before + k, here + j, before + k, here + k, here + j);
    else index.push(before + j, here + k, here + j, before + j, before + k, here + k);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  return geometry;
}

// Waves from half a metre to twenty, tiling: slopes in red and green, torn foam in blue.
function bakeTile(renderer, cheapest) {
  const random = rng(77), count = 64, list = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1), k = 3 + 60 * t ** 1.9;
    // Spread around the wind, wider for the short waves.
    const a = -0.445 + (random() + random() + random() - 1.5) * (0.7 + 0.9 * t);
    const x = Math.round(Math.cos(a) * k) || 1, z = Math.round(Math.sin(a) * k);
    list.push(new THREE.Vector4(x, z, random() * 6.2831853, (0.55 + 0.45 * (1 - t)) / Math.sqrt(count * 0.33)));
  }
  const target = new THREE.WebGLRenderTarget(512, 512, {
    depthBuffer: false, generateMipmaps: true, minFilter: cheapest ? THREE.LinearMipmapNearestFilter : THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
  });
  target.texture.name = 'waves';
  bake(renderer, target, {
    uniforms: { uWaves: { value: list }, uCount: { value: count } },
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform vec4 uWaves[${count}];
      uniform int uCount;
      void main() {
        vec2 s = vec2(0.0);
        float torn = 0.0;
        for (int i = 0; i < uCount; i++) {
          vec4 w = uWaves[i];
          float ph = 6.2831853 * dot(vUv, w.xy) + w.z;
          // Sharper crests than troughs.
          s += normalize(w.xy) * cos(ph) * (1.0 + 0.35 * sin(ph)) * w.w;
          torn += sin(ph) * w.w;
        }
        gl_FragColor = vec4(s / ${(RANGE * 2).toFixed(1)} + 0.5, smoothstep(-0.8, 1.4, torn), 1.0);
      }`,
  });
  return target;
}
