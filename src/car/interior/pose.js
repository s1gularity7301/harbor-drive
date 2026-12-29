// The moving pieces of the cockpit and the driver's arms. Nothing here is drawn: the
// groups only yield one matrix per rigid part, in car axes, for the vertex shader.
import * as THREE from 'three';
import { CAR } from '../../core/carSpec.js';
import { clamp, damp, smoothstep } from '../../core/math.js';
import { leverPath, selectorMatrix } from './dash.js';
import { EYE, WHEEL } from './layout.js';
import { WRIST } from './hands.js';
import { FACE } from './parts.js';

export const FLIP = new THREE.Matrix4().makeRotationY(FACE);
// Beyond this the wheel eases to a stop: a full 400 degrees would only blur.
const WHEEL_LIMIT = 1.95;
// Hands stay with the rim near the centre and let it slip through beyond this,
// so wrists and elbows never fold across the view.
const HAND_LIMIT = 0.62, HAND_EASE = 0.42;
const DIAL = { arcade: 0.6, sport: 0, sim: -0.6 };

// Order of the rigid parts in the shader. The first of each pair is on the car's right.
export const PARTS = ['cabin', 'column', 'wheel', 'paddle0', 'paddle1', 'dial', 'lever', 'throttle', 'brake', 'hand0', 'hand1', 'fore0', 'fore1', 'upper0', 'upper1'];
export const boneOf = (name) => { const i = PARTS.indexOf(name); if (i < 0) throw new Error(`no part ${name}`); return i; };

export function createPose(ctx) {
  const root = new THREE.Group(), at = {}, node = (parent, name) => { at[name] = new THREE.Group(); parent.add(at[name]); return at[name]; };
  const cabin = node(root, 'cabin'), column = node(root, 'column'), wheel = node(column, 'wheel');
  column.position.set(WHEEL.x, WHEEL.y, WHEEL.z);
  column.rotation.x = WHEEL.tilt;
  const paddles = [node(column, 'paddle0'), node(column, 'paddle1')];
  const dial = node(wheel, 'dial'), lever = node(cabin, 'lever'), throttle = node(root, 'throttle'), brake = node(root, 'brake'), grip = node(column, 'grip');
  // s = 1 is the hand on the driver's right, the car's -X side
  const arms = [1, -1].map((s, i) => ({
    hand: node(grip, `hand${i}`), fore: node(root, `fore${i}`), upper: node(root, `upper${i}`), side: -s,
    wrist: new THREE.Vector3(WRIST[0] * s, WRIST[1], WRIST[2]).applyMatrix4(FLIP), pivot: new THREE.Vector3(0.178 * s, 0.006, 0).applyMatrix4(FLIP),
  }));

  const gate = leverPath(), gateFrame = selectorMatrix(), leverPos = new THREE.Matrix4();
  const setLever = (t) => {
    const f = clamp(t, 0, 1) * (gate.length - 1), i = Math.min(gate.length - 2, Math.floor(f)), k = f - i;
    leverPos.makeTranslation(gate[i][0] + (gate[i + 1][0] - gate[i][0]) * k, gate[i][1] + (gate[i + 1][1] - gate[i][1]) * k, 0).premultiply(gateFrame);
    leverPos.decompose(lever.position, lever.quaternion, lever.scale);
  };
  let angle = 0, clock = 0, gateAt = 1, dialAt = 0;
  const flick = [0, 0];
  setLever(1);
  const settle = () => { poseArms(arms, root); root.updateMatrixWorld(true); };
  settle();
  const off = ctx.bus.on('shift', ({ from, to } = {}) => { flick[to >= from ? 0 : 1] = 1; });

  return {
    at, matrices: PARTS.map((name) => at[name].matrixWorld),
    // The dial turns about its own middle, the pedals about their hinges.
    seat({ dial: d, pivots }) {
      if (d) dial.position.copy(d);
      if (pivots?.throttle) throttle.position.set(...pivots.throttle);
      if (pivots?.brake) brake.position.set(...pivots.brake);
      settle();
    },
    update(dt, state) {
      clock += dt;
      const raw = (state?.steer ?? 0) * CAR.steeringRatio, rpm = state?.rpm ?? 0;
      angle = damp(angle, WHEEL_LIMIT * Math.tanh(raw / WHEEL_LIMIT), 16, dt);
      // Idle tremor: a tenth of a millimetre at the rim, gone once revs rise.
      const shake = rpm > 300 ? 0.0011 * (1 - smoothstep(1200, 3200, rpm)) + 0.00025 : 0;
      const tremor = shake * (Math.sin(clock * 61) + 0.6 * Math.sin(clock * 97 + 1));
      wheel.rotation.z = -angle + tremor;
      column.position.y = WHEEL.y + tremor * 0.12;
      throttle.rotation.x = -0.30 * (state?.throttle ?? 0);
      brake.rotation.x = -0.17 * (state?.brake ?? 0);
      for (let i = 0; i < 2; i++) {
        flick[i] = Math.max(0, flick[i] - dt * 6.5);
        paddles[i].rotation.y = (i ? 1 : -1) * 0.085 * Math.sin(Math.min(1, flick[i]) * Math.PI);
      }
      const held = HAND_LIMIT * Math.tanh(angle / HAND_LIMIT);
      grip.rotation.z = -held + tremor;
      for (let i = 0; i < 2; i++) {
        // The palm turns back a little on the rim to keep the wrist straight.
        const a = arms[i], c = held * HAND_EASE, { x, y } = a.pivot, cs = Math.cos(c), sn = Math.sin(c);
        a.hand.rotation.z = c;
        a.hand.position.set(x - x * cs + y * sn, y - x * sn - y * cs, -0.0022 * Math.sin(Math.min(1, flick[i]) * Math.PI));
      }
      const g = state?.gear ?? 0, vehicle = ctx.modules?.vehicle, manual = vehicle?.gearbox === 'manual';
      gateAt = damp(gateAt, g < 0 ? 0 : g === 0 ? 0.33 : manual ? 1 : 0.62, 9, dt);
      setLever(gateAt);
      dialAt = damp(dialAt, DIAL[vehicle?.assist] ?? DIAL.arcade, 9, dt);
      dial.rotation.z = -dialAt;
      settle();
    },
    dispose() { off?.(); },
  };
}

