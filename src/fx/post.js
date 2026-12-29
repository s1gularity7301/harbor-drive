import * as THREE from 'three';
import {
  BlendFunction, BloomEffect, EdgeDetectionMode, Effect, EffectAttribute, EffectComposer, EffectPass,
  Pass, RenderPass, SMAAEffect, SMAAPreset,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { Fullscreen, precompile } from './fullscreen.js';
import { createGpuTimer } from './gpuTimer.js';
import { createShafts } from './shafts.js';
import { withEverything } from './warm.js';
import { NEUTRAL_GLSL, installNeutral } from './tonemap.js';
import { CAR } from '../core/carSpec.js';
import { damp, smoothstep } from '../core/math.js';
import { glslFloat, glslVec3, now } from '../core/daytime.js';

let EXPOSURE = 1; // set from the time of day
const BLOOM = 0.42;
const INDOOR_EXPOSURE = 2.6;
const SHADE_EXPOSURE = 0.55;
// Speed blur: seconds the shutter is open, the longest smear as part of the picture, the
// speed (m/s) from which it sets in, and how much is left on what stands beside the road.
const BLURS = {
  off: { shutter: 0, cap: 0, from: 36, upright: 1 },
  short: { shutter: 1 / 200, cap: 0.03, from: 36, upright: 0.5 },
  long: { shutter: 1 / 130, cap: 0.06, from: 28, upright: 0.8 },
};

// The eye: follows the light in and out of the tunnel with a lag, so the way in is
// dim for a moment and the way out glares. Held close enough to the right value
// that the road never washes out. It also stops down a little towards the sun.
const FACING_SUN = 0.80;
function createEye(ctx) {
  const last = new THREE.Vector3(1e9, 0, 0), forward = new THREE.Vector3();
  const eye = {
    exposure: EXPOSURE, glare: 0, target: EXPOSURE, cut: true, sinceCut: 0,
    update(dt) {
      const { position } = ctx.camera;
      const indoor = ctx.modules.sky?.indoor ?? 0;
      forward.set(0, 0, -1).transformDirection(ctx.camera.matrixWorld);
      const towards = smoothstep(0.45, 0.95, forward.dot(ctx.sun.direction)) * (1 - indoor);
      // Without a meter the sky module says how shaded the road ahead is.
      const target = EXPOSURE * INDOOR_EXPOSURE ** indoor * FACING_SUN ** towards * (1 + SHADE_EXPOSURE * (ctx.quality.post ? 0 : ctx.modules.sky?.shade ?? 0));
      const cut = eye.cut = last.distanceToSquared(position) > 30 * 30;
      eye.target = target;
      eye.sinceCut = cut ? 0 : eye.sinceCut + dt;
      last.copy(position);
      const rate = target > eye.exposure ? 1.5 : 2.1;
      const next = cut ? target : target * (eye.exposure / target) ** Math.exp(-rate * dt);
      eye.exposure = Math.min(Math.max(next, target * 0.55), target * 1.55);
      eye.glare = Math.max(eye.exposure / target - 1, 0);
    },
  };
  return eye;
}

// What one view keeps from its last frame: the eye, the metered brightness, and the picture
// that the harbour mirrors. A split screen has one for every view.
const HALF = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false };
function createSight(ctx, plain = false) {
  const target = (name) => {
    const made = new THREE.WebGLRenderTarget(1, 1, HALF);
    made.texture.name = name;
    return made;
  };
  return {
    eye: createEye(ctx),
    meter: plain ? null : target('meter'), mirror: plain ? null : target('mirror'), mirrorMatrix: new THREE.Matrix4(), mirrorReady: false,
    dispose() { this.meter?.dispose(); this.mirror?.dispose(); },
  };
}

