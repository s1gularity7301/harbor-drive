// Car body against oriented boxes (in plan, so a hit can never flip or launch the
// car) and against the ground when the underbody or roof touches it.
import { CAR } from '../core/carSpec.js';
import { clamp } from '../core/math.js';
import { BANK, BODY } from './config.js';
import { clearHit, createHit, noteHit } from './contact.js';

const FRICTION = { barrier: 0.22, wall: 0.35, pole: 0.3, prop: 0.35, vehicle: 0.3 };
const STEP_OVER = 0.16; // boxes lower than this are for the wheels, not the bodywork

// Underbody first, then the upper body for a car on its side or roof. Car axes.
const hull = () => {
  const front = CAR.frontAxleZ + CAR.frontOverhang - 0.12, rear = CAR.rearAxleZ - CAR.rearOverhang + 0.1;
  return [
    [0.85, CAR.groundClearance + 0.03, front], [-0.85, CAR.groundClearance + 0.03, front],
    [0.88, CAR.groundClearance + 0.03, rear], [-0.88, CAR.groundClearance + 0.03, rear],
    [0.95, CAR.groundClearance, 0], [-0.95, CAR.groundClearance, 0],
    [0.55, CAR.height - 0.03, 0.25], [-0.55, CAR.height - 0.03, 0.25],
    [0.6, CAR.height - 0.12, -0.9], [-0.6, CAR.height - 0.12, -0.9],
    [0.9, 0.72, front - 0.2], [-0.9, 0.72, front - 0.2], [0.92, 0.85, rear], [-0.92, 0.85, rear],
  ];
};

