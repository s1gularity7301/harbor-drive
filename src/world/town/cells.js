// Splits the town into cells of 24 to 50 m and blocks of 100 m. A cell holds a detailed
// and a simpler mesh, swapped by distance; a block holds one plain mesh that stands in for
// all of its cells further away. Cells away from the road and weak tiers do without the
// detailed one.
import * as THREE from 'three';
import { Mesher } from './mesher.js';
import { PlainMesher } from './plain.js';
import { LeafMesher } from './plants.js';

const DEEP = 48, BACK_SIZE = 72, BLOCK = 100, SLACK = 6;
// Metres: `size` and `deep` of a cell in x and z, the smaller the less is drawn in detail
// beyond what is needed; `near` to the end of the detailed version, `leaves` to that of the
// leaves on its plants, `plain` to where a block turns plain, `sight` to where it is no
// longer drawn. The detailed version is made for a few metres; its parts are thinner than
// a pixel beyond this.
const RANGE = [
  { size: 50, near: 0, plain: 0, sight: 1150 },
  { size: 50, near: 0, plain: 42, sight: 1400 },
  { size: 24, near: 16, leaves: 45, plain: 110, sight: 1600 },
  { size: 28, deep: 24, near: 22, leaves: 60, plain: 150, sight: 1800 },
];
// The plain blocks are always on this layer, for the car's reflections.
export const FAR_LAYER = 2;

// Drawn into shadow maps only: the shadow cascades carry their own frustum type.
class ShadowProxy extends THREE.Mesh {
  intersectsFrustum(frustum) { return frustum.least !== undefined && super.intersectsFrustum(frustum); }
}

// Positions as 16 bits of the box round the mesh: steps of a millimetre, enough for what is
// never seen from close by, at two thirds of the memory.
function pack(mesh) {
  const g = mesh.geometry, P = g.attributes.position.array, n = P.length / 3, Q = new Int16Array(n * 4), at = g.boundingBox.getCenter(mesh.position), size = g.boundingBox.getSize(mesh.scale), half = Math.max(size.x, size.y, size.z) / 2, k = 32767 / half;
  for (let i = 0; i < n; i++) { Q[i * 4] = Math.round((P[i * 3] - at.x) * k); Q[i * 4 + 1] = Math.round((P[i * 3 + 1] - at.y) * k); Q[i * 4 + 2] = Math.round((P[i * 3 + 2] - at.z) * k); }
  g.setAttribute('position', new THREE.BufferAttribute(Q, 4, true));
  g.boundingBox.translate(at.clone().negate()); g.boundingBox.min.divideScalar(half); g.boundingBox.max.divideScalar(half); g.boundingBox.getBoundingSphere(g.boundingSphere);
  mesh.scale.setScalar(half); mesh.updateMatrix(); mesh.updateMatrixWorld(true);
}

