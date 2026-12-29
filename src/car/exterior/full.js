// The car for medium and high: everything modelled, in eight draw calls and a shadow.
// high has every bolt; medium is cut from the same surfaces with a wider mesh.
import * as THREE from 'three';
import { CAR } from '../../core/carSpec.js';
import { createMaterials, PAINTS, surface } from '../materials.js';
import { buildScreens } from '../models/gth/body.js';
import { discTextures, tyreTextures, wheelParts } from '../wheels.js';
import { createCaster } from './caster.js';
import { GLOW, glows } from './glow.js';
import { MIRROR_ID } from './mirrorView.js';
import { Part } from './mesher.js';
import { createMotion } from './motion.js';
import { contactShadow, decalTexture, decalUv } from './pieces.js';
import { BONE, createRig, drawFrom, linear, Packer } from './rig.js';
import { WHITE } from './shape.js';
import { installSheet, studioEnvironment, studioFloor } from './studio.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// colour, roughness, metal, lacquer (0 to 3), glow
const LOOK = {
  black: ['#08090a', 0.95], well: ['#050506', 1], inside: ['#0c0d0f', 0.9], gloss: ['#040506', 0.12, 0, 3], louvre: ['#0a0b0c', 0.42, 0, 1], frit: ['#050506', 0.35], rubber: ['#111112', 0.8],
  brushed: ['#e7e9ea', 0.46, 1], cast: ['#8c9094', 0.52, 1], darkMetal: ['#3a3d41', 0.52, 1], anodised: ['#b5121c', 0.42, 1], reflector: ['#8c0a10', 0.18, 0, 3], wrinkle: ['#9c0d14', 0.6, 0.1], cable: ['#d9560a', 0.55],
  titanium: ['#a9a196', 0.27, 1], rim: ['#6e7277', 0.30, 1, 2], hat: ['#5d6166', 0.42, 1], nut: ['#b5121c', 0.42, 1, 1], caliper: ['#d9a227', 0.36, 0.1, 3],
  // The glass of the mirrors: a third of the true surroundings, the rest is painted
  mirror: ['#8b95a3', 0.05, 1, 0, MIRROR_ID], chrome: ['#dfe6ea', 0.08, 1],
  drl: ['#b9c2c8', 0.35, 0, 0, GLOW.drl], low: ['#9aa2a8', 0.35, 0, 0, GLOW.low], tail: ['#3a0204', 0.35, 0, 0, GLOW.tail], tailL: ['#3a0204', 0.35, 0, 0, GLOW.tailL], tailR: ['#3a0204', 0.35, 0, 0, GLOW.tailR],
  brake: ['#3a0204', 0.3, 0, 2, GLOW.brake], reverse: ['#9aa0a4', 0.35, 0, 0, GLOW.reverse], indicatorL: ['#6b3c0c', 0.35, 0, 0, GLOW.indicatorL], indicatorR: ['#6b3c0c', 0.35, 0, 0, GLOW.indicatorR],
  cloth: ['#2a2b2f', 0.9], trim: ['#141518', 0.75], dash: ['#1d1e21', 0.8], suit: ['#3d424b', 0.85], glove: ['#0f0f11', 0.7], helmet: ['#b4b7b9', 0.25, 0, 3], stripe: ['#a80f1a', 0.25, 0, 3], visor: ['#0a0b0d', 0.06, 0, 3],
  carbon: ['#ffffff', 0.38, 0.2, 3], satin: ['#ffffff', 0.55, 0.1, 1], paint: ['#ffffff'],
  disc: ['#ffffff', 0.4, 0.5, 0, GLOW.discF], discR: ['#ffffff', 0.4, 0.5, 0, GLOW.discR], badge: ['#ffffff', 0.22, 1], plate: ['#ffffff', 0.45], label: ['#ffffff', 0.4],
};
// `tint` is `glass` seen from outside: a car may darken it (`glass` of the model), the seat never notices
const GLASS = { engineGlass: ['#0c1212', 0.18], lens: ['#9aa2a6', 0.08], lensRed: ['#2a0204', 0.16], glass: ['#0a1210', 0.46], tint: ['#0a1210', 0.46] };

