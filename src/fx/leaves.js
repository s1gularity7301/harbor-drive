import * as THREE from 'three';
import { liteMaterial } from './lite.js';
import { clamp, rng, saturate, smoothstep } from '../core/math.js';

const STRIDE = 12;
// Where leaves lie on the course: from, to, how many, what.
const RED = 0, GREEN = 1, PINE = 2;
const PLACES = [
  [1070, 1190, 0.9, RED], [1292, 1400, 0.45, RED], [1562, 1770, 0.45, RED], [1890, 2460, 1, RED],
  [2772, 3060, 0.35, GREEN], [3180, 3930, 0.45, GREEN], [4320, 4460, 1, PINE],
];
const COLOURS = [
  [[0.44, 0.060, 0.022], [0.52, 0.17, 0.030], [0.60, 0.36, 0.055], [0.23, 0.115, 0.050]],
  [[0.20, 0.23, 0.050], [0.42, 0.31, 0.070], [0.21, 0.115, 0.052], [0.11, 0.17, 0.040]],
  [[0.27, 0.150, 0.060], [0.20, 0.105, 0.045], [0.32, 0.190, 0.080], [0.16, 0.150, 0.050]],
];
const FROM = 19, FULL = 36; // m/s: the car starts to lift them, and lifts all it will

