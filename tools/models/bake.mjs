// Turns a model made of solid parts into the vertex and index data the game loads.
import { contour, gradient, simplify } from './mesh.mjs';
import { deflateRawSync } from 'node:zlib';
import { clamp } from './sdf.mjs';

export const CLASSES = ['paint', 'glass', 'trim', 'rubber', 'tyre', 'steel', 'chrome', 'lens', 'red', 'amber', 'seat', 'dash', 'under', 'plate', 'deck', 'accent', 'mirror', 'engine', 'cover', 'reflector', 'clear', 'white', 'crate'];
export const SCALE = 8000; // steps a metre

// part: { name, f, box, cell, near, far, cls, half, uv, keep }
//   f     signed distance; with half (default) only x >= 0 is made and mirrored
//   box   [x0, y0, z0, x1, y1, z1]
//   near, far, least  triangles for the whole part (both halves) in the three versions; 0 leaves it out
//   simple { f, cell, cls, keep }  what is different in the two plainer versions
//   cls   class name, or (x, y, z, n) => name, asked at the middle of each triangle
//   kinds (x, y, z, n) => class or '' (never seen), for a skin that carries several materials;
//         snap: distances whose zero lines are the borders between them
//   uv    projections of the detail picture may be used
//   keep  (n, p) => false drops a triangle, for faces nobody sees
//   map   p => [u, v], own picture coordinates (number plates)
//   (a model may have pose(part, p, n) => [p, n]: bars turned, the whole leaning on its stand)
//   mesh  ready triangles instead of f: { P, T } or a function (version) => ({ P, T })
// One part as { near, far, raw }: the work that is shared out between threads.
export function shapePart(part, coarse = 1) {
  const half = part.half !== false && !part.mesh, out = { raw: 0 };
  let before = null, open = false;
  const start = (p) => { const h = p.cell * coarse, b = p.box.slice(); if (half && b[0] <= 0) b[0] = -h; before = contour(p.f, b, h); open = half && touches(before); if (p.kinds) before.kind = sortOut(p, before, h); return before.T.length / 3; };
  if (part.f && part.near) { out.raw = start(part); if (!out.raw) return out; }
  let plain = false;
  for (const lod of LODS) {
    const want = wanted(part, lod); if (!want) continue;
    if (part.mesh) { out[lod] = typeof part.mesh === 'function' ? part.mesh(lod) : part.mesh; continue; }
    if (lod !== 'near' && !plain && (part.simple?.f || !before)) { const n = start(version(part, lod)); out.raw ||= n; if (!n) return out; } plain ||= lod !== 'near';
    out[lod] = before = simplify(before, { target: half ? want / 2 : want, half: open, limit: part.limit?.[lod === 'near' ? 0 : 1] ?? 1 });
  }
  return out;
}
// Moves corners near a border onto it, then says for every triangle what it is made of.
function sortOut(part, { P, T }, h) {
  for (let i = 0; i < P.length; i += 3) for (const s of part.snap) for (let k = 0; k < 2; k++) {
    const d = s(P[i], P[i + 1], P[i + 2]); if (Math.abs(d) > h * 0.75) break;
    const n = gradient(part.f, P[i], P[i + 1], P[i + 2], 0.004), g = gradient(s, P[i], P[i + 1], P[i + 2], 0.002), u = g[0] * n[0] + g[1] * n[1] + g[2] * n[2], t = g.map((x, j) => x - u * n[j]), l = t[0] ** 2 + t[1] ** 2 + t[2] ** 2; if (l < 0.1) break;
    for (let j = 0; j < 3; j++) if (j || P[i] > h * 0.2) P[i + j] -= (t[j] * d) / l;
  }
  return Int8Array.from({ length: T.length / 3 }, (_, t) => { const p = [0, 1, 2].map((j) => (P[T[t * 3] * 3 + j] + P[T[t * 3 + 1] * 3 + j] + P[T[t * 3 + 2] * 3 + j]) / 3); return CLASSES.indexOf(part.kinds(...p, gradient(part.f, ...p, 0.004)) || '-'); });
}
export const LODS = ['near', 'far', 'least'];
const wanted = (part, lod) => part[lod] ?? (lod === 'least' ? (part.mesh ? part.far : part.far >= 50 ? Math.round(part.far * 0.42) : 0) : 0) ?? 0;
const version = (part, lod) => (lod === 'near' || !part.simple ? part : { ...part, ...part.simple });
export function bake(model, shapes) {
  const solid = model.parts.filter((p) => p.f && !p.ghost);
  const field = (x, y, z) => {
    let d = y; // the ground
    for (const p of solid) { const a = p.half === false ? x : Math.abs(x), b = p.box, out = Math.max(b[0] - a, a - b[3], b[1] - y, y - b[4], b[2] - z, z - b[5]); if (out < d) { const v = p.f(a, y, z); if (v < d) d = v; } }
    return d;
  };
  const list = (lod) => model.parts.map((part, i) => ({ part: version(part, lod), m: shapes[i][lod], half: part.half !== false && !part.mesh })).filter((o) => o.m);
  return { name: model.name, picture: model.picture?.(), ...Object.fromEntries(LODS.map((lod) => [lod, finish(list(lod), field, model)])) };
}
const touches = ({ P }) => { for (let i = 0; i < P.length; i += 3) if (P[i] <= 0) return true; return false; };

