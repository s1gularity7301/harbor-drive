import * as THREE from 'three';
import { bake } from '../fx/fullscreen.js';
import { atmosphereGLSL } from '../fx/atmosphere.js';
import { createFlatSea } from '../fx/flatSea.js';
import { cloudShadeGLSL, sunSpriteGLSL } from '../fx/shadows.js';
import { glslVec3, now } from '../core/daytime.js';
import { clamp, rng, saturate, smoothstep } from '../core/math.js';

// Swell: direction of travel, wavelength, amplitude. Significant height about 0.6 m.
const SWELL = [
  [0.86, -0.50, 38, 0.155], [0.97, -0.22, 27, 0.105], [0.62, -0.78, 19, 0.070],
  [0.99, 0.12, 12.5, 0.042], [0.40, -0.92, 8.3, 0.024],
].map(([x, z, length, amplitude]) => {
  const k = (Math.PI * 2) / length;
  const n = Math.hypot(x, z);
  return { x: (x / n) * k, z: (z / n) * k, k, amplitude, omega: Math.sqrt(9.81 * k) };
});
const HARBOUR_SWELL = 0.07;

// Calm basins at most; and how the waves shrink towards the land, in metres from it.
const BASINS = 4;
const LEE = { from: 10, to: 190, least: 0.25 };

const MAP_SIZE = 384;
const MAP_SPAN = 3000;

const f = (x) => Number(x).toFixed(6);