// Smoke at half resolution and heat haze at a quarter, drawn against the finished
// depth. The smoke goes back on with depth-aware weights, so hard edges in front
// of it stay hard. Also keeps last frame's picture for reflections in the harbour.
class AirPass extends Pass {
  constructor(ctx, sight) {
    super('AirPass');
    this.sight = sight;
    this.needsSwap = false;
    this.needsDepthTexture = true;
    this.ctx = ctx;
    this.depth = null;
    this.smokeTarget = new THREE.WebGLRenderTarget(1, 1, HALF);
    this.hazeTarget = new THREE.WebGLRenderTarget(1, 1, HALF);
    this.hazeTarget.texture.name = 'haze';
    this.shafts = ctx.modules.sky?.shared && ctx.quality.detail >= 2 ? createShafts(ctx) : null;
    this.hazeLive = false;
    // Runs every part, needed or not; for the first frame.
    this.always = false;
    this.nearFar = new THREE.Vector2();
    this.merge = new Fullscreen({
      transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: {
        tSmoke: { value: this.smokeTarget.texture }, tDepth: { value: null }, uNearFar: { value: this.nearFar },
        tShade: { value: null }, uShade: { value: null }, uSunSlope: { value: new THREE.Vector2(ctx.sun.direction.x, ctx.sun.direction.z).divideScalar(ctx.sun.direction.y) },
        uUnproject: { value: ctx.camera.projectionMatrixInverse }, uCamera: { value: ctx.camera.matrixWorld },
      },
      fragmentShader: /* glsl */`
        varying vec2 vUv;
        uniform sampler2D tSmoke, tDepth, tShade;
        uniform vec2 uNearFar, uSunSlope;
        uniform vec4 uShade;
        uniform mat4 uUnproject, uCamera;
        float viewDepth(ivec2 p) {
          float z = texelFetch(tDepth, p, 0).r * 2.0 - 1.0;
          return 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x));
        }
        void main() {
          ivec2 size = textureSize(tSmoke, 0);
          vec2 at = gl_FragCoord.xy * 0.5 - 0.5;
          ivec2 base = ivec2(floor(at));
          vec2 u = at - vec2(base);
          float here = viewDepth(ivec2(gl_FragCoord.xy));
          vec4 sum = vec4(0.0);
          float total = 0.0;
          for (int i = 0; i < 4; i++) {
            ivec2 o = ivec2(i & 1, i >> 1);
            ivec2 p = clamp(base + o, ivec2(0), size - 1);
            vec2 w2 = mix(1.0 - u, u, vec2(o));
            float there = viewDepth(p * 2 + 1);
            float w = (w2.x * w2.y + 0.004) / (0.02 + abs(there - here) / here);
            sum += texelFetch(tSmoke, p, 0) * w;
            total += w;
          }
          vec4 smoke = sum / total;
          // The plume's own shadow on whatever stands behind it, slid down the sun's
          // direction to the ground it was worked out for.
          vec4 v = uUnproject * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
          vec3 p = (uCamera * vec4(v.xyz / -v.z * here, 1.0)).xyz;
          float up = p.y - uShade.w;
          vec2 at2 = (p.xz - uSunSlope * up - uShade.xy) * uShade.z;
          vec2 e = min(at2, 1.0 - at2);
          float shade = here < 200.0 && min(e.x, e.y) > 0.0 ? textureLod(tShade, at2, 0.0).r : 1.0;
          shade = mix(1.0, shade, 0.62 * (1.0 - smoothstep(1.5, 5.0, abs(up))));
          gl_FragColor = vec4(smoke.rgb, 1.0 - (1.0 - smoke.a) * shade);
          if (gl_FragColor.a < 0.002) discard;
        }`,
    });
    this.meter = new Fullscreen({
      transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { tColor: { value: null }, tDepth: { value: null }, uNearFar: { value: this.nearFar }, uFollow: { value: 1 } },
      fragmentShader: /* glsl */`
        uniform sampler2D tColor, tDepth;
        uniform vec2 uNearFar;
        uniform float uFollow;
        void main() {
          vec2 sum = vec2(0.0001);
          for (int j = 0; j < 14; j++) for (int i = 0; i < 24; i++) {
            vec2 uv = (vec2(i, j) + 0.5) / vec2(24.0, 14.0);
            float z = textureLod(tDepth, uv, 0.0).r * 2.0 - 1.0;
            float d = 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x));
            vec3 c = min(max(textureLod(tColor, uv, 0.0).rgb, vec3(0.0)), vec3(4.0));
            // The sky counts for less than the ground.
            float w = smoothstep(5.0, 9.0, d) * (d > 3000.0 ? 0.35 : 1.0);
            sum += vec2(log2(dot(c, vec3(0.2126, 0.7152, 0.0722)) + 0.004), 1.0) * w;
          }
          gl_FragColor = vec4(sum.x / sum.y, 0.0, 0.0, uFollow);
        }`,
    });
    this.store = new Fullscreen({
      uniforms: { tColor: { value: null }, tDepth: { value: null }, uNearFar: { value: this.nearFar } },
      fragmentShader: /* glsl */`
        varying vec2 vUv;
        uniform sampler2D tColor, tDepth;
        uniform vec2 uNearFar;
        void main() {
          float z = textureLod(tDepth, vUv, 0.0).r * 2.0 - 1.0;
          float d = 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x));
          gl_FragColor = vec4(min(textureLod(tColor, vUv, 0.0).rgb, vec3(8.0)), d);
        }`,
    });
  }

