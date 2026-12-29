// The world as other departments see it: the lap, the ground under any point,
// and the solid things beside the road. See docs/ARCHITECTURE.md.
import * as THREE from 'three';
import { liteMaterial } from '../fx/lite.js';
import { createTrack } from './track.js';
import { createColliders } from './trackColliders.js';
import { createGround } from './trackGround.js';
import { BRIDGE, createProfile, LEFT, QUAY, RIGHT, TUNNEL } from './trackProfile.js';
import { createField } from './terrainField.js';
import { createTerrain } from './terrain.js';
import { createLiteTerrain } from './terrainLite.js';
import { hireCrew } from './terrainCrew.js';
import { createTerrainMaterial } from './terrainMaterial.js';
import { macroTexture } from './roadTextures.js';
import { createLiteTexture, grainOver } from './roadLiteTextures.js';
import { createRoadMaterials } from './roadMaterials.js';
import { createStations } from './roadStations.js';
import { createMarks } from './roadMarks.js';
import { buildRoad, layMarkings } from './road.js';
import { buildLiteRoad } from './roadLite.js';
import { planFor } from './roadPlan.js';
import { createSight } from './roadSight.js';
import { buildVerges, heightsIn } from './roadVerge.js';
import { buildBarriers, QUAY_GAPS } from './roadBarriers.js';
import { buildBridge, buildQuay } from './roadBridge.js';
import { buildCliffs } from './roadCliffs.js';
import { buildStones } from './roadStones.js';
import { buildFittings } from './roadFittings.js';
import { buildTunnel, createTunnelLight } from './roadTunnel.js';
import { createHardscape } from './roadHardscape.js';
import { buildWalls } from './roadWalls.js';

export async function createWorld(ctx) {
  const timing = {}, plan = planFor(ctx.quality), sun = ctx.sun?.direction ?? new THREE.Vector3(-0.86, 0.29, 0.42).normalize();
  let mark = performance.now();
  const lap = (name) => { const now = performance.now(); timing[name] = Math.round(now - mark); mark = now; };

  // The line, the lie of the land and the solid things are the same in every tier.
  const survey = () => {
    const track = createTrack(), profile = createProfile(track), field = createField(track, profile, plan.tiles);
    const marks = createMarks(track), stations = createStations(track, profile, field, plan, marks.breaks);
    const tunnelLight = createTunnelLight(track, profile, sun), meshers = createHardscape(stations, track, sun, plan);
    return { plan, sun, track, profile, field, marks, stations, colliders: createColliders(), light: tunnelLight, tunnelLight, meshers };
  };
  const { parts, terrain, verges, object3d, materials, dispose, stats } = await (plan.cheap ? buildCheap : buildFull)(ctx, plan, sun, survey, lap);
  const { track, profile, field, stations, marks, colliders } = parts;
  object3d.name = 'world';
  object3d.updateMatrixWorld(true);
  // What stands behind a hill is not drawn. In the finer tiers it may still throw a
  // shadow into the picture, so there it has to be far away as well.
  const sight = createSight({ track, tunnel: profile.tunnel, heightAt: terrain.tileHeight, least: plan.cheap ? 0 : 450 });
  object3d.traverse((mesh) => { if (mesh.isMesh) sight.add(mesh); });
  sight.begin();
  lap('sight');
  const surface = createGround({ track, profile, field, stations, terrain, verges, marks });

  return {
    object3d,
    update() { if (ctx.camera) sight.update(ctx.camera.matrixWorld.elements); },
    track,
    colliders,
    ground: surface.ground,
    terrainHeight: surface.terrainHeight,
    isRoad(x, z, margin = 0) {
      const at = track.locate(x, z, -1);
      return Math.abs(at.l) < at.hw + margin;
    },
    sections: track.sections,
    quay: { ...QUAY, gaps: QUAY_GAPS },
    tunnel: { ...profile.tunnel },
    bridge: { ...profile.bridge },
    // Beyond the contract, for placing things beside the road.
    barrierAt: (side, s) => profile.barrierAt(side === 'left' ? LEFT : RIGHT, s),
    shelfAt: (side, s) => profile.valueAt('shelf', side === 'left' ? LEFT : RIGHT, s),
    vergeAt: (side, s) => profile.vergeAt(side === 'left' ? LEFT : RIGHT, s),
    canopyAt: surface.canopyAt,
    tunnelSection: TUNNEL,
    bridgeSection: BRIDGE,
    materials,
    stats: { timing, ...stats, colliders: colliders.all.length },
    sight,
    dispose() {
      sight.dispose();
      object3d.traverse((o) => o.geometry?.dispose());
      dispose();
    },
  };
}

