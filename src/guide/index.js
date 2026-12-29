// Coloured driving line on the road: green take it as you are, yellow lift,
// red brake hard. The colour compares the car's speed now with the speed each
// point of the road allows, in the shader, so it reacts at once.
import * as THREE from 'three';
import { clamp, damp, mod } from '../core/math.js';
import { createLine } from './line.js';

const HALF_WIDTH = 0.52;
const LIFT = 0.018;
// Share of the speed that has to go before the line turns; the HUD uses the same.
export const YELLOW = 0.03;
export const RED = 0.13;
const MODES = ['full', 'brake', 'off'];

const vertexShader = /* glsl */ `
  attribute float along;
  attribute float across;
  attribute float allowed;
  varying float vAlong;
  varying float vAcross;
  varying float vAllowed;
  void main() {
    vAlong = along;
    vAcross = across;
    vAllowed = allowed;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const fragmentShader = /* glsl */ `
  uniform float uS, uLength, uSpeed, uReach, uFade, uBrakeOnly;
  varying float vAlong;
  varying float vAcross;
  varying float vAllowed;

  void main() {
    float ahead = mod(vAlong - uS, uLength);
    if (ahead > uReach) discard;

    float over = (uSpeed - vAllowed) / max(uSpeed, 8.0);
    float lift = smoothstep(${(YELLOW * 0.4).toFixed(3)}, ${YELLOW.toFixed(3)}, over);
    float brake = smoothstep(${(RED * 0.65).toFixed(3)}, ${RED.toFixed(3)}, over);
    vec3 color = mix(vec3(0.03, 0.72, 0.16), vec3(1.0, 0.60, 0.02), lift);
    color = mix(color, vec3(1.0, 0.045, 0.02), brake);

    // Chevrons pointing down the road, 3 m apart; they blur into a band far away.
    float side = abs(vAcross);
    float phase = fract((vAlong + side * 0.62) / 3.0);
    float soft = clamp(fwidth(vAlong) / 3.0, 0.02, 0.5);
    float chevron = smoothstep(0.0, soft, phase) * (1.0 - smoothstep(0.62, 0.62 + soft, phase));
    chevron = mix(chevron, 0.62, smoothstep(0.25, 0.5, soft));
    float edge = 1.0 - smoothstep(0.80, 1.0, side);

    // Haze and the sun's sheen on the road eat the far end, so it is laid thicker.
    float far = smoothstep(30.0, 150.0, ahead);
    float alpha = edge * chevron * mix(mix(0.66, 0.90, brake), 1.0, far * 0.8);
    alpha *= smoothstep(2.5, 9.0, ahead) * (1.0 - smoothstep(uReach * 0.72, uReach, ahead));
    alpha *= mix(1.0, max(lift, brake), uBrakeOnly) * uFade;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(color * (1.0 + 0.5 * far), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createGuide(ctx) {
  const { track, bus } = ctx;
  const line = createLine(track);
  const { count, ds } = line;

  const position = new Float32Array((count + 1) * 6);
  const along = new Float32Array((count + 1) * 2);
  const across = new Float32Array((count + 1) * 2);
  const allowed = new Float32Array((count + 1) * 2);
  const index = new Uint16Array(count * 6);
  const at = {};
  for (let i = 0; i <= count; i++) {
    const s = i * ds;
    track.sample(s % track.length, at);
    for (let k = 0; k < 2; k++) {
      const v = i * 2 + k, side = k ? -1 : 1;
      const l = line.offset[i % count] + side * HALF_WIDTH;
      position[v * 3] = at.pos.x - at.right.x * l + at.up.x * LIFT;
      position[v * 3 + 1] = at.pos.y - at.right.y * l + at.up.y * LIFT;
      position[v * 3 + 2] = at.pos.z - at.right.z * l + at.up.z * LIFT;
      along[v] = s;
      across[v] = side;
    }
    if (i < count) index.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3], i * 6);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('along', new THREE.BufferAttribute(along, 1));
  geometry.setAttribute('across', new THREE.BufferAttribute(across, 1));
  geometry.setAttribute('allowed', new THREE.BufferAttribute(allowed, 1));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));

  const uniforms = {
    uS: { value: 0 }, uLength: { value: track.length }, uSpeed: { value: 0 }, uReach: { value: 90 },
    uFade: { value: 0 }, uBrakeOnly: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    name: 'driving-line',
    vertexShader, fragmentShader, uniforms,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -14,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'driving-line';
  mesh.frustumCulled = false; // the shader keeps only the stretch ahead
  mesh.renderOrder = 4;
  mesh.layers.set(1); // not in reflections
  ctx.camera.layers.enable(1);

  const publish = () => {
    for (let i = 0; i <= count; i++) allowed[i * 2] = allowed[i * 2 + 1] = line.speed[i % count];
    geometry.attributes.allowed.needsUpdate = true;
  };
  const calibrate = () => {
    const vehicle = ctx.modules?.vehicle;
    line.solve(vehicle?.limits ? (v) => vehicle.limits(v) : undefined);
    publish();
  };
  calibrate();
  bus.on('assist', calibrate);
  bus.on('car', calibrate);
  bus.on('ready', calibrate);

  let hidden = false;
  bus.on('camera', ({ mode }) => { hidden = mode === 'orbit'; });

  const advice = { level: 0, speed: 0, distance: 0 };
  const guide = {
    object3d: mesh,
    mode: 'full',
    advice,
    line,
    speedAt: line.speedAt,
    lateralAt: line.lateralAt,
    setMode(mode) {
      if (MODES.includes(mode)) guide.mode = mode;
    },
    update(dt, state) {
      if (!state) return;
      const speed = Math.max(0, state.speed);
      const s = state.trackS ?? 0;
      const show = guide.mode !== 'off' && !hidden && !state.wrongWay;
      uniforms.uFade.value = damp(uniforms.uFade.value, show ? 1 : 0, 6, dt);
      mesh.visible = uniforms.uFade.value > 0.01;
      uniforms.uBrakeOnly.value = guide.mode === 'brake' ? 1 : 0;
      uniforms.uS.value = s;
      uniforms.uSpeed.value = speed;
      // Far enough to see a full stop's worth of braking, near enough to stay calm.
      uniforms.uReach.value = clamp(70 + speed * 1.2 + (speed * speed) / 20, 90, 460);

      // What the driver has to do within the next half second.
      const here = s + 4 + speed * 0.5;
      const over = (speed - line.speedAt(here)) / Math.max(speed, 8);
      advice.level = over > RED ? 2 : over > YELLOW ? 1 : 0;
      advice.speed = line.speedAt(here);
      advice.distance = mod(here - s, track.length);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
  return guide;
}
