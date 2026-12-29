// Everything on the car that moves or lights up, worked out once for all tiers: the
// matrices of the rigid parts, lamp levels, brake heat, the shadow on the ground.
import * as THREE from 'three';
import { CAR, wheelLocal } from '../../core/carSpec.js';
import { clamp, damp, smoothstep } from '../../core/math.js';
import { BONE } from './rig.js';

const TAU = Math.PI * 2, { steeringWheel: SW } = CAR;
const _m = new THREE.Matrix4(), _r = new THREE.Matrix4();

export function createMotion(ctx, rig, shadow) {
  const { bones } = rig;
  let model = null, at = [0, 1, 2, 3].map(wheelLocal);
  // 0 to 1 and above for the brake; the materials turn them into light
  const lamp = { drl: 1, low: 0, tail: 0.6, brake: 0, reverse: 0, indicatorL: 0, indicatorR: 0, discF: 0, discR: 0 };
  let lights = (ctx.daytime?.lamps ?? 0) > 0, signal = 'auto', clock = 0, hazard = 0, turn = 0, lift = 0, tilt = 0, angle = 0;
  ctx.bus?.on('action', (name) => { if (name === 'lights') lights = !lights; });

  const to = (name, value, dt, rise = 40, fall = 22) => { lamp[name] = damp(lamp[name], value, value > lamp[name] ? rise : fall, dt); };
  const lamps = (dt, state) => {
    const speed = state?.speed ?? 0, brake = state?.brake ?? 0, steer = state?.steer ?? 0;
    to('low', lights ? 1 : 0, dt);
    to('tail', lights ? 1 : 0.62, dt);
    to('brake', brake > 0.03 || state?.handbrake > 0.5 ? 1 : 0, dt);
    to('reverse', state?.gear === -1 ? 1 : 0, dt);
    // Self-cancelling indicators: slow tight turns, and a hazard flash on an emergency stop
    clock += dt;
    if (brake > 0.95 && speed > 25) hazard = 1.6;
    hazard = Math.max(0, hazard - dt);
    if (Math.abs(steer) > 0.2 && Math.abs(speed) < 8 && Math.abs(speed) > 0.5) turn = 0.9 * Math.sign(steer);
    turn = Math.sign(turn) * Math.max(0, Math.abs(turn) - dt);
    const auto = signal === 'auto', on = clock % 0.72 < 0.38 ? 1 : 0;
    const both = signal === 'hazard' || (auto && hazard > 0);
    to('indicatorL', both || signal === 'left' || (auto && turn > 0) ? on : 0, dt);
    to('indicatorR', both || signal === 'right' || (auto && turn < 0) ? on : 0, dt);
    // Discs soak up braking power and cool with airflow
    const v = Math.abs(speed), power = brake * smoothstep(8, 60, v);
    for (const [name, rate] of [['discF', 0.8], ['discR', 0.55]]) lamp[name] = damp(lamp[name], power, power > lamp[name] ? rate : 0.28 + v * 0.004, dt);
  };

  const aero = (dt, state) => {
    const speed = Math.abs(state?.speed ?? 0), brake = state?.brake ?? 0;
    const cruise = smoothstep(20, 42, speed), air = speed > 15 ? smoothstep(0.35, 0.9, brake) : 0;
    lift = damp(lift, Math.max(cruise * 0.75, air), 4.5, dt);
    tilt = damp(tilt, air, air > tilt ? 9 : 3.5, dt);
    model?.move?.(bones, lift, tilt);
  };

  const wheels = (dt, state) => {
    // As in the cockpit: beyond this the wheel eases to a stop
    angle = damp(angle, 1.95 * Math.tanh(((state?.steer ?? 0) * CAR.steeringRatio) / 1.95), 16, dt);
    for (let i = 0; i < 4; i++) {
      const w = state?.wheels?.[i], p = at[i], corner = bones[BONE.corner + i], right = i % 2;
      corner.makeRotationY(w?.steer ?? 0).setPosition(p.x, p.radius + clamp(w?.compression ?? 0, -0.12, 0.09), p.z);
      // The right-hand wheels are turned about, not mirrored, so tyre lettering reads
      const spin = ((w?.spin ?? 0) % TAU) * (right ? -1 : 1);
      bones[BONE.spin + i].copy(corner);
      if (right) bones[BONE.spin + i].multiply(_m.makeRotationY(Math.PI));
      bones[BONE.spin + i].multiply(_m.makeRotationX(spin));
    }
    bones[BONE.wheel].makeRotationX(SW.tilt).setPosition(SW.x, SW.y, SW.z).multiply(_r.makeRotationZ(-angle));
  };

  // The shadow quad lies on the ground plane through the four contact patches.
  const ground = (state) => {
    const w = state?.wheels;
    if (!w) { shadow.position.y = 0.008; return; }
    const c = (i) => clamp(w[i].compression ?? 0, -0.12, 0.1);
    let touching = 0;
    for (let i = 0; i < 4; i++) touching += w[i].contact === false ? 0 : 0.25;
    shadow.position.y = (c(0) + c(1) + c(2) + c(3)) / 4 + 0.010;
    shadow.rotation.x = -((c(0) + c(1) - c(2) - c(3)) / 2) / (at[0].z - at[2].z);
    shadow.rotation.z = (c(0) + c(2) - c(1) - c(3)) / 2 / (at[0].x + at[2].x);
    shadow.material.opacity = touching;
  };

  const motion = {
    lamp,
    // The car whose wings and wheels are moved; carSpec.js already has its measures.
    wear(next) { model = next; at = [0, 1, 2, 3].map(wheelLocal); motion.update(1, null); },
    setIndicators(mode) { signal = mode; }, // 'auto' | 'off' | 'left' | 'right' | 'hazard'
    update(dt, state) {
      lamps(dt, state);
      aero(dt, state);
      wheels(dt, state);
      ground(state);
    },
  };
  motion.update(1, null);
  return motion;
}
