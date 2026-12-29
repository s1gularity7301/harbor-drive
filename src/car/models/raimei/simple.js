// The Raimei for weak machines: cut from the same surfaces as the full car, with thin lines
// painted (picture.js). low has the openings and most of what stands in them, lite paints those.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { buildCabin, buildDriver } from '../../exterior/cabin.js';
import { bag, framesAlong, loft, rectSection, Sheet } from '../../exterior/mesher.js';
import { HEX, PLATE } from '../../exterior/picture.js';
import { BONE } from '../../exterior/rig.js';
import { FLOOR } from '../../exterior/under.js';
import { ARCH, canopyFields as C, F, floatingBlade, glassFoot, noseInside, range } from './body.js';
import { buildExhaust, buildMirrors, buildWing, EXHAUST, PLATE_AT } from './details.js';
import { buildBay, buildLouvres } from './engine.js';
import { GUIDE, LOWER, PROJECTORS, REVERSE, TURN, UPPER } from './lamps.js';
import { fromAbove, fromBehind, fromFront, fromSide } from './picture.js';
import { BLADE, buildStructure, DIFFUSER, sheet, SKIRT, SPLITTER } from './structure.js';
import { BEND, canopyAt, CREST, EDGE, flankAt, flankSkin, foldAt, foldS, hipAt, hipSkin, noseSkin, onUpper, shape, topY, track, upperAt } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Rows lie on both sides of every fold, so that a crease stays a crease; lines run closer
// where the nose drops
const fold = (k) => [k - BEND, k + BEND], crest = [CREST - BEND, CREST - BEND / 3, CREST + BEND / 3, CREST + BEND];
const nets = (full) => (full ? {
  upper: new Sheet(upperAt, [0, 0.45, 0.8, ...fold(1), ...fold(2), 2.35, 2.7, ...crest, 3.4, 3.7, EDGE - BEND, EDGE, EDGE + BEND, 5], [-1, -0.5, -0.25, 0, ...range(0.012, 0.18, 13), ...range(0.21, 0.93, 21), 0.95, 0.965, 0.98, 1, 1.3, 1.55, 1.63, 2], fromAbove),
  nose: new Sheet(noseSkin, [0, 0.12, 0.3, 0.45, 0.6, 0.8, 1], range(0, foldS(1.33), 30), fromFront),
  flank: new Sheet(flankSkin, [0, 0.5, ...fold(1), 1.5, ...fold(2), 2.5, ...fold(3), 3.5, ...fold(4), 5], range(-1.32, 1.02, 34), fromSide),
  hip: new Sheet(hipSkin, [0, 0.25, 0.5, 0.75, ...fold(1), 1.5, 2], [...range(0, 1, 30), 1.3, 2], fromSide),
} : {
  upper: new Sheet(upperAt, [0, 0.7, 1, 2, 2.5, CREST - BEND, CREST + BEND, 3.5, EDGE - BEND, EDGE, EDGE + BEND, 5], [-0.5, 0, ...range(0.025, 0.25, 9), ...range(0.33, 1, 8), 2], fromAbove),
  nose: new Sheet(noseSkin, [0, 0.35, 1], range(0, foldS(1.33), 14), fromFront),
  flank: new Sheet(flankSkin, [0, 1, 1.5, 2, 3, 4, 5], [-1.32, -1.22, -1.12, -1.04, -0.99, -0.95, -0.65, -0.3, 0, 0.3, 0.5, 0.65, 0.8, 1.0], fromSide),
  hip: new Sheet(hipSkin, [0, 0.5, 1, 2], [0, ...range(0.05, 0.70, 13), 0.85, 1, 2], fromSide),
});
const bare = { edges: false };
const skinAo = (p) => 0.62 + 0.38 * smoothstep(0.12, 0.42, p.y);

