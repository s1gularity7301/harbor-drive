// Private bench: figures and vehicles on a plain floor under the game's own light.
import * as THREE from 'three';
import { createBus } from '../core/bus.js';
import { createSky } from '../world/sky.js';
import { createPost } from '../fx/post.js';
import { Batch, createBones, createInfo, createLifeMaterials } from './batch.js';
import { OUTFITS, RIGS, buildBody, prepare } from './body.js';
import { HEADS, createHeads } from './heads.js';
import { createCloth, createFaces } from './textures.js';
import { createPose, createRig, strideOf, writeBones } from './rig.js';
import { clipPose, walkPose } from './poses.js';
import { FLEET, buildVehicle, buildCaster, buildWheel, buildBicycle, buildBicycleWheel, BICYCLE } from './vehicles.js';
import { createLivery } from './livery.js';

const D = window.D = { errors: [], THREE };
addEventListener('error', (e) => D.errors.push(e.message));
addEventListener('unhandledrejection', (e) => D.errors.push(String(e.reason?.stack ?? e.reason)));
const canvas = document.getElementById('view');
const quality = { tier: 'high', shadowSize: 2048, density: 1, smoke: 1, post: true, pixelRatio: 1 };
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const modules = {}, bus = createBus();
const ctx = { renderer, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(40, 1, 0.05, 6000), bus, quality, modules, dynamics: [], params: new URLSearchParams(location.search),
  sun: { direction: new THREE.Vector3(-0.86, 0.29, 0.42).normalize(), color: new THREE.Color(1, 0.86, 0.68), intensity: 4 } };
