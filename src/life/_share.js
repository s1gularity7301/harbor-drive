// Life's share of a whole frame: the same frames drawn with life and without it,
// turn about, so that whatever else the machine is doing falls on both alike.
const g = window.__game, life = g.modules.life, real = life.update.bind(life);
let spent = 0, on = true;
life.update = (dt, s) => { if (!on) return; const t = performance.now(); real(dt, s); spent += performance.now() - t; };
const nap = () => new Promise((r) => setTimeout(r, 0));
const mid = (a, q = 0.5) => { a.sort((x, y) => x - y); return a[Math.floor(a.length * q)]; };
const r2 = (x) => +x.toFixed(2);
window.share = async (stops = [100, 900, 1100], rounds = 24, frames = 8) => {
  const out = [];
  for (const s of stops) {
    const at = window.__pilot ? window.__pilot.to(s) : { s }; g.loop.stop();
    for (let i = 0; i < 30; i++) { g.loop.draw(1 / 60); if (i % 6 === 0) await nap(); }
    const yes = [], no = [], upd = [], calls = [0, 0], tris = [0, 0], r = g.ctx.renderer;
    const auto = r.info.autoReset;
    for (let k = 0; k < rounds; k++) for (const w of k & 1 ? [0, 1] : [1, 0]) {
      on = !!w; life.object3d.visible = on;
      g.loop.draw(1 / 60); // the change itself is not counted
      spent = 0; r.info.autoReset = false; r.info.reset();
      const t = performance.now();
      for (let i = 0; i < frames; i++) g.loop.draw(1 / 60);
      (w ? yes : no).push((performance.now() - t) / frames);
      if (w) upd.push(spent / frames);
      calls[w] = r.info.render.calls / frames; tris[w] = r.info.render.triangles / frames;
      r.info.autoReset = auto;
      await nap();
    }
    const diff = yes.map((y, i) => y - no[i]);
    out.push({ s: at.s, kmh: at.kmh, with: r2(mid([...yes])), without: r2(mid([...no])), share: r2(mid(diff)), calm: r2(mid([...yes], 0.2) - mid([...no], 0.2)), update: r2(mid(upd)), calls: calls.map(Math.round), tris: tris.map((x) => Math.round(x / 1000)) });
  }
  on = true; life.object3d.visible = true;
  return out;
};
// Draws and triangles as the driver sees them, over every pass of `frames` frames.
window.glCount = async (stops = [100, 900, 1100], frames = 12) => {
  const gl = g.ctx.renderer.getContext(), ext = gl.getExtension('WEBGL_multi_draw'), out = [];
  const c = { calls: 0, tris: 0 }, undo = [];
  const wrap = (o, k, tris) => { if (!o || !o[k]) return; const f = o[k]; o[k] = function (...a) { c.calls++; c.tris += tris(a); return f.apply(this, a); }; undo.push(() => { o[k] = f; }); };
  const sum = (arr, off, n) => { let t = 0; for (let i = 0; i < n; i++) t += arr[off + i]; return t / 3; };
  wrap(gl, 'drawElements', (a) => (a[0] === 4 ? a[1] / 3 : 0)); wrap(gl, 'drawArrays', (a) => (a[0] === 4 ? a[2] / 3 : 0));
  wrap(gl, 'drawElementsInstanced', (a) => (a[0] === 4 ? (a[1] / 3) * a[4] : 0)); wrap(gl, 'drawArraysInstanced', (a) => (a[0] === 4 ? (a[2] / 3) * a[3] : 0));
  const proto = ext && Object.getPrototypeOf(ext);
  for (const k of ['multiDrawElementsWEBGL', 'multiDrawArraysWEBGL']) if (proto?.[k]) { const el = k.includes('Elements'); wrap(proto, k, (a) => (el ? sum(a[1], a[2], a[6]) : sum(a[3], a[4], a[5]))); }
  for (const s of stops) {
    const at = window.__pilot.to(s); g.loop.stop();
    for (let i = 0; i < 20; i++) g.loop.draw(1 / 60);
    const row = { s: at.s };
    for (const w of [1, 0, 1, 0]) {
      on = !!w; life.object3d.visible = on; g.loop.draw(1 / 60);
      let worst = 0, worstT = 0; const a = { calls: c.calls, tris: c.tris };
      for (let i = 0; i < frames; i++) { const b = c.calls, t = c.tris; g.loop.draw(1 / 60); worst = Math.max(worst, c.calls - b); worstT = Math.max(worstT, c.tris - t); }
      row[w ? 'with' : 'without'] = [Math.round((c.calls - a.calls) / frames), Math.round((c.tris - a.tris) / frames / 1000), worst, Math.round(worstT / 1000)];
      await nap();
    }
    out.push(row);
  }
  undo.forEach((f) => f()); on = true; life.object3d.visible = true;
  return out;
};