// A flat strip along points { o, n }, facing n
function strip(part, points, width) {
  let last;
  points.forEach(({ o, n }, k) => {
    const t = V().subVectors(points[Math.min(k + 1, points.length - 1)].o, points[Math.max(k - 1, 0)].o).normalize(), side = V().crossVectors(n, t).multiplyScalar(width / 2);
    const ids = [-1, 1].map((s) => part.vert(o.x + side.x * s, o.y + side.y * s, o.z + side.z * s, n.x, n.y, n.z));
    if (last) part.quad(last[0], ids[0], ids[1], last[1]);
    last = ids;
  });
}
// Places on the skin along [x, z], seen from above, lifted off it a little
const onSkin = (points, n, lift) => points.flatMap((p, k) => (k ? range(0, 1, n).slice(1) : [1]).map((f) => {
  const from = points[Math.max(k - 1, 0)], q = onUpper(lerp(from[0], p[0], f), lerp(from[1], p[1], f), {});
  return { o: V(q.x + q.nx * lift, q.y + q.ny * lift, q.z + q.nz * lift), n: V(q.nx, q.ny, q.nz) };
}));

function lamps({ drl, low, indicator, tail, tailEnd, brake, reverse }, full) {
  // In front one stroke over the painted housing; far away a thin line would fall between pixels
  const up = full ? 0.003 : 0.007; // over the chords of the net
  strip(drl, onSkin(GUIDE, full ? 5 : 3, up), full ? 0.0095 : 0.017);
  strip(indicator, onSkin(TURN, full ? 2 : 1, up), full ? 0.005 : 0.009);
  for (const [x, z, r] of PROJECTORS) strip(low, onSkin([[x - 0.1 * r, z + 0.8 * r], [x + 0.1 * r, z - 0.8 * r]], 1, up), r * 1.7);
  if (full) {
    for (const [part, points, h] of [[tail, UPPER.slice(0, 3), 0.010], [tailEnd, UPPER.slice(2), 0.010], [brake, LOWER, 0.008], [reverse, REVERSE, 0.008]]) loft(part, rectSection(0.012, h), framesAlong(points.map((p) => V(...p))), { hard: true });
    return;
  }
  const behind = (p, h, part) => strip(part, p.map(([x, y, z]) => ({ o: V(x, y, z - 0.014), n: V(0, 0, -1) })).reverse(), h);
  const side = [-2.297, -2.2, UPPER.at(-1)[2]].map((z) => [foldAt(foldS(z))[0] + 0.007, UPPER.at(-1)[1], z]);
  behind(UPPER.slice(0, 3), 0.018, tail);
  behind([...UPPER.slice(2, 4), side[0]], 0.018, tailEnd);
  strip(tailEnd, side.map((p) => ({ o: V(...p), n: V(1, 0, 0) })).reverse(), 0.018);
  behind(LOWER, 0.014, brake);
  behind(REVERSE, 0.014, reverse);
}