// How open the sky and the street are, felt with a few short feelers.
const FEELERS = []; for (let i = 0; i < 13; i++) { const y = 1 - (i + 0.5) / 13, r = Math.sqrt(1 - y * y), a = i * 2.39996; FEELERS.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
function openness(field, p, n) {
  const up = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], tx = up[1] * n[2] - up[2] * n[1], ty = up[2] * n[0] - up[0] * n[2], tz = up[0] * n[1] - up[1] * n[0], l = Math.hypot(tx, ty, tz), t = [tx / l, ty / l, tz / l], b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  let sum = 0, all = 0;
  for (const [u, v, w] of FEELERS) {
    const d = [0, 1, 2].map((i) => t[i] * u + n[i] * v + b[i] * w); let free = 1;
    for (const s of [0.03, 0.08, 0.18, 0.4]) { const q = field(p[0] + n[0] * 0.012 + d[0] * s, p[1] + n[1] * 0.012 + d[1] * s, p[2] + n[2] * 0.012 + d[2] * s); free = Math.min(free, clamp((q + 0.006) / (s * 0.45), 0, 1)); }
    sum += free * v; all += v;
  }
  return sum / all;
}

function finish(list, field, model) {
  const out = { p: [], n: [], c: [], a: [], uv: [], index: [] };
  for (const { part, m, half } of list) {
    const { P, T } = m, corners = P.length / 3, at = Array.from({ length: corners }, () => []), tris = T.length / 3, face = [];
    for (let t = 0; t < tris; t++) {
      const v = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]], q = v.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
      const e = [0, 1, 2].map((i) => q[1][i] - q[0][i]), g = [0, 1, 2].map((i) => q[2][i] - q[0][i]), n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], area = Math.hypot(...n);
      if (area < 1e-10) { face.push(null); continue; }
      const N = n.map((x) => x / area), mid = [0, 1, 2].map((i) => (q[0][i] + q[1][i] + q[2][i]) / 3);
      if (part.keep && !part.keep(N, mid)) { face.push(null); continue; }
      if (m.kind?.[t] === -1) { face.push(null); continue; }
      const cls = m.kind ? CLASSES[m.kind[t]] : typeof part.cls === 'function' ? part.cls(mid, N) : part.cls; if (!CLASSES.includes(cls)) throw new Error(`${model.name}.${part.name}: no class ${cls}`);
      let view = ''; if (part.uv && model.views) { const [a, b, c] = N.map(Math.abs); view = a >= c * 0.9 && a >= b * 0.8 ? 'side' : b > c * 1.1 ? 'top' : N[2] > 0 ? 'front' : 'rear'; if (view === 'top' && N[1] < 0) view = ''; }
      face.push({ v, q, area, mid, cls: CLASSES.indexOf(cls), view, N });
      v.forEach((i, k) => {
        let dir = N;
        if (part.f && !part.flat) { const p = [0, 1, 2].map((j) => q[k][j] + (mid[j] - q[k][j]) * 0.22), d = part.f(...p); const r = gradient(part.f, ...p, 0.003); const s = gradient(part.f, p[0] - r[0] * d, p[1] - r[1] * d, p[2] - r[2] * d, 0.003); if (s[0] * N[0] + s[1] * N[1] + s[2] * N[2] > 0.5) dir = s; }
        at[i].push({ t, k, dir, w: area });
      });
    }
    // Corners that see nearly the same direction share one normal, large faces counting more.
    const normals = new Map(), bend = Math.cos(((part.crease ?? 32) * Math.PI) / 180);
    for (const list2 of at) {
      const groups = [];
      for (const c of list2.sort((a, b) => b.w - a.w)) { let g = groups.find((o) => o.dir[0] * c.dir[0] + o.dir[1] * c.dir[1] + o.dir[2] * c.dir[2] > bend); if (!g) groups.push((g = { dir: c.dir, sum: [0, 0, 0], list: [] })); for (let i = 0; i < 3; i++) g.sum[i] += c.dir[i] * (c.w + 1e-5); g.list.push(c); }
      for (const g of groups) { const l = Math.hypot(...g.sum) || 1; g.n = g.sum.map((x) => x / l); for (const c of g.list) normals.set(c.t * 3 + c.k, g); }
    }
    const seen = new Map();
    for (const s of half ? [1, -1] : [1]) face.forEach((f, t) => {
      if (!f) return;
      const ids = f.v.map((i, k) => {
        const g = normals.get(t * 3 + k), key = `${s}|${i}|${f.cls}|${f.view}|${g.n.map((x) => x.toFixed(2)).join()}`; let id = seen.get(key);
        if (id === undefined) {
          id = out.p.length / 3; seen.set(key, id);
          const p = f.q[k], n = half && p[0] < 1e-6 ? tidy([0, g.n[1], g.n[2]]) : g.n; let at = [p[0] * s, p[1], p[2]], way = [n[0] * s, n[1], n[2]];
          if (model.pose) [at, way] = model.pose(part, at, way);
          out.p.push(...at.map((x) => Math.round(x * SCALE))); out.n.push(...way.map((x) => Math.round(x * 127)));
          out.c.push(f.cls); out.a.push(Math.round(255 * openness(field, half ? p : p, n)));
          const uv = part.map ? part.map(p) : f.view ? model.views[f.view](p) : [0, 0]; out.uv.push(...uv.map((x) => clamp(Math.round(x * 65535), 0, 65535)));
        }
        return id;
      });
      if (s < 0) ids.reverse(); out.index.push(...ids);
    });
  }
  return out;
}
const tidy = (n) => { const l = Math.hypot(...n) || 1; return n.map((x) => x / l); };

