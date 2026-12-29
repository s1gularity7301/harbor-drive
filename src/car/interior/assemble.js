// All pieces of the cockpit, each with the rigid part it belongs to. A generator, so
// that slow machines can build the cockpit a piece at a time while the game runs.
import * as THREE from 'three';
import { buildConsole, buildDash, buildLever, selectorMatrix } from './dash.js';
import { buildDoor, buildPedals, buildShell, buildTub } from './trim.js';
import { join, Kit } from './geo.js';
import { buildGauntlet, buildHand, buildSleeve } from './hands.js';
import { WHEEL } from './layout.js';
import { buildMirror } from './mirror.js';
import { FLIP } from './pose.js';
import { buildSeat } from './seats.js';
import { buildWheel } from './wheel.js';

const MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1);
// Three greys that the eye can tell apart: dash top dark against glare, leather in the
// middle, door cards light. One grey for all made the cabin a single dark area.
const shade = (kit, k) => {
  for (const name of ['leather', 'suede']) for (const p of kit.groups.get(name) ?? []) {
    p.col ??= new Float32Array(p.count * 3).fill(1);
    for (let i = 0; i < p.col.length; i++) p.col[i] *= k;
  }
  return kit;
};

// put(part name, kit) receives each piece. fine: the full model, otherwise the light
// one. sparse: without what only a turned head would show. hand: detail of the gloves
// in metres, 0 for no driver. Returns lamps, places of the shift lights and hinges.
export function* assemble(legends, put, { fine, sparse = false, hand = 0.0046 }) {
  const lamps = [], doorLamps = [], turn = (kit) => { for (const parts of kit.groups.values()) parts.forEach((p) => p.apply(FLIP)); return kit; };
  const w = buildWheel(legends, fine), kit = new Kit();
  for (const [i, s] of [1, -1].entries()) {
    const k = new Kit();
    k.merge(w.paddle, new THREE.Matrix4().makeScale(s, 1, 1));
    put(`paddle${i}`, turn(k));
  }
  const dial = fine ? new THREE.Vector3(...w.dial.at).applyMatrix4(FLIP) : null;
  put('wheel', turn(w.turning));
  put('column', turn(w.fixed));
  if (fine) put('dial', turn(w.dial));
  yield;
  kit.merge(shade(buildDash(legends, fine, lamps), 0.5));
  yield;
  kit.merge(buildConsole(legends, fine, lamps));
  const door = (own, list) => shade(buildDoor(legends, fine, list, own), 1.65);
  kit.merge(door(true, doorLamps));
  yield;
  kit.merge(door(false, []), MIRROR);
  for (const l of doorLamps) lamps.push(l, [-l[0], l[1], l[2], l[3], l[4]]);
  kit.merge(buildShell(legends, fine));
  yield;
  if (!sparse) kit.merge(buildTub(fine));
  kit.merge(buildMirror(fine));
  if (!sparse) { const seat = buildSeat(fine); for (const x of [WHEEL.x, -WHEEL.x]) kit.merge(seat, new THREE.Matrix4().makeTranslation(x, 0, 0)); }
  if (fine) put('lever', buildLever(true));
  else kit.merge(buildLever(false), selectorMatrix().multiply(new THREE.Matrix4().makeTranslation(-0.012, -0.034, 0)));
  const pivots = {};
  if (!sparse) for (const [name, { kit: k, pivot }] of Object.entries(buildPedals(fine))) {
    pivots[name] = pivot;
    if (fine) put(name, k); else kit.merge(k, new THREE.Matrix4().makeTranslation(...pivot));
  }
  put('cabin', kit);
  yield;
  if (hand) {
    const full = hand < 0.006, glove = buildHand(hand);
    const fore = join([buildSleeve([[0, 0.0300], [0.3, 0.0325], [1, 0.0435]], 0.262, 3, 0.2, full), buildGauntlet(full)]), upper = buildSleeve([[0, 0.0445], [1, 0.060]], 0.29, 12, 0, full);
    for (const i of [0, 1]) for (const [name, part] of [['hand', glove], ['fore', fore], ['upper', upper]]) {
      const k = new Kit();
      k.add('cloth', i ? part.mirrored() : part.clone());
      put(name + i, name === 'hand' ? turn(k) : k);
    }
  }
  return { lamps: new Float32Array(lamps.flat()), leds: w.leds, dial, pivots };
}