export function createCollider(b, overlap) {
  let points = hull();
  const hit = createHit();
  const pool = Array.from({ length: 12 }, () => ({ nx: 0, nz: 0, x: 0, y: 0, z: 0, area: 0, depth: 0, mu: 0, kind: 'wall' }));
  let used = 0;

  // Remove the approach speed at a point, with Coulomb friction. `turn` scales
  // how strongly the hit spins the car.
  function resolve(nx, ny, nz, rx, ry, rz, mu, bounce, turn) {
    const vx = b.vx + b.wy * rz - b.wz * ry;
    const vy = b.vy + b.wz * rx - b.wx * rz;
    const vz = b.vz + b.wx * ry - b.wy * rx;
    const vn = vx * nx + vy * ny + vz * nz;
    hit.sliding = Math.max(hit.sliding, Math.hypot(vx - vn * nx, vy - vn * ny, vz - vn * nz));
    if (vn >= 0) return 0;
    hit.closing = Math.max(hit.closing, -vn);
    const m = 1 / b.mass;
    const soft = m + turn * (b.softness(rx, ry, rz, nx, ny, nz) - m);
    const jn = (-(1 + (vn < -1.5 ? bounce : 0)) * vn) / soft;
    let tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz;
    const vt = Math.hypot(tx, ty, tz);
    let jt = 0;
    if (vt > 1e-4) {
      tx /= vt;
      ty /= vt;
      tz /= vt;
      const softT = m + turn * (b.softness(rx, ry, rz, tx, ty, tz) - m);
      jt = -Math.min(mu * jn, vt / softT);
    }
    const jx = nx * jn + tx * jt, jy = ny * jn + ty * jt, jz = nz * jn + tz * jt;
    b.vx += jx * m;
    b.vy += jy * m;
    b.vz += jz * m;
    b.spin(turn * (ry * jz - rz * jy), turn * (rz * jx - rx * jz), turn * (rx * jy - ry * jx));
    return jn;
  }

  // Rails are chains of boxes. The end of a link that another link continues is
  // not a surface: hitting it would stop a car sliding along the rail.
  function continued(boxes, count, self, ex, ez, y) {
    for (let i = 0; i < count; i++) {
      const o = boxes[i];
      if (o === self || o.kind === 'person' || Math.abs(o.cy - y) > o.hy + self.hy + 0.3) continue;
      const c = Math.cos(o.yaw), s = Math.sin(o.yaw);
      const dx = ex - o.cx, dz = ez - o.cz;
      if (Math.abs(dx * c - dz * s) < o.hx + 0.25 && Math.abs(dx * s + dz * c) < o.hz + 0.25) return true;
    }
    return false;
  }

  function detect(box, boxes, count) {
    const { hx, hz } = box;
    if (!overlap.test(box.cx, box.cz, hx, hz, box.yaw)) return;
    const { fx, fz, lx, lz, c, s, fbx, fbz, lbx, lbz, ox, oz, df, dl, penX, penZ, penF, penL, area } = overlap;
    const px = overlap.x, pz = overlap.z;
    const floor = overlap.floorAt(px, pz);
    if (box.cy + box.hy < floor + STEP_OVER || box.cy - box.hy > floor + CAR.height) return;

    let allowX = true, allowZ = true;
    const longX = hx > 2 * hz, longZ = hz > 2 * hx;
    if (longX && penX < penZ) {
      const e = Math.sign(ox) * (hx + 0.1);
      allowX = !continued(boxes, count, box, box.cx + e * c, box.cz - e * s, box.cy);
    } else if (longZ && penZ < penX) {
      const e = Math.sign(oz) * (hz + 0.1);
      allowZ = !continued(boxes, count, box, box.cx + e * s, box.cz + e * c, box.cy);
    }

    let depth = Infinity, nx = 0, nz = 0;
    if (allowX) {
      depth = penX;
      nx = c * Math.sign(ox || 1);
      nz = -s * Math.sign(ox || 1);
    }
    if (allowZ && penZ < depth) {
      depth = penZ;
      nx = s * Math.sign(oz || 1);
      nz = c * Math.sign(oz || 1);
    }
    // The car's own faces matter for posts and corners.
    const blockedF = (!allowX && Math.abs(fbx) > 0.5) || (!allowZ && Math.abs(fbz) > 0.5);
    const blockedL = (!allowX && Math.abs(lbx) > 0.5) || (!allowZ && Math.abs(lbz) > 0.5);
    if (!blockedF && penF < depth * 0.9 - 0.01) {
      depth = penF;
      nx = fx * Math.sign(df || 1);
      nz = fz * Math.sign(df || 1);
    }
    if (!blockedL && penL < depth * 0.9 - 0.01) {
      depth = penL;
      nx = lx * Math.sign(dl || 1);
      nz = lz * Math.sign(dl || 1);
    }

    if (depth === Infinity) return;

    // Neighbouring boxes with the same face make one contact, so a square hit on
    // a rail pushes at its middle instead of twisting the car link by link.
    const top = Math.min(floor + 0.55, box.cy + box.hy);
    for (let i = 0; i < used; i++) {
      const k = pool[i];
      if (k.nx * nx + k.nz * nz < 0.94) continue;
      const share = area / (k.area + area);
      k.x += (px - k.x) * share;
      k.z += (pz - k.z) * share;
      k.area += area;
      if (depth > k.depth) {
        k.depth = depth;
        k.nx = nx;
        k.nz = nz;
        k.kind = box.kind;
      }
      return;
    }
    if (used === pool.length) return;
    const k = pool[used++];
    k.nx = nx;
    k.nz = nz;
    k.x = px;
    k.y = top;
    k.z = pz;
    k.area = area;
    k.depth = depth;
    k.mu = FRICTION[box.kind] ?? 0.3;
    k.kind = box.kind;
  }

  return {
    hit,
    wear() { points = hull(); }, // another car
    begin() { clearHit(hit); },
    // turn scales how much a hit spins the car; maxYaw limits the result (rad/s).
    boxes(boxes, count, turn, maxYaw) {
      used = 0;
      for (let i = 0; i < count; i++) {
        if (boxes[i].kind !== 'person') detect(boxes[i], boxes, count);
      }
      for (let i = 0; i < used; i++) {
        const k = pool[i];
        noteHit(hit, resolve(k.nx, 0, k.nz, k.x - b.px, 0, k.z - b.pz, k.mu, 0.12, turn), k.x, k.y, k.z, k.nx, 0, k.nz, k.kind);
        const fix = Math.min(0.6 * Math.max(0, k.depth - 0.004), 0.25);
        b.px += k.nx * fix;
        b.pz += k.nz * fix;
      }
      if (used) b.wy = clamp(b.wy, -maxYaw, maxYaw);
    },
    // ground(x, z, y) returns {height, normal}, climbRate(normal) how fast that
    // ground would lift the car. Banks met at speed are left to the climb, and so is
    // everything but walls while the car is on one.
    hull(ground, climbRate, climbing) {
      let any = false;
      for (let i = 0; i < points.length; i++) {
        const [hx, hy, hz] = points[i];
        const y = hy - BODY.cgY, z = hz - BODY.cgZ;
        const rx = b.lx * hx + b.ux * y + b.dx * z;
        const ry = b.ly * hx + b.uy * y + b.dy * z;
        const rz = b.lz * hx + b.uz * y + b.dz * z;
        const x = b.px + rx, wz = b.pz + rz, wy = b.py + ry;
        const g = ground(x, wz, wy + 0.3);
        const depth = (g.height - wy) * g.normal.y;
        if (depth <= 0 || (climbing && g.normal.y > BANK.wall)) continue;
        const rate = climbRate(g.normal);
        if (rate > BANK.lift) continue;
        any = true;
        if (rate === -Infinity && (depth > 0.45 || g.normal.y < 0.8)) {
          // A tall step or a cutting is a wall: push back, never up.
          const steep = Math.hypot(g.normal.x, g.normal.z);
          const n = steep > 0.3 ? steep : -(Math.hypot(rx, rz) || 1);
          const nx = (steep > 0.3 ? g.normal.x : rx) / n, nz = (steep > 0.3 ? g.normal.z : rz) / n;
          noteHit(hit, resolve(nx, 0, nz, rx, 0, rz, 0.3, 0, 0.3), x, wy, wz, nx, 0, nz, 'ground');
          b.px += nx * Math.min(0.05, depth * 0.3);
          b.pz += nz * Math.min(0.05, depth * 0.3);
          continue;
        }
        const { x: nx, y: ny, z: nz } = g.normal;
        noteHit(hit, resolve(nx, ny, nz, rx, ry, rz, 0.35, 0, 1), x, wy, wz, nx, ny, nz, 'ground');
        b.py += clamp(depth * 0.2, 0, 0.02);
      }
      return any;
    },
  };
}