  // Lets the driver start on the shaders while the page is still loading.
  precompile(renderer) {
    const air = this.ctx.modules.fx?.air;
    if (air) {
      precompile(renderer, air.scene, this.smokeTarget);
      precompile(renderer, air.hazeScene, this.hazeTarget);
    }
    precompile(renderer, this.merge.mesh, this.smokeTarget);
    precompile(renderer, this.meter.mesh, this.sight.meter);
    precompile(renderer, this.store.mesh, this.sight.mirror);
    this.shafts?.precompile(renderer);
  }

  setDepthTexture(texture) { this.depth = texture; }

  // Averages the picture into one pixel and lets it follow slowly, so deep forest
  // opens up a little and the open sea stops down. The cabin and the car are left out.
  measure(renderer, input, dt, eye) {
    const u = this.meter.uniforms;
    u.tColor.value = input.texture;
    u.tDepth.value = this.depth;
    u.uFollow.value = eye.cut ? 1 : 1 - Math.exp(-dt * (eye.sinceCut < 0.4 ? 14 : 1.3));
    this.meter.render(renderer, this.sight.meter);
  }

  setSize(w, h) {
    this.smokeTarget.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.hazeTarget.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
    this.sight.mirror.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.shafts?.setSize(w, h);
  }

  render(renderer, input, output, dt = 0) {
    const { ctx } = this;
    const { camera } = ctx;
    const air = ctx.modules.fx?.air;
    this.nearFar.set(camera.near, camera.far);

    const sea = ctx.modules.sea;
    if (sea?.uniforms) {
      const u = sea.uniforms;
      const { x, y, z } = camera.position;
      let near = this.always;
      if (y < 60) for (const b of sea.basins ?? [sea.basin]) {
        const dx = Math.max(b.x0 - x, x - b.x1, 0), dz = Math.max(b.z0 - z, z - b.z1, 0);
        near ||= dx * dx + dz * dz < 180 * 180;
      }
      const { sight } = this;
      u.uMirrorOn.value = near && sight.mirrorReady ? 1 : 0;
      sight.mirrorReady = near;
      if (near) {
        this.store.uniforms.tColor.value = input.texture;
        this.store.uniforms.tDepth.value = this.depth;
        this.store.render(renderer, sight.mirror);
        u.tMirror.value = sight.mirror.texture;
        u.uMirrorMatrix.value.copy(sight.mirrorMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      }
    }

    this.measure(renderer, input, dt, this.sight.eye);
    this.shafts?.render(renderer, this.depth, this.always);
    this.hazeLive = false;
    if (!air) return;
    if (air.active || this.always) {
      air.smoke.useDepth(this.depth, 2);
      renderer.setRenderTarget(this.smokeTarget);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.render(air.scene, camera);
      this.merge.uniforms.tDepth.value = this.depth;
      this.merge.uniforms.tShade.value = air.smoke.shade.texture;
      this.merge.uniforms.uShade.value = air.smoke.shade.box;
      this.merge.render(renderer, input);
    }
    if (air.hazeActive || this.always) {
      const u = air.exhaust.hazeUniforms;
      u.tDepth.value = this.depth;
      u.uNearFar.value.copy(this.nearFar);
      u.uScreen.value.set(this.hazeTarget.width, this.hazeTarget.height);
      renderer.setRenderTarget(this.hazeTarget);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.render(air.hazeScene, camera);
      this.hazeLive = true;
    }
    renderer.setClearColor(0x000000, 1);
  }

  dispose() {
    this.smokeTarget.dispose(); this.hazeTarget.dispose();
    this.meter.dispose();
    this.merge.dispose(); this.store.dispose(); this.shafts?.dispose();
  }
}

// Heat distortion and the speed blur. Both read neighbours, so they come first.
class LensEffect extends Effect {
  constructor() {
    super('LensEffect', /* glsl */`
      uniform sampler2D tHaze, tShafts;
      uniform vec2 uShafts; // one texel, or zero when there are none
      uniform float uHaze;
      uniform vec3 uBlur;   // strength in metres, the cap as part of the picture, share left on what stands up
      uniform vec2 uCentre;
      // The view ray in the car's own axes: where it starts, and how it turns with uv.
      uniform vec3 uCarEye, uCarRay, uCarRight, uCarUp, uCarMid, uCarHalf;
      uniform vec3 uRoad;   // height of the road under the car: in the middle, per metre ahead, per metre left

      // The camera's near plane moves with the view, so the library's own copy is stale.
      uniform vec2 uNearFar;
      float lensDepth(vec2 p) { return uNearFar.x * uNearFar.y / (uNearFar.y - readDepth(p) * (uNearFar.y - uNearFar.x)); }

      // Distance, and how far a point slides across the picture while the shutter is open:
      // close things a lot, far hills hardly, the sky and the car itself not at all.
      vec2 slide(vec2 p) {
        float d = lensDepth(p);
        vec3 q = uCarEye + (uCarRay + uCarRight * p.x + uCarUp * p.y) * d;
        vec3 e = abs(q - uCarMid) - uCarHalf;
        e.x -= 0.16 * step(0.62, q.y); // door mirrors
        e.y = max(e.y, 0.035 + uRoad.x + uRoad.y * q.z + uRoad.z * q.x - q.y);
        float a = min(uBlur.x / max(d, 3.0), uBlur.y) * mix(1.0, uBlur.z, smoothstep(0.3, 2.5, q.y));
        return vec2(d, max(e.x, max(e.y, e.z)) < 0.0 ? 0.0 : a);
      }

      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec2 at = uv;
        vec3 color = inputColor.rgb;
        if (uHaze > 0.0) {
          vec4 h = texture2D(tHaze, uv);
          if (h.a > 0.002) {
            vec2 bent = uv + h.xy;
            // Never pull a closer surface into the shimmer.
            if (lensDepth(bent) > h.z / h.a - 0.1) at = bent;
            color = texture2D(inputBuffer, at).rgb;
          }
        }
        if (uBlur.x > 0.0) {
          vec2 ray = uv - uCentre;
          float span = length(ray);
          vec2 own = slide(uv);
          // Something close by may smear over this point even if the point itself stands
          // still, like leaves against the sky.
          float reach = own.y;
          if (uBlur.y * span > 0.0012) for (int i = 1; i <= 3; i++) reach = max(reach, slide(at - ray * uBlur.y * (float(i) / 3.0)).y);
          if (reach * span > 0.0007) {
            vec3 sum = color;
            // Uneven steps per pixel, or thin poles come out as a row of ghosts.
            float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            for (int i = 0; i < 9; i++) {
              float t = reach * (float(i) + jitter) / 9.0;
              vec2 p = at - ray * t, there = slide(p);
              // The road right behind the car: what slides past it lies on the other side.
              if (there.y == 0.0 && own.y > 0.0 && there.x < own.x) { p = at + ray * t; there = slide(p); }
              // Counted if it smears as far as here, or if it shows behind this point as
              // this point moves on. Otherwise the place keeps its own colour.
              float over = there.y > 0.0 ? smoothstep(t * 0.85, t * 1.05 + 1e-5, there.y) : 0.0;
              float behind = own.y >= t && there.x >= own.x * 0.98 ? 1.0 : 0.0;
              sum += mix(color, textureLod(inputBuffer, p, 0.0).rgb, max(over, behind));
            }
            color = sum / 10.0;
          }
        }
        if (uShafts.x > 0.0) {
          color += 0.25 * (textureLod(tShafts, uv + uShafts * vec2(-1.0, -1.0), 0.0).rgb + textureLod(tShafts, uv + uShafts * vec2(1.0, -1.0), 0.0).rgb
            + textureLod(tShafts, uv + uShafts * vec2(-1.0, 1.0), 0.0).rgb + textureLod(tShafts, uv + uShafts, 0.0).rgb);
        }
        outputColor = vec4(color, 1.0);
      }`, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.CONVOLUTION | EffectAttribute.DEPTH,
      uniforms: new Map([
        ['tHaze', new THREE.Uniform(null)], ['uHaze', new THREE.Uniform(0)], ['uBlur', new THREE.Uniform(new THREE.Vector3())],
        ['tShafts', new THREE.Uniform(null)], ['uShafts', new THREE.Uniform(new THREE.Vector2())],
        ['uCentre', new THREE.Uniform(new THREE.Vector2(0.5, 0.5))], ['uNearFar', new THREE.Uniform(new THREE.Vector2(0.1, 1000))],
        ...['uCarEye', 'uCarRay', 'uCarRight', 'uCarUp', 'uCarMid', 'uCarHalf', 'uRoad'].map((name) => [name, new THREE.Uniform(new THREE.Vector3())]),
      ]),
    });
  }
}

