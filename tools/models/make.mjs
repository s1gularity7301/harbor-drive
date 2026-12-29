// node tools/models/make.mjs [model ...]     bakes the named models (all without a name) and packs
// every model into src/world/props/models.bin, which the game loads.
//   OUT=<file>     packs only the named models into that file instead, for looking at them
//   DRAFT=1.6      quick and coarse
//   PARTS=1        lists the parts with their triangles
// Finished models are kept in tools/models/out/, so that only what changed is made again.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { bake, pack, shapePart } from './bake.mjs';
import { MODELS } from './index.mjs';

const coarse = Number(process.env.DRAFT) || 1, here = (p) => fileURLToPath(new URL(p, import.meta.url));
if (!isMainThread) {
  const models = {}, get = (name) => (models[name] ??= MODELS[name]());
  parentPort.on('message', ({ job, name, i, shapes }) => parentPort.postMessage({ job, name, i, result: job === 'shape' ? shapePart(get(name).parts[i], coarse) : bake(get(name), shapes) }));
} else {
  const asked = process.argv.slice(2), names = asked.length ? asked : Object.keys(MODELS), t = performance.now(), file = (n) => here(`./out/${n}.baked`);
  mkdirSync(here('./out/'), { recursive: true });
  const models = Object.fromEntries(names.map((n) => [n, MODELS[n]()])), shapes = Object.fromEntries(names.map((n) => [n, []])), open = Object.fromEntries(names.map((n) => [n, models[n].parts.length]));
  // The big parts first, so that nobody waits for one at the end.
  const jobs = names.flatMap((name) => models[name].parts.map((p, i) => ({ job: 'shape', name, i, size: p.box ? ((p.box[3] - p.box[0]) * (p.box[4] - p.box[1]) * (p.box[5] - p.box[2])) / p.cell ** 2 : 0 }))).sort((a, b) => b.size - a.size);
  let left = names.length; const idle = [];
  await new Promise((done) => {
    const give = (w) => { const j = jobs.shift(); if (j) w.postMessage(j); else idle.push(w); };
    const crew = Array.from({ length: 5 }, () => new Worker(fileURLToPath(import.meta.url)));
    for (const w of crew) {
      w.on('error', (e) => { console.error(e); process.exit(1); });
      w.on('message', ({ job, name, i, result }) => {
        if (job === 'shape') { shapes[name][i] = result; if (!--open[name]) { jobs.unshift({ job: 'bake', name, shapes: shapes[name] }); if (idle.length) give(idle.pop()); } } else {
          models[name].parts.forEach((p, k) => { const r = shapes[name][k]; if (process.env.PARTS) console.log(`  ${p.name}: ${r.raw} -> ${(r.near?.T.length ?? 0) / 3} / ${(r.far?.T.length ?? 0) / 3}`); else if (p.f && !r.raw) console.log(`  ${name}.${p.name}: EMPTY`); });
          console.log(`${name}: near ${result.near.index.length / 3} triangles, ${result.near.p.length / 3} corners; far ${result.far.index.length / 3}, least ${result.least.index.length / 3}`);
          writeFileSync(file(name), serialize(result)); if (!--left) { done(); crew.forEach((c) => c.terminate()); return; }
        }
        give(w);
      });
      give(w);
    }
  });
  const missing = process.env.OUT ? [] : Object.keys(MODELS).filter((n) => !existsSync(file(n))); if (missing.length) console.log('not baked yet, left out:', missing.join(', '));
  const all = (process.env.OUT ? names : Object.keys(MODELS)).filter((n) => !missing.includes(n)).map((n) => deserialize(readFileSync(file(n)))), out = process.env.OUT ?? here('../../src/world/props/models.bin');
  const bytes = pack(all); writeFileSync(out, bytes); console.log(`${out}: ${(bytes.length / 1024).toFixed(0)} KB, ${((performance.now() - t) / 1000).toFixed(1)} s`);
}