export function createSea(ctx) {
  const { renderer, scene, sun, world } = ctx;
  const quay = world?.quay ?? { edgeZ: 616, deckY: 2, x0: -560, x1: 330 };
  // The sheltered water: from the quay out to the breakwater line.
  const basin = { x0: quay.x0, x1: quay.x1, z0: quay.edgeZ - 40, z1: quay.edgeZ + 130, fade: 55, walls: { z0: 7, z1: 2.2 } };
  const basins = [basin];
  // Weak machines get a flat sheet with a far simpler shader; lite does without the shore.
  const weak = ctx.quality.detail < 2;
  const map = ctx.quality.detail === 0 ? null : buildShoreMap(world, quay, weak ? 1 : 2);
  const waves = weak ? null : bakeWaves(renderer);
  const shared = ctx.modules?.sky?.shared;
  const clouds = shared?.clouds ?? null;
  const shade = shared && sunSpriteGLSL(ctx.quality);
  const time = { value: 0 };

  const uniforms = {
    tWaves: { value: waves }, tShore: { value: map?.texture ?? null }, tClouds: { value: clouds },
    uTime: time,
    uBasins: { value: Array.from({ length: BASINS }, () => new THREE.Vector4(1e6, 1e6, 1e6, 1e6)) },
    uFades: { value: new Array(BASINS).fill(1) },
    // What stands round each basin, as heights on its x0, x1, z0 and z1 side.
    uWalls: { value: Array.from({ length: BASINS }, () => new THREE.Vector4()) },
    uQuay: { value: new THREE.Vector4(quay.edgeZ, quay.x0, quay.x1, 0) },
    uSun: { value: new THREE.Color() },
    uHaze: { value: scene.fog?.density ?? 0.00015 },
    // Last frame's picture and depth, supplied by the post chain for mirror images
    // of the quay and boats in the harbour.
    tMirror: { value: null },
    uMirrorMatrix: { value: new THREE.Matrix4() },
    uMirrorView: { value: new THREE.Matrix4() },
    uMirrorOn: { value: 0 },
    uMirrorSteps: { value: new THREE.Vector2(26, 4) },
  };

  const look = now.sea;
  const flat = weak ? createFlatSea({ renderer, sun, quality: ctx.quality, uniforms, basinGLSL: BASIN_GLSL, span: MAP_SPAN }) : null;
  const material = flat?.material ?? new THREE.ShaderMaterial({
    name: 'sea',
    uniforms,
    vertexShader: /* glsl */`
      varying vec3 vWorld;
      varying float vCalm;
      uniform float uTime;
      uniform sampler2D tShore;
      ${WAVE_GLSL}
      void main() {
        vec3 p = position;
        p.xz += cameraPosition.xz;
        float dist = length(position.xz);
        vCalm = basinCalm(p.xz);
        float amount = (1.0 - vCalm * ${f(1 - HARBOUR_SWELL)}) * (1.0 - smoothstep(260.0, 520.0, dist)) * leeOf(tShore, p.xz);
        p.y = amount > 0.0 ? swellHeight(p.xz, uTime) * amount : 0.0;
        // Beyond the swell, drop below it so the far sheet never pokes through.
        vWorld = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        // The sheet reaches past the far plane, out to the true horizon.
        gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9999995);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vWorld;
      varying float vCalm;
      uniform sampler2D tWaves, tShore, tClouds, tMirror;
      uniform float uTime, uHaze, uMirrorOn;
      uniform ivec2 uMirrorSteps;
      uniform vec4 uQuay;
      uniform vec3 uSun;
      uniform mat4 uMirrorMatrix, uMirrorView;
      ${WAVE_GLSL}
      ${shared?.glsl ?? atmosphereGLSL(sun.direction)}
      #ifdef SUN_SHADOW
      ${shade?.vertex ?? ''}
      ${shade?.fragment ?? ''}
      ${cloudShadeGLSL(sun.direction)}
      uniform vec3 sunCloudDrift;
      #endif

      vec3 reflected(vec3 r, float sigma) {
        vec3 col = atmSky(r);
        ${clouds ? 'vec4 c = cloudSample(tClouds, r, 1.5 + sigma * 22.0); col = col * (1.0 - c.a) + c.rgb;' : ''}
        return col;
      }

      // Marches last frame's depth along the reflected ray.
      vec4 mirror(vec3 p, vec3 r) {
        float t = 0.35 + distance(p, cameraPosition) * 0.006;
        float previous = 0.0;
        for (int i = 0; i < uMirrorSteps.x; i++) {
          vec3 q = p + r * t;
          vec4 clip = uMirrorMatrix * vec4(q, 1.0);
          if (clip.w <= 0.0) break;
          vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
          float scene = textureLod(tMirror, uv, 0.0).a;
          float depth = clip.w;
          // Height of what the picture shows there. The water itself is never a hit:
          // at grazing angles its stored depth is too coarse to tell from the ray.
          float top = cameraPosition.y + (q.y - cameraPosition.y) * scene / depth;
          if (scene < depth && top > 0.35 && depth - scene < (t - previous) * 1.6 + 0.6) {
            float lo = previous, hi = t;
            for (int j = 0; j < uMirrorSteps.y; j++) {
              float m = 0.5 * (lo + hi);
              vec4 c = uMirrorMatrix * vec4(p + r * m, 1.0);
              float s = textureLod(tMirror, c.xy / c.w * 0.5 + 0.5, 0.0).a;
              if (s < c.w) hi = m; else lo = m;
            }
            clip = uMirrorMatrix * vec4(p + r * hi, 1.0);
            uv = clip.xy / clip.w * 0.5 + 0.5;
            vec4 hit = textureLod(tMirror, uv, 0.0);
            if (hit.a > 4000.0) return vec4(0.0);
            vec2 e = smoothstep(vec2(0.0), vec2(0.06), uv) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - uv);
            // Ropes and rigging are only a few pixels wide. The march meets them here and
            // there, which leaves loose dots on the water, so they get no image at all.
            float left = textureLod(tMirror, uv - vec2(0.0022, 0.0), 0.0).a, right = textureLod(tMirror, uv + vec2(0.0022, 0.0), 0.0).a;
            float solid = 1.0 - smoothstep(1.06, 1.25, min(left, right) / hit.a);
            return vec4(min(hit.rgb, vec3(${now.lamps ? '8.0' : '3.0'})), solid * e.x * e.y * (1.0 - smoothstep(60.0, 95.0, t)));
          }
          previous = t;
          t *= 1.26;
        }
        return vec4(0.0);
      }

      void main() {
        vec3 toEye = cameraPosition - vWorld;
        float dist = length(toEye);
        vec3 V = toEye / dist;
        vec2 xz = vWorld.xz;
        float calm = vCalm;

        // Water depth, distance to the shore, and how sheltered it is.
        vec2 suv = xz / ${f(MAP_SPAN)} + 0.5;
        vec4 shore = texture2D(tShore, clamp(suv, 0.002, 0.998));
        float inside = step(max(abs(suv.x - 0.5), abs(suv.y - 0.5)), 0.498);
        float depth = mix(40.0, shore.r, inside);
        float reach = mix(200.0, shore.g, inside);

        // Slopes: swell first, faded as a pixel grows past each wavelength.
        float footprint = dist * dist * 0.0009 / max(abs(cameraPosition.y - vWorld.y), 0.6);
        vec2 slope = vec2(0.0);
        float lost = 0.0;
        swellSlope(xz, uTime, footprint, slope, lost);
        float open = 1.0 - calm * ${f(1 - HARBOUR_SWELL)};
        // The land takes the wind and the swell off the water before it.
        float lee = mix(1.0, leeFor(reach), inside);
        slope *= open * lee;
        lost *= open * open * lee * lee;

        // Then chop, from one tiling field at three scales. Each mip keeps the mean
        // square slope, so detail lost to distance comes back as roughness.
        vec2 wind = vec2(0.90, -0.43);
        mat2 turn = mat2(0.80, 0.60, -0.60, 0.80);
        vec4 a = texture2D(tWaves, xz / 47.0 + wind * uTime * 0.045);
        vec4 b = texture2D(tWaves, turn * xz / 15.3 + wind * uTime * 0.085 + 0.37);
        vec4 c = texture2D(tWaves, xz.yx / 4.9 - wind.yx * uTime * 0.16 + 0.71);
        vec3 gain = mix(vec3(0.95, 0.85, 0.75), vec3(0.16, 0.30, 0.42), calm);
        // Gusts darken and brighten patches of the surface.
        float gust = 0.72 + 0.56 * texture2D(tWaves, xz / 610.0 + uTime * 0.0015).b * 12.0;
        gust = clamp(gust, 0.65, 1.35);
        gain *= gust * mix(vec3(0.30, 0.52, 0.85), vec3(1.0), smoothstep(0.35, 1.0, lee));
        slope += a.xy * gain.x + (b.xy * turn) * gain.y + c.yx * gain.z;
        vec2 variance = max(a.zw - a.xy * a.xy, 0.0) * gain.x * gain.x
          + max(b.zw - b.xy * b.xy, 0.0) * gain.y * gain.y
          + max(c.wz - c.yx * c.yx, 0.0) * gain.z * gain.z;
        float sigma2 = 0.5 * (variance.x + variance.y) + lost + mix(0.0009, 0.00012, calm);
        float sigma = sqrt(sigma2);

        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
        float cosV = max(dot(N, V), 0.02);
        // Fresnel averaged over the slopes a pixel cannot resolve (Bruneton 2010).
        float F = 0.02 + 0.98 * pow(1.0 - cosV, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));

        vec3 R = reflect(-V, N);
        // Rough water mirrors higher sky than a flat sheet would.
        R.y = abs(R.y) + sigma * 0.55 * (1.0 - V.y);
        R = normalize(R);
        vec3 sky = reflected(R, sigma);
        #ifdef MIRROR
        if (uMirrorOn > 0.5 && calm > 0.05 && dist < 320.0) {
          vec3 rm = reflect(-V, normalize(vec3(-slope.x * 0.8, 1.0, -slope.y * 0.8)));
          rm.y = max(rm.y, 0.004);
          vec4 m = mirror(vWorld, normalize(rm));
          sky = mix(sky, m.rgb, m.a * smoothstep(0.05, 0.5, calm));
        }
        #endif

        // Light coming back up out of the water.
        float shallow = exp(-max(depth, 0.0) * 0.42);
        vec3 body = mix(${glslVec3([0.0085, 0.046, 0.074], look.body)}, ${glslVec3([0.0095, 0.040, 0.038], look.body)}, calm);
        body = mix(body, ${glslVec3([0.050, 0.165, 0.150], look.body)}, shallow * (1.0 - 0.45 * calm));
        // Wave backs glow slightly where the low sun shines through them.
        float through = pow(max(dot(V, -ATM_SUN), 0.0), 3.0);
        body += ${glslVec3([0.006, 0.045, 0.040], look.body)} * through * max(slope.x * ATM_SUN.x + slope.y * ATM_SUN.z + 0.10, 0.0) * 3.0 * open;

        vec3 col = mix(body, sky, F);

        // Sun glitter from the slope statistics (Cox and Munk).
        vec3 H = normalize(V + ATM_SUN);
        vec2 hs = -H.xz / H.y - slope;
        float p = exp(-0.5 * dot(hs, hs) / sigma2) / (6.2831853 * sigma2);
        float Fh = 0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
        // The added term is masking: at grazing angles waves hide each other's far sides.
        float glitter = p * Fh / (4.0 * (V.y + 0.45 * sigma) * H.y * H.y * H.y * H.y);
        float sunOnFoam = 1.0;
        #ifdef SUN_SHADOW
          float cloud = sunCloud(vWorld, sunCloudDrift);
          glitter *= cloud;
          col *= 0.74 + 0.26 * cloud;
          float seen = dist < 700.0 ? sunVisibility(sunCoord(vWorld, vWorld, 0.0)) : 1.0;
          glitter *= seen;
          sunOnFoam = seen * cloud;
        #endif
        col += uSun * min(glitter, ${f(look.glint)});

        // Foam: waves that break some metres out and run in, leaving a torn sheet behind
        // them, and white water at the foot of the land and round every rock.
        float wash = texture2D(tWaves, xz / 9.0 + uTime * 0.02).z * 9.0 + texture2D(tWaves, xz.yx / 3.1 - uTime * 0.03).w * 9.0;
        float surf = 0.0;
        if (reach < 26.0) {
          float n1 = texture2D(tWaves, xz / 9.0 + uTime * 0.02).x, n2 = texture2D(tWaves, xz.yx / 3.1 - uTime * 0.03).y;
          float n3 = texture2D(tWaves, xz / 1.3 + a.xy * 0.6).x;
          // Cover about one half where nothing pulls it either way.
          float torn = 0.5 + 2.4 * n1 + 2.4 * n2 + 1.6 * n3;
          float lace = 1.0 - smoothstep(0.0, 0.07, abs(n2 + 0.5 * n3));
          // The map of the shore is a coarse grid: ragged edges hide its corners.
          float run = reach + n1 * 9.0 + a.y * 14.0;
          // Sets: no two stretches of shore break at once.
          float set = 0.5 + 3.0 * texture2D(tWaves, xz / 140.0 + uTime * 0.004).x;
          float age = fract(run * 0.11 + uTime * 0.105 + set * 0.6);
          float front = smoothstep(0.0, 0.09, age) * (1.0 - smoothstep(0.12, 0.85, age));
          float dense = front * (1.0 - smoothstep(4.0, 9.0 + 3.0 * set, run));
          dense = max(dense, (0.62 + 0.38 * front) * (1.0 - smoothstep(0.4, 3.4, run)));
          surf = max(smoothstep(1.02 - dense, 1.50 - dense, torn), 0.5 * lace * smoothstep(0.2, 0.6, dense))
            * smoothstep(0.0, 0.15, dense) * open;
        }
        float wall = abs(xz.y - uQuay.x) + (1.0 - step(uQuay.y, xz.x) * step(xz.x, uQuay.z)) * 50.0;
        surf = max(surf, (1.0 - smoothstep(0.0, 0.22 + 0.25 * smoothstep(0.32, 1.15, wash), wall)) * 0.28);
        // A few whitecaps far out.
        float crest = smoothstep(1.55, 2.3, wash) * smoothstep(0.05, 0.12, length(slope)) * open * step(26.0, reach);
        surf = max(surf, crest * 0.35);
        // White in the sun, blue-grey in the shade, like any other white thing.
        vec3 foam = ${glslVec3(look.foam)} + uSun * (0.255 * (0.35 + ATM_SUN.y) * sunOnFoam);
        col = mix(col, foam, clamp(surf, 0.0, 0.94) * exp(-dist * 0.0009));

        vec3 T = atmAir(-toEye, uHaze);
        col = col * T + atmHaze(-V) * (1.0 - T);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  if (!flat && shared && ctx.quality.post) material.defines.MIRROR = 1;
  if (!flat && shade) {
    material.defines.SUN_SHADOW = 1;
    Object.assign(uniforms, shared.shadow);
  }

  const mesh = new THREE.Mesh(flat?.geometry ?? buildSheet(), material);
  mesh.name = 'sea';
  mesh.frustumCulled = false;
  // After the land, which hides most of it.
  mesh.renderOrder = 900;

  // Reflections in the car see a flat sheet instead of the waves.
  const plain = !weak && ctx.quality.probe ? createFlatSea({ renderer, sun, quality: { detail: 1 }, uniforms, basinGLSL: BASIN_GLSL, span: MAP_SPAN }) : null;
  if (plain) {
    const sheet = new THREE.Mesh(plain.geometry, plain.material);
    sheet.name = 'sea-plain';
    sheet.frustumCulled = false;
    sheet.renderOrder = 900;
    sheet.layers.set(2);
    mesh.layers.set(1);
    mesh.add(sheet);
  }

  const calmAt = (x, z) => {
    let most = 0;
    for (const { x0, x1, z0, z1, fade: w } of basins) {
      if (x < x0 - w || x > x1 + w || z < z0 - w || z > z1 + w) continue;
      most = Math.max(most, smoothstep(x0 - w, x0 + 5, x) * (1 - smoothstep(x1 - 5, x1 + w, x)) * smoothstep(z0 - w, z0 + 5, z) * (1 - smoothstep(z1 - 5, z1 + w, z)));
    }
    return most;
  };
  function show(i) {
    const { x0, x1, z0, z1, fade, walls } = basins[i];
    uniforms.uBasins.value[i].set(x0, x1, z0, z1);
    uniforms.uFades.value[i] = fade;
    uniforms.uWalls.value[i].set(walls.x0 ?? 0, walls.x1 ?? 0, walls.z0 ?? 0, walls.z1 ?? 0);
  }
  show(0);

  const sea = {
    object3d: mesh,
    basin, basins,
    uniforms,
    get time() { return time.value; },
    calmAt,

    // Height of the surface drawn at (x, z). Leave t out for the current moment.
    heightAt(x, z, t = time.value) {
      let h = 0;
      for (let i = 0; i < SWELL.length; i++) {
        const w = SWELL[i];
        h += w.amplitude * Math.sin(w.x * x + w.z * z - w.omega * t);
      }
      // The flat sheet does not move; boats on it still rock a little.
      return h * (1 - calmAt(x, z) * (1 - HARBOUR_SWELL)) * (weak ? 0.35 : map.leeAt(x, z));
    },

    // For the harbour department. The first basin is the harbour; addBasin takes up to
    // three more. `walls` gives the height of what stands on a side ({ x0, x1, z0, z1 },
    // metres), which low and lite show as a dark reflection.
    setBasin({ x0, x1, z0, z1, fade = basin.fade, walls = basin.walls }) {
      Object.assign(basin, { x0, x1, z0, z1, fade, walls });
      show(0);
    },
    addBasin({ x0, x1, z0, z1, fade = 40, walls = {} }) {
      if (basins.length >= BASINS) { console.warn('[sea] no room for another basin'); return; }
      basins.push({ x0, x1, z0, z1, fade, walls });
      show(basins.length - 1);
    },

    update(dt) {
      time.value += dt;
      uniforms.uSun.value.copy(sun.color).multiplyScalar(sun.intensity);
    },

    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      waves?.dispose();
      map?.texture.dispose();
      flat?.dispose();
      plain?.geometry.dispose();
      plain?.material.dispose();
      plain?.dispose();
    },
  };
  return sea;
}

const BASIN_GLSL = /* glsl */`
uniform vec4 uBasins[${BASINS}];
uniform float uFades[${BASINS}];
float calmIn(int i, vec2 p) {
  float w = uFades[i];
  vec4 b = uBasins[i];
  return smoothstep(b.x - w, b.x + 5.0, p.x) * (1.0 - smoothstep(b.y - 5.0, b.y + w, p.x))
    * smoothstep(b.z - w, b.z + 5.0, p.y) * (1.0 - smoothstep(b.w - 5.0, b.w + w, p.y));
}
float basinCalm(vec2 p) {
  float most = 0.0;
  for (int i = 0; i < ${BASINS}; i++) most = max(most, calmIn(i, p));
  return most;
}
// How much of the open sea's waves is left this far from land.
float leeFor(float reach) { return mix(${f(LEE.least)}, 1.0, smoothstep(${f(LEE.from)}, ${f(LEE.to)}, reach)); }
float leeOf(sampler2D shore, vec2 p) {
  vec2 q = p / ${f(MAP_SPAN)} + 0.5;
  return max(abs(q.x - 0.5), abs(q.y - 0.5)) < 0.498 ? leeFor(textureLod(shore, q, 0.0).g) : 1.0;
}
`;
const WAVE_GLSL = /* glsl */`
${BASIN_GLSL}
float swellHeight(vec2 p, float t) {
  return ${SWELL.map((w) => `${f(w.amplitude)} * sin(dot(p, vec2(${f(w.x)}, ${f(w.z)})) - ${f(w.omega)} * t)`).join('\n    + ')};
}
void swellSlope(vec2 p, float t, float footprint, inout vec2 slope, inout float lost) {
  float seen, q;
  ${SWELL.map((w) => `
  q = footprint * ${f(w.k)}; seen = exp(-q * q * 0.35);
  slope += vec2(${f(w.x)}, ${f(w.z)}) * ${f(w.amplitude)} * cos(dot(p, vec2(${f(w.x)}, ${f(w.z)})) - ${f(w.omega)} * t) * seen;
  lost += ${f((w.k * w.amplitude) ** 2 * 0.25)} * (1.0 - seen * seen);`).join('')}
}
`;

// Rings around the camera: about a metre apart close by, kilometres at the rim.
function buildSheet() {
  const around = 192;
  const radii = [0];
  let r = 0.9;
  while (r < 420) { radii.push(r); r += Math.max(0.9, r * 0.034); }
  while (r < 90000) { radii.push(r); r *= 1.35; }
  radii.push(120000);
  const positions = new Float32Array(radii.length * around * 3);
  const index = [];
  let o = 0;
  for (let i = 0; i < radii.length; i++) {
    for (let j = 0; j < around; j++) {
      const a = ((j + (i % 2) * 0.5) / around) * Math.PI * 2;
      positions[o++] = Math.cos(a) * radii[i];
      positions[o++] = 0;
      positions[o++] = Math.sin(a) * radii[i];
      if (i === 0) continue;
      const k = (j + 1) % around;
      const p0 = (i - 1) * around, p1 = i * around;
      if (i % 2) index.push(p0 + j, p0 + k, p1 + j, p0 + k, p1 + k, p1 + j);
      else index.push(p0 + j, p1 + k, p1 + j, p0 + j, p0 + k, p1 + k);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

// Tiling field of short waves as slopes and squared slopes.
function bakeWaves(renderer) {
  const random = rng(77);
  const count = 56;
  const list = [];
  for (let i = 0; i < count; i++) {
    const k = Math.round(2 + 26 * (i / count) ** 1.5);
    // Spread around the wind, wider for the short waves.
    const spread = (random() + random() + random() - 1.5) * (0.75 + 0.75 * (i / count));
    const a = -0.445 + spread;
    let kx = Math.round(Math.cos(a) * k), kz = Math.round(Math.sin(a) * k);
    if (!kx && !kz) kx = 1;
    list.push(new THREE.Vector4(kx, kz, random() * 6.2831853, 1 / Math.sqrt(count)));
  }
  const target = new THREE.WebGLRenderTarget(512, 512, {
    type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
  });
  target.texture.anisotropy = 8;
  bake(renderer, target, {
    uniforms: { uWaves: { value: list }, uCount: { value: count } },
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform vec4 uWaves[${count}];
      uniform int uCount;
      void main() {
        vec2 s = vec2(0.0);
        for (int i = 0; i < uCount; i++) {
          vec4 w = uWaves[i];
          float ph = 6.2831853 * dot(vUv, w.xy) + w.z;
          // Sharper crests than troughs.
          float g = cos(ph) * (1.0 + 0.35 * sin(ph));
          s += normalize(w.xy) * g * w.w;
        }
        s *= 0.125;
        gl_FragColor = vec4(s, s * s);
      }`,
  });
  return target.texture;
}

