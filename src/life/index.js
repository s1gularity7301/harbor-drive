// Everyday life in the port: people, traffic and animals. Three shared draw batches
// (skinned, rigid, glass) and one of soft contact shadows carry all of it.
import * as THREE from 'three';
import { Batch, createBones, createInfo, createLifeMaterials } from './batch.js';
import { OUTFITS, RIGS, buildBody, prepare } from './body.js';
import { HEADS, createHeads } from './heads.js';
import { Geo } from './mesh.js';
import { createRig } from './rig.js';
import { createCloth, createFaces } from './textures.js';
import { createLivery } from './livery.js';
import { FLEET, buildBicycle, buildBicycleWheel, buildCaster, buildVehicle, buildWheel } from './vehicles.js';
import { buildProps } from './props.js';
import { ROLES } from './cast.js';
import { createWays } from './ways.js';
import { createPeople } from './people.js';
import { createTraffic } from './traffic.js';
import { animalGeometry, createAnimals } from './animals.js';

// Rows of the bone table and slots in each batch.
const ROWS = 190, SKINNED = 340, THINGS = 230, PANES = 24, BLOBS = 150;

export function createLife(ctx) {
  const timing = {};
  let mark = performance.now();
  const lap = (name) => { const now = performance.now(); timing[name] = Math.round(now - mark); mark = now; };
  const density = ctx.quality?.density ?? 1;
  const anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());

  const livery = createLivery(anisotropy), faces = createFaces(anisotropy), cloth = createCloth(anisotropy);
  lap('textures');

  // ---- People's bodies and heads at three distances, and one simple figure with
  // head and hat in one that stands in far away and casts the shadow.
  const rigs = Object.fromEntries(Object.entries(RIGS).map(([k, v]) => [k, createRig(v)]));
  const buildHead = createHeads(), soft = [], bodies = {}, heads = {}, keep = (list, g) => { list.push(g); return g; };
  const used = new Set(Object.values(ROLES).flatMap((r) => r.heads).concat('manHelmet', 'manCap'));
  const far = {};
  for (const name of used) { const h = HEADS[name]; heads[name] = [0, 1, 2].map((l) => { const geo = buildHead(rigs[h.rig], h, l); if (l === 2) far[name] = geo; return keep(soft, geo.build({ radius: 1.4 })); }); }
  lap('heads');
  for (const [role, outfit] of Object.entries(OUTFITS)) {
    const rig = rigs[outfit.rig], spec = prepare(rig, { ...outfit });
    const set = bodies[role] = [0, 1, 2].map((l) => keep(soft, buildBody(rig, spec, l).build({ radius: 1.4 })));
    const names = [...ROLES[role].heads];
    if (['casual', 'keeper', 'suit'].includes(role)) names.push('manHelmet', 'manCap');
    const plain = buildBody(rig, spec, 3);
    for (const name of names) {
      if (set[name]) continue;
      const low = new Geo();
      low.append(plain);
      low.append(far[name]);
      set[name] = keep(soft, low.build({ radius: 1.4 }));
    }
  }
  lap('bodies');
  const animals = animalGeometry();
  for (const b of Object.values(animals.birds)) for (const g of [...b.fly, ...(b.sit ?? [])]) soft.push(g);
  soft.push(...animals.cat);
  lap('animals');

  const hard = [], panes = [], fleet = {}, wheels = {};
  for (const name of Object.keys(FLEET)) {
    const set = fleet[name] = { caster: keep(hard, buildCaster(name).build()), body: [], glass: null };
    for (let l = 0; l < 3; l++) {
      const made = buildVehicle(name, livery.art[name], l);
      set.body.push(keep(hard, made.body.build()));
      if (made.glass) set.glass = keep(panes, made.glass.build());
    }
  }
  for (const kind of ['steel', 'cover', 'alloy', 'small']) wheels[kind] = [0, 1, 2].map((l) => keep(hard, buildWheel(kind, l).build()));
  const bike = { body: [0, 1].map((l) => keep(hard, buildBicycle(l).build())), wheel: [0, 1].map((l) => keep(hard, buildBicycleWheel(l).build())) };
  const propMeshes = buildProps();
  hard.push(...Object.values(propMeshes));
  lap('vehicles');

  // ---- Batches.
  const bones = createBones(ROWS), info = createInfo(SKINNED), thingInfo = createInfo(THINGS), glassInfo = createInfo(PANES);
  const materials = createLifeMaterials({ bones, info: { skinned: info, rigid: thingInfo, glass: glassInfo }, faces, cloth, livery: livery.texture });
  const skinned = new Batch('life-people', soft, SKINNED, materials.skinned, materials.skinnedDepth);
  const things = new Batch('life-things', hard, THINGS, materials.rigid, materials.rigidDepth);
  const glass = new Batch('life-glass', panes, PANES, materials.glass);
  skinned.receiveShadow = things.receiveShadow = true;
  glass.sorted = true;
  glass.renderOrder = 3;
  // People, panes and contact shadows stay out of the car's reflections (layer 1).
  skinned.layers.set(1);
  glass.layers.set(1);
  const blobs = createBlobs();
  const object3d = new THREE.Group();
  object3d.name = 'life';
  object3d.add(skinned, things, glass, blobs.mesh);
  lap('batches');

  let rows = 0;
  const kit = {
    skinned, things, glass, info, thingInfo, glassInfo, bones, rigs, bodies, heads, propMeshes, fleet, wheels, bike, plates: livery.plates, animals, scale: new THREE.Vector3(),
    row: () => { if (rows >= ROWS) throw new Error('life: out of bone rows'); return rows++; },
    bonesMoved: () => { bones.texture.needsUpdate = true; },
  };
  const ways = createWays(ctx);
  lap('ways');
  const traffic = createTraffic(ctx, { kit, ways, density });
  const people = createPeople(ctx, { ways, kit, count: Math.round(100 * (0.35 + 0.65 * density)) });
  const creatures = createAnimals(ctx, { kit, ways, density });
  lap('population');

  // ---- T takes the traffic off the road and puts it back.
  const setTraffic = (on) => { traffic.set(on); ctx.bus?.emit?.('traffic', { on: traffic.on }); };
  const onKey = (e) => {
    if (e.code !== 'KeyT' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || ctx.input?.enabled === false) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '')) return;
    setTraffic(!traffic.on);
  };
  addEventListener('keydown', onKey);

  const eye = new THREE.Vector3(), look = new THREE.Vector3();
  function update(dt, state) {
    const { camera } = ctx;
    camera.getWorldPosition(eye);
    camera.getWorldDirection(look);
    const zoom = 0.577 / Math.tan((camera.fov * Math.PI) / 360), step = Math.min(dt, 0.1);
    const player = traffic.update(step, state, eye, look, zoom);
    people.update(step, eye, look, zoom, traffic.cars, player, traffic.player, traffic.crossing);
    creatures.update(step, eye, zoom, traffic.cars);
    blobs.update(eye, zoom, people.people, traffic.list, creatures.cats);
    glass.visible = glass.mesh.some((g) => g >= 0);
  }

  return {
    object3d, update, setTraffic, timing,
    get traffic() { return traffic.on; },
    // For testing and tuning in the console.
    debug: { people, traffic, creatures, ways, kit, materials },
    stats: () => ({
      timing, people: people.people.length, vehicles: traffic.list.length, birds: creatures.birds.length, cats: creatures.cats.length, ways: ways.stats,
      slots: [skinned.slots, SKINNED, things.slots, THINGS, glass.slots, PANES, rows, ROWS], fled: people.stats.fled, vanished: people.stats.vanished, ...traffic.stats,
    }),
    dispose() {
      removeEventListener('keydown', onKey);
      traffic.dispose();
      for (const b of [skinned, things, glass]) b.dispose();
      blobs.dispose();
      for (const m of Object.values(materials)) m.dispose();
      for (const t of [livery.texture, faces, cloth, bones.texture, info.texture, thingInfo.texture, glassInfo.texture]) t.dispose();
    },
  };
}