// high and medium: textures and ground are worked out by helpers on other threads.
async function buildFull(ctx, plan, sun, survey, lap) {
  const anisotropy = Math.min(16, ctx.renderer?.capabilities.getMaxAnisotropy() ?? 8);
  const crew = hireCrew(sun, ctx.quality?.detail), macro = macroTexture();
  const materials = createRoadMaterials(macro, anisotropy);
  const ground = createTerrainMaterial(macro, Math.min(anisotropy, 8), sun);
  const { jobs, ...roadMaterials } = materials;
  const painting = [...jobs, ground.userData.job];
  // A worker cannot load while this thread is busy.
  await Promise.all([crew.begun, ...painting.map((job) => job.begun)]);
  lap('textures');

  const parts = { ...survey(), materials }, { track, profile, field, stations, meshers } = parts;
  lap('shape');

  // Everything that needs no drawn ground, while the workers shape it.
  const road = buildRoad(parts);
  buildBarriers(parts);
  buildTunnel(parts);
  buildQuay(parts);
  buildWalls(parts);
  buildCliffs(parts);
  buildStones(parts);
  buildFittings(parts);
  lap('road');
  const land = await crew.land({ track, profile, field, stations });
  lap('land');
  const terrain = createTerrain({ track, profile, field, material: ground, hardscape: meshers, sun, land, tiles: plan.tiles });
  const verges = buildVerges({ shapes: land.verges, material: ground });
  lap('terrain');
  buildBridge({ ...parts, terrain });
  const hard = meshers.finish(materials.hardscape);
  lap('structures');
  const object3d = new THREE.Group();
  object3d.add(terrain.object3d, verges.object3d, road.object3d, hard.object3d);

  // Never show the world before its textures are painted.
  await Promise.all(painting.map((job) => job.done));
  lap('waiting');
  return {
    parts, terrain, verges, object3d, materials: { terrain: ground, ...roadMaterials },
    stats: { workers: land.took, terrain: terrain.stats, verges: verges.stats, road: road.triangles(), hardscape: { triangles: hard.triangles, shade: hard.shade } },
    dispose() {
      for (const t of materials.textures) t.dispose();
      macro.dispose();
      ground.userData.dispose();
      for (const m of [ground, materials.road, materials.marking, materials.hardscape]) m.dispose();
    },
  };
}

// low and lite: one material and few vertices, quicker made here than explained to a helper.
async function buildCheap(ctx, plan, sun, survey, lap) {
  const paint = createLiteTexture(plan);
  const material = liteMaterial(ctx, {
    name: 'world-lite', map: paint.texture, baked: true,
    ...grainOver(plan, 'tint *= tint4.rgb / 127.5; layer = tint4.w;'),
  });
  await paint.begun;
  lap('textures');
  const parts = survey(), { track, profile, field, stations, marks, meshers } = parts;
  lap('shape');
  const { byChunk } = buildLiteRoad({ ...parts, rects: paint.rects, layMarkings: (lay) => layMarkings({ track, stations, marks }, lay) });
  buildBarriers(parts);
  buildTunnel(parts);
  buildQuay(parts);
  buildWalls(parts);
  buildBridge(parts);
  buildFittings(parts);
  lap('road');
  const terrain = createLiteTerrain({ plan, track, profile, field, hardscape: meshers, sun, material });
  lap('terrain');
  const hard = meshers.finish(material);
  const object3d = new THREE.Group();
  object3d.add(hard.object3d, terrain.object3d);
  lap('structures');
  await paint.done(ctx.renderer);
  lap('waiting');
  return {
    parts, terrain, verges: { heightIn: heightsIn(byChunk) }, object3d, materials: { lite: material },
    stats: { terrain: terrain.stats, hardscape: { triangles: hard.triangles, shade: hard.shade } },
    dispose() { paint.texture.dispose(); material.dispose(); },
  };
}