// Depth and distance to land around the course, from the terrain when it exists.
// `finer` cells per cell of the first grid: only the shoreline is worked out that finely.
function buildShoreMap(world, quay, finer) {
  const terrain = world?.terrainHeight;
  const heightAt = terrain ?? ((x, z) => (z < quay.edgeZ && x > -700 && x < 1100 ? 3 : -8));
  let n = MAP_SIZE, cell = MAP_SPAN / n, height = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    height[j * n + i] = heightAt((i + 0.5) * cell - MAP_SPAN / 2, (j + 0.5) * cell - MAP_SPAN / 2);
  }
  if (finer > 1) {
    const rough = height, m = n;
    n *= finer; cell /= finer;
    height = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = clamp((i + 0.5) / finer - 0.5, 0, m - 1.001), v = clamp((j + 0.5) / finer - 0.5, 0, m - 1.001);
      const a = Math.floor(u), b = Math.floor(v), k = b * m + a;
      const p = rough[k], q = rough[k + 1], r = rough[k + m], s = rough[k + m + 1];
      height[j * n + i] = Math.min(p, q, r, s) < 2 && Math.max(p, q, r, s) > -9
        ? heightAt((i + 0.5) * cell - MAP_SPAN / 2, (j + 0.5) * cell - MAP_SPAN / 2)
        : (p + (q - p) * (u - a)) * (1 - v + b) + (r + (s - r) * (u - a)) * (v - b);
    }
  }
  // Two-pass chamfer distance to the nearest land cell, refined below by the
  // height gradient so the foam line is smoother than the grid.
  const far = 1e6;
  const dist = new Float32Array(n * n);
  for (let k = 0; k < dist.length; k++) dist[k] = height[k] >= 0 ? 0 : far;
  const D = cell, G = cell * Math.SQRT2;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    if (i) dist[k] = Math.min(dist[k], dist[k - 1] + D);
    if (j) dist[k] = Math.min(dist[k], dist[k - n] + D);
    if (i && j) dist[k] = Math.min(dist[k], dist[k - n - 1] + G);
    if (j && i < n - 1) dist[k] = Math.min(dist[k], dist[k - n + 1] + G);
  }
  for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) {
    const k = j * n + i;
    if (i < n - 1) dist[k] = Math.min(dist[k], dist[k + 1] + D);
    if (j < n - 1) dist[k] = Math.min(dist[k], dist[k + n] + D);
    if (i < n - 1 && j < n - 1) dist[k] = Math.min(dist[k], dist[k + n + 1] + G);
    if (j < n - 1 && i) dist[k] = Math.min(dist[k], dist[k + n - 1] + G);
  }
  const data = new Uint16Array(n * n * 4);
  const half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    let reach = dist[k];
    if (terrain && reach < cell * 3) {
      const gx = (height[j * n + Math.min(i + 1, n - 1)] - height[j * n + Math.max(i - 1, 0)]) / (2 * cell);
      const gz = (height[Math.min(j + 1, n - 1) * n + i] - height[Math.max(j - 1, 0) * n + i]) / (2 * cell);
      const slope = Math.max(Math.hypot(gx, gz), 0.05);
      reach = THREE.MathUtils.lerp(Math.max(-height[k], 0) / slope, reach, saturate(reach / (cell * 3)));
    }
    data[k * 4] = half(THREE.MathUtils.clamp(-height[k], -5, 60));
    data[k * 4 + 1] = half(Math.min(reach, 500));
    data[k * 4 + 3] = half(1);
  }
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const from = THREE.DataUtils.fromHalfFloat;
  return {
    texture,
    // The same as leeOf in the shader, for what floats.
    leeAt(x, z) {
      const u = (x / MAP_SPAN + 0.5) * n - 0.5, v = (z / MAP_SPAN + 0.5) * n - 0.5, i = Math.floor(u), j = Math.floor(v);
      if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return 1;
      const at = (a, b) => from(data[(b * n + a) * 4 + 1]), s = u - i, t = v - j;
      const reach = (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
      return LEE.least + (1 - LEE.least) * smoothstep(LEE.from, LEE.to, reach);
    },
  };
}