// What closes the car below and behind, in single faces, for lite
function flat({ satin, carbon, well, picture, titanium }) {
  // Splitter; sill and skirt
  sheet(satin, [SPLITTER.map(([x, y, z]) => [x * 0.85, y, Math.min(z, 1.72)]), SPLITTER], [0, 1, 0], 0.8);
  sheet(carbon, [SPLITTER, SPLITTER.map(([x, y, z]) => [x, y - 0.023, z])], [0.3, 0, 1]);
  const skirt = [0.945, 0.280, -0.600, -0.945].map((z) => SKIRT.find((p) => p[2] === z) ?? SKIRT[0]);
  sheet(satin, skirt.map(([x, y, z]) => { const [a, b] = flankAt(5, -z); return [[a, b + 0.01, z], [Math.min(a - 0.03, x - 0.07), y + 0.008, z], [x, y, z]]; }), [1, 0.3, 0], (p) => 0.4 + 0.5 * smoothstep(0.80, 0.95, p[0]));
  // Floor and wheel wells
  const down = [0, -1, 0], row = (z, x) => [[0, FLOOR, z], [x, FLOOR, z]];
  sheet(well, [row(1.74, 0.56), row(-1.46, 0.56)], down, 0.3);
  sheet(well, [0.96, -0.95].map((z) => [[0.56, FLOOR, z], [0.92, FLOOR, z]]), down, 0.3);
  for (const [{ y, z, r }, inner] of [[ARCH[0], 0.55], [ARCH[1], 0.46]]) {
    // (wide enough that its flat pieces stay above the round arch, but below the skin)
    const n = 8, a = (Math.PI + 1) / n, R = (r + 0.006) / Math.cos(a / 2), arc = range(-0.5, Math.PI + 0.5, n).map((t) => {
      const cz = z + R * Math.cos(t), cy = y + R * Math.sin(t);
      let x = foldAt(foldS(cz))[0] - 0.030;
      while (x > 0.70 && topY(x, cz) < cy + 0.015) x -= 0.01;
      return [[x, cy, cz], [inner, Math.min(cy, z > 0 ? 0.70 : 0.80), cz]];
    });
    sheet(well, arc, (p) => [0, y - p[1], z - p[2]], 0.3);
    sheet(well, [arc.slice(0, 5).map((p) => p[1]), arc.slice(4).reverse().map((p) => p[1])], [1, 0, 0], 0.2);
  }
  // End of the intake in the flank, up to just under the skin
  sheet(well, [0, 1].map((out) => [[0.36, 0.965], [0.50, 0.976], [0.84, 0.978], [0.895, 0.910]].map(([y, x]) => [out ? x : 0.70, y, lerp(-0.92, -1.03, smoothstep(0.38, 0.66, y))])), [0, 0, 1], 0.3);
  // The dark tail: a wall behind the frame of paint with its ribs painted on, then steps down
  const deep = track(UPPER.slice(0, 4).map((p) => [p[0], p[2] + 0.03])), rim = [...[0, 2, 4].map((u) => { const p = upperAt(u, 2, {}); return [p.x, p.y, p.z]; }), hipAt(0.5, 2), hipAt(1, 2)];
  sheet(well, rim.map(([x, y, z]) => [[x, y, z], [x, y, Math.max(deep(x), z + 0.05)]]), (p) => [-p[0], 0.75 - p[1], -0.1], 0.3);
  const [corner, knee, tip] = rim.slice(2), low = (x) => Math.max(deep(x), lerp(-2.12, tip[2] + 0.03, x / 0.8));
  const wall = [0, 0.35, 0.6, 0.7].map((x) => [[x, 0.925, deep(x)], [x, knee[1], (deep(x) + low(x)) / 2], [x, 0.57, low(x)]]);
  wall.push([[corner[0] + 0.03, 0.925, deep(corner[0])], [knee[0] + 0.03, knee[1], knee[2] + 0.028], [tip[0] + 0.05, 0.57, tip[2] + 0.03]]);
  const at = picture.count;
  sheet(picture, wall, [0, 0, -1], 0.9);
  for (let k = at; k < picture.count; k++) [picture.t[k * 2], picture.t[k * 2 + 1]] = fromBehind({ x: picture.p[k * 3], y: picture.p[k * 3 + 1] });
  sheet(carbon, [BLADE.map(([x, y, z]) => [x, y + 0.01, z + 0.09]), BLADE, BLADE.map(([x, y, z]) => [x, y - 0.014, z + 0.01])], [0, 0.5, -1]);
  // Below the blade a board that folds away to the wheels, a shelf, and the rim of the diffuser
  const { z, y, half } = DIFFUSER, board = track([[0, -2.09], [0.25, -2.09], [0.50, -1.94], [0.92, -1.80]]), lip = track([[0, z + 0.046], [0.56, z], [half, z + 0.076], [0.92, z + 0.294]]);
  sheet(satin, [0, 0.25, 0.50, 0.945].map((x) => [[x, 0.60, board(x)], [x, y + 0.01, board(x)]]), [0, 0, -1], 0.55);
  sheet(carbon, [0, 0.25, 0.56, half, 0.92].map((x) => [[x, y + 0.010, board(x)], [x, y + 0.010, lip(x)], [x, y - 0.012, lip(x) + 0.004]]), [0, 0.5, -1]);
  sheet(satin, [0, 0.4, half].map((x) => [[x, y - 0.012, lip(x) + 0.01], [x, 0.205, -1.84], [x, FLOOR, -1.46]]), [0, -1, -0.4], (p) => 0.3 + 0.5 * smoothstep(-1.5, -2.1, p[2]));
  for (const x of [0.140, 0.360, 0.585, half]) for (const s of [1, -1]) sheet(carbon, [[y - 0.01, y - 0.03, 0.012], [0.32, 0.20, 0.12], [0.20, 0.125, 0.34]].map(([a, b, d]) => [a, b].map((h) => [x, h, lip(x) + d])), [s, 0, 0], 0.7);
  // Pipes
  for (const [r, part, d] of [[1, titanium, 0], [0.80, well, 0.002]]) {
    const put = (a, b) => part.vert(EXHAUST.x + a * r, EXHAUST.y + b * r, EXHAUST.z - d, 0, 0, -1), c = put(0, 0), ring = [[0.073, 0], [0.040, 0.053], [-0.040, 0.053], [-0.073, 0], [-0.040, -0.053], [0.040, -0.053]].map(([a, b]) => put(a, b));
    ring.forEach((v, k) => part.tri(c, ring[(k + 1) % 6], v));
  }
}