D.ctx = ctx;
modules.sky = createSky(ctx); ctx.scene.add(modules.sky.object3d);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x77756e, roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; ctx.scene.add(floor);
modules.post = createPost(ctx);
D.info = createInfo(400); D.bones = createBones(400); D.things = createInfo(200); D.panes = createInfo(40); for (let i = 0; i < 40; i++) D.panes.set(i, 0, 1);
const livery = D.livery = createLivery(8); let mark = performance.now(); const lap = (n) => { const t = performance.now(); (D.times ??= {})[n] = Math.round(t - mark); mark = t; };
const mats = D.mats = createLifeMaterials({ bones: D.bones, info: { skinned: D.info, rigid: D.things, glass: D.panes }, faces: createFaces(8), cloth: createCloth(8), livery: livery.texture });
lap('textures');
const rigs = Object.fromEntries(Object.entries(RIGS).map(([k, v]) => [k, createRig(v)]));
const head = createHeads(), geos = [], bodies = {}, heads = {}, tris = {};
for (const [name, spec] of Object.entries(OUTFITS)) { bodies[name] = [0, 1, 2, 3].map((l) => { const g = buildBody(rigs[spec.rig], prepare(rigs[spec.rig], { ...spec }), l).build({ radius: 1.4 }); geos.push(g); return g; }); tris[name] = bodies[name].map((g) => g.index.count / 3); }
lap('bodies');
for (const [name, spec] of Object.entries(HEADS)) { heads[name] = [0, 1, 2].map((l) => { const g = head(rigs[spec.rig], spec, l).build({ radius: 1.4 }); geos.push(g); return g; }); tris[name] = heads[name].map((g) => g.index.count / 3); }
lap('heads');
D.tris = tris;
const batch = D.batch = new Batch('people', geos, 400, mats.skinned, mats.skinnedDepth); batch.receiveShadow = true;
ctx.scene.add(batch);
const vg = {}, rigid = [], glass = [];
for (const name of Object.keys(FLEET)) { const c = buildCaster(name).build(); rigid.push(c); vg[name] = { caster: c, body: [0, 1, 2].map((l) => { const o = buildVehicle(name, livery.art[name], l), g = o.body.build(); rigid.push(g); if (o.glass) { vg.glass ??= {}; glass.push(vg.glass[name] = o.glass.build()); } return g; }) }; tris[name] = vg[name].body.map((g) => g.index.count / 3); }
lap('vehicles');
const wg = {}; for (const k of ['steel', 'cover', 'alloy', 'small']) wg[k] = [0, 1, 2].map((l) => { const g = buildWheel(k, l).build(); rigid.push(g); return g; });
const bike = [0, 1].map((l) => [buildBicycle(l).build(), buildBicycleWheel(l).build()]); rigid.push(...bike.flat()); tris.bike = bike.flat().map((g) => g.index.count / 3); tris.wheel = wg.alloy.map((g) => g.index.count / 3);
lap('wheels');
const rb = D.rb = new Batch('things', rigid, 200, mats.rigid, mats.rigidDepth); rb.receiveShadow = true; ctx.scene.add(rb);
const gb = D.gb = new Batch('glass', glass, 40, mats.glass); gb.sorted = true; gb.renderOrder = 3; ctx.scene.add(gb);
D.car = (name, x, z, yaw, paint = '#e8e8e4', rough = 0.25, level = 0, lamps = [0, 0, 0, 0], drive = true) => {
  const v = FLEET[name], s = rb.slot(), m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
  const put = (b, i, mm, r) => { b.matrices.set(mm.elements, i * 16); b.ball.set([mm.elements[12], 1, mm.elements[14], r], i * 4); };
  const kind = ['kei', 'van'].includes(name) ? 'yellow' : ['lorry', 'bus'].includes(name) ? 'green' : 'white', pl = livery.plates[kind][s % 6];
  const pal = (i) => { D.things.set(i, 0, 1, 0, ...pl); D.things.set(i, 1, ...lamps); D.things.palette(i, [[new THREE.Color(paint), rough], [new THREE.Color('#d7d2c4'), 0.4]]); };
  put(rb, s, m, 5); rb.mesh[s] = rb.meshOf(vg[name].body[level]); rb.caster[s] = rb.meshOf(vg[name].caster); pal(s);
  if (!level && vg.glass[name]) { const g = gb.slot(); put(gb, g, m, 5); gb.mesh[g] = gb.meshOf(vg.glass[name]); }
  for (const w of v.wheels) { const i = rb.slot(), q = new THREE.Matrix4().makeRotationY(w.x < 0 ? Math.PI : 0).scale(new THREE.Vector3(w.w, w.r, w.r)).setPosition(w.x, w.r, w.z); put(rb, i, new THREE.Matrix4().multiplyMatrices(m, q), 1); rb.mesh[i] = rb.meshOf(wg[w.kind][level]); D.things.set(i, 0, 1); }
  rb.moved = gb.moved = true;
};
const C = (h) => new THREE.Color(h), m4 = new THREE.Matrix4(), pose = createPose();
const looks = { fisher: ['#3d5a78', '#d9682b', '#e8e8e2'], packer: ['#2d4a5e', '#3a3c40', '#e8e8e2'], seller: ['#b0606a', '#3d4048', '#2f4a6b'], keeper: ['#e4e2da', '#5a5348', '#3d3a36'], hostess: ['#d7c9b0', '#38465c', '#e6e0d4'], suit: ['#2a3040', '#2a3040', '#1a1412'], office: ['#8fa3b5', '#2e3340', '#1f1c1c'], boy: ['#3f78b5', '#39424f', '#e9e7e2'], girl: ['#e8e4dc', '#2e3c5e', '#d9d5cf'], grandma: ['#8c6f86', '#55504e', '#6b5a50'], grandpa: ['#7d7a62', '#5c564c', '#3a2c22'], tourist: ['#e2dccb', '#8a8467', '#d3d0c8'], visitor: ['#c9b49a', '#3a4a66', '#e4e2de'], casual: ['#5b6470', '#2f3b52', '#cfcfca'] };
const over = { fisher: '#d9682b', packer: '#2f5a48', seller: '#d86f2e', keeper: '#2f4a6b', hostess: '#8a2f34', suit: '#7a1f28', office: '#6e4a34', boy: '#1d2230', girl: '#b32a30', tourist: '#c25a2c', visitor: '#7c6a4e' };
D.people = [];
D.add = (outfit, headName, x, z, yaw = 0, act = 'stand', opt = {}) => {
  const row = D.people.length, a = batch.slot(), b = batch.slot(), rig = rigs[OUTFITS[outfit].rig], l = looks[outfit];
  for (const s of [a, b]) {
    D.info.set(s, 0, 1, row, (HEADS[headName].face) * 0.125, 0.5); D.info.set(s, 2, opt.pattern ?? 0, opt.scale ?? 20, opt.pattern2 ?? 0);
    D.info.palette(s, [[C(opt.skin ?? '#d9a883'), 0.55], [C(opt.hair ?? (headName.startsWith('grand') ? '#a5a29c' : '#1d1713')), 0.58], [C(l[0]), 0.85], [C(l[1]), outfit === 'fisher' ? 0.45 : 0.85], [C(l[2]), 0.55], [C(over[outfit] ?? '#444'), outfit === 'packer' ? 0.4 : 0.8], [C(opt.inner ?? '#eceae4'), 0.85], [C(opt.hat ?? (headName.match(/boy|girl/) ? '#f2c21a' : headName === 'manCap' ? '#2d3f5c' : '#e6e2d6')), 0.8]]);
  }
  const p = { a, b, row, rig, outfit, headName, x, z, yaw, act, opt, p: { seed: row * 0.37 + 0.1, stoop: OUTFITS[outfit].rig === 'ef' ? 0.55 : OUTFITS[outfit].rig === 'em' ? 0.25 : 0, odd: row & 1 ? 1 : -1, ...opt.p } };
  D.people.push(p);
  return p;
};
D.pose = (t) => {
  for (const q of D.people) {
    let x = q.x, z = q.z;
    if (q.act === 'walk') {
      const v = q.opt.v ?? 1.3, c = strideOf(q.rig, v), d = v * t;
      walkPose(pose, q.rig, (q.opt.ph ?? 0) + d / c, v, 0, 1, { stoop: q.p.stoop }, q.opt.load, q.p);
      if (q.opt.move) { x += Math.sin(q.yaw) * d; z += Math.cos(q.yaw) * d; }
    } else clipPose(pose, q.rig, q.act, t, q.p);
    writeBones(pose, q.rig, D.bones.data, q.row);
    m4.makeRotationY(q.yaw).setPosition(x + (q.side ?? 0) * Math.cos(q.yaw) + (q.fore ?? 0) * Math.sin(q.yaw), q.lift ?? 0, z - (q.side ?? 0) * Math.sin(q.yaw) + (q.fore ?? 0) * Math.cos(q.yaw));
    const l = D.level ?? 0;
    for (const s of [q.a, q.b]) { batch.matrices.set(m4.elements, s * 16); batch.ball.set([x, 1, z, 1.5], s * 4); }
    batch.mesh[q.a] = batch.meshOf(bodies[q.outfit][l]); batch.mesh[q.b] = l > 2 ? -1 : batch.meshOf(heads[q.headName][l]); batch.caster[q.a] = batch.meshOf(bodies[q.outfit][3]);
  }
  batch.moved = true; D.bones.texture.needsUpdate = true;
};
D.shot = (eye, look, fov = 40, t = 0) => {
  const w = innerWidth, h = innerHeight; renderer.setPixelRatio(1); renderer.setSize(w, h, false); ctx.camera.aspect = w / h; ctx.camera.fov = fov;
  ctx.camera.position.set(...eye); ctx.camera.lookAt(...look); ctx.camera.updateProjectionMatrix(); ctx.camera.updateMatrixWorld(); modules.post.resize(w, h);
  D.pose(t);
  for (let i = 0; i < 3; i++) { modules.sky.update(0.016, undefined); modules.post.render(0.016); }
  return `${renderer.info.render.calls} calls ${renderer.info.render.triangles} tris ${D.errors.join('|')}`;
};
D.lineup = () => {
  const outfits = Object.keys(OUTFITS), hs = { fisher: 'manTowel', packer: 'manCap', seller: 'womanScarf', keeper: 'manParted', hostess: 'womanTail', suit: 'manParted', office: 'womanBob', boy: 'boyHat', girl: 'girlTails', grandma: 'grandmaPerm', grandpa: 'grandpaThin', tourist: 'manBucket', visitor: 'womanLong', casual: 'manCrop' };
  outfits.forEach((o, i) => D.add(o, hs[o], (i % 7 - 3) * -0.95, i < 7 ? 0 : -2.2, 0.25, 'stand', { skin: ['#dcae8a', '#d29d76', '#e3b896'][i % 3] }));
};
D.ready = true;
D.wait = 1;

