// Rigid body about its centre of gravity, world space, scalars only.
// Axes X left, Y up, Z forward: a cyclic relabelling of the research's
// (forward, left, up), so every cross product and yaw sign carries over.
export function createBody({ mass, inertia }) {
  const b = {
    mass,
    px: 0, py: 0, pz: 0,
    qx: 0, qy: 0, qz: 0, qw: 1,
    vx: 0, vy: 0, vz: 0,
    wx: 0, wy: 0, wz: 0,
    fx: 0, fy: 0, fz: 0,
    tx: 0, ty: 0, tz: 0,
    // Car axes in world space: l = left, u = up, d = driving direction.
    lx: 1, ly: 0, lz: 0, ux: 0, uy: 1, uz: 0, dx: 0, dy: 0, dz: 1,
  };

  b.refresh = () => {
    const { qx, qy, qz, qw } = b;
    b.lx = 1 - 2 * (qy * qy + qz * qz);
    b.ly = 2 * (qx * qy + qz * qw);
    b.lz = 2 * (qx * qz - qy * qw);
    b.ux = 2 * (qx * qy - qz * qw);
    b.uy = 1 - 2 * (qx * qx + qz * qz);
    b.uz = 2 * (qy * qz + qx * qw);
    b.dx = 2 * (qx * qz + qy * qw);
    b.dy = 2 * (qy * qz - qx * qw);
    b.dz = 1 - 2 * (qx * qx + qy * qy);
  };

  b.clearForces = () => {
    b.fx = b.fy = b.fz = b.tx = b.ty = b.tz = 0;
  };

  // Force at an offset from the centre of gravity.
  b.push = (fx, fy, fz, rx, ry, rz) => {
    b.fx += fx;
    b.fy += fy;
    b.fz += fz;
    b.tx += ry * fz - rz * fy;
    b.ty += rz * fx - rx * fz;
    b.tz += rx * fy - ry * fx;
  };

  // Angular impulse through the inverse inertia tensor.
  b.spin = (tx, ty, tz) => {
    const tl = (tx * b.lx + ty * b.ly + tz * b.lz) / inertia.x;
    const tu = (tx * b.ux + ty * b.uy + tz * b.uz) / inertia.y;
    const td = (tx * b.dx + ty * b.dy + tz * b.dz) / inertia.z;
    b.wx += b.lx * tl + b.ux * tu + b.dx * td;
    b.wy += b.ly * tl + b.uy * tu + b.dy * td;
    b.wz += b.lz * tl + b.uz * tu + b.dz * td;
  };

  b.impulse = (jx, jy, jz, rx, ry, rz) => {
    b.vx += jx / b.mass;
    b.vy += jy / b.mass;
    b.vz += jz / b.mass;
    b.spin(ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx);
  };

  // Inverse effective mass at offset r along unit direction n.
  b.softness = (rx, ry, rz, nx, ny, nz) => {
    const cx = ry * nz - rz * ny, cy = rz * nx - rx * nz, cz = rx * ny - ry * nx;
    const l = cx * b.lx + cy * b.ly + cz * b.lz;
    const u = cx * b.ux + cy * b.uy + cz * b.uz;
    const d = cx * b.dx + cy * b.dy + cz * b.dz;
    return 1 / b.mass + (l * l) / inertia.x + (u * u) / inertia.y + (d * d) / inertia.z;
  };

  b.integrate = (h) => {
    b.vx += (b.fx / b.mass) * h;
    b.vy += (b.fy / b.mass) * h;
    b.vz += (b.fz / b.mass) * h;
    // Gyroscopic term w x (I w) in body axes (left, up, forward).
    const wl = b.wx * b.lx + b.wy * b.ly + b.wz * b.lz;
    const wu = b.wx * b.ux + b.wy * b.uy + b.wz * b.uz;
    const wd = b.wx * b.dx + b.wy * b.dy + b.wz * b.dz;
    const gl = (inertia.z - inertia.y) * wu * wd;
    const gu = (inertia.x - inertia.z) * wd * wl;
    const gd = (inertia.y - inertia.x) * wl * wu;
    b.spin(
      (b.tx - (b.lx * gl + b.ux * gu + b.dx * gd)) * h,
      (b.ty - (b.ly * gl + b.uy * gu + b.dy * gd)) * h,
      (b.tz - (b.lz * gl + b.uz * gu + b.dz * gd)) * h,
    );
    b.px += b.vx * h;
    b.py += b.vy * h;
    b.pz += b.vz * h;
    const hx = b.wx * h * 0.5, hy = b.wy * h * 0.5, hz = b.wz * h * 0.5;
    const { qx, qy, qz, qw } = b;
    b.qx = qx + hx * qw + hy * qz - hz * qy;
    b.qy = qy + hy * qw + hz * qx - hx * qz;
    b.qz = qz + hz * qw + hx * qy - hy * qx;
    b.qw = qw - hx * qx - hy * qy - hz * qz;
    const n = 1 / Math.sqrt(b.qx * b.qx + b.qy * b.qy + b.qz * b.qz + b.qw * b.qw);
    b.qx *= n;
    b.qy *= n;
    b.qz *= n;
    b.qw *= n;
    b.refresh();
  };
  return b;
}
