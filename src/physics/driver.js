// Turns raw input into a road-wheel angle, and decides what the stability systems do.
import { CAR } from '../core/carSpec.js';
import { approach, clamp, damp, lerp, saturate, smoothstep } from '../core/math.js';
import { AXLES, BODY, DEG, G, GRIP } from './config.js';
import { createHands, KEY_FEELS, turnHands } from './keys.js';
import { TYRES, peakSlipAngle } from './tyre.js';

const LOCK = CAR.maxSteer;
const STEER_SPEED = 3.5; // rad/s at the road wheels, the fastest pair of hands
const DRIFT_TOP = 48; // m/s
const DRIFT = { tidy: 9 * DEG, neutral: 20 * DEG, wide: 31 * DEG, gain: 2.5, damp: 12000, most: 12000 };

export function createDriver() {
  const d = {
    steer: 0, rear: 0, wish: 0, // wish: what the steering asks for, -1..1, + = left
    yawRef: 0, drift: 0, slip: 0, drifting: false,
    yawMoment: 0, vectoring: 0, slipTarget: 0, slipTargetRear: 0, throttleCut: 0,
    brakes: [0, 0, 0, 0], // stability braking per wheel, N m
  };
  const hands = createHands();
  let u = 0, limit = LOCK, idle = 0;

  // c: {input, vx, vy, yaw, pathRate (turn rate of the velocity), grounded, mu, corner, frontLoad, handbrake, throttle, preset, keyFeel}
  d.update = (dt, c) => {
    const { vx, vy, yaw, preset } = c;
    const analog = c.input.analog;
    const set = c.input.wheel ? preset.wheel : analog ? preset.gamepad : preset.keyboard;
    const speed = Math.hypot(vx, vy);
    const forward = Math.max(vx, 3);
    const beta = vx > -2 ? Math.atan2(vy, forward) : 0; // + = travelling left of the nose
    const travel = vx > -2 ? Math.atan2(vy + BODY.a * yaw, forward) : 0; // same, at the front axle
    const size = Math.abs(beta);
    const swift = saturate((speed - 35) / 35); // 125 to 250 km/h: calmer
    d.slip = beta;

    let want = clamp(c.input.steer, -1, 1);
    d.wish = want;
    if (analog) want *= Math.abs(want) ** set.soften;
    const countering = want * beta > 0 && size > 4 * DEG;
    if (analog) {
      u = damp(u, want, 1 / (Math.abs(want) < Math.abs(u) ? set.tauReturn : set.tau), dt);
    } else {
      u = damp(u, turnHands(hands, want, set, speed, countering, dt * KEY_FEELS[c.keyFeel]), countering ? 60 : set.round, dt);
    }

    // Full input asks for the front tyres' best slip angle, measured from where the
    // front axle is actually going. That holds peak grip through a corner, gives
    // extra lock for catching a slide, and equals the research's limit in a steady turn.
    const peak = Math.min(12 * DEG, Math.atan(peakSlipAngle(TYRES[0], Math.max(1500, c.frontLoad), 1)));
    const geometric = Math.atan((CAR.wheelbase * 13) / Math.max(1, vx * vx));
    const blend = smoothstep(5, 14, speed);
    const along = Math.max(-0.75 * set.kAlpha * peak, travel * Math.sign(u || want));
    const target = Math.min(LOCK, set.kAlpha * peak + lerp(Math.min(LOCK, geometric), along, blend));
    limit = damp(limit, target, 14, dt);

    // Help into opposite lock. Turning in needs some body slip, so the help
    // starts later when the driver is steering the other way on purpose.
    const dead = u * beta < 0 ? 6 * DEG : 2 * DEG;
    const help = set.countersteer * smoothstep(5, 12, speed) * Math.sign(beta) * Math.max(0, size - dead);

    // The driver asks for a rate of turn, not for an angle: enough front slip for that
    // much force (the first degrees bring most of the grip, hence the curve), measured
    // from where the front axle is going, corrected by how the car really turns.
    // It is never more than the front tyres can use, so too much speed washes wide.
    // All of this stands down in a slide, and by half under the handbrake, which asks for one:
    // in full a long pull turns the car too far, not at all and a short one hardly starts it.
    const settled = (1 - smoothstep(5 * DEG, 10 * DEG, size)) * (1 - 0.5 * saturate(c.handbrake));
    const most = set.kAlpha * peak;
    const turn = (u * c.mu * c.corner * (GRIP.base + GRIP.aero * vx * vx)) / forward;
    const slip = u * (set.curve + (1 - set.curve) * u * u) * most + set.yawHold * (turn - yaw);
    const follow = clamp(travel, -8 * DEG, 8 * DEG) * lerp(Math.abs(u), 1, set.align);
    const held = clamp(slip, -most, most) + follow;
    let goal = lerp(u * limit, held, vx > 0 && c.grounded ? blend * settled : 0);
    goal = clamp(goal + help, -LOCK, LOCK);
    d.steer = approach(d.steer, goal, STEER_SPEED * dt);

    // At speed the rear axle steers a little with the front one, so the car takes a
    // bend by leaning on all four tyres at once instead of swinging its tail out first.
    // It fades away in a slide, where the driver wants the tail to move.
    d.rear = approach(d.rear, u * lerp(set.rearSteer[0], set.rearSteer[1], swift) * smoothstep(8, 40, speed) * settled, dt);

    // Reference yaw rate from the steering, within what the tyres can hold.
    const grip = (0.95 * c.mu * 1.35 * c.corner * G) / Math.max(Math.abs(vx), 5);
    d.yawRef = clamp((vx * d.steer) / (CAR.wheelbase * (1 + (vx / 45) ** 2)), -grip, grip);

    const active = c.grounded && vx > 4;
    const free = c.handbrake > 0.1 ? 0 : 1;
    d.drift = active ? smoothstep(5 * DEG, 15 * DEG, size) : 0;

    // A drift is something the driver starts, with the handbrake or a big slide,
    // and keeps alive with the throttle. Fast corners never turn into one.
    idle = c.throttle > 0.3 ? 0 : idle + dt;
    if (!active || size < 6 * DEG || speed > DRIFT_TOP || (idle > 0.5 && free)) d.drifting = false;
    else if (size > (free ? 15 : 9) * DEG && speed > 6) d.drifting = true;

    if (d.drifting && c.throttle > 0.3 && free && preset.driftHold) {
      // Hold the angle the steering asks for: into the corner for more, out of it
      // for less. The body slip changes at (path rate - yaw rate).
      const inward = -u * Math.sign(beta);
      const angle = inward > 0 ? lerp(DRIFT.neutral, DRIFT.wide, inward) : lerp(DRIFT.neutral, DRIFT.tidy, -inward);
      const want = c.pathRate - DRIFT.gain * (Math.sign(beta) * angle - beta);
      d.yawMoment = clamp(-DRIFT.damp * (yaw - want), -DRIFT.most, DRIFT.most) * preset.driftHold;
    } else {
      d.yawMoment = active ? -set.yawDamp * (yaw - d.yawRef) * d.drift * free : 0;
    }
    // Body slip may build only so fast: takes the swing out of turn-in and release.
    if (active && free && !d.drifting) {
      d.yawMoment -= clamp(lerp(set.swingDamp[0], set.swingDamp[1], swift) * smoothstep(10, 45, speed) * (yaw - c.pathRate), -6000, 6000) * settled;
    }
    if (active && free && size > 35 * DEG) {
      d.yawMoment += Math.sign(beta) * preset.spinGuard * (size - 35 * DEG);
    }
    const error = yaw - d.yawRef;
    d.vectoring = active && !d.drifting ? clamp(-1500 * error, -600, 600) * preset.vectoring * free : 0;

    d.slipTarget = preset.tcs;
    // A little more wheelspin while steering lets the throttle turn the car out of a slow bend.
    d.slipTargetRear = d.drifting ? preset.tcsDrift : lerp(preset.tcs, preset.tcsTurn, Math.abs(u));

    // Stability braking; a drift and the handbrake suspend it.
    const b = d.brakes;
    b[0] = b[1] = b[2] = b[3] = 0;
    // Hands hard over: the engine holds back, so that a foot kept down does not push the
    // car out of the bend. Straightening the wheel gives everything back.
    d.throttleCut = d.drifting || !free ? 0 : preset.yield * u * u * smoothstep(8, 16, speed);
    if (preset.esc && active && free && vx > 8) {
      const effort = preset.esc * (d.drifting ? 0 : 1);
      const turn = Math.sign(yaw || 1);
      const over = Math.max((error * turn - 0.12) * 6000, size > preset.escBeta && vy * yaw < 0 ? (size - preset.escBeta) * 9000 : 0);
      const under = (Math.abs(d.yawRef) - Math.abs(yaw) - 0.12) * 6000;
      if (over > 0) {
        b[turn > 0 ? 1 : 0] = Math.min(2000, over) * effort; // outer front
        d.throttleCut = Math.max(d.throttleCut, 0.3 * effort * saturate(over / 1000));
      } else if (under > 0 && d.yawRef * yaw >= 0 && Math.abs(d.yawRef) > 0.1) {
        b[d.yawRef > 0 ? 2 : 3] = Math.min(900, under) * effort; // inner rear
      }
    }
  };

  // Ackermann, 60 %: the inner wheel turns more.
  d.wheelAngle = (i) => {
    if (i > 1) return d.rear;
    const t = Math.tan(d.steer);
    const x = AXLES[0].x * (i === 0 ? 1 : -1);
    return d.steer + 0.6 * (Math.atan((CAR.wheelbase * t) / (CAR.wheelbase - x * t)) - d.steer);
  };

  // For the rewind: the hands on the wheel, so that a corner goes on as it was.
  d.save = (to, i) => {
    to[i] = d.steer;
    to[i + 1] = d.rear;
    to[i + 2] = u;
    to[i + 3] = d.drifting ? 1 : 0;
    to[i + 4] = limit;
  };
  d.load = (from, i) => {
    d.reset();
    d.steer = from[i];
    d.rear = from[i + 1];
    hands.u = u = from[i + 2];
    d.drifting = from[i + 3] > 0;
    limit = from[i + 4];
  };

  d.reset = () => {
    hands.u = hands.patience = hands.ease = u = d.steer = d.rear = d.yawRef = d.drift = d.slip = d.yawMoment = d.vectoring = d.throttleCut = 0;
    d.brakes.fill(0);
    d.drifting = false;
    limit = LOCK;
  };
  return d;
}
