import * as THREE from 'three';
import { rng, saturate } from '../core/math.js';

// Motes in the air, invisible until speed draws them out into faint lines.
// Entirely on the GPU: a fixed box of points that wraps around the camera.
export function createStreaks(ctx, count = 220) {
  const random = rng(5);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();
  geometry.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;
  const uniforms = { uVelocity: { value: new THREE.Vector3() }, uGain: { value: 0 } };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    name: 'streaks', uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute vec4 iSeed;
      uniform vec3 uVelocity;
      uniform float uGain;
      varying vec2 vUv;
      varying float vA;
      void main() {
        const vec3 box = vec3(48.0, 3.6, 48.0);
        vec3 p = mod(iSeed.xyz * box - cameraPosition, box) - box * 0.5;
        p.y += 0.4;
        vec3 tail = p - uVelocity * 0.030;
        vec3 a = mat3(viewMatrix) * p, b = mat3(viewMatrix) * tail;
        vec3 m = mix(a, b, position.y);
        vec2 dir = normalize(a.xy / max(-a.z, 0.2) - b.xy / max(-b.z, 0.2) + 1e-5);
        m.xy += vec2(-dir.y, dir.x) * position.x * (0.0025 + 0.0011 * -m.z);
        float off = length(p.xz - normalize(uVelocity.xz + 1e-4) * dot(p.xz, normalize(uVelocity.xz + 1e-4)));
        vA = uGain * (0.4 + 0.6 * iSeed.w) * smoothstep(2.0, 5.0, off) * (1.0 - smoothstep(16.0, 27.0, length(p))) * step(2.5, -max(a.z, b.z));
        vUv = position.xy;
        gl_Position = vA < 0.002 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * vec4(m, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      varying float vA;
      void main() {
        float k = (1.0 - vUv.x * vUv.x) * sin(vUv.y * 3.14159) * vA;
        gl_FragColor = vec4(vec3(1.0, 0.95, 0.86) * k, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.name = 'streaks';
  mesh.frustumCulled = false;
  mesh.layers.set(1);
  mesh.renderOrder = 46;
  mesh.visible = false;
  return {
    mesh,
    update(state, sheltered = 0, force = false) {
      const speed = state ? state.velocity.length() : 0;
      const gain = saturate((speed - 40) / 40) * 0.16 * (1 - sheltered);
      mesh.visible = gain > 0.001 || force;
      if (mesh.visible && state) { uniforms.uGain.value = gain; uniforms.uVelocity.value.copy(state.velocity); }
    },
    dispose() { geometry.dispose(); mesh.material.dispose(); },
  };
}
