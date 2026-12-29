// The car against ctx.dynamics: traffic and loose props, each with a mass of its
// own. Both sides get the same impulse; the owner moves its body when `hit` tells
// it to. Contact is solved in plan, so nothing low can launch or roll the car.
import { Vector3 } from 'three';
import { CAR } from '../core/carSpec.js';
import { clamp } from '../core/math.js';
import { FORGET } from './contact.js';
import { REACH } from './overlap.js';

const STEP_OVER = 0.16; // lower than this passes under the bodywork
const BUMPER = 0.5; // height of the contact above the car's floor
const FRICTION = { vehicle: 0.3, prop: 0.25 };
const BOUNCE = { vehicle: 0.08, prop: 0.2 };

export function createDynamics(ctx, b, overlap) {
  // Owners refresh their list once a frame but the car steps several times in
  // between, so each body near the car has a copy that moves on and takes the
  // hits until the owner's next update. That way no hit is ever counted twice.
  const copies = new WeakMap();
  const near = [];
  let count = 0, frame = 0, complained = false;
  const impact = { point: new Vector3(), normal: new Vector3(), impulse: 0, kind: 'prop', speed: 0, first: true };
  const d = { touching: false, gained: 0 };

  const createCopy = (body) => ({
    body, frame: -1, cx: 0, cz: 0, cyaw: 0,
    x: 0, z: 0, yaw: 0, vx: 0, vz: 0, w: 0, mass: 1, inertia: 1,
    // This step's impulse on the body, where it acted, and the reporting state.
    jx: 0, jz: 0, push: 0, px: 0, py: 0, pz: 0, nx: 0, nz: 0, met: 0, closing: 0,
    pending: 0, apart: 1, fresh: true,
  });

  function sync(r) {
    const { body } = r;
    r.frame = frame;
    r.x = r.cx = body.cx;
    r.z = r.cz = body.cz;
    r.yaw = r.cyaw = body.yaw;
    r.vx = body.vx || 0;
    r.vz = body.vz || 0;
    r.w = body.yawRate || 0;
    r.mass = body.mass > 0 ? body.mass : body.kind === 'vehicle' ? 1000 : 15;
    r.inertia = Math.max(1e-3, (r.mass * (body.hx * body.hx + body.hz * body.hz)) / 3);
  }

  // The owners are about to refresh their bodies: read them again next step.
  d.refresh = () => { frame++; };

  d.begin = (dt) => {
    count = 0;
    d.touching = false;
    d.gained = 0;
    const list = ctx.dynamics;
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const body = list[i];
      // A ghost is only there for whoever looks for a free place.
      if (!body || body.active === false || body.ghost || body.kind === 'person') continue;
      const dx = body.cx - b.px, dz = body.cz - b.pz;
      const closing = Math.abs(b.vx - (body.vx || 0)) + Math.abs(b.vz - (body.vz || 0));
      const reach = REACH + body.hx + body.hz + 0.5 + closing * 2 * dt;
      // Written so that a broken number skips the body.
      if (!(dx * dx + dz * dz < reach * reach) || !Number.isFinite(body.yaw)) continue;
      let r = copies.get(body);
      if (!r) copies.set(body, r = createCopy(body));
      if (r.frame !== frame || r.cx !== body.cx || r.cz !== body.cz || r.cyaw !== body.yaw) sync(r);
      r.jx = r.jz = r.push = r.px = r.py = r.pz = r.met = 0;
      near[count++] = r;
    }
  };

  // How easily the two bodies part along a direction, per unit of impulse.
  function mobility(r, rx, rz, sx, sz, ax, az, turn) {
    const m = 1 / b.mass, arm = sz * ax - sx * az;
    return m + turn * (b.softness(rx, 0, rz, ax, 0, az) - m) + 1 / r.mass + (arm * arm) / r.inertia;
  }

  function touch(r, turn, maxYaw) {
    const { body } = r;
    if (!overlap.test(r.x, r.z, body.hx, body.hz, r.yaw)) return;
    const o = overlap;
    const floor = o.floorAt(o.x, o.z);
    if (body.cy + body.hy < floor + STEP_OVER || body.cy - body.hy > floor + CAR.height) return;

    // The face that met last is the one that hit. At speed that is judged by how
    // long ago each pair of faces crossed, slowly by how deep they are.
    const ux = b.vx - r.vx, uz = b.vz - r.vz;
    const fast = Math.hypot(ux, uz) > 4;
    let best = Infinity, depth = 0, nx = 0, nz = 0;
    for (let i = 0; i < 4; i++) {
      const offset = i === 0 ? o.ox : i === 1 ? o.oz : i === 2 ? o.df : o.dl;
      const pen = i === 0 ? o.penX : i === 1 ? o.penZ : i === 2 ? o.penF : o.penL;
      const sign = offset < 0 ? -1 : 1;
      const ax = sign * (i === 0 ? o.c : i === 1 ? o.s : i === 2 ? o.fx : o.lx);
      const az = sign * (i === 0 ? -o.s : i === 1 ? o.c : i === 2 ? o.fz : o.lz);
      const score = fast ? pen / Math.max(0.5, -(ux * ax + uz * az)) : pen;
      if (score < best) {
        best = score;
        depth = pen;
        nx = ax;
        nz = az;
      }
    }
    if (body.kind === 'vehicle') d.touching = true;

    // Planar two-body impulse. n points from the body to the car.
    const rx = o.x - b.px, rz = o.z - b.pz, sx = o.x - r.x, sz = o.z - r.z;
    const vx = b.vx + b.wy * rz - r.vx - r.w * sz, vz = b.vz - b.wy * rx - r.vz + r.w * sx;
    const vn = vx * nx + vz * nz;
    const m = 1 / b.mass, im = 1 / r.mass;
    // Overlap left over after the hit is eased apart, light things faster.
    const ease = Math.min(r.mass < 100 ? 3 : 1, Math.max(0, depth - 0.02) * 5);
    const want = Math.max(vn < -1 ? -vn * (BOUNCE[body.kind] ?? 0.1) : 0, ease);
    if (vn < want) {
      const jn = (want - vn) / mobility(r, rx, rz, sx, sz, nx, nz, turn);
      let tx = vx - vn * nx, tz = vz - vn * nz, jt = 0;
      const vt = Math.hypot(tx, tz);
      if (vt > 1e-4) {
        tx /= vt;
        tz /= vt;
        jt = -Math.min((FRICTION[body.kind] ?? 0.3) * jn, vt / mobility(r, rx, rz, sx, sz, tx, tz, turn));
      }
      const jx = nx * jn + tx * jt, jz = nz * jn + tz * jt;
      const spin = b.wy;
      b.vx += jx * m;
      b.vz += jz * m;
      b.spin(0, turn * (rz * jx - rx * jz), 0);
      // A hit may not spin the car faster than this, but keeps a spin it already had.
      const most = Math.max(maxYaw, Math.abs(spin));
      b.wy = clamp(b.wy, -most, most);
      r.vx -= jx * im;
      r.vz -= jz * im;
      r.w -= (sz * jx - sx * jz) / r.inertia;
      r.jx -= jx;
      r.jz -= jz;
      r.push += jn;
      r.px += o.x * jn;
      r.pz += o.z * jn;
      r.py += clamp(floor + BUMPER, body.cy - body.hy, body.cy + body.hy) * jn;
      r.nx = nx;
      r.nz = nz;
      r.met = Math.max(r.met, -vn);
      d.gained += Math.hypot(jx, jz) * m;
    }
    // The car gives way by its share of the mass; the body moves itself.
    const fix = Math.min(0.6 * Math.max(0, depth - 0.02), 0.25) * (r.mass / (r.mass + b.mass));
    b.px += nx * fix;
    b.pz += nz * fix;
  }

  d.solve = (h, turn, maxYaw) => {
    for (let i = 0; i < count; i++) {
      const r = near[i];
      r.x += r.vx * h;
      r.z += r.vz * h;
      r.yaw += r.w * h;
      touch(r, turn, maxYaw);
    }
  };

  // Hands each body this step's impulse in one call, and reports the bangs.
  d.finish = (dt) => {
    for (let i = 0; i < count; i++) {
      const r = near[i];
      if (!(r.push > 0)) {
        r.apart += dt;
        if (r.apart > 0.25) {
          r.fresh = true;
          r.pending = r.closing = 0;
        }
        continue;
      }
      r.apart = 0;
      const k = 1 / r.push, x = r.px * k, y = r.py * k, z = r.pz * k;
      try {
        r.body.hit?.(r.jx, 0, r.jz, x, y, z);
      } catch (error) {
        if (!complained) console.warn('[vehicle] a dynamic object failed to take a hit', error);
        complained = true;
      }
      // Pushing something along is not an impact; meeting it, or a real blow, is.
      const keep = Math.exp(-dt / FORGET);
      r.pending = r.pending * keep + r.push;
      r.closing = Math.max(r.closing * keep, r.met);
      if (r.closing > 0.4 && r.pending > (r.fresh ? 5 : 700)) {
        impact.point.set(x, y, z);
        impact.normal.set(r.nx, 0, r.nz);
        impact.impulse = r.pending;
        impact.kind = r.body.kind ?? 'prop';
        impact.speed = r.closing;
        impact.first = r.fresh;
        r.fresh = false;
        r.pending = r.closing = 0;
        ctx.bus.emit('impact', impact);
      }
    }
  };

  // Is there something solid within `gap` metres of a spot?
  d.occupied = (x, y, z, gap) => {
    const list = ctx.dynamics;
    if (!list) return false;
    for (const body of list) {
      if (!body || body.active === false || !(body.mass > 30) || Math.abs(body.cy - y) > body.hy + 2) continue;
      if (Math.hypot(body.cx - x, body.cz - z) < gap + Math.max(body.hx, body.hz)) return true;
    }
    return false;
  };
  return d;
}
