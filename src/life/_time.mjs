import { createRig } from './rig.js'; import { RIGS, OUTFITS, prepare, buildBody } from './body.js'; import { createHeads, HEADS } from './heads.js'; import { FLEET, buildVehicle, buildCaster, buildWheel, buildBicycle, buildBicycleWheel } from './vehicles.js'; import { Geo } from './mesh.js';
const art = new Proxy({}, { get: () => () => [0, 0] });
const rigs = Object.fromEntries(Object.entries(RIGS).map(([k, v]) => [k, createRig(v)]));
const time = {}, tris = {}; const run = (k, f) => { const t = performance.now(); const r = f(); time[k] = (time[k] ?? 0) + performance.now() - t; return r; };
for (let pass = 0; pass < 2; pass++) {
  for (const k in time) delete time[k];
  const bh = createHeads();
  for (const n in HEADS) for (let l = 0; l < 3; l++) { const g = run('head' + l, () => bh(rigs[HEADS[n].rig], HEADS[n], l)); run('headBuild' + l, () => g.build({ radius: 1.4 })); }
  for (const [r, o] of Object.entries(OUTFITS)) { const rig = rigs[o.rig], spec = run('prepare', () => prepare(rig, { ...o })); for (let l = 0; l < 4; l++) { const g = run('body' + l, () => buildBody(rig, spec, l)); run('bodyBuild' + l, () => g.build({ radius: 1.4 })); } }
  for (const n in FLEET) for (let l = 0; l < 3; l++) { let g; try { g = run('veh' + l + n, () => buildVehicle(n, FLEET[n].blankArt ?? globalThis.ART?.[n] ?? art, l)); run('vehBuild' + l, () => g.body.build()); } catch (e) { time['err' + n] = String(e).slice(0, 60); } }
}
console.log(Object.entries(time).map(([k, v]) => `${k} ${typeof v === 'number' ? v.toFixed(0) : v}`).join('\n'));