D.go = async (fn) => { await new Promise((r) => { const i = setInterval(() => { if (D.ready || D.errors.length) { clearInterval(i); r(); } }, 50); }); return D.errors.length ? D.errors : fn(); };

D.cars = () => { ['hatch', 'sedan', 'van', 'kei', 'lorry', 'bus', 'scooter'].forEach((n, i) => D.driver(n, [-9, -6.4, -4, -1.8, 1.4, 5.4, 8.6][i], [0, 0, 0, 0, -1, -2.4, 0][i], 0.65, ['office', 'suit', 'keeper', 'fisher', 'casual', 'suit', 'casual'][i], ['womanBob', 'manParted', 'manFringe', 'manTowel', 'manCap', 'manCap', 'manHelmet'][i])); ['hatch', 'sedan', 'van', 'kei', 'lorry', 'bus', 'scooter'].forEach((n, i) => D.car(n, [-9, -6.4, -4, -1.8, 1.4, 5.4, 8.6][i], [0, 0, 0, 0, -1, -2.4, 0][i], 0.65, ['#8c1f24', '#b9bfc4', '#eceae4', '#f0efe9', '#eceff0', '#f2f1ec', '#31536e'][i], [0.2, -0.28, 0.3, 0.35, 0.3, 0.3, 0.25][i])); };

D.driver = (name, x, z, yaw, outfit = 'casual', headName = 'manCap') => { const v = FLEET[name]; const p = D.add(outfit, headName, x, z, yaw, v.cab ? 'drive' : 'scoot', { p: { cab: v.cab, stoop: 0 } }); p.lift = v.seat.y; p.side = -v.seat.x; p.fore = v.seat.z; return p; };