// One file: length of the header, header as JSON, then the arrays one after the other.
export function pack(models) {
  const chunks = []; let offset = 0;
  const put = (array) => { const at = offset, bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength), rest = (4 - (bytes.length % 4)) % 4; chunks.push(bytes, Buffer.alloc(rest)); offset += bytes.length + rest; return at; };
  const put2 = (bytes) => { const z = deflateRawSync(bytes, { level: 9 }); return [put(z), z.length]; };
  const header = { scale: SCALE, classes: CLASSES, models: {} };
  for (const m of models) {
    header.models[m.name] = m.picture ? { picture: put2(m.picture) } : {};
    for (const lod of LODS) { const o = m[lod], count = o.p.length / 3; if (!count) continue; if (count > 65535) throw new Error('too many corners'); const look = new Uint8Array(count * 2); for (let i = 0; i < count; i++) { look[i * 2] = o.c[i]; look[i * 2 + 1] = o.a[i]; } header.models[m.name][lod] = { count, tris: o.index.length / 3, position: put(Int16Array.from(o.p)), normal: put(Int8Array.from(o.n)), look: put(look), uv: put(Uint16Array.from(o.uv)), index: put(Uint16Array.from(o.index)), indices: o.index.length }; }
  }
  let json = Buffer.from(JSON.stringify(header)); json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const size = Buffer.alloc(4); size.writeUInt32LE(json.length);
  return Buffer.concat([size, json, ...chunks]);
}

// Turned pieces: a profile [[radius, x], ...] spun round an axis along x through (cy, cz).
export function lathe(profile, cy, cz, sides, x = 0, phase = 0) {
  const P = [], T = [], n = profile.length;
  for (let i = 0; i < sides; i++) { const a = ((i + phase) / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); for (const [r, q] of profile) P.push(x + q, cy + s * r, cz + c * r); }
  for (let i = 0; i < sides; i++) for (let j = 0; j + 1 < n; j++) { const a = i * n + j, b = ((i + 1) % sides) * n + j; if (profile[j][0] > 1e-6) T.push(a, a + 1, b + 1); if (profile[j][0] > 1e-6 || profile[j + 1][0] > 1e-6) T.push(a, b + 1, b); }
  return { P: Float64Array.from(P), T: Uint32Array.from(T) };
}
// A few boxes as they are, [x0, y0, z0, x1, y1, z1, sides]; sides: which of 'lrdubf' to draw
// (left +x, right, down, up, back, front +z).
export function boxes(...list) {
  const P = [], T = [], F = { l: [1, 0, 0], r: [-1, 0, 0], u: [0, 1, 0], d: [0, -1, 0], f: [0, 0, 1], b: [0, 0, -1] };
  for (const [x0, y0, z0, x1, y1, z1, sides = 'lrubf'] of list) for (const c of sides) {
    const n = F[c], u = n[1] ? [0, 0, n[1]] : [n[2], 0, -n[0]], v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], o = P.length / 3, m = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], h = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.push(...[0, 1, 2].map((i) => m[i] + (n[i] + u[i] * a + v[i] * b) * h[i])); T.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  return { P: Float64Array.from(P), T: Uint32Array.from(T) };
}
export function join(...list) {
  const P = [], T = [];
  for (const m of list) { const o = P.length / 3; for (const v of m.P) P.push(v); for (const i of m.T) T.push(i + o); }
  return { P: Float64Array.from(P), T: Uint32Array.from(T) };
}
export function flipX(m) { const P = m.P.slice(), T = m.T.slice(); for (let i = 0; i < P.length; i += 3) P[i] = -P[i]; for (let i = 0; i < T.length; i += 3) { const a = T[i]; T[i] = T[i + 1]; T[i + 1] = a; } return { P, T }; }