// Two-bone reach from a fixed shoulder to the wrist, elbow hanging out and down.
const W1 = new THREE.Vector3(), SH = new THREE.Vector3(), EL = new THREE.Vector3(), AX = new THREE.Vector3(), POLE = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const FORE = 0.262, UPPER = 0.29;
function poseArms(arms, root) {
  root.updateMatrixWorld(true);
  for (const a of arms) {
    W1.copy(a.wrist).applyMatrix4(a.hand.matrixWorld);
    SH.set(EYE.x + a.side * 0.185, EYE.y - 0.215, EYE.z - 0.085);
    AX.subVectors(W1, SH);
    const d = Math.min(AX.length(), FORE + UPPER - 0.004);
    AX.normalize();
    const along = (UPPER * UPPER - FORE * FORE + d * d) / (2 * d), out = Math.sqrt(Math.max(0, UPPER * UPPER - along * along));
    POLE.set(a.side * 0.42, -1, -0.12);
    POLE.addScaledVector(AX, -POLE.dot(AX)).normalize();
    EL.copy(SH).addScaledVector(AX, along).addScaledVector(POLE, out);
    a.fore.position.copy(W1);
    a.fore.quaternion.setFromUnitVectors(UP, AX.subVectors(EL, W1).normalize());
    a.fore.scale.y = EL.distanceTo(W1) / FORE;
    a.upper.position.copy(EL);
    a.upper.quaternion.setFromUnitVectors(UP, AX.subVectors(SH, EL).normalize());
  }
}
