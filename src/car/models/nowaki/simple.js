// The Nowaki for weak machines: cut from the same surfaces, with small things painted
// (picture.js).
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { buildCabin, buildDriver } from '../../exterior/cabin.js';
import { bag, ngon, Sheet, skin } from '../../exterior/mesher.js';
import { HEX, PLATE, WINDOW } from '../../exterior/picture.js';
import { BONE } from '../../exterior/rig.js';
import { WHITE } from '../../exterior/shape.js';
import { ARCH, boxDepth, canopyFields as C, CAP, doorAo, fields as F, lampY, onEnd, onFlank, PIPE, range, skinAo } from './body.js';
import { buildExhaust, buildLip, buildMirrors, buildSpine, EXHAUST, PLATE_AT } from './details.js';
import { BRAKE, brakeY, EYES, LAMP_END, LINE, lineY, REVERSE, reverseY, STROKES, TAIL_STROKES } from './lamps.js';
import { NAME, PORT_AREA } from './picture.js';
import { BLADES, bladeY, buildBlades, buildInner, buildNose, diffuser, setBack, splitter } from './structure.js';
import { arcEnd, arcOf, beltAt, beltUv, canopyAt, doorAt, NV, shape, topAt } from './surface.js';

// A strip that follows nose or tail; at(t) -> [s, y0, y1, lift at y0, lift at y1]
const ribbon = (part, at, n, rear = false) => {
  let last;
  for (let k = 0; k <= n; k++) {
    const [s, y0, y1, l0, l1 = l0] = at(k / n), ids = [[y0, l0], [y1, l1]].map(([y, d]) => { const p = onEnd(s, y, rear), l = Math.hypot(p.nx, p.nz); return part.vert(p.x + (p.nx / l) * d, y, p.z + (p.nz / l) * d, p.nx, p.ny, p.nz); });
    if (last) { if (rear) part.quad(last[0], last[1], ids[1], ids[0]); else part.quad(last[0], ids[0], ids[1], last[1]); }
    last = ids;
  }
};