// Heat tint along the pipes, by how far a point is from the exit: bare metal, straw,
// bronze, purple, blue.
const HEAT = [[0, '#6a6664'], [0.006, '#5c6f8c'], [0.012, '#5f527e'], [0.018, '#8a5f58'], [0.028, '#a98a58'], [0.050, '#b3a488'], [0.09, '#a9a196']].map(([d, c]) => [d, linear(c)]);
const heated = (part, exit) => {
  part.c = [];
  for (let k = 0; k < part.count; k++) {
    const d = Math.max(0, part.p[k * 3 + 2] - exit), i = Math.max(1, HEAT.findIndex(([e]) => e >= d)), [a, ca] = HEAT[i - 1], [b, cb] = HEAT[i], f = Math.min(1, (d - a) / (b - a));
    part.c.push(...ca.map((x, j) => x + (cb[j] - x) * f));
  }
  return part;
};
const unmarked = (part) => { for (let k = 0; k < part.t.length; k += 2) { part.t[k] = WHITE[0]; part.t[k + 1] = WHITE[1]; } return part; };

// q: 1 for high, less for a wider mesh. Returns one Packer per material.
function pack(model, q) {
  const rich = q === 1, look = surface({ ...LOOK, ...model.look });
  const { half, outer = {}, one, engine = {}, moving = [], cabin, driver, steering } = model.full(q);
  if (half.titanium.count) heated(half.titanium, model.hot);

  const P = { paint: new Packer(look), trim: new Packer(look), carbon: new Packer(look), rubber: new Packer(look), disc: new Packer(look), mesh: new Packer(look), decal: new Packer(look), glass: new Packer((n) => [...linear(GLASS[n][0]), 0, 0, (n === 'tint' && model.glass) || GLASS[n][1]]) };
  const home = (name) => (name === 'paint' || name === 'shell' ? 'paint' : name === 'carbon' || name === 'satin' ? 'carbon' : name === 'mesh' ? 'mesh' : GLASS[name] ? 'glass' : 'trim');
  const put = (name, part, o) => P[home(name)].add(name === 'shell' ? unmarked(part) : part, name === 'shell' ? 'paint' : name === 'mesh' ? 'black' : name, o);

  // Of what lies behind the seats or faces away nothing is drawn in the cockpit
  const front = new Set(['paint', 'shell', 'black', 'gloss', 'frit', 'carbon', 'mirror', 'chrome', 'indicator', 'inside']), where = (name) => (front.has(name) ? 'both' : 'out');
  for (const [name, part] of Object.entries(engine)) put(name, part, { side: 0, where: 'near' });
  for (const [name, part] of Object.entries(half)) {
    if (GLASS[name]) continue;
    if (name === 'indicator' || name === 'tailEnd') {
      const [l, r] = name === 'indicator' ? ['indicatorL', 'indicatorR'] : ['tailL', 'tailR'];
      put(l, part, { where: where(name) });
      put(r, part, { side: -1, where: where(name) });
    } else put(name, part, { side: 0, twoSided: name === 'frit', where: name === 'inside' ? 'in' : where(name) });
  }
  for (const [name, part] of Object.entries(outer)) if (!GLASS[name]) put(name, part, { side: 0, twoSided: name === 'frit', where: 'out' });
  // Behind the engine window first, then lamp glass, then the screens over all of it
  for (const name of ['engineGlass', 'lens', 'lensRed', 'glass']) for (const set of [half, outer]) put(name === 'glass' ? 'tint' : name, set[name], { side: 0, where: 'out' });
  let screens = half.glass;
  if (!screens.count) buildScreens((screens = new Part()), rich ? 1 : 0.7);
  put('glass', screens, { side: 0, back: true, where: 'in' });
  for (const [name, part] of Object.entries(one)) {
    if (name === 'plate' || name === 'badge') P.decal.add(name === 'plate' ? decalUv(part, 'plate') : part, name, { where: 'out' });
    else put(name, part, { where: name === 'rubber' || name === 'gloss' ? 'both' : 'out' });
  }
  for (const [bone, set] of moving) for (const [name, part] of Object.entries(set)) put(name, part, { bone, where: 'out' });
  for (const [name, part] of Object.entries(driver)) put(name, part, { where: 'out' });
  for (const [name, part] of Object.entries(cabin)) put(name, part, { side: 0, where: 'out' });
  put('trim', steering, { bone: BONE.wheel, where: 'out' });

  for (const ahead of [true, false]) {
    const w = wheelParts(model.spec, ahead, rich ? 1 : 0.62, model.wheels), axle = ahead ? 0 : 2;
    for (const right of [0, 1]) {
      const spin = { bone: BONE.spin + axle + right, where: 'out' }, still = { bone: BONE.corner + axle + right, side: right ? -1 : 1, where: 'out' };
      P.rubber.add(w.rubber, 'plate', spin);
      P.disc.add(w.disc, ahead ? 'disc' : 'discR', spin);
      put('rim', (right && w.rim.right) || w.rim, spin);
      put('hat', w.hat, { ...spin, where: 'near' });
      put('nut', w.nut, spin);
      put('caliper', w.caliper[right].part, still);
      P.decal.add(decalUv(w.caliper[right].label, 'label'), 'label', still);
    }
  }
  return P;
}