// Exposure, tone curve, grade and vignette in one go. Leaves display-encoded
// colour behind, which is what the edge detector in SMAA expects.
class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', /* glsl */`
      uniform float uExposure, uSteady;
      uniform sampler2D tMeter;
      ${NEUTRAL_GLSL}
      vec3 encode(vec3 c) {
        return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        float average = texelFetch(tMeter, ivec2(0), 0).r + log2(uSteady);
        float meter = exp2(clamp((${glslFloat(now.meter[0])} - average) * 0.45, ${glslFloat(now.meter[1])}, ${glslFloat(now.meter[2])}));
        vec3 c = min(max(inputColor.rgb, vec3(0.0)), vec3(200.0)) * uExposure * meter;
        vec2 q = (uv - 0.5) * vec2(aspect, 1.0);
        c *= 1.0 - 0.08 * smoothstep(0.35, 1.15, length(q));
        c = clamp(neutralTone(c), 0.0, 1.0);
        vec3 s = encode(c);
        float l = dot(s, vec3(0.2126, 0.7152, 0.0722));
        // A breath of warmth in the lights, cool held in the shade.
        s *= mix(${glslVec3(now.shade)}, ${glslVec3(now.bright)}, smoothstep(0.16, 0.78, l));
        // Mild S-curve about middle grey, with the toe left slightly open.
        vec3 curve = s * s * (3.0 - 2.0 * s);
        s = mix(s, curve, 0.20) + 0.006 * (1.0 - s);
        s = mix(vec3(dot(s, vec3(0.2126, 0.7152, 0.0722))), s, 1.05);
        // Below one code value; keeps the sky free of bands.
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
        outputColor = vec4(clamp(s + grain / 255.0, 0.0, 1.0), 1.0);
      }`, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map([['uExposure', new THREE.Uniform(EXPOSURE)], ['uSteady', new THREE.Uniform(EXPOSURE)], ['tMeter', new THREE.Uniform(null)]]),
    });
  }
}

const SCALES = [1, 0.9, 0.8, 0.7, 0.6];
const BUDGET_DOWN = 14.6;
const BUDGET_UP = 12;

// Steps the internal resolution, never the canvas. Down after half a second over
// budget, up after three with room to spare, and slower each time that fails.
function createGovernor(timer, apply) {
  let step = 0, over = 0, under = 0, frame = 16.7, settle = 1.5, patience = 3, sinceUp = 99, before = 0, vain = false;
  const state = {
    get scale() { return SCALES[step]; },
    enabled: true, gpu: 0, views: 1,
    share(views) { state.views = views; before = 0; vain = false; },
    update(dt) {
      // Stalls and tab switches say nothing about the load.
      if (!state.enabled || dt <= 0 || dt > 0.09) return;
      frame = damp(frame, dt * 1000, 4, dt);
      sinceUp += dt;
      if (settle > 0) { settle -= dt; over = under = 0; return; }
      const gpu = state.gpu * state.views; // measured one view at a time
      const late = frame > 17.6;
      // With several views the timer also counts the waiting for the processor. A step that
      // has not made the drawing any quicker was in vain: back, and no further ones.
      if (before) {
        vain = gpu > before * 0.94;
        before = 0;
        if (vain) { step--; settle = 0.7; apply(); return; }
      }
      const heavy = timer.supported ? gpu > BUDGET_DOWN && late : late;
      over = heavy ? over + dt : 0;
      let room = false;
      if (step > 0) {
        const grow = (SCALES[step - 1] / SCALES[step]) ** 2;
        room = timer.supported ? gpu * grow < BUDGET_UP : frame < 17;
      }
      under = room ? under + dt : 0;
      if (over > 0.5 && step < SCALES.length - 1 && !vain) {
        before = state.views > 1 ? gpu : 0;
        if (sinceUp < 6) patience = Math.min(patience * 2, 40);
        step++; over = under = 0; settle = 0.7; apply();
      } else if (under > patience) {
        step--; over = under = 0; settle = 0.7; sinceUp = 0; apply();
      }
    },
    set(index) { step = index; apply(); },
  };
  return state;
}

export function createPost(ctx) {
  const { renderer, scene, camera, quality, params, bus } = ctx;
  EXPOSURE = ctx.daytime.exposure;
  installNeutral();
  const plain = !quality.post || params?.get('post') === '0';
  const own = createSight(ctx, plain);
  let sight = own, first = true;

  if (plain) {
    renderer.toneMapping = THREE.NeutralToneMapping;
    return {
      plain: true,
      get eye() { return sight.eye; },
      lend: () => createSight(ctx, true),
      use(next = own) { sight = next; },
      split() {},
      // There is no blur without the post chain.
      setBlur() {},
      blur: 'off',
      render(dt = 0) {
        sight.eye.update(dt);
        renderer.toneMappingExposure = sight.eye.exposure;
        renderer.setRenderTarget(null);
        const draw = () => renderer.render(scene, camera);
        if (first) withEverything([scene], draw); else draw();
        first = false;
      },
      resize() {},
    };
  }

  renderer.toneMapping = THREE.NoToneMapping;
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0, stencilBuffer: false });
  const main = new RenderPass(scene, camera);

  const ao = new N8AOPostPass(scene, camera, 4, 4);
  // It would otherwise draw every transparent object twice more.
  ao.autoDetectTransparency = false;
  ao.configuration.transparencyAware = false;
  ao.configuration.halfRes = true;
  ao.setQualityMode('Low');
  ao.configuration.aoRadius = 1.4;
  ao.configuration.distanceFalloff = 1;
  ao.configuration.intensity = 2.1;
  ao.configuration.color = new THREE.Color(0.055, 0.05, 0.05);
  ao.configuration.gammaCorrection = false;

  const air = new AirPass(ctx, own);
  ctx.modules.fx?.air?.takeOver();
  air.precompile(renderer);

  const lens = new LensEffect();
  const bloom = new BloomEffect({
    blendFunction: BlendFunction.ADD, mipmapBlur: true, luminanceThreshold: 1.25, luminanceSmoothing: 0.6,
    intensity: BLOOM, radius: 0.72, levels: 7,
  });
  // Single undefined or absurdly bright pixels must not reach the blur.
  const bright = bloom.luminanceMaterial;
  bright.fragmentShader = bright.fragmentShader.replace('texture2D(inputBuffer,vUv)', 'min(max(texture2D(inputBuffer,vUv),vec4(0.0)),vec4(60.0))');
  if (!bright.fragmentShader.includes('vec4(60.0)')) console.warn('[post] bloom input is not guarded');
  const grade = new GradeEffect();
  const look = new EffectPass(camera, lens, bloom, grade);
  const smaa = new SMAAEffect({ preset: SMAAPreset.HIGH, edgeDetectionMode: EdgeDetectionMode.COLOR });
  smaa.setEdgeDetectionThreshold(0.07);
  const finish = new EffectPass(camera, smaa);
  // The colours are display-encoded already.
  finish.encodeOutput = false;

  const passes = [main, ao, air, look, finish];
  for (const pass of passes) composer.addPass(pass);

  // Only the world itself is drawn with several samples per pixel. The passes swap
  // between the composer's two buffers, so the graded picture gets one of its own: eight
  // bits are enough by then, and nothing is ever drawn back into the multisampled one.
  const samples = Number(params?.get('msaa') ?? (quality.detail >= 3 ? 4 : 2));
  composer.inputBuffer.samples = samples;
  const graded = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, generateMipmaps: false });
  graded.texture.name = 'graded';
  const drawFinish = finish.render.bind(finish);
  finish.render = (r, input, output, ...rest) => drawFinish(r, graded, output, ...rest);

  // What the air pass has drawn this frame, handed on just before it is used.
  const drawLook = look.render.bind(look);
  look.render = (r, input, output, ...rest) => {
    const u = lens.uniforms;
    u.get('uNearFar').value.set(camera.near, camera.far);
    u.get('uHaze').value = air.hazeLive ? 1 : 0;
    u.get('tHaze').value = air.hazeTarget.texture;
    const { shafts } = air;
    if (shafts?.live) u.get('uShafts').value.set(1 / shafts.target.width, 1 / shafts.target.height);
    else u.get('uShafts').value.set(0, 0);
    u.get('tShafts').value = shafts?.target.texture ?? null;
    drawLook(r, input, graded, ...rest);
  };

  const timer = createGpuTimer(renderer);
  const profiling = params?.get('profile') === '1';
  const names = ['scene', 'ao', 'air', 'look', 'smaa'];
  passes.forEach((pass, i) => {
    const draw = pass.render.bind(pass);
    pass.render = (...args) => {
      if (post.profiling) timer.begin(names[i]);
      draw(...args);
      if (post.profiling) timer.end();
    };
  });

  const size = new THREE.Vector2();
  let part = null; // size of one view in CSS pixels, while there are several
  function applyScale() {
    if (part) size.set(part.width, part.height).multiplyScalar(renderer.getPixelRatio());
    else renderer.getDrawingBufferSize(size);
    const w = Math.max(2, Math.floor((size.x * governor.scale) / 2) * 2);
    const h = Math.max(2, Math.floor((size.y * governor.scale) / 2) * 2);
    composer.inputBuffer.setSize(w, h);
    composer.outputBuffer.setSize(w, h);
    graded.setSize(w, h);
    composer.depthRenderTarget?.setSize(w, h);
    for (const pass of composer.passes) pass.setSize(w, h);
  }
  const governor = createGovernor(timer, applyScale);
  if (params?.has('scale')) governor.enabled = false;
  let paused = false;
  bus.on('pause', ({ on }) => { paused = on; });

  const _ahead = new THREE.Vector3(), _turn = new THREE.Matrix4(), _back = new THREE.Quaternion(), _level = [0, 0, 0, 0];
  // The car's box, wheels and wing included. What the road does under it is added below.
  const fit = () => {
    lens.uniforms.get('uCarMid').value.set(0, 0.55, (CAR.frontAxleZ + CAR.frontOverhang + CAR.rearAxleZ - CAR.rearOverhang) / 2);
    lens.uniforms.get('uCarHalf').value.set(CAR.width / 2 + 0.05, 0.76, CAR.length / 2 + 0.05);
  };
  fit();
  bus.on('car', fit);
  let warm = 0, chosen = BLURS[params?.get('blur')] ?? BLURS.short;

  function aim() {
    const state = ctx.modules.vehicle?.state ?? post.state;
    const u = lens.uniforms;
    const speed = state?.velocity ? state.velocity.length() : 0;
    // Metres travelled while the shutter is open. Short on purpose: the roadside
    // has to stay readable at speed.
    let blur = speed * chosen.shutter * smoothstep(chosen.from, chosen.from + 32, speed);
    // Run the blur once at a strength nobody sees, so its first real use is not a hitch.
    if (warm < 3 && state?.velocity) { warm++; blur = Math.max(blur, 0.02); }
    u.get('uBlur').value.set(blur, chosen.cap, chosen.upright);
    if (blur <= 0) return;
    // Blur away from where the car is heading, not from the middle of the picture.
    _ahead.copy(state.velocity).normalize().multiplyScalar(80).add(camera.position).project(camera);
    const forward = _ahead.z < 1 && Math.abs(_ahead.x) < 1.2 && Math.abs(_ahead.y) < 1.2;
    u.get('uCentre').value.set(forward ? _ahead.x * 0.5 + 0.5 : 0.5, forward ? _ahead.y * 0.5 + 0.5 : 0.5);
    // View rays with a depth of one metre, turned into the car's axes.
    _back.copy(state.quaternion).invert();
    u.get('uCarEye').value.copy(camera.position).sub(state.position).applyQuaternion(_back);
    _turn.makeRotationFromQuaternion(_back).multiply(camera.matrixWorld).setPosition(0, 0, 0);
    // The body squats and rolls over its wheels, so ask the wheels where the road is.
    const w = state.wheels, road = u.get('uRoad').value;
    if (w?.length === 4 && w.every((wheel) => wheel.contact)) {
      for (let i = 0; i < 4; i++) _level[i] = _ahead.copy(w[i].point).sub(state.position).applyQuaternion(_back).y;
      road.set((_level[0] + _level[1] + _level[2] + _level[3]) / 4, (_level[0] + _level[1] - _level[2] - _level[3]) / 2 / CAR.wheelbase, (_level[0] + _level[2] - _level[1] - _level[3]) / 2 / CAR.trackFront);
    } else road.set(0, 0, 0);
    const e = camera.projectionMatrix.elements;
    const right = u.get('uCarRight').value.set(2 / e[0], 0, 0), up = u.get('uCarUp').value.set(0, 2 / e[5], 0);
    u.get('uCarRay').value.set((e[8] - 1) / e[0], (e[9] - 1) / e[5], -1).applyMatrix4(_turn);
    right.applyMatrix4(_turn);
    up.applyMatrix4(_turn);
  }

  const post = {
    composer, passes: { main, ao, air, look, finish }, shafts: air.shafts, effects: { lens, bloom, grade, smaa },
    governor, timer, profiling,
    get eye() { return sight.eye; },
    // Several views in one frame: each lends itself a sight, says so before it is drawn,
    // and all have the same size. split(null) is back to one view that fills the canvas.
    lend: () => createSight(ctx),
    use(next = own) {
      sight = air.sight = next;
      // Its mirror picture has to fit, and the harbour in this view shows that one.
      const { width, height } = own.mirror;
      if (next.mirror.width !== width || next.mirror.height !== height) { next.mirror.setSize(width, height); next.mirrorReady = false; }
      const u = ctx.modules.sea?.uniforms;
      if (u?.tMirror) { u.tMirror.value = next.mirror.texture; u.uMirrorMatrix.value.copy(next.mirrorMatrix); }
    },
    split(views) {
      part = views;
      governor.share(views?.count ?? 1);
      post.use();
      applyScale();
    },
    fit,
    // Test aid: the average brightness being followed, in stops.
    meter() {
      const out = new Uint16Array(4);
      renderer.readRenderTargetPixels(sight.meter, 0, 0, 1, 1, out);
      return THREE.DataUtils.fromHalfFloat(out[0]);
    },
    // Speed blur: 'off', 'short' or 'long'.
    setBlur(name) { chosen = BLURS[name] ?? BLURS.short; },
    get blur() { return Object.keys(BLURS).find((name) => BLURS[name] === chosen); },
    // Test aid: a vehicle state to use when there is no vehicle module.
    state: null,

    // `pace`: the frame time to judge the load by; 0 for the further views of a frame.
    render(dt, pace = paused ? 0 : dt) {
      const { eye } = sight;
      eye.update(dt);
      grade.uniforms.get('uExposure').value = eye.exposure;
      grade.uniforms.get('uSteady').value = eye.target;
      grade.uniforms.get('tMeter').value = sight.meter.texture;
      bloom.intensity = BLOOM * (1 + 1.6 * eye.glare);
      renderer.toneMapping = THREE.NoToneMapping;
      aim();
      timer.poll((label, ms) => {
        if (label === 'frame') governor.gpu = governor.gpu ? governor.gpu * 0.85 + ms * 0.15 : ms;
      });
      governor.update(pace);
      if (!post.profiling) timer.begin('frame');
      if (first) {
        const { fx, sky } = ctx.modules;
        first = false;
        air.always = true;
        withEverything([scene, fx?.air?.scene, fx?.air?.hazeScene], () => composer.render(dt));
        air.always = false;
        // That left single triangles in the shadows.
        sky?.shadow?.renew?.();
      } else composer.render(dt);
      if (!post.profiling) timer.end();
    },

    // main.js has just set the canvas size and pixel ratio.
    resize() { applyScale(); },

    dispose() { composer.dispose(); graded.dispose(); air.dispose(); own.dispose(); },
  };
  if (params?.has('scale')) governor.set(Math.max(0, SCALES.indexOf(Number(params.get('scale')))));
  return post;
}