// Soft dark patches where feet, paws and bodywork meet the ground.
function createBlobs() {
  const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const tone = new THREE.InstancedBufferAttribute(new Float32Array(BLOBS * 2), 2);
  geometry.setAttribute('tone', tone);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: /* glsl */`
      attribute vec2 tone; varying vec2 vAt; varying vec2 vTone;
      void main() { vAt = position.xz; vTone = tone; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }`,
    fragmentShader: /* glsl */`
      varying vec2 vAt; varying vec2 vTone;
      void main() {
        // Rounded box falling off to the edge; tone.y is how square it is.
        vec2 q = abs( vAt );
        float round = clamp( 1.0 - length( vAt ), 0.0, 1.0 ), square = clamp( ( 1.0 - q.x ) * 3.2, 0.0, 1.0 ) * clamp( ( 1.0 - q.y ) * 5.0, 0.0, 1.0 );
        float a = vTone.x * mix( round * round * ( 3.0 - 2.0 * round ), square * square * ( 3.0 - 2.0 * square ), vTone.y );
        if ( a < 0.004 ) discard;
        gl_FragColor = vec4( 0.012, 0.014, 0.018, a );
      }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, BLOBS);
  mesh.name = 'life-contact';
  mesh.layers.set(1);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.matrixAutoUpdate = false;
  let n = 0;
  const put = (x, y, z, yaw, hx, hz, dark, box, ux = 0, uy = 1, uz = 0) => {
    if (n >= BLOBS) return;
    const s = Math.sin(yaw), c = Math.cos(yaw), m = mesh.instanceMatrix.array, o = n * 16;
    // Tilted with the road: slopes of the up vector along each axis.
    const sy = -(s * ux + c * uz) / uy, cy = -(c * ux - s * uz) / uy;
    m[o] = c * hx; m[o + 1] = cy * hx; m[o + 2] = -s * hx; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = s * hz; m[o + 9] = sy * hz; m[o + 10] = c * hz; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y + 0.012; m[o + 14] = z; m[o + 15] = 1;
    tone.array[n * 2] = dark; tone.array[n * 2 + 1] = box;
    n++;
  };
  return {
    mesh,
    update(eye, zoom, people, vehicles, cats) {
      n = 0;
      for (const v of vehicles) if (v.state !== 4 && v.vis > 0.05 && v.near < 260 * zoom) put(v.x, v.y, v.z, v.yaw, v.half + (v.two ? 0.05 : 0.22), v.hz + 0.2, (v.two ? 0.45 : 0.82) * v.vis, v.two ? 0 : 1, v.up.x, v.up.y, v.up.z);
      for (const p of people) if (p.shown && p.near < 90 * zoom) put(p.x, p.y, p.z, p.yaw, 0.34, 0.34, 0.5 * p.vis, 0);
      for (const c of cats) if (c.near < 60 * zoom && c.vis > 0.05) put(c.x, c.y, c.z, c.yaw, 0.15, 0.3, 0.55 * c.vis, 0);
      mesh.count = n;
      mesh.visible = n > 0;
      if (!n) return;
      mesh.instanceMatrix.needsUpdate = tone.needsUpdate = true;
    },
    dispose() { geometry.dispose(); material.dispose(); mesh.dispose(); },
  };
}