export function simple(full) {
  const half = bag(), one = bag(), wing = bag(), S = nets(full), { paint, shell, satin, well, gloss } = half;
  const some = (n) => Math.max(2, Math.round(n * 0.2));
  // A rim of paint round each opening, and behind it the dark
  const cut = (sheet, clips, deep = () => 0) => {
    if (!full) { sheet.panel(clips, paint, { ...bare, ao: skinAo }); return; }
    // (the wall leans into the opening a little, clear of the dark one behind it)
    sheet.panel(clips, paint, { ao: skinAo, wall: shell, plain: true, floor: 0.003, depth: (p) => (Math.min(F.archF(p), F.archR(p)) < 0.012 ? 0.03 : deep(p)) });
  };
  cut(S.upper, [[F.gap, 1, 0], [F.archF, 1, 0], [F.wing, -1, -0.0032]]); // up to the edge of the wing: its shut line is painted
  cut(S.nose, [[F.archF, 1, 0], ...(full ? [[F.mouth, -1, 0], [F.duct, -1, 0]] : [])], (p) => (Math.max(F.mouth(p), F.duct(p)) > -0.01 && p.u < 0.99 ? lerp(0.010, 0.070, smoothstep(0.15, 0.40, p.y)) : 0));
  cut(S.flank, [[F.dark, -1, 0], [F.archF, 1, 0], [(p) => p.z + (full ? 0.932 : 0.965), 1, 0]]);
  S.flank.panel([[F.dark, 1, 0], [F.archF, 1, 0]], half.carbon, { ...bare, ao: (p) => (0.25 + 0.75 * smoothstep(0.79, 0.87, p.x)) * (1 - 0.6 * smoothstep(-0.70, -0.98, p.z)) });
  cut(S.hip, [[F.hip, 1, 0], [F.archR, 1, 0], ...(full ? [[F.slot, -1, 0]] : [])], (p) => (F.hip(p) < 0.01 ? 0.05 : F.slot(p) > -0.01 && (p.z > -2.20 || p.v < 1) ? 0.03 : 0));

  // Canopy: one black shell with its panes; over the engine an opening with the blades
  const can = new Sheet(canopyAt, full ? [0, 0.6, 1.2, 1.7, 2.1, 2.5, 2.8, 3, 3.2, 3.5, 4, 4.7, 5.5, 7] : [0, 1.2, 2.2, 2.9, 3.3, 4.6, 7], range(1.40, -2.22, full ? 40 : 18));
  const pane = (p) => Math.max(Math.min(C.in(p), C.head(p)), Math.min(C.out(p), -C.rearSide(p)));
  can.panel([[C.in, 1, 0], [C.head, 1, 0], [C.hidden, 1, 0]], half.glass, bare);
  can.panel([[C.out, 1, 0], [C.rearSide, -1, 0], [C.hidden, 1, 0]], half.glass, bare);
  can.panel([[pane, -1, 0], [C.hidden, 1, 0], [C.window, -1, 0]], gloss, bare);

  // Like a seal just inside the paint: under it the light would shine through where the net is coarse.
  // From the seat only pieces that begin ahead of z 0.45 are drawn: the last of them is a long one
  glassFoot(well, [...range(0, 1.2, 22), 1.9, 2.42], -0.003, 0.005);

  const M = bag(); // what the full car's builders make, sorted into the few looks of these tiers
  buildMirrors(M);
  buildBay(M);
  buildLouvres(M, full ? 0.2 : 0.08);
  buildWing(wing, M, S);
  if (full) {
    noseInside(M, S.nose, some);
    floatingBlade(M, some);
    buildStructure(M, S, 0.35);
    buildExhaust(M, 0.2);
    S.hip.panel([[F.slot, 1, 0], [(p) => 1.02 - p.v, 1, 0]], well, { ...bare, offset: -0.028 });
    // Behind the upper rear corner of the intake, where flank and claw do not quite meet
    sheet(well, [0.76, 0.945].map((x) => [0.79, 0.87].map((y) => [x, y, -0.975])), [0, 0, 1], 0.2);
    // Ceiling over that slot: from low behind one looks up at the skin from inside
    S.upper.panel([[(p) => p.x - 0.45, 1, 0], [(p) => -1.96 - p.z, 1, 0], [(p) => 1.02 - p.v, 1, 0], [(p) => 4 - p.u, 1, 0]], well, { ...bare, flip: true, offset: -0.003 });
    half.titanium.add(M.titanium); half.brake.add(M.brake);
    M.mesh.t = M.mesh.t.map((_, k) => (k % 2 ? HEX(0, clamp(M.mesh.p[(k >> 1) * 3 + 1], 0, 1))[1] : HEX(clamp(M.mesh.p[(k >> 1) * 3], 0, 1), 0)[0]));
    M.mesh.a = M.mesh.a.map((a) => a * 0.45); // its cells are larger here than on the full car
    half.window.add(M.mesh);
  } else {
    floatingBlade(M, () => 4);
    flat(half);
  }
  half.carbon.add(M.carbon); satin.add(M.satin).add(M.louvre); well.add(M.well).add(M.black); gloss.add(M.gloss); shell.add(M.shell); half.mirror.add(M.mirror); half.indicator.add(M.indicator);
  lamps(half, full);

  const sign = PLATE_AT.z - 0.012;
  one.picture.quad(...[[1, -1, 0, 1], [-1, -1, 1, 1], [-1, 1, 1, 0], [1, 1, 0, 0]].map(([x, y, a, b]) => one.picture.vert(x * 0.165, PLATE_AT.y + y * 0.082, sign, 0, 0, -1, ...PLATE(a, b))));

  // Seats, dash and driver as seen through the glass; from the seat there is a real cockpit
  const cabin = bag(), driver = bag(), { wheel: steering } = buildCabin(cabin, driver, full ? 1 : 0, shape, C);
  buildDriver(driver, full);
  return { half, one, moving: [[BONE.wing, { shell: wing.shell, satin: wing.satin.add(wing.darkMetal) }]], cabin, driver, steering };
}
