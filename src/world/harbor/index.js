// The fishing harbour of 汐見浦, on the sea side of the start straight.
import * as THREE from 'three';
import { BASIN, BAY, createYard } from './layout.js';
import { buildBuildings } from './buildings.js';
import { createCheapMaterials } from './cheap.js';
import { createFleet } from './fleet.js';
import { placeGear } from './gear.js';
import { INLET_SPOTS, createInlet } from './inlet.js';
import { Kit } from './kit.js';
import { createMaterials } from './materials.js';
import { placeScenes } from './scenes.js';
import { createProps, placeProps } from './props.js';
import { buildSeaworks, planSlipway } from './seaworks.js';
import { createSight } from './sight.js';
import { lightTheBay } from './nightSea.js';

export function createHarbor(ctx) {
  const timing = {};
  let mark = performance.now();
  const lap = (name) => { const now = performance.now(); timing[name] = Math.round(now - mark); mark = now; };

  const object3d = new THREE.Group();
  object3d.name = 'harbour';
  const yard = createYard(ctx), { tier } = yard;
  const materials = tier.cheap ? createCheapMaterials(ctx) : createMaterials(ctx);
  yard.signs = materials.signs; yard.stain = materials.stain;
  lap('textures');
  planSlipway(yard);
  const fleet = createFleet(ctx, yard, materials);
  lap('fleet');
  const props = createProps(ctx, materials, tier);
  const seaworks = buildSeaworks(yard, props.tetrapods);
  lightTheBay();
  placeProps(yard, props);
  lap('props');
  yard.describe(() => {
    seaworks.describe();
    buildBuildings(yard);
    placeGear(yard);
    placeScenes(yard);
    for (const build of yard.extra) build();
  });
  lap('quay');
  const inlet = createInlet(ctx, yard, materials);
  lap('inlet');
  const quay = yard.finish(materials, object3d);
  seaworks.build(materials.kit);
  props.build();
  object3d.add(seaworks.group, props.group, fleet.group, inlet.group);
  // The car's reflection probe draws the scene once more for every side: it gets the plain
  // shapes on layer 2 only, all else goes to layer 1.
  let mirror = null;
  if (tier.mirror) {
    mirror = fleet.mirror(new Kit(1600, 'lite')).mesh('harbour-mirror', materials.kit, { shadow: false });
    object3d.traverse((o) => { if (o.isMesh && !(o.layers.mask & 4)) o.layers.set(1); });
    mirror.layers.set(2);
    object3d.add(mirror);
  }
  lap('meshes');
  ctx.modules.sea?.setBasin?.(BASIN);
  ctx.modules.sea?.addBasin?.(BAY);

  const sight = createSight(ctx.world, [INLET_SPOTS]);
  const last = new THREE.Vector3(1e9, 0, 0);
  const size = new THREE.Vector2();
  let zoomed = 0, version = -1;
  return {
    object3d, timing, fleet, props, inlet, sight,
    stats: () => ({
      timing, boats: fleet.counts, textureMB: Math.round(materials.memory / 1e5) / 10,
      triangles: { quay: quay.triangles, breakwaters: seaworks.triangles, mirror: mirror ? mirror.geometry.drawRange.count / 3 : 0, inlet: inlet.triangles, fleet: Math.round(fleet.triangles), instanced: Math.round(props.all.reduce((n, p) => n + p.triangles, 0)) },
    }),
    update(dt, state) {
      const { camera } = ctx, zoom = (Math.tan((camera.fov * Math.PI) / 360) / 0.577) * (ctx.view?.coarse ?? 1);
      // Three-sided lines a touch over one pixel wide: there is no multisampling to mend thinner ones.
      if (!tier.cheap) materials.uniforms.thinLine.value = 1.4 / Math.max(400, ctx.renderer.getDrawingBufferSize(size).y);
      if (dt > 0) sight.update(camera.position);
      quay.update(camera, dt, sight);
      fleet.update(dt, camera, zoom, sight);
      props.update(dt, state);
      seaworks.update(dt);
      if (last.distanceToSquared(camera.position) > 36 || Math.abs(zoom - zoomed) > 0.05 || version !== sight.version) {
        version = sight.version;
        last.copy(camera.position); zoomed = zoom;
        if (mirror) mirror.visible = Math.hypot(Math.max(-500 - last.x, last.x - 330, 0), last.z - 640) < tier.mirror;
        inlet.update(camera.position, zoom, sight);
        for (const p of props.all) p.refresh(camera.position, zoom);
      }
    },
    dispose() {
      object3d.traverse((o) => { if (o.isMesh && !o.isBatchedMesh) o.geometry.dispose(); });
      fleet.dispose(); props.dispose(); materials.dispose();
    },
  };
}