// full: low; without it lite.
export function simple(full) {
  const half = bag(), one = bag(), { satin, well, shell } = half;
  const us = full ? [1.3, 2, 2.7, 3.4, 4, 4.6, 5.2, 5.8, 6.4, 7, 7.7, 8.4, 9.2, 10, 10.8, 11.6, 12.4, 13, 13.6, 14.3, 15] : [1.3, 2.4, 3.6, 4.6, 5.6, 6.8, 8.2, 9.8, 11.4, 12.8, 14, 15];
  const vs = range(0, NV - 1, full ? 100 : 38);
  const belt = new Sheet(beltAt, us, vs, beltUv), front = new Sheet(doorAt, us, vs.filter((v) => v < 13.4), beltUv);
  const wheels = [[F.archF, 1, 0], [F.archR, 1, 0]], cut = (p) => Math.max(F.door(p), F.fore(p)); // + door, wing and nose
  const depth = (p) => (F.mouth(p) > -0.012 ? 0.08 : F.tail(p) > -0.012 ? 0.10 : F.archF(p) < 0.012 || F.archR(p) < 0.012 ? 0.04 : 0);
  const holes = full ? { wall: well, depth, floor: 0, plain: true } : { edges: false };
  // Behind the lip of the box the door lies in the dark; lite has too few corners for that and
  // leaves it to the picture
  const shade = full ? (p) => doorAo(p) * (F.scoop(p) > 0 && F.lip(p) > -0.01 ? 0.12 : 1) : skinAo;
  front.panel([...wheels, [F.bonnet, -1, 0], [F.gap, 1, 0], [cut, 1, 0], ...(full ? [[F.mouth, -1, 0]] : [])], half.paint, { ...holes, ao: shade });
  belt.panel([...wheels, [F.deck, -1, 0], [F.gap, 1, 0], [cut, -1, 0], ...(full ? [[F.tail, -1, 0]] : [])], half.paint, { ...holes, ao: skinAo });
  // The box in the door, with its dark inside
  const box = [[F.door, 1, 0], [F.gap, 1, 0], [F.apart, 1, 0.002], [F.lip, 1, 0]];
  belt.panel(box, half.paint, { edges: false, ao: skinAo });
  belt.panel(box, well, { offset: -0.006, flip: true, edges: false });
  if (full) { // honeycomb behind nose and tail
    const hex = (p) => { const rear = p.v > 10, s = rear ? arcEnd - arcOf(p.v) : arcOf(p.v); return HEX(clamp(s / 1.25, 0, 1), clamp((p.y - (rear ? 0.38 : 0.19)) / 0.6875, 0, 1)); };
    const back = (d, under) => new Sheet(setBack(d, under), range(4.4, 14, 10), range(0, NV - 1, 50), hex);
    back(0.075, 0.02).panel([[F.mouth, 1, -0.02]], half.window, { edges: false, ao: 0.6 });
    back(boxDepth(0.095), 0.004).panel([[F.tail, 1, -0.05]], half.window, { edges: false, ao: (p) => 0.6 - 0.45 * smoothstep(0.55, 0.95, arcEnd - arcOf(p.v)) });
    buildInner(well, 5, 50, -0.008);
    belt.panel([[F.tail, 1, 0], [F.bib, 1, 0]], satin, { offset: -0.030, edges: false });
    buildNose(shell, 14, 2);
    buildBlades(shell, 14, 3);
  } else {
    for (const b of BLADES) for (const up of [0, 1]) ribbon(shell, (t) => { const s = b.end * 0.965 * t, y = bladeY(b, s); return up ? [s, y + 0.012, y + 0.026, 0.026, 0.002] : [s, y - 0.020, y + 0.012, 0.018, 0.026]; }, 6, true);
  }

  // Bonnet and rear deck run a little way under the wings, so no slit opens
  const top = new Sheet(topAt, range(0, 0.78, full ? 12 : 5), range(2.40, 0.62, full ? 26 : 10));
  top.panel([[F.bonnet, 1, -0.012], [F.gap, 1, full ? 0.03 : -0.02]], shell, { offset: full ? -0.0006 : -0.002, edges: false });
  if (full) top.panel([[F.bonnet, 1, -0.012], [F.gap, 1, -0.05], [F.gap, -1, -0.05]], half.black, { offset: -0.012, edges: false, ao: 0.5 });
  const deck = new Sheet(topAt, range(0, 0.78, full ? 12 : 5), range(-0.7, -2.2, full ? 20 : 8));
  deck.panel([[F.deck, 1, -0.012], [F.gap, 1, -0.01]], shell, { offset: full ? -0.0006 : -0.002, edges: false });

  // Canopy: dark visor under a painted roof; the slots of the engine cover are painted
  const can = new Sheet(canopyAt, full ? [0, 0.7, 1.3, 1.8, 2.2, 2.6, 2.9, 3.15, 3.5, 4, 5, 6, 7] : [0, 1.2, 2.2, 2.9, 3.4, 4.6, 7], range(1.30, -2.10, full ? 48 : 22), (p) => WINDOW(clamp(p.x / PORT_AREA.x, 0, 1), clamp((PORT_AREA.z - p.z) / PORT_AREA.l, 0, 1)));
  const S = { edges: false };
  can.panel([[C.visor, -1, 0], [C.hidden, 1, 0]], half.paint, S);
  can.panel([[C.visor, 1, 0], [C.in, 1, 0], [C.hidden, 1, 0]], half.glass, S);
  can.panel([[C.visor, 1, 0], [C.out, 1, 0], [C.hidden, 1, 0], [C.body, 1, 0]], half.glass, S);
  can.panel([[C.visor, 1, 0], [C.in, -1, 0], [C.out, -1, 0], [C.hidden, 1, 0]], half.gloss, S);
  buildSpine(one.shell, full ? 16 : 6);

  // Mirrors, the lip of the tail, floor furniture
  const M = bag();
  buildMirrors(M, full ? 1 : 0);
  shell.add(M.shell); satin.add(M.carbon);
  half.mirror.add(M.mirror);
  if (full) half.gloss.add(M.gloss);
  const lip = bag();
  buildLip({ shell: lip.shell, satin: lip.satin }, full ? 14 : 6);
  diffuser(satin, well, full ? 7 : 3);
  splitter(satin, full ? 0.4 : 0.2);
  // Wheel wells: a half drum behind each wheel, with its inner wall
  for (const [{ y, z, r }, inner, front] of [[ARCH[0], 0.51, true], [ARCH[1], 0.47, false]]) {
    const n = full ? 14 : 7, rows = [], t0 = -0.62, t1 = Math.PI - (front ? t0 : 0), R = r + 0.006;
    for (let k = 0; k <= n; k++) {
      const t = lerp(t0, t1, k / n), cy = y + R * Math.sin(t), cz = z + R * Math.cos(t);
      rows.push([[onFlank(cz, Math.max(cy, 0.24)).x - 0.012, cy, cz], [inner, Math.min(cy, front ? 0.59 : 9), cz]]);
    }
    skin(well, rows, { closed: false, caps: false });
    const mid = well.vert(inner, y, z, 1, 0, 0), rim = rows.map((o) => well.vert(...o[1], 1, 0, 0));
    for (let k = 0; k < n; k++) well.tri(mid, rim[k + 1], rim[k]);
  }
  const quad = (part, pts, nrm, uv) => part.quad(...pts.map((p, k) => part.vert(...p, ...nrm, ...(uv ? uv[k] : WHITE))));
  quad(well, [[0, 0.118, 2.3], [0, 0.118, -1.6], [0.62, 0.118, -1.6], [0.62, 0.118, 2.3]], [0, -1, 0]);
  quad(well, [[0.62, 0.118, 0.95], [0.62, 0.118, -0.95], [0.93, 0.118, -0.95], [0.93, 0.118, 0.95]], [0, -1, 0]);

  // Tail pipes, number plate, the name on its bar, filler caps
  if (full) {
    const E = bag();
    buildExhaust(E, false);
    half.titanium.add(E.titanium); well.add(E.black);
    const { at: p } = CAP, l = Math.hypot(p.ny, p.nz), c = satin.vert(p.x + p.nx * 0.003, p.y + p.ny * 0.003, p.z + p.nz * 0.003, p.nx, p.ny, p.nz);
    const rim = ngon(10, 0.040).map(([a, b]) => satin.vert(p.x + p.nx * 0.001 + l * a, p.y + p.ny * 0.001 - (p.nx * p.ny / l) * a - (p.nz / l) * b, p.z + p.nz * 0.001 - (p.nx * p.nz / l) * a + (p.ny / l) * b, p.nx, p.ny, p.nz));
    rim.forEach((v, k) => satin.tri(c, rim[(k + 1) % 10], v));
  } else {
    for (const [r, part, d] of [[1, half.titanium, 0], [0.84, well, 0.002]]) {
      const at = (a, b) => part.vert(PIPE.x + a * PIPE.w * r, PIPE.y + b * PIPE.h * r, EXHAUST.z - d, 0, 0, -1), c = at(0, 0), e = ngon(8, 1).map(([a, b]) => at(a, b));
      e.forEach((v, k) => part.tri(c, e[(k + 1) % 8], v));
    }
  }
  const sign = (w, y0, y1, z, uv) => quad(one.picture, [[w, y0, z], [-w, y0, z], [-w, y1, z], [w, y1, z]], [0, 0, -1], [uv(0, 1), uv(1, 1), uv(1, 0), uv(0, 0)]);
  sign(0.165, PLATE_AT.y - 0.082, PLATE_AT.y + 0.082, full ? PLATE_AT.z - 0.006 : -2.240, PLATE);
  sign(0.108, lineY(0) - 0.017, lineY(0) + 0.017, full ? -2.224 : -2.246, NAME);

  // Lamps: strips a little wider than on the full car, or they would fall between pixels
  const n = full ? 1 : 0.4, steps = (k) => Math.max(3, Math.round(k * n)), wide = full ? 1 : 1.7, up = full ? 0.002 : 0.008;
  ribbon(half.drl, (t) => { const s = lerp(...LAMP_END, t), y = lampY(s, 0.18), h = 0.0042 * wide; return [s, y - h, y + h, up]; }, steps(18));
  // The strokes that slant like rain: s at the foot, how far they lean, where they begin and end
  const stroke = (part, s, lean, y0, y1, w, lift, rear) => {
    const p = [[s - w, y0], [s + w, y0], [s + w + lean, y1], [s - w + lean, y1]].map(([a, y]) => { const q = onEnd(a, y, rear), l = Math.hypot(q.nx, q.nz); return part.vert(q.x + (q.nx / l) * lift, y, q.z + (q.nz / l) * lift, q.nx, q.ny, q.nz); });
    if (rear) p.reverse();
    part.quad(...p);
  };
  for (const s of STROKES) stroke(half.drl, s, 0.034, lampY(s, 0.2), lampY(s + 0.034, 0.88), 0.0042 * wide, up);
  for (const s of EYES) stroke(half.low, s + 0.008, 0.008, lampY(s, 0.42), lampY(s, 0.80), 0.011, up);
  ribbon(half.indicator, (t) => { const s = lerp(0.98, 1.165, t), y = lampY(s, 0.90); return [s, y - 0.0035, y + 0.0035, up]; }, steps(8));
  const bar = (part, [s0, s1], y, h, deep, k) => ribbon(part, (t) => { const s = lerp(s0, s1, t); return [s, y(s) - h * wide, y(s) + h * wide, full ? -deep : 0.006]; }, steps(k), true);
  bar(half.tail, LINE, lineY, 0.0058, 0.006, 20);
  bar(half.brake, BRAKE, brakeY, 0.0055, 0.012, 12);
  bar(half.reverse, REVERSE, reverseY, 0.0050, 0.034, 3);
  for (const s of TAIL_STROKES) stroke(half.tailEnd, s - 0.034, 0.034, lineY(s) - 0.019, lineY(s) + 0.013, 0.0055 * wide, full ? -0.008 : 0.006, true);
  bar(half.brake, [0, 0.13], () => 0.8865, 0.003, -0.003, 3);

  // Seats, dash and driver as seen through the glass; from the seat there is a real cockpit
  const cabin = bag(), driver = bag(), { wheel: steering } = buildCabin(cabin, driver, full ? 1 : 0, shape, C);
  buildDriver(driver, full);
  return { half, one, moving: [[BONE.wing, lip]], cabin, driver, steering };
}