export function createFullExterior(ctx) {
  const rich = ctx.quality.detail > 2;
  const object3d = new THREE.Group(), rig = createRig(), shadow = contactShadow();
  object3d.name = 'exterior';
  const motion = createMotion(ctx, rig, shadow);
  const mats = createMaterials(rig, { rich, tyre: tyreTextures(), discs: discTextures(0.60), sunward: ctx.sun.direction }), meshes = {};
  // From the seat only what lies ahead of it is drawn
  const eye = CAR.eye, seats = [V(eye.x, eye.y + 0.05, eye.z), V(eye.x - 0.1, eye.y - 0.04, eye.z - 0.1), V(eye.x + 0.1, eye.y, eye.z - 0.05), V(0, 0.95, 0.98)];
  for (const name of Object.keys(mats.all)) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mats.all[name]);
    mesh.name = name;
    mesh.receiveShadow = name !== 'glass';
    // The parts move in the shader, so the bounds of the geometry say nothing
    mesh.frustumCulled = false;
    object3d.add(mesh);
    meshes[name] = mesh;
  }
  meshes.decal.renderOrder = 1;
  meshes.glass.renderOrder = 4;
  const caster = createCaster(rig, true);
  object3d.add(shadow, caster);

  mats.setPaint(PAINTS[0].color);
  if (!ctx.modules?.sky && !ctx.scene.environment) {
    ctx.scene.environment = studioEnvironment(ctx.renderer, ctx.sun);
    if (!ctx.modules?.world) object3d.add(studioFloor());
  }
  if (ctx.params?.has('studio')) installSheet(ctx);
  const size = new THREE.Vector2(), at = new THREE.Vector3(), all = Object.values(meshes);
  let view = 'chase', place = 'outside', model = null;
  const show = (next) => { if (next !== place) { place = next; for (const m of all) drawFrom(m, place); } };
  return {
    object3d,
    paints: PAINTS.map(({ name, color }) => ({ name, color })),
    setPaint: mats.setPaint,
    setIndicators: motion.setIndicators,
    lamp: motion.lamp, // 0 to 1: what is lit just now, for the light it throws
    get exhausts() { return model.exhausts.map(({ position, direction }) => ({ position: V(...position), direction: V(...direction) })); },
    // Puts another body on the same materials: only shapes and two pictures are new.
    wear(next) {
      const started = performance.now();
      model = next;
      motion.wear(model);
      for (const [name, packer] of Object.entries(pack(model, rich ? 1 : 0.7))) {
        const mesh = meshes[name];
        mesh.geometry.dispose();
        mesh.geometry = packer.sort(seats, rig.bones, (p) => p.z > -0.62).build();
        mesh.geometry.boundingSphere = new THREE.Sphere(V(0, 0.6, 0), 2.6);
        drawFrom(mesh, place);
      }
      mats.wear(model.picture('full'), decalTexture(model.badge));
      caster.wear(model);
      shadow.wear(model);
      console.info(`[exterior] built in ${(performance.now() - started).toFixed(0)} ms`);
    },
    get view() { return view; },
    update(dt, state) {
      motion.update(dt, state);
      glows(mats.glow, motion.lamp);
      mats.sky.uOpenSky.value = ctx.scene.environment;
      mats.sky.uOpen.value = ctx.scene.environmentIntensity ?? 1;
      // Metres to a pixel, one metre away
      const { camera } = ctx;
      ctx.renderer.getDrawingBufferSize(size);
      mats.pixel.value = 2 / (camera.projectionMatrix.elements[5] * size.y);
      if (place === 'seat') return;
      // Engine and brake hubs are left out where they would be a few pixels
      const d = at.setFromMatrixPosition(object3d.matrixWorld).distanceTo(camera.position), limit = rich ? 14 : 9;
      show(d > limit + (place === 'far' ? 0 : 1.5) ? 'far' : 'outside');
    },
    setView(mode) {
      view = mode;
      const seat = mode === 'cockpit' || mode === 'hood';
      show(seat ? 'seat' : 'outside');
      mats.inside.value = mode === 'cockpit' ? 1 : 0;
      meshes.glass.visible = mode !== 'hood';
      caster.userData.inside = mode === 'cockpit';
    },
    dispose() {
      for (const o of [...all, caster, shadow]) { o.geometry.dispose(); }
      for (const o of [caster, shadow]) o.material.dispose();
      mats.dispose();
    },
  };
}