export function createCells({ detail, reach, probe, material, glass, plainMaterial, leafMaterial, sheet }) {
  const cells = new Map(), blocks = new Map(), casters = new Map();
  const group = new THREE.Group();
  group.name = 'town-cells';
  const range = RANGE[detail], list = [];

  // Meshers for whatever stands at x, z: `levels` lists [mesher, level], 0 the closest
  // look, 1 the simpler one, 2 the plain one. Houses behind the front rows go into cells
  // of their own, and so does, in the strong tiers, whatever else is too far from the road
  // for a close look: they have no level 0.
  const back = (x, z) => at(x, z, BACK_SIZE, 'back '), beyond = (x, z) => (detail > 1 ? back(x, z) : at(x, z));
  function at(x, z, size = range.size, row = '') {
    const key = `${row}${Math.floor(x / size)},${Math.floor((z + 20) / ((!row && range.deep) || DEEP))}`;
    let cell = cells.get(key);
    if (!cell) {
      const bk = `${Math.floor(x / BLOCK)},${Math.floor((z + 20) / (2 * DEEP))}`, ck = `${Math.floor(x / 120)},${Math.floor(z / 140)}`;
      let proxy = casters.get(ck), block = blocks.get(bk);
      if (!proxy) casters.set(ck, (proxy = new Mesher(512)));
      if (!block) blocks.set(bk, (block = { mesher: new PlainMesher(sheet), cells: [] }));
      cell = { near: null, far: null, glass: null, leaves: null, plain: block.mesher, proxy, levels: [[block.mesher, 2]] };
      if (detail === 1) cell.levels.push([(cell.far = new PlainMesher(sheet)), row ? 2 : 1]); // nobody gets close to the back rows
      if (detail > 1) cell.levels.push([(cell.far = new Mesher(4096)), 1]);
      if (detail > 1 && !row) {
        cell.levels.push([(cell.near = new Mesher(32768)), 0]);
        cell.near.thrift = detail === 2;
        cell.near.glass = cell.glass = new Mesher(64);
        cell.far.paired = true;
      }
      // Leaves go with the closest look there is; the plain blocks have none.
      if (detail === 1 || cell.near) (cell.near ?? cell.far).leaves = cell.leaves = new LeafMesher(256);
      block.cells.push(cell);
      cells.set(key, cell);
    }
    return cell;
  }

  function add(mesher, use, name, layer = 1) {
    const mesh = new THREE.Mesh(mesher.geometry(), use);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.layers.set(layer);
    mesh.visible = false;
    group.add(mesh);
    return mesh;
  }

  function finish() {
    const stats = { near: 0, far: 0, plain: 0, leaves: 0, proxy: 0, cells: cells.size, blocks: blocks.size, worst: 0 };
    const caster = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    caster.shadowSide = THREE.DoubleSide;
    for (const [key, block] of blocks) {
      if (block.mesher.empty) continue;
      const mesh = add(block.mesher, plainMaterial, `town plain ${key}`, probe ? FAR_LAYER : 0), own = [], box = mesh.geometry.boundingBox.clone();
      stats.plain += block.mesher.triangles;
      for (const cell of block.cells) {
        if (!cell.far || cell.far.empty) continue;
        const far = add(cell.far, detail > 1 ? material : plainMaterial, `town far ${key}`);
        const near = cell.near ? add(cell.near, material, `town ${key}`) : null;
        const pane = !cell.glass || cell.glass.empty ? null : add(cell.glass, glass, `town glass ${key}`);
        if (pane) pane.renderOrder = 3;
        const leaves = !cell.leaves || cell.leaves.empty ? null : add(cell.leaves, leafMaterial, `town leaves ${key}`);
        if (leaves) stats.leaves += cell.leaves.triangles;
        box.union(far.geometry.boundingBox);
        if (detail > 1) pack(far);
        own.push({ near, far, pane, leaves, box: near?.geometry.boundingBox, close: false });
        stats.far += cell.far.triangles; if (near) { stats.near += cell.near.triangles; stats.worst = Math.max(stats.worst, cell.near.triangles); }
      }
      list.push({ mesh, own, box, state: -1 });
    }
    for (const [key, mesher] of casters) {
      if (mesher.empty) continue;
      const mesh = new ShadowProxy(mesher.geometry(true), caster);
      mesh.name = `town shadow ${key}`;
      mesh.castShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      stats.proxy += mesher.triangles;
    }
    cells.clear(); blocks.clear(); casters.clear();
    return stats;
  }

  const away = (b, eye) => { const dx = Math.max(b.min.x - eye.x, 0, eye.x - b.max.x), dz = Math.max(b.min.z - eye.z, 0, eye.z - b.max.z), dy = Math.max(0, eye.y - b.max.y); return Math.sqrt(dx * dx + dz * dz + dy * dy); };
  const sight = range.sight * reach;

  // `coarse`: how many times farther away everything counts, see ctx.view.
  function update(eye, coarse = 1) {
    for (const b of list) {
      // 0 out of sight, 1 plain, 2 cell by cell
      const d = away(b.box, eye) * coarse, state = d > sight ? 0 : b.own.length && d < range.plain + (b.state === 2 ? SLACK : 0) ? 2 : 1;
      if (state !== b.state) {
        b.state = state;
        if (probe) { b.mesh.visible = state > 0; if (state === 1) b.mesh.layers.enable(0); else b.mesh.layers.disable(0); } else b.mesh.visible = state === 1;
        for (const c of b.own) { c.far.visible = state === 2; c.close = false; if (c.near) c.near.visible = false; if (c.pane) c.pane.visible = false; if (c.leaves) c.leaves.visible = state === 2 && !c.near; }
      }
      if (state < 2 || detail < 2) continue;
      for (const c of b.own) {
        if (!c.near) continue;
        const d = away(c.box, eye) * coarse, close = d < (c.close ? range.near + SLACK : range.near);
        if (c.leaves) c.leaves.visible = d < range.leaves;
        if (close !== c.close) {
          c.close = close;
          c.near.visible = close; c.far.visible = !close;
          if (c.pane) c.pane.visible = close;
        }
      }
    }
  }
  return { group, at, back, beyond, finish, update, list };
}
