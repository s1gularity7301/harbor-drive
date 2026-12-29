import * as THREE from 'three';
import { Fullscreen, precompile } from './fullscreen.js';
import { atmosphereGLSL } from './atmosphere.js';
import { smoothstep } from '../core/math.js';

const STEPS = 18;
const REACH = 120;
// Damp air under the trees: from, to, how much. There the beams show from the side
// and even with the sun behind.
const MISTY = [[1890, 2470, 1], [3680, 3940, 0.55]];

// Sunlit air close to the camera: steps along each view ray and asks the sun's
// shadow map how much of it is lit. Trees, eaves and tunnel mouths then cut it into
// shafts. Quarter resolution; the lens pass smooths it as it goes on.
export function createShafts(ctx) {
  const { sun, camera } = ctx;
  const shadow = ctx.modules.sky.shared.shadow;
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
  target.texture.name = 'shafts';
  const cascades = shadow.sunShadowMatrix.value.length;
  const pass = new Fullscreen({
    defines: { STEPS },
    uniforms: {
      tDepth: { value: null },
      uNearFar: { value: new THREE.Vector2() },
      uUnproject: { value: camera.projectionMatrixInverse },
      uCamera: { value: camera.matrixWorld },
      uColor: { value: new THREE.Color() },
      uMist: { value: 0 },
      sunShadowMap: shadow.sunShadowMap,
      sunShadowMatrix: shadow.sunShadowMatrix,
    },
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform sampler2D tDepth;
      uniform vec2 uNearFar;
      uniform mat4 uUnproject, uCamera;
      uniform vec3 uColor;
      uniform float uMist;
      uniform mediump sampler2DShadow sunShadowMap;
      uniform mat4 sunShadowMatrix[${cascades}];
      ${atmosphereGLSL(sun.direction)}
      const vec4 TILES = vec4(2.0, 1.0, 0.0, 3.0);
      bool inside(vec3 c, float tile) {
        vec2 local = abs(vec2(c.x * ${cascades}.0 - tile, c.y) * 2.0 - 1.0);
        return max(local.x, local.y) < 0.97 && c.z > 0.0 && c.z < 1.0;
      }
      void main() {
        vec4 v = uUnproject * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
        vec3 ray = v.xyz / v.w;
        ray = mat3(uCamera) * (ray / -ray.z);
        float stretch = length(ray);
        vec3 dir = ray / stretch;
        float mu = max(dot(dir, ATM_SUN), 0.0);
        float phase = 0.10 * mu * mu + 0.55 * pow(mu, 7.0) + 0.55 * pow(mu, 40.0);
        phase = phase * (1.0 + 0.8 * uMist) + 0.105 * uMist;
        gl_FragColor = vec4(0.0);
        if (phase < 0.004) return;
        float z = textureLod(tDepth, vUv, 0.0).r * 2.0 - 1.0;
        float depth = 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x));
        float reach = min(depth * stretch, ${REACH}.0);
        // A 4 x 4 pattern, taken out again by the 4 x 4 box in the lens pass.
        ivec2 cell = ivec2(gl_FragCoord.xy) & 3;
        float jitter = (float((cell.x * 5 + cell.y * 7 + (cell.x & cell.y) * 4) & 15) + 0.5) / 16.0;
        float lit = 0.0, last = 0.0;
        // The start and step of a straight line stay straight in the shadow map.
        vec3 a1 = (sunShadowMatrix[1] * vec4(cameraPosition, 1.0)).xyz, b1 = mat3(sunShadowMatrix[1]) * dir;
        vec3 a2 = (sunShadowMatrix[2] * vec4(cameraPosition, 1.0)).xyz, b2 = mat3(sunShadowMatrix[2]) * dir;
        for (int i = 0; i < STEPS; i++) {
          float k = (float(i) + 1.0) / float(STEPS);
          float end = reach * k * sqrt(k);
          float t = mix(last, end, jitter);
          vec3 c = a1 + b1 * t;
          bool near = inside(c, TILES.y);
          if (!near) c = a2 + b2 * t;
          float seen = near || inside(c, TILES.z) ? textureLod(sunShadowMap, c, 0.0) : 1.0;
          lit += seen * (exp(-0.0075 * last) - exp(-0.0075 * end));
          last = end;
        }
        gl_FragColor = vec4(uColor * phase * lit, 1.0);
      }`,
  });

  const _forward = new THREE.Vector3();
  const shafts = {
    target,
    strength: 0.048 * ctx.daytime.shafts,
    live: false,
    setSize(w, h) { target.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2)); },
    precompile(renderer) { precompile(renderer, pass.mesh, target); },
    // `always`: also where nothing of it would show.
    render(renderer, depth, always = false) {
      // Nothing to see with the sun well behind the camera.
      _forward.set(0, 0, -1).transformDirection(camera.matrixWorld);
      const s = ctx.modules.vehicle?.state?.trackS ?? -1;
      let mist = 0;
      for (const [from, to, amount] of MISTY) mist = Math.max(mist, amount * smoothstep(from, from + 40, s) * (1 - smoothstep(to - 40, to, s)));
      const u = pass.uniforms;
      u.uMist.value = mist;
      // The first frame draws the shadows after the sky has looked for them.
      if (always) shadow.sunShadowMap.value ??= ctx.modules.sky.shadow.map?.depthTexture ?? null;
      shafts.live = !!shadow.sunShadowMap.value && shafts.strength > 0 && (always || mist > 0 || _forward.dot(sun.direction) > -0.25);
      if (!shafts.live) return;
      u.tDepth.value = depth;
      u.uNearFar.value.set(camera.near, camera.far);
      u.uColor.value.copy(sun.color).multiplyScalar(sun.intensity * shafts.strength);
      pass.render(renderer, target);
    },
    dispose() { target.dispose(); pass.dispose(); },
  };
  return shafts;
}
