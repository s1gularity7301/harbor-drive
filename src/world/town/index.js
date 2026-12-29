// The port town: houses, shops, shrine, temple, school, lanes and street furniture
// on the land side of the harbour straight and along the village road.
import * as THREE from 'three';
import { macroTexture } from '../roadTextures.js';
import { liteMaterial } from '../../fx/lite.js';
import { createCells } from './cells.js';
import { Mesher } from './mesher.js';
import { PlainMesher, createPlainMaterial } from './plain.js';
import { planSheet } from './sheet.js';
import { canvasTexture, hirePainters } from './painters.js';
import { createLeafMaterial, paintLeaves } from './plants.js';
import { createGlassMaterial, createTownMaterial, createWireMaterial } from './materials.js';
import { paintAtlas, rects } from './signs.js';
import { LAYER_SIZE, SURFACES, surfaceScales } from './textures.js';
import { layTown } from './layout.js';
import { layInfill } from './infill.js';
import { layRail } from './rail.js';
import { layServices } from './services.js';
import { createWires } from '../props/wires.js';
import { createLoose } from '../props/loose.js';
import { parkedCars } from '../props/parked.js';

export function createTown(ctx) {
  const timing = {};
  let mark = performance.now();
  const lap = (name) => { const now = performance.now(); timing[name] = Math.round(now - mark); mark = now; };

  const { quality, renderer } = ctx, { detail } = quality, rich = detail > 1;
  const anisotropy = Math.min(rich ? 8 : 4, renderer.capabilities.getMaxAnisotropy());
  const painters = hirePainters(quality.tier, rich, anisotropy);
  // The weak tiers draw everything from one small sheet; only the strong ones need the
  // tiling layers and the large sign atlas.
  let skin = null, colour = null, relief = null, signs = null, macro = null, material = null, looseMaterial = null, glass = null;
  if (rich) {
    [colour, relief] = painters.layers;
    signs = canvasTexture(paintAtlas(), anisotropy);
    lap('signs');
    macro = macroTexture();
    skin = {
      colour, detail: relief, signs, macro, surface: surfaceScales().map((q) => new THREE.Vector4(...q)),
      shelves: [new THREE.Vector4(...rects.goodsA), new THREE.Vector4(...rects.goodsB)],
    };
    material = createTownMaterial(skin); looseMaterial = createTownMaterial(skin);
    glass = createGlassMaterial();
  }
  const sheet = planSheet(quality.tier, { replace: !rich });
  sheet.texture = painters.sheet;
  sheet.fine = detail === 0; // shade is kept at the corners there
  lap('sheet');
  const plainMaterial = createPlainMaterial(ctx, sheet);
  const leaves = detail ? paintLeaves(rich ? 256 : 128) : null, leafMaterial = leaves && createLeafMaterial(ctx, leaves);
  const wireMaterial = detail ? createWireMaterial({ sharp: false }) : liteMaterial(ctx, { name: 'town-wires', color: 0x2a2d31, baked: true });

  const cells = createCells({ detail, reach: quality.reach, probe: quality.probe, material, glass, plainMaterial, leafMaterial, sheet }), wires = createWires();
  const loose = createLoose(ctx, rich ? looseMaterial : plainMaterial, rich ? null : () => new PlainMesher(sheet, 1024));
  const { placement, world } = ctx;
  const spotsBefore = placement.spots.length, walksBefore = placement.walkways.length;
  const town = layTown({ ctx, cells, wires, loose });
  lap('fronts');
  const overlay = rich ? new Mesher(2048) : new PlainMesher(sheet, 2048), rail = layRail(town, { world, track: ctx.track, placement, loose, overlay, parked: parkedCars(ctx) });
  const behind = layInfill(town, { world, placement });
  lap('infill');
  const services = layServices(town, { world, placement, wires, loose });
  footways(ctx, town);
  lap('services');

  const stats = cells.finish(), line = wires.finish(wireMaterial, { parts: rich ? 3 : 2, lines: detail === 0, steps: detail === 1 ? 0.6 : 1 }), props = loose.finish();
  lap('meshes');
  // The pictures arrive while the next departments are building, long before the first frame.
  const ready = painters.deliver().then(() => console.info('[town] painted', JSON.stringify(painters.took)));
  const object3d = new THREE.Group();
  object3d.name = 'town';
  object3d.add(cells.group, line.group, loose.group);
  // Paving of the level crossing lies on the road itself, so it is drawn a little nearer.
  const flat = rich ? createTownMaterial(skin) : createPlainMaterial(ctx, sheet, 'town-crossing');
  flat.polygonOffset = true; flat.polygonOffsetFactor = -1; flat.polygonOffsetUnits = -8;
  const crossing = new THREE.Mesh(overlay.geometry(), flat), centre = crossing.geometry.boundingSphere.center;
  crossing.name = 'town crossing'; crossing.receiveShadow = true; crossing.matrixAutoUpdate = false; crossing.visible = false;
  crossing.layers.set(1);
  object3d.add(crossing);
  Object.assign(stats, {
    timing, wires: line.triangles, spans: line.spans, loose: props, ...town.stats, behind, fronts: town.fronts, ...services, ...rail,
    spots: placement.spots.length - spotsBefore, walkways: placement.walkways.length - walksBefore,
    textureMB: Math.round(((rich ? LAYER_SIZE ** 2 * SURFACES * 8 + signs.image.width * signs.image.height * 4 : 0) + sheet.width * sheet.height * 4) * 1.333 / 1048576), sheet: `${sheet.width}x${sheet.height}`,
  });
  console.info('[town]', JSON.stringify(stats));

  const eye = new THREE.Vector3(), parked = parkedCars(ctx);
  object3d.add(parked.group); // so that its shaders are asked for together with the town's
  return {
    object3d,
    stats,
    ready,
    update(dt, state) {
      ctx.camera.getWorldPosition(eye);
      cells.update(eye, ctx.view?.coarse);
      parked.update(ctx.camera);
      crossing.visible = (eye.x - centre.x) ** 2 + (eye.z - centre.z) ** 2 < 230 * 230;
      const p = state?.position ?? eye;
      loose.update(dt, p.x, p.z);
    },
    dispose() {
      loose.dispose(); parked.dispose();
      object3d.traverse((o) => o.geometry?.dispose());
      for (const t of [colour, relief, signs, macro, sheet.texture, leaves]) t?.dispose();
      for (const m of [material, looseMaterial, flat, glass, wireMaterial, plainMaterial, leafMaterial]) m?.dispose();
    },
  };
}

// Where people walk beside the road itself.
function footways({ placement }, town) {
  const strip = (side, s0, s1, d, width, kind) => {
    const points = [];
    for (let s = s0; s <= s1; s += 8) { const f = town.beside(s, side, d); points.push({ x: f.x, y: town.h(f.x, f.z), z: f.z }); }
    placement.walkways.push({ points, width, kind });
  };
  strip('L', -112, 776, 2.1, 1.5, 'footway');
  // Clear of the poles by the gutter and of the doorsteps.
  strip('L', 800, 1290, 1.4, 0.7, 'footway');
  strip('R', 800, 1180, 1.4, 0.7, 'footway');
}
