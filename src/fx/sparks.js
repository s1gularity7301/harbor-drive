import * as THREE from 'three';
import { atmosphereGLSL } from './atmosphere.js';
import { rng } from '../core/math.js';

const CAPACITY = 384;
const STRIDE = 12;

// Hot metal sparks and flung bits of turf or gravel. Both are stretched quads in
// one draw: sparks add light above 1 for the bloom, debris is lit and opaque.
export function createSparks(ctx) {
  const { sun, camera } = ctx;
  const cap = ctx.quality.detail === 0 ? 60 : Math.round(CAPACITY * Math.max(ctx.quality.smoke, 0.4));
  const random = rng(911);
  const px = new Float32Array(cap), py = new Float32Array(cap), pz = new Float32Array(cap);
  const vx = new Float32Array(cap), vy = new Float32Array(cap), vz = new Float32Array(cap);
  const age = new Float32Array(cap).fill(1), life = new Float32Array(cap), ground = new Float32Array(cap);
  const width = new Float32Array(cap), kind = new Uint8Array(cap), shade = new Float32Array(cap);
  const data = new Float32Array(cap * STRIDE);
  let cursor = 0, live = 0;

  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE);
  buffer.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('iHead', new THREE.InterleavedBufferAttribute(buffer, 4, 0));
  geometry.setAttribute('iTail', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
  geometry.setAttribute('iLook', new THREE.InterleavedBufferAttribute(buffer, 4, 8));
  geometry.instanceCount = 0;

  const material = new THREE.ShaderMaterial({
    name: 'sparks',
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uPixel: { value: 0.001 } },
    vertexShader: /* glsl */`
      attribute vec4 iHead, iTail, iLook;
      uniform float uPixel;
      varying vec2 vUv;
      varying vec4 vLook;
      varying float vThin;
      void main() {
        vec3 a = (viewMatrix * vec4(iHead.xyz, 1.0)).xyz, b = (viewMatrix * vec4(iTail.xyz, 1.0)).xyz;
        vec3 mid = mix(a, b, position.y);
        vec2 dir = a.xy / max(-a.z, 0.1) - b.xy / max(-b.z, 0.1);
        float len = length(dir);
        dir = len > 1e-5 ? dir / len : vec2(0.0, 1.0);
        // Never thinner than a pixel; dim it instead, so it does not flicker.
        float least = -mid.z * uPixel * 1.1;
        float w = max(iHead.w, least);
        vThin = min(iHead.w / w, 1.0);
        mid.xy += vec2(-dir.y, dir.x) * position.x * w + dir * (position.y < 0.5 ? w : -w);
        vUv = position.xy;
        vLook = iLook;
        gl_Position = projectionMatrix * vec4(mid, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      varying vec4 vLook;
      varying float vThin;
      ${atmosphereGLSL(sun.direction)}
      void main() {
        float across = 1.0 - vUv.x * vUv.x;
        if (vLook.a < 0.5) {
          float along = 1.0 - vUv.y;
          float k = across * along * along * vThin;
          gl_FragColor = vec4(vLook.rgb * k, 0.0);
        } else {
          float x = abs(vUv.x), y = abs(vUv.y - 0.5) * 2.0;
          if (x * x + y * y * y > 0.9) discard;
          gl_FragColor = vec4(vLook.rgb, 1.0);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sparks';
  mesh.frustumCulled = false;
  mesh.layers.set(1);
  mesh.renderOrder = 40;

  function put(x, y, z, ux, uy, uz, floor, seconds, w, type, tone) {
    const i = cursor;
    cursor = (cursor + 1) % cap;
    px[i] = x; py[i] = y; pz[i] = z; vx[i] = ux; vy[i] = uy; vz[i] = uz;
    ground[i] = floor; age[i] = 0; life[i] = seconds; width[i] = w; kind[i] = type; shade[i] = tone;
  }

  return {
    mesh,
    get live() { return live; },
    // Sparks along a direction (unit) at the given speed.
    spark(x, y, z, dx, dy, dz, speed, floor) {
      const s = speed * (0.35 + 0.8 * random());
      // Most leave in a tight sheet along the scrape, a few scatter.
      const wide = 0.10 + 0.40 * random() ** 3;
      put(x, y, z,
        (dx + (random() - 0.5) * wide * 2) * s, (dy + (random() - 0.35) * wide * 0.8) * s + 0.4 + 3.2 * random() * random(), (dz + (random() - 0.5) * wide * 2) * s,
        floor, 0.25 + 0.75 * random() * random() + 0.1, 0.0028 + 0.0040 * random() * random(), 0, 0.35 + 1.1 * random() * random());
    },
    // type 1 turf, 2 gravel.
    chunk(x, y, z, ux, uy, uz, type) {
      put(x, y, z, ux, uy, uz, y, 0.7 + 0.8 * random(), type === 1 ? 0.010 + 0.022 * random() : 0.006 + 0.012 * random(), type, 0.6 + 0.8 * random());
    },
    update(dt, state) {
      const bounce = 0.32, v = state?.velocity, cx = v ? v.x : 0, cy = v ? v.y : 0, cz = v ? v.z : 0;
      live = 0;
      for (let i = 0, o = 0; i < cap; i++) {
        if (age[i] >= life[i]) continue;
        age[i] += dt;
        if (age[i] >= life[i]) continue;
        const hot = kind[i] === 0;
        const drag = Math.exp(-dt * (hot ? 1.6 : 0.5));
        vx[i] *= drag; vz[i] *= drag; vy[i] = vy[i] * drag - 9.81 * dt;
        px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
        if (py[i] < ground[i] + 0.01 && vy[i] < 0) {
          py[i] = ground[i] + 0.01;
          vy[i] *= -bounce; vx[i] *= 0.6; vz[i] *= 0.6;
        }
        const t = age[i] / life[i];
        // Exposure streak of a 1/70 s shutter, as seen by a camera that keeps up with the car.
        const trail = hot ? 0.014 : 0.004;
        const mx = hot ? cx : 0, my = hot ? cy : 0, mz = hot ? cz : 0;
        data[o] = px[i]; data[o + 1] = py[i]; data[o + 2] = pz[i]; data[o + 3] = width[i] * (hot ? 1 - t * 0.5 : 1);
        data[o + 4] = px[i] - (vx[i] - mx) * trail; data[o + 5] = py[i] - (vy[i] - my) * trail; data[o + 6] = pz[i] - (vz[i] - mz) * trail; data[o + 7] = 0;
        if (hot) {
          // Cools from yellow-white to dull orange.
          const heat = (1 - t) * (1 - t) * 26 * shade[i];
          data[o + 8] = heat; data[o + 9] = heat * (0.62 - 0.36 * t); data[o + 10] = heat * (0.26 - 0.24 * t); data[o + 11] = 0;
        } else {
          const turf = kind[i] === 1;
          data[o + 8] = (turf ? 0.055 : 0.21) * shade[i]; data[o + 9] = (turf ? 0.075 : 0.19) * shade[i];
          data[o + 10] = (turf ? 0.028 : 0.16) * shade[i]; data[o + 11] = 1;
        }
        o += STRIDE;
        live++;
      }
      geometry.instanceCount = live;
      mesh.visible = live > 0;
      if (live) buffer.needsUpdate = true;
      material.uniforms.uPixel.value = 1 / (camera.projectionMatrix.elements[5] * 540);
    },
    clear() { age.fill(1); life.fill(0); },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
