import * as THREE from 'three';
import { prepare } from './fullscreen.js';
import { atmosphereGLSL } from './atmosphere.js';
import { glslFloat as f, glslVec3 as c3, now } from '../core/daytime.js';

// Elevation is stored non-linearly so the horizon, where the clouds are, gets
// most of the rows.
export const CLOUD_LOOKUP = /* glsl */`
vec2 cloudUv(vec3 d) {
  float el = asin(clamp(d.y, 0.0, 1.0)) / 1.5707963;
  return vec2(atan(d.z, d.x) / 6.2831853 + 0.5, pow(el, 0.625));
}
// Premultiplied radiance and coverage.
vec4 cloudSample(sampler2D map, vec3 d, float lod) {
  vec4 c = textureLod(map, cloudUv(d), lod);
  return c * smoothstep(0.0, 0.012, d.y);
}
`;

// Returns the picture, empty until paint() is called. Ray-marched once at boot: a cumulus field that thickens with distance and a
// few cirrus streaks. The dome then costs a single texture read.
export function prepareClouds(renderer, sunDirection, { size = 4096, steps = 72, lightSteps = 5, fine = 5 } = {}) {
  const look = now.clouds;
  const target = new THREE.WebGLRenderTarget(size, size / 4, {
    type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping,
  });
  target.texture.name = 'clouds';
  target.texture.addEventListener('dispose', () => target.dispose());
  const { paint } = prepare(renderer, target, {
    uniforms: { uSteps: { value: steps }, uLightSteps: { value: lightSteps }, uFine: { value: fine }, uCells: { value: 27 },
      // Octaves as data: written out in full, they took the shader compiler five seconds.
      uOctaves: { value: [[1, 0, 0.5], [2.03, 7.1, 0.25], [4.1, 3.3, 0.125], [8.3, 1.7, 0.0625]].map((o) => new THREE.Vector3(...o)) },
      uLumps: { value: [[2.1, 0.6], [4.7, 0.27], [10.1, 0.13]].map((o) => new THREE.Vector2(...o)) },
      uTufts: { value: [[0.95, 1.25, 71, 0.62], [2.3, 2.3, 73, 0.26], [5.3, 5.3, 79, 0.12]].map((o) => new THREE.Vector4(...o)) },
      uCounts: { value: new THREE.Vector2(4, 3) },
    },
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform int uSteps, uLightSteps, uCells, uFine;
      uniform vec3 uOctaves[4];
      uniform vec2 uLumps[3];
      uniform vec4 uTufts[3];
      uniform ivec2 uCounts;
      ${atmosphereGLSL(sunDirection)}

      vec3 hash3(vec3 p) {
        uvec3 q = uvec3(ivec3(p) + 32768) * uvec3(1597334673u, 3812015801u, 2798796415u);
        uint n = (q.x ^ q.y ^ q.z);
        uvec3 r = n * uvec3(1597334673u, 3812015801u, 2798796415u);
        return vec3(r) * (1.0 / 4294967295.0);
      }
      float noise(vec3 p) {
        vec3 i = floor(p), u = fract(p);
        u = u * u * u * (u * (u * 6.0 - 15.0) + 10.0);
        float a = mix(mix(mix(hash3(i).x, hash3(i + vec3(1,0,0)).x, u.x),
                          mix(hash3(i + vec3(0,1,0)).x, hash3(i + vec3(1,1,0)).x, u.x), u.y),
                      mix(mix(hash3(i + vec3(0,0,1)).x, hash3(i + vec3(1,0,1)).x, u.x),
                          mix(hash3(i + vec3(0,1,1)).x, hash3(i + vec3(1,1,1)).x, u.x), u.y), u.z);
        return a;
      }
      float worley(vec3 p) {
        vec3 i = floor(p), u = fract(p);
        float best = 1.0;
        for (int k = 0; k < uCells; k++) {
          vec3 o = vec3(k % 3, (k / 3) % 3, k / 9) - 1.0;
          vec3 r = o + hash3(i + o) - u;
          best = min(best, dot(r, r));
        }
        return 1.0 - sqrt(best);
      }
      float fbm(vec3 p) {
        float sum = 0.0;
        for (int o = 0; o < uCounts.x; o++) sum += uOctaves[o].z * noise(p * uOctaves[o].x + uOctaves[o].y);
        return sum;
      }

      const float BASE = 0.95, TOP = 2.75, R = 6371.0;
      float altitude(float y, float t) { return t * y + t * t * (1.0 - y * y) / (2.0 * R); }
      float distanceTo(float y, float h) {
        float k = (1.0 - y * y) / R;
        return k < 1e-7 ? h / y : (-y + sqrt(y * y + 2.0 * k * h)) / k;
      }
      // Kilometres.
      float cumulus(vec3 p, float h, bool detailed) {
        float hn = (h - BASE) / (TOP - BASE);
        if (hn <= 0.0 || hn >= 1.0) return 0.0;
        float range = length(p.xz);
        float field = noise(vec3(p.xz * 0.085, 4.0)) * 0.65 + noise(vec3(p.xz * 0.23, 9.0)) * 0.35;
        float cover = smoothstep(${f(0.40 + look.cover)}, ${f(0.70 + look.cover)}, field) * smoothstep(3.0, 15.0, range);
        // Taller where the field is dense; flat base, rounded crown.
        float crown = mix(0.22, 1.0, cover);
        float profile = smoothstep(0.0, 0.05, hn) * (1.0 - smoothstep(crown * 0.35, crown, hn));
        float d = fbm(vec3(p.x, h * 1.25, p.z) * 0.95) / 0.9375;
        d = d - (1.0 - cover * profile * 0.78);
        if (d <= 0.0) return 0.0;
        if (detailed) {
          vec3 q = vec3(p.x, h, p.z);
          float w = 0.0;
          for (int o = 0; o < uCounts.y; o++) w += worley(q * uLumps[o].x) * uLumps[o].y;
          d -= (1.0 - w) * 0.20;
        }
        return clamp(d * 5.5, 0.0, 1.0);
      }
      float tufts(vec2 q, float patches) {
        if (patches <= 0.0) return 0.0;
        vec2 w = q + 0.5 * vec2(noise(vec3(q * 0.9, 61.0)), noise(vec3(q * 0.9, 67.0)));
        float c = 0.0;
        for (int o = 0; o < uCounts.y; o++) c += worley(vec3(w * uTufts[o].xy, uTufts[o].z)) * uTufts[o].w;
        return smoothstep(0.62 - 0.30 * patches, 0.86 - 0.16 * patches, c) * smoothstep(0.0, 0.5, patches);
      }
      float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5); }

      void main() {
        float el = pow(vUv.y, 1.6) * 1.5707963;
        float az = (vUv.x - 0.5) * 6.2831853;
        vec3 dir = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));
        float mu = dot(dir, ATM_SUN);
        // The sun itself stays clear, since its light is not dimmed by the clouds.
        float clear = 1.0 - smoothstep(${f(look.clear)}, ${f(look.clear + (1 - look.clear) * 0.75)}, mu);
        vec3 col = vec3(0.0);
        float trans = 1.0;

        float t0 = distanceTo(dir.y, BASE), t1 = min(distanceTo(dir.y, TOP), t0 + 34.0);
        float dt = (t1 - t0) / float(uSteps);
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 sunLit = ${c3(look.lit)} * ${f(look.gain)};
        float phase = 0.62 + 0.10 * hg(mu, 0.72) + 0.08 * hg(mu, -0.25);
        if (t0 < 110.0) for (int i = 0; i < uSteps; i++) {
          // The light changes slowly along the ray, the density does not: several samples
          // of it per step, or the starting points show as ribs along every edge. After
          // them come the samples towards the sun. One loop for both, since every place
          // that calls cumulus() costs the shader compiler a second.
          float d = 0.0, t = 0.0, h = 0.0, tau = 0.0, step = 0.10, s = 0.0;
          bool found = false;
          for (int k = 0; k < uFine + uLightSteps; k++) {
            bool along = k < uFine;
            float tk = t0 + (float(i) + (float(k) + jitter) / float(uFine)) * dt;
            if (k == uFine) {
              if (d <= 0.002) break;
              found = true;
              t /= d; h /= d;
              d *= clear / float(uFine);
            }
            if (!along) s += step;
            vec3 q = along ? dir * tk : dir * t + ATM_SUN * s;
            float hq = along ? altitude(dir.y, tk) : h + ATM_SUN.y * s;
            float dk = cumulus(q, hq, along);
            if (along) { d += dk; t += dk * tk; h += dk * hq; }
            else { tau += dk * step; step *= 1.6; }
          }
          if (found) {
            tau *= 5.2;
            float light = exp(-tau) * 0.80 + exp(-tau * 0.25) * 0.22;
            float hn = clamp((h - BASE) / 1.2, 0.0, 1.0);
            vec3 ambient = mix(${c3(look.under)}, ${c3(look.over)}, hn);
            vec3 lit = sunLit * light * phase * 1.25 + ambient * 0.78;
            // Haze between here and the cloud, thinning with height.
            float airTau = 0.085 * t * (1.0 - exp(-h / 1.3)) / max(h / 1.3, 0.05);
            float air = exp(-airTau);
            lit = lit * air + atmHaze(dir) * (1.0 - air);
            float a = 1.0 - exp(-d * dt * 6.5);
            col += trans * a * lit;
            trans *= 1.0 - a;
            if (trans < 0.01) break;
          }
        }

        // Altocumulus: a drifting flock of small tufts, modelled by the light that
        // gets through from the sun's side.
        float ta = distanceTo(dir.y, 5.2);
        if (ta < 60.0 && dir.y > 0.05) {
          vec2 q = dir.xz * ta;
          float patches = smoothstep(0.52, 0.80, noise(vec3(q * 0.075, 51.0)) * 0.7 + noise(vec3(q * 0.21, 57.0)) * 0.3);
          float here = 0.0, toward = 0.0;
          for (int k = 0; k < uCounts.y; k++) {
            float off = k == 0 ? 0.0 : k == 1 ? 0.42 : 0.95, c = tufts(q + ATM_SUN_AZ * off, patches);
            if (k == 0) here = c; else toward += c;
          }
          float a = here * 0.86 * clear * smoothstep(0.05, 0.13, dir.y);
          float light = exp(-1.15 * toward - 0.75 * here * here);
          float rim = 0.55 + 0.05 * hg(mu, 0.6);
          vec3 lit = ${c3(look.tuft)} * ${f(look.tuftGain)} * light * (rim + 0.25) + mix(${c3(look.tuftUnder)}, ${c3(look.tuftOver)}, 1.0 - here);
          float air = exp(-0.011 * ta);
          lit = mix(atmHaze(dir), lit, air);
          col += trans * a * lit;
          trans *= 1.0 - a;
        }

        // Cirrus: fibres combed along one wind direction, frayed by a slow warp.
        float tc = distanceTo(dir.y, 8.6);
        if (tc < 160.0) {
          vec2 q = dir.xz * tc;
          vec2 along = normalize(vec2(0.92, -0.39));
          vec2 c = vec2(dot(q, along), dot(q, vec2(-along.y, along.x)));
          c.y += 2.6 * (noise(vec3(c * 0.10, 31.0)) - 0.5) + 0.55 * (noise(vec3(c * vec2(0.25, 0.6), 12.0)) - 0.5);
          float bank = smoothstep(0.52, 0.90, noise(vec3(c.x * 0.045, c.y * 0.12, 77.0)));
          float fibre = 0.42 * noise(vec3(c.x * 0.13, c.y * 0.9, 5.0)) + 0.26 * noise(vec3(c.x * 0.45, c.y * 2.6, 6.0))
            + 0.18 * noise(vec3(c.x * 1.1, c.y * 6.3, 8.0)) + 0.14 * noise(vec3(c.x * 2.6, c.y * 15.0, 3.0));
          float a = bank * smoothstep(0.30, 0.95, fibre) * 0.30 * clear;
          a *= smoothstep(0.03, 0.16, dir.y);
          vec3 lit = ${c3(look.veil)} * (${f(look.veilGain)} + ${f(look.veilGain * 0.05 / 0.78)} * hg(mu, 0.75)) + ${c3(look.veilUnder)};
          float air = exp(-0.05 * tc * 0.15);
          lit = mix(atmHaze(dir), lit, air);
          col += trans * a * lit;
          trans *= 1.0 - a;
        }
        ${now.stars ? /* glsl */`
        // The Milky Way: a band of faint light with dark lanes in it, behind all clouds.
        {
          vec3 pole = normalize(vec3(-0.42, 0.30, 0.86));
          float off = dot(dir, pole) + 0.10 * (noise(dir * 3.0 + 5.0) - 0.5);
          float band = exp(-off * off * 38.0), dust = smoothstep(0.30, 0.66, fbm(dir * 7.0 + 11.0)) * exp(-off * off * 160.0);
          float grain = 0.45 + 1.1 * fbm(dir * 15.0 + 3.0);
          col += trans * mix(vec3(0.60, 0.72, 1.0), vec3(1.0, 0.86, 0.76), exp(-off * off * 120.0)) * (${f(0.030 * now.stars)} * band * grain * (1.0 - 0.8 * dust) * smoothstep(0.03, 0.35, dir.y) * (1.0 - 0.8 * smoothstep(0.75, 0.98, mu)));
        }` : ''}
        gl_FragColor = vec4(col, 1.0 - trans);
      }`,
  }, { tiles: 24 });
  return { texture: target.texture, paint: () => { paint(); } };
}