// Fallen leaves and pine needles whirled up behind the car. One instanced draw of
// small folded leaves, moved on the CPU.
export function createLeaves(ctx) {
  const cap = [30, 80][ctx.quality.detail] ?? 170;
  const random = rng(271);
  const px = new Float32Array(cap), py = new Float32Array(cap), pz = new Float32Array(cap);
  const vx = new Float32Array(cap), vy = new Float32Array(cap), vz = new Float32Array(cap);
  const age = new Float32Array(cap).fill(1), life = new Float32Array(cap).fill(1), ground = new Float32Array(cap);
  const turn = new Float32Array(cap), tilt = new Float32Array(cap), roll = new Float32Array(cap);
  const spin = new Float32Array(cap), size = new Float32Array(cap), slim = new Float32Array(cap), phase = new Float32Array(cap);
  const colour = new Float32Array(cap * 3);
  const data = new Float32Array(cap * STRIDE);
  let cursor = 0, live = 0, debt = 0, time = 0;

  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE);
  buffer.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.InstancedBufferGeometry();
  // An oval in four triangles, folded along the rib.
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0, 0, -1, 0, 0, 1, -0.5, 0.16, -0.25, -0.42, 0.16, 0.35, 0.5, 0.16, -0.25, 0.42, 0.16, 0.35,
  ]), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([
    0, 1, 0, 0, 1, 0, 0.4, 0.9, 0, 0.4, 0.9, 0, -0.4, 0.9, 0, -0.4, 0.9, 0,
  ]), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3, 0, 4, 1, 1, 4, 5]);
  geometry.setAttribute('iAt', new THREE.InterleavedBufferAttribute(buffer, 4, 0));
  geometry.setAttribute('iTurn', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
  geometry.setAttribute('iLeaf', new THREE.InterleavedBufferAttribute(buffer, 4, 8));
  geometry.instanceCount = 0;

  const material = liteMaterial(ctx, {
    name: 'leaves', moving: true, side: THREE.DoubleSide,
    pars: /* glsl */`
      attribute vec4 iAt, iTurn, iLeaf;
      vec3 turned(vec3 v) {
        vec3 s = sin(iTurn.xyz), c = cos(iTurn.xyz);
        v.xy = mat2(c.z, s.z, -s.z, c.z) * v.xy;
        v.yz = mat2(c.y, s.y, -s.y, c.y) * v.yz;
        v.xz = mat2(c.x, s.x, -s.x, c.x) * v.xz;
        return v;
      }`,
    vertex: /* glsl */`
      // Gone before it could cover the lens.
      float clear = smoothstep(0.9, 2.8, distance(cameraPosition, iAt.xyz));
      at = iAt.xyz + turned(position * vec3(iTurn.w, iTurn.w, 1.0) * (iAt.w * clear));
      facing = turned(normal);
      tint = iLeaf.rgb;`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'leaves';
  mesh.frustumCulled = false;
  mesh.layers.set(1);
  mesh.visible = false;

  let kind = RED;
  function amountAt(s) {
    let most = 0;
    for (const [from, to, amount, what] of PLACES) {
      const a = amount * smoothstep(from - 8, from + 8, s) * (1 - smoothstep(to - 8, to + 8, s));
      if (a > most) { most = a; kind = what; }
    }
    return most;
  }

  const _side = new THREE.Vector3(), _back = new THREE.Vector3();
  function start(state, speed, step) {
    const i = cursor, { position, velocity } = state;
    cursor = (cursor + 1) % cap;
    // Most swirl in the dead air behind the tail and come along for a while. The rest
    // are pushed aside by the nose and pass on either side.
    const tail = random() < 0.68, hand = random() < 0.5 ? -1 : 1;
    const across = tail ? (random() - 0.5) * 2.2 : hand * (1.05 + 0.5 * random());
    const along = tail ? 2.3 + random() * (0.8 + step) : -1.8 + random() * 2.5;
    px[i] = position.x + _side.x * across + _back.x * along;
    pz[i] = position.z + _side.z * across + _back.z * along;
    ground[i] = position.y + _back.y * along;
    py[i] = ground[i] + 0.05 + 0.25 * random();
    const pull = tail ? 0.97 - 0.40 * random() * random() : 0.30 + 0.35 * random();
    const out = tail ? (random() - 0.5) * 3.2 : hand * (1.4 + 2.4 * random());
    vx[i] = velocity.x * pull + _side.x * out;
    vz[i] = velocity.z * pull + _side.z * out;
    vy[i] = (1.6 + 3.4 * random() * random()) * clamp(speed / 34, 0.6, 1.4);
    age[i] = 0; life[i] = tail ? 1.3 + 1.1 * random() : 1.8 + 1.2 * random();
    turn[i] = random() * 6.28; tilt[i] = random() * 6.28; roll[i] = random() * 6.28;
    spin[i] = (7 + 9 * random()) * (random() < 0.5 ? -1 : 1);
    phase[i] = random() * 6.28;
    const needle = kind === PINE;
    size[i] = needle ? 0.07 + 0.04 * random() : 0.044 + 0.038 * random();
    slim[i] = needle ? 0.10 : 0.85 + 0.5 * random();
    const c = COLOURS[kind][Math.floor(random() * 4)], tone = 0.5 + 0.55 * random();
    for (let k = 0; k < 3; k++) colour[i * 3 + k] = c[k] * tone;
  }

  return {
    mesh,
    get live() { return live; },

    update(dt, state) {
      if (!(dt > 0)) return;
      time += dt;
      const speed = state?.velocity ? state.velocity.length() : 0;
      if (speed > FROM && Number.isFinite(state.trackS)) {
        const amount = amountAt(state.trackS) * smoothstep(FROM, FULL, speed);
        debt = Math.min(debt + dt * amount * (cap / 1.9) * (0.75 + 0.5 * Math.sin(time * 5.1) * Math.sin(time * 1.7)), 12);
        if (debt >= 1) {
          _back.set(0, 0, -1).applyQuaternion(state.quaternion);
          _side.set(1, 0, 0).applyQuaternion(state.quaternion);
          for (; debt >= 1; debt -= 1) start(state, speed, speed * dt);
        }
      }
      live = 0;
      const drag = Math.exp(-dt * 1.7), slip = Math.exp(-dt * 0.55), fall = 1 - Math.exp(-dt * 2.6);
      for (let i = 0, o = 0; i < cap; i++) {
        if (age[i] >= life[i]) continue;
        age[i] += dt;
        if (age[i] >= life[i]) continue;
        const down = py[i] <= ground[i] + 0.012;
        if (down) {
          // Slides a little and lies flat.
          const rub = Math.exp(-dt * 7);
          py[i] = ground[i] + 0.012; vx[i] *= rub; vz[i] *= rub; vy[i] = 0;
          tilt[i] = roll[i] = 0.12;
        } else {
          // In the car's lee for the first moments, in still air after that.
          const w = phase[i] + time * 4.3, k = age[i] < 0.7 ? slip : drag;
          vx[i] = (vx[i] - 1.2) * k + 1.2 + Math.sin(w) * 5 * dt;
          vz[i] = (vz[i] + 0.6) * k - 0.6 + Math.cos(w * 1.13) * 5 * dt;
          // Leaves fall no faster than about one and a half metres a second.
          vy[i] += ((age[i] < 0.5 ? -0.3 : -1.45) - vy[i]) * fall;
          turn[i] += spin[i] * 0.35 * dt; tilt[i] += spin[i] * dt; roll[i] += spin[i] * 0.6 * dt;
        }
        px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
        const fade = saturate((life[i] - age[i]) * 3) * saturate(age[i] * 12);
        data[o] = px[i]; data[o + 1] = py[i]; data[o + 2] = pz[i]; data[o + 3] = size[i] * fade;
        data[o + 4] = turn[i]; data[o + 5] = tilt[i]; data[o + 6] = roll[i]; data[o + 7] = slim[i];
        data[o + 8] = colour[i * 3]; data[o + 9] = colour[i * 3 + 1]; data[o + 10] = colour[i * 3 + 2];
        o += STRIDE; live++;
      }
      geometry.instanceCount = live;
      mesh.visible = live > 0;
      if (live) buffer.needsUpdate = true;
    },

    // One leaf out of sight, so that the shader is compiled before it is needed.
    warm(x, y, z) {
      px[0] = x; py[0] = y - 3; pz[0] = z; age[0] = 0; life[0] = 0.1; size[0] = 0.01;
    },
    clear() { age.fill(1); life.fill(1); live = 0; geometry.instanceCount = 0; mesh.visible = false; },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
