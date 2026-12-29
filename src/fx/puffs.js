import * as THREE from 'three';
import { FULLSCREEN_VERTEX, Fullscreen, precompile } from './fullscreen.js';
import { rng } from '../core/math.js';

const LOBES = 9;
export const PUFF_VARIANTS = 4;
export const PUFF_AGES = 4;

// Smoke puffs baked from real density volumes. For each one the light arriving
// from six directions is stored, so a flat sprite answers to the sun's direction
// the way a volume does: bright shoulder, soft core shadow, glowing rim when backlit.
// a: light from +x, -x, +y and opacity.  b: light from -y, front, back and depth of centre.
// `volume`, `steps` and `light`: cells per side, samples along a view ray and towards each side.
// Returns the pictures, which stay empty until paint().
export function preparePuffs(renderer, { tile = 256, volume: VOLUME = 64, steps = 48, light = 8 } = {}) {
  const volume = new THREE.WebGL3DRenderTarget(VOLUME, VOLUME, VOLUME, { depthBuffer: false });
  volume.texture.minFilter = volume.texture.magFilter = THREE.LinearFilter;
  volume.texture.wrapS = volume.texture.wrapT = volume.texture.wrapR = THREE.ClampToEdgeWrapping;

  // Each puff is a cluster of round lobes (centre, radius), as rolling smoke is.
  const lobes = Array.from({ length: LOBES }, () => new THREE.Vector4());
  const random = rng(31);
  const cluster = () => lobes.forEach((l, i) => {
    const y = random() * 2 - 1, a = random() * 6.2832, h = Math.sqrt(1 - y * y);
    const reach = i ? 0.26 + 0.18 * random() : 0;
    l.set(Math.cos(a) * h * reach, y * reach, Math.sin(a) * h * reach, i ? 0.17 + 0.15 * random() : 0.34);
  });

  const fill = new Fullscreen({
    // Loop bounds are uniforms so the D3D compiler does not unroll the cell search,
    // which can take it long enough for the browser to kill the context.
    uniforms: { uZ: { value: 0 }, uSeed: { value: 0 }, uAge: { value: 0 }, uCells: { value: 27 }, uOctaves: { value: 3 }, uLobes: { value: lobes } },
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform float uZ, uSeed, uAge;
      uniform int uCells, uOctaves;
      uniform vec4 uLobes[${LOBES}];
      vec3 h3(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.xxy + p.yxx) * p.zyx);
      }
      float noise(vec3 p) {
        vec3 i = floor(p), u = fract(p);
        u = u * u * (3.0 - 2.0 * u);
        return mix(mix(mix(h3(i).x, h3(i + vec3(1,0,0)).x, u.x), mix(h3(i + vec3(0,1,0)).x, h3(i + vec3(1,1,0)).x, u.x), u.y),
                   mix(mix(h3(i + vec3(0,0,1)).x, h3(i + vec3(1,0,1)).x, u.x), mix(h3(i + vec3(0,1,1)).x, h3(i + vec3(1,1,1)).x, u.x), u.y), u.z);
      }
      float worley(vec3 p) {
        vec3 i = floor(p), u = fract(p);
        float best = 1.0;
        for (int k = 0; k < uCells; k++) {
          vec3 o = vec3(k % 3, (k / 3) % 3, k / 9) - 1.0;
          vec3 r = o + h3(i + o) - u;
          best = min(best, dot(r, r));
        }
        return 1.0 - sqrt(best);
      }
      float puff(vec3 p, float age) {
        vec3 s = vec3(uSeed * 17.0 + 50.0);
        // A slow warp keeps the lobes from being perfect balls.
        vec3 warp = vec3(noise(p * 1.9 + s), noise(p * 1.9 + s + 19.0), noise(p * 1.9 + s + 37.0));
        warp -= vec3(noise(s), noise(s + 19.0), noise(s + 37.0));
        p += warp * mix(0.16, 0.34, age);
        float hull = 0.0;
        for (int i = 0; i < uOctaves * 3; i++) hull += exp(-9.0 * (length(p - uLobes[i].xyz) - uLobes[i].w));
        hull = log(hull) / 9.0;
        float billow = 0.0, wisps = 0.0, gain = 0.57, scale = 2.7;
        for (int o = 0; o < uOctaves; o++) {
          billow += worley(p * scale + s) * gain;
          wisps += noise(p * scale * 1.35 + s * 1.3) * gain;
          gain *= 0.5; scale *= 2.1;
        }
        float body = mix(billow, wisps, smoothstep(0.25, 1.0, age) * 0.75);
        float d = hull * 2.9 + (body - 0.46) * mix(1.25, 1.9, age);
        d *= 1.0 - smoothstep(0.62, 0.96, length(p));
        d = clamp(d * mix(1.15, 0.80, age), 0.0, 1.0);
        return d * d * (3.0 - 2.0 * d);
      }
      void main() {
        vec3 p = vec3(vUv, uZ) * 2.0 - 1.0;
        float edge = 1.0 - smoothstep(0.72, 0.97, length(p));
        gl_FragColor = vec4(puff(p, uAge) * edge);
      }`,
  });

  const atlas = new THREE.WebGLRenderTarget(tile * PUFF_VARIANTS, tile * PUFF_AGES, {
    count: 2, depthBuffer: false, generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  const march = new Fullscreen({
    glslVersion: THREE.GLSL3,
    vertexShader: FULLSCREEN_VERTEX,
    uniforms: {
      tVolume: { value: volume.texture },
      uSigma: { value: 1 }, uSteps: { value: steps }, uLight: { value: light }, uStride: { value: 1.04 / light },
    },
    fragmentShader: /* glsl */`
      precision highp sampler3D;
      layout(location = 0) out vec4 outA;
      layout(location = 1) out vec4 outB;
      varying vec2 vUv;
      uniform sampler3D tVolume;
      uniform float uSigma, uStride;
      uniform int uSteps, uLight;
      float density(vec3 p) { return textureLod(tVolume, p * 0.5 + 0.5, 0.0).r; }
      // Two scattering orders: the second lets light leak deeper than Beer alone.
      vec3 leak(vec3 tau) { tau *= uStride * uSigma; return exp(-tau) * 0.68 + exp(-tau * 0.25) * 0.32; }
      void main() {
        vec2 xy = vUv * 2.0 - 1.0;
        float dz = 2.0 / float(uSteps), T = 1.0, zSum = 0.0;
        vec3 la = vec3(0.0), lb = vec3(0.0);
        for (int i = 0; i < uSteps; i++) {
          vec3 p = vec3(xy, 1.0 - (float(i) + 0.5) * dz);
          float d = density(p);
          if (d > 0.004) {
            float a = (1.0 - exp(-d * uSigma * dz)) * T;
            vec3 ta = vec3(0.0), tb = vec3(0.0);
            for (int j = 0; j < uLight; j++) {
              float t = (float(j) + 0.6) * uStride;
              ta += vec3(density(p + vec3(t, 0, 0)), density(p - vec3(t, 0, 0)), density(p + vec3(0, t, 0)));
              tb += vec3(density(p - vec3(0, t, 0)), density(p + vec3(0, 0, t)), density(p - vec3(0, 0, t)));
            }
            la += a * leak(ta);
            lb += a * leak(tb);
            zSum += a * p.z;
            T -= a;
            if (T < 0.004) break;
          }
        }
        float alpha = 1.0 - T;
        float inv = 1.0 / max(alpha, 1e-3);
        outA = vec4(la * inv, alpha);
        outB = vec4(lb * inv, zSum * inv * 0.5 + 0.5);
      }`,
  });

  precompile(renderer, fill.mesh, volume);
  precompile(renderer, march.mesh, atlas);

  function paint() {
    const still = new THREE.Camera();
    const previous = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    atlas.scissorTest = true;
    const mips = atlas.textures.map((t) => t.generateMipmaps);
    const sigma = [5.4, 4.0, 3.1, 2.5];
    for (let v = 0; v < PUFF_VARIANTS; v++) {
      fill.uniforms.uSeed.value = v + 1;
      cluster();
      for (let age = 0; age < PUFF_AGES; age++) {
        fill.uniforms.uAge.value = age / (PUFF_AGES - 1);
        for (let z = 0; z < VOLUME; z++) {
          fill.uniforms.uZ.value = (z + 0.5) / VOLUME;
          renderer.setRenderTarget(volume, z);
          renderer.render(fill.mesh, still);
        }
        const last = v === PUFF_VARIANTS - 1 && age === PUFF_AGES - 1;
        atlas.textures.forEach((t, i) => { t.generateMipmaps = last && mips[i]; });
        atlas.viewport.set(v * tile, age * tile, tile, tile);
        atlas.scissor.set(v * tile, age * tile, tile, tile);
        march.uniforms.uSigma.value = sigma[age];
        march.render(renderer, atlas);
      }
    }
    atlas.scissorTest = false;
    atlas.viewport.set(0, 0, atlas.width, atlas.height);
    renderer.setRenderTarget(previous);
    renderer.autoClear = autoClear;
    fill.dispose();
    march.dispose();
    volume.dispose();
  }
  return { atlas, paint };
}
