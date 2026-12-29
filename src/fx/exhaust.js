import * as THREE from 'three';
import { wheelLocal } from '../core/carSpec.js';
import { clamp, damp, rng, saturate } from '../core/math.js';

const FALLBACK = [
  { position: new THREE.Vector3(0.12, 0.62, -2.2), direction: new THREE.Vector3(0, 0, -1) },
  { position: new THREE.Vector3(-0.12, 0.62, -2.2), direction: new THREE.Vector3(0, 0, -1) },
];

// Flames are marched through a small box at each pipe, so they hold up from every
// side and close by. Haze is a set of camera-facing blobs that writes screen offsets
// for the lens pass to bend the picture with.
const MOST = 4;
export function createExhaust(ctx) {
  const random = rng(37);
  // Always MOST of them in the buffers; those that this car does not have are not drawn.
  const now = () => { const given = ctx.modules?.car?.exterior?.exhausts; return given?.length ? given.slice(0, MOST) : FALLBACK; };
  let exhausts = now();
  const group = new THREE.Group();
  group.name = 'exhaust';
  // Front brake discs shimmer after hard stops.
  const discs = () => [0, 1].map((i) => { const w = wheelLocal(i); return [w.x * 0.95, 0.36, w.z]; });

  const quad = (count) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = count;
    return g;
  };
  const instanced = (g, name, array, size) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(array), size));

  const box = new THREE.BoxGeometry(2, 2, 2);
  const flameGeometry = new THREE.InstancedBufferGeometry();
  flameGeometry.setAttribute('position', box.attributes.position);
  flameGeometry.setIndex(box.index);
  instanced(flameGeometry, 'iBase', new Float32Array(MOST * 4), 4);
  instanced(flameGeometry, 'iAxis', new Float32Array(MOST * 3), 3);
  const power = new Float32Array(MOST);
  const flameUniforms = { uTime: { value: 0 }, uPower: { value: power } };
  const flame = new THREE.Mesh(flameGeometry, new THREE.ShaderMaterial({
    name: 'flame',
    uniforms: flameUniforms,
    // Fewer steps where the machine is weak; the flame is small and short.
    defines: { STEPS: [4, 7][ctx.quality.detail] ?? 14, ...(ctx.quality.detail === 0 ? { ROUGH: 1 } : {}) },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec4 iBase;
      attribute vec3 iAxis;
      uniform float uTime, uPower[${power.length}];
      varying vec3 vPoint;
      flat varying vec3 vEye;
      flat varying vec4 vJet; // half width, length, power, seed
      void main() {
        float p = uPower[int(iBase.w + 0.5)];
        float flick = 0.82 + 0.36 * fract(sin(floor(uTime * 45.0) * 12.99 + iBase.w * 78.2) * 43758.5);
        float reach = (0.20 + 0.72 * p) * flick, half_ = 0.10 + 0.14 * p;
        vec3 z = normalize(iAxis), x = normalize(cross(vec3(0.0, 1.0, 0.0), z)), y = cross(z, x);
        mat3 frame = mat3(x, y, z);
        // Jet space: z runs down the jet from the lip of the pipe, in metres.
        vPoint = vec3(position.xy * half_, (position.z * 0.5 + 0.5) * reach);
        vEye = ((inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - iBase.xyz) * frame;
        vJet = vec4(half_, reach, p, iBase.w * 17.3);
        gl_Position = p < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(iBase.xyz + frame * vPoint, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vPoint;
      flat varying vec3 vEye;
      flat varying vec4 vJet;
      uniform float uTime;
      float h(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
      float n(vec3 p) {
        vec3 i = floor(p), u = p - i; u = u * u * (3.0 - 2.0 * u);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), u.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), u.x), u.y),
          mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), u.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), u.x), u.y), u.z);
      }
      void main() {
        vec3 d = normalize(vPoint - vEye);
        vec3 lo = vec3(-vJet.x, -vJet.x, 0.0), hi = vec3(vJet.x, vJet.x, vJet.y);
        vec3 inv = 1.0 / (d + vec3(1e-5));
        vec3 far3 = max((lo - vEye) * inv, (hi - vEye) * inv);
        float t0 = length(vPoint - vEye), t1 = min(far3.x, min(far3.y, far3.z));
        float dt = max(t1 - t0, 0.0) / float(STEPS);
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 sum = vec3(0.0);
        for (int i = 0; i < STEPS; i++) {
          vec3 p = vEye + d * (t0 + (float(i) + jitter) * dt);
          float t = p.z / vJet.y;
          // Hot gas rises a little as it slows down.
          p.y -= t * t * 0.05 * vJet.z;
          vec3 q = vec3(p.xy * 30.0, p.z * 15.0 - uTime * 34.0 + vJet.w);
          #ifdef ROUGH
            float tear = n(q);
          #else
            float tear = n(q) * 0.62 + n(q * 2.3 + 9.0) * 0.38;
          #endif
          float width = (0.036 + 0.075 * sqrt(t) * (0.5 + 0.7 * vJet.z)) * (1.0 - 0.55 * t * t);
          float r = length(p.xy) / width;
          float body = smoothstep(1.0, 0.25, r + (tear - 0.42) * (0.5 + 2.0 * t));
          body *= smoothstep(1.0, 0.55, t + (tear - 0.5) * 0.9);
          if (body < 0.003) continue;
          float core = smoothstep(0.75, 0.0, r) * (1.0 - smoothstep(0.25, 0.75, t));
          // Blue where it leaves the pipe, yellow-white in the middle, orange tongues.
          vec3 hot = mix(vec3(1.0, 0.27, 0.045), vec3(1.0, 0.56, 0.16), body * (1.0 - t));
          hot = mix(hot, vec3(1.0, 0.86, 0.60) * 2.2, core * core);
          hot = mix(vec3(0.16, 0.30, 1.0) * 1.1, hot, smoothstep(0.02, 0.16, t + core * 0.10));
          sum += hot * body;
        }
        gl_FragColor = vec4(min(sum * dt * 95.0 * (0.35 + 0.8 * vJet.z), vec3(14.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  flame.frustumCulled = false;
  flame.layers.set(1);
  flame.renderOrder = 45;
  group.add(flame);

  const PLUME = 7;
  const HAZE = MOST * PLUME + 2 * 3, hazeGeometry = quad(HAZE);
  instanced(hazeGeometry, 'iBase', new Float32Array(HAZE * 4), 4);
  instanced(hazeGeometry, 'iAxis', new Float32Array(HAZE * 4), 4);
  function fit() {
    exhausts = now();
    const put = (g, name, values) => { g.attributes[name].array.set(values); g.attributes[name].needsUpdate = true; };
    flameGeometry.instanceCount = exhausts.length;
    put(flameGeometry, 'iBase', exhausts.flatMap(({ position: p }, i) => [p.x, p.y, p.z, i]));
    put(flameGeometry, 'iAxis', exhausts.flatMap(({ direction: d }) => [d.x, d.y, d.z]));
    const base = [], axis = [];
    exhausts.forEach(({ position: p, direction: d }) => {
      for (let b = 0; b < PLUME; b++) { base.push(p.x, p.y, p.z, 0); axis.push(d.x, d.y, d.z, b / PLUME); }
    });
    discs().forEach((p) => {
      for (let b = 0; b < 3; b++) { base.push(...p, 1); axis.push(0, 1, 0, b / 3); }
    });
    hazeGeometry.instanceCount = base.length / 4;
    put(hazeGeometry, 'iBase', base);
    put(hazeGeometry, 'iAxis', axis);
  }
  fit();
  const hazeUniforms = {
    uTime: { value: 0 }, uHeat: { value: new THREE.Vector2() }, uDrift: { value: 1 }, tDepth: { value: null },
    uNearFar: { value: new THREE.Vector2(0.05, 6000) }, uScreen: { value: new THREE.Vector2(1, 1) },
  };
  const haze = new THREE.Mesh(hazeGeometry, new THREE.ShaderMaterial({
    name: 'heat',
    uniforms: hazeUniforms,
    transparent: true, depthWrite: false, depthTest: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: /* glsl */`
      attribute vec4 iBase, iAxis;
      uniform float uTime, uDrift;
      uniform vec2 uHeat;
      varying vec2 vUv, vSeed;
      varying float vGain, vViewZ;
      void main() {
        bool disc = iBase.w > 0.5;
        float t = fract(iAxis.w + uTime * (disc ? 0.7 : 1.5));
        vec3 c = iBase.xyz + iAxis.xyz * t * (disc ? 0.55 : 0.5 + 0.9 * uDrift);
        c.y += disc ? 0.0 : t * t * 0.55 * (1.2 - uDrift * 0.6);
        float r = disc ? 0.16 + 0.12 * t : mix(0.10, 0.40, t);
        vec4 mv = modelViewMatrix * vec4(c, 1.0);
        vGain = (disc ? uHeat.y : uHeat.x) * smoothstep(0.0, 0.12, t) * (1.0 - t) / max(-mv.z, 0.8);
        vViewZ = -mv.z;
        mv.xy += position.xy * r;
        vUv = position.xy;
        vSeed = vec2(iAxis.w * 37.0 + iBase.x * 9.0, t * 3.0);
        gl_Position = vGain < 0.002 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv, vSeed;
      varying float vGain, vViewZ;
      uniform float uTime;
      uniform vec2 uNearFar, uScreen;
      uniform sampler2D tDepth;
      float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
        return mix(mix(h(i), h(i + vec2(1,0)), u.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), u.x), u.y); }
      void main() {
        float z = textureLod(tDepth, gl_FragCoord.xy / uScreen, 0.0).r * 2.0 - 1.0;
        float scene = 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x));
        if (scene < vViewZ) discard;
        float w = max(1.0 - dot(vUv, vUv), 0.0);
        w *= w;
        // Hot air right against a surface hardly bends it: the bumper behind the pipes
        // must not wobble, the road and the houses further back should.
        float gap = smoothstep(0.4, 5.0, scene - vViewZ);
        vec2 q = vUv * 3.2 + vSeed + vec2(0.0, -uTime * 5.0);
        vec2 bend = vec2(n(q), n(q + 31.7)) - 0.5;
        bend += 0.5 * (vec2(n(q * 2.3 + 5.0), n(q * 2.3 + 17.0)) - 0.5);
        gl_FragColor = vec4(bend * w * gap * vGain * 0.018, vViewZ * w, w);
      }`,
  }));
  haze.frustumCulled = false;

  const pops = Array.from({ length: MOST }, () => ({ start: -1, length: 0, gain: 0 }));
  let time = 0, heat = 0, brakes = 0;

  const exhaust = {
    group, haze, hazeUniforms, fit, // fit: another car
    get exhausts() { return exhausts; },
    get hazeActive() { return hazeUniforms.uHeat.value.x > 0.03 || hazeUniforms.uHeat.value.y > 0.03; },
    get firing() { return flame.visible; },

    // One to three quick pops, not quite together on the two sides.
    fire(strength = 1, count = 1) {
      for (const pop of pops) {
        pop.start = time + random() * 0.05;
        pop.length = 0.07 + 0.07 * random();
        pop.repeat = count - 1;
        pop.gain = strength * (0.75 + 0.5 * random());
      }
    },

    update(dt, state) {
      time += dt;
      let any = false;
      for (let i = 0; i < MOST; i++) {
        const pop = pops[i];
        let p = 0;
        if (pop.start >= 0 && time >= pop.start) {
          const t = (time - pop.start) / pop.length;
          if (t < 1) p = pop.gain * Math.min(t * 7, 1) * (1 - t * t);
          else if (pop.repeat > 0) {
            pop.repeat--; pop.start = time + 0.03 + random() * 0.07; pop.length = 0.05 + 0.07 * random();
            pop.gain *= 0.85;
          } else pop.start = -1;
        }
        power[i] = clamp(p, 0, 1.4);
        any ||= p > 0.01;
      }
      flame.visible = any;
      flameUniforms.uTime.value = time;
      hazeUniforms.uTime.value = time;
      if (!state) return;
      group.position.copy(state.position);
      group.quaternion.copy(state.quaternion);
      haze.position.copy(state.position);
      haze.quaternion.copy(state.quaternion);
      const speed = Math.abs(state.speed ?? 0);
      const load = state.engineLoad ?? state.throttle ?? 0;
      heat = damp(heat, saturate(0.25 + 0.5 * load + (state.rpm ?? 0) / 16000), 0.8, dt);
      // Heat goes in with braking power and leaves slowly, faster in a strong airflow.
      brakes = saturate(brakes + dt * (state.brake ?? 0) * speed * 0.012 - dt * brakes * (0.10 + speed * 0.004));
      hazeUniforms.uHeat.value.set(heat * (1 - 0.6 * saturate(speed / 70)), saturate(brakes * 1.6 - 0.5) * (1 - saturate(speed / 25)));
      hazeUniforms.uDrift.value = saturate(speed / 30);
    },
    clear() { brakes = 0; for (const pop of pops) pop.start = -1; },
    dispose() {
      flameGeometry.dispose(); hazeGeometry.dispose(); flame.material.dispose(); haze.material.dispose();
    },
  };
  return exhaust;
}
