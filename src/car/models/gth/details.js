// Tail pipes, badges and the active wing of the GT-H.
import * as THREE from 'three';
import { lerp, smoothstep } from '../../../core/math.js';
import { box, loft, ngon, outline, place } from '../../exterior/mesher.js';
import { BADGE, buildBadge, onBonnet, onTail } from '../../exterior/pieces.js';
import { BONE } from '../../exterior/rig.js';
import { pt } from '../../exterior/shape.js';
import { beltAt, beltV, shape } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const MIRROR = { x: 1.010, y: 0.928, z: 0.585, arm: [[0.792, 0.772], [0.955, 0.884]] };
export const PLATE_AT = { y: 0.484, z: -2.196 };

// The mark on the nose; the names in the undercut above the light blade
export function buildBadges(badge) {
  buildBadge(badge, [10, 8], onBonnet(shape, 0.046, 2.232, 2.150), BADGE.mark);
  buildBadge(badge, [24, 3], onTail(shape, 0, 0.150, 0.861, 0.888), BADGE.maker);
  buildBadge(badge, [6, 3], onTail(shape, -0.60, 0.052, 0.861, 0.889), BADGE.model(4));
}

// ---------------------------------------------------------------- exhausts
export const EXHAUST = { x: 0.082, y: 0.684, z: -2.232 };
export function buildExhaust({ titanium, black, gloss }, full, fine = true) {
  const { x, y, z } = EXHAUST, X = V(1, 0, 0), Y = V(0, -1, 0);
  const hex = fine ? outline(ngon(6, 0.053).map(([a, b]) => [a, b, 0.009]), 0.009).points : ngon(6, 0.052);
  const at = (zz, s) => ({ o: V(x, y, zz), x: X, y: Y, sx: s, sy: s });
  loft(titanium, hex, !fine ? [at(z + 0.06, 1), at(z + 0.001, 1), at(z, 0.92), at(z + 0.025, 0.91)] : [at(z + 0.17, 0.93), at(z + 0.02, 1), at(z + 0.004, 1.0), at(z + 0.0008, 0.992), at(z, 0.975), at(z, 0.94), at(z + 0.0015, 0.925), at(z + 0.006, 0.915), at(z + 0.030, 0.91)], { caps: false, uvScale: 3.4 });
  // Closed off ahead of the mesh, which passes behind
  loft(black, hex, [at(z + 0.029, 0.91), at(z + 0.09, 0.88)], { caps: false, ao: 0.25 });
  const disc = black.vert(x, y, z + 0.086, 0, 0, -1, 0, 0, 0.05);
  const ring = hex.map(([a, b]) => black.vert(x + a * 0.92, y - b * 0.92, z + 0.086, 0, 0, -1, 0, 0, 0.05));
  ring.forEach((a, k) => black.tri(disc, a, ring[(k + 1) % ring.length]));
  // Carbon plate that seats both pipes ahead of the mesh
  const plate = outline([[0.215, 0.012, 0.012], [0.172, 0.068, 0.012], [-0.172, 0.068, 0.012], [-0.215, 0.012, 0.012], [-0.185, -0.066, 0.012], [0.185, -0.066, 0.012]]).points;
  const pl = (zz, s) => ({ o: V(0, y, zz), x: X, y: V(0, -1, 0), sx: s, sy: s });
  loft(full, plate.map(([a, b]) => [a, -b]).reverse(), fine ? [pl(z + 0.115, 1.03), pl(z + 0.092, 1.03), pl(z + 0.088, 1.0), pl(z + 0.088, 0.97)] : [pl(z + 0.04, 1), pl(z + 0.034, 1)], { ao: 0.9 });
  if (fine) loft(gloss, hex, [at(z + 0.09, 1.16), at(z + 0.080, 1.16), at(z + 0.077, 1.13), at(z + 0.077, 1.04), at(z + 0.10, 1.03)], { caps: false });
}

// ---------------------------------------------------------------- active wing
// Where the two elements lie in the bodywork, [y, z], and how they rise out of it: the
// flap hangs off the trailing edge of the main element. lift, tilt: 0 to 1.
export const WING = { main: [0.896, -2.000], flap: [0.9235, -2.098] };
export function moveWing(bones, lift, tilt) {
  const y = WING.main[0] + lift * 0.085, a = lift * 0.05 + tilt * 0.20, dz = WING.flap[1] - WING.main[1], dy = WING.flap[0] - WING.main[0];
  bones[BONE.wing].makeRotationX(a).setPosition(0, y, WING.main[1]);
  bones[BONE.flap].makeRotationX(lift * 0.16 + tilt * 0.78).setPosition(0, y + dy * Math.cos(a) - dz * Math.sin(a), WING.main[1] + dy * Math.sin(a) + dz * Math.cos(a));
}
export function buildWing(main, flap, [n, m] = [34, 10]) { // m > 4: with the pylons' clamps
  const p = pt(), edge = (x) => { const v = beltV(3, { rearX: Math.abs(x) }); return { ...beltAt(3, v, p) }; };
  const e0 = edge(0), span = 0.640;
  const element = (part, le, te, thick, pivot, chordTip) => {
    const frames = [], sect = [];
    // Aerofoil, nose at +0.5: thickness distribution with a flat lower face
    const top = [], low = [];
    for (let k = 0; k <= m; k++) {
      const c = (1 - Math.cos((k / m) * Math.PI)) / 2, t = 2.6 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.0986 * c ** 4) + 0.08 * c * (1 - c) + 0.06 * c;
      top.push([0.5 - c, t]);
      if (k) low.push([0.5 - c, -0.35 * t * (1 - c)]);
    }
    sect.push(...top, ...low.slice(0, -1).reverse(), [0.5, 0]);
    sect.pop();
    for (let k = 0; k <= n; k++) {
      const x = lerp(-span, span, k / n), e = edge(Math.min(Math.abs(x), 0.62)), tip = smoothstep(0.80, 1, Math.abs(x) / span);
      const dz = e.z - e0.z, dy = (e.y - e0.y) * 1;
      const a = V(x, le[0] + dy, le[1] + dz), b = V(x, te[0] + dy, te[1] + dz);
      b.lerp(a, tip * chordTip);
      const f = a.clone().sub(b), len = f.length();
      f.normalize();
      const o = a.clone().add(b).multiplyScalar(0.5).sub(V(0, pivot[0], pivot[1]));
      frames.push({ o, x: f, y: V().crossVectors(V(1, 0, 0), f), sx: len, sy: thick * (1 - 0.35 * tip) });
    }
    loft(part, sect, frames, { uvScale: 0.1 });
  };
  element(main, [0.8840, -1.905], [0.9155, -2.088], 0.030, WING.main, 0.10);
  element(flap, [0.9235, -2.092], [0.9620, -2.212], 0.022, WING.flap, 0.12);
  for (const s of [-1, 1]) {
    box(main, 0.012, 0.130, 0.070, place(s * 0.36, -0.074, 0.005), 0.003);
    if (m > 4) box(main, 0.012, 0.024, 0.085, place(s * 0.36, -0.012, -0.045, 0.2), 0.003);
  }
}
