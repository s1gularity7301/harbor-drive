// Magic Formula with load sensitivity and the similarity method for combined slip.
// Slip states are kept by the caller; nothing here divides by speed.
const FZ0 = 4300;

const magic = (s, B, C, D, E) => {
  const x = B * s;
  return D * Math.sin(C * Math.atan(x - E * (x - Math.atan(x))));
};

// Slip (as B*s) at which the curve peaks, so C and E can be tuned freely.
function peakOf(C, E) {
  const y = Math.tan(Math.PI / (2 * C));
  let lo = 0, hi = 20;
  for (let i = 0; i < 60; i++) {
    const x = (lo + hi) / 2;
    if (x - E * (x - Math.atan(x)) < y) lo = x; else hi = x;
  }
  return lo;
}

const make = (c) => ({ ...c, peakX: peakOf(c.Cx, c.Ex), peakY: peakOf(c.Cy, c.Ey) });
const shape = { Cx: 1.6, Ex: 0.1, Cy: 1.35, Ey: -0.5, pdx2: -0.08, pdy2: -0.1, pky2: 2.6 };
export const TYRES = [
  make({ ...shape, pdx1: 1.46, pkx: 28, pdy1: 1.45, pky1: 44 }),
  make({ ...shape, pdx1: 1.5, pkx: 30, pdy1: 1.56, pky1: 60 }),
];

export const RELAX_X = 0.12;
export const RELAX_Y = 0.3;
const LOW_SPEED = 2.5;
const CARCASS_DAMPING = 1100; // N s/m; the research's 770 left a parked car ringing for seconds

// Peak slip angle (as a tangent) at a load; steering aims at it.
export function peakSlipAngle(t, fz, mu) {
  const D = Math.max(0.2, t.pdy1 + t.pdy2 * (fz / FZ0 - 1)) * fz * mu;
  const K = t.pky1 * FZ0 * Math.sin(2 * Math.atan(fz / (t.pky2 * FZ0)));
  return (t.peakY * t.Cy * D) / K;
}

// Writes w.fx, w.fy (tyre frame: forward, left) and w.rho (1 at peak grip).
// share: how much braking and driving take away from cornering; 1 is a real tyre.
export function tyreForces(t, w, mu, vsx, vsy, absVx, rhoCap, share = 1) {
  const fz = w.load;
  if (fz < 1) {
    w.fx = w.fy = w.rho = 0;
    return;
  }
  const d = fz / FZ0 - 1;
  const Dx = Math.max(0.2, t.pdx1 + t.pdx2 * d) * fz * mu;
  const Dy = Math.max(0.2, t.pdy1 + t.pdy2 * d) * fz * mu;
  const Kx = fz * t.pkx;
  const Ky = t.pky1 * FZ0 * Math.sin(2 * Math.atan(fz / (t.pky2 * FZ0)));
  const Bx = Kx / (t.Cx * Dx), By = Ky / (t.Cy * Dy);

  let kappa = w.kappa, tanA = w.tanA;
  if (absVx < LOW_SPEED) {
    const kv = 0.5 * CARCASS_DAMPING * (1 + Math.cos((Math.PI * absVx) / LOW_SPEED));
    kappa -= (kv * vsx) / Kx;
    tanA -= (kv * vsy) / Ky;
  }
  const kp = t.peakX / Bx, tp = t.peakY / By;
  const nx = kappa / kp, ny = tanA / tp;
  const rho = Math.sqrt(nx * nx + ny * ny);
  w.rho = rho;
  if (rho < 1e-6) {
    w.fx = w.fy = 0;
    return;
  }
  const r = rho > rhoCap ? rhoCap : rho;
  w.fx = (nx / rho) * magic(r * kp, Bx, t.Cx, Dx, t.Ex);
  const taken = share * nx;
  w.fy = (ny / Math.sqrt(taken * taken + ny * ny + 1e-12)) * magic(r * tp, By, t.Cy, Dy, t.Ey);
}
