// What stands by the road at a challenge: a pair of boards on posts where it begins and
// ends, and a camera on a mast at a speed trap, which flashes as the car goes by.
import * as THREE from 'three';
import { liteMaterial } from '../fx/lite.js';

const INK = '#0f1a22', SALT = '#f7f4ee', ACCENT = '#ff7a3c', SEA = '#1f7fb0';
const CELL = 256;
const CELLS = { trap: 0, zone: 1, drift: 2, end: 3 };
const HANDS = [-1, 1];

// Four square boards side by side.
function drawBoards() {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * 4;
  canvas.height = CELL;
  const g = canvas.getContext('2d');
  const board = (i, ground, edge) => {
    g.setTransform(1, 0, 0, 1, i * CELL, 0);
    g.fillStyle = edge;
    g.fillRect(0, 0, CELL, CELL);
    g.fillStyle = ground;
    g.fillRect(12, 12, CELL - 24, CELL - 24);
  };
  const words = (text, y, size, colour) => {
    g.fillStyle = colour;
    g.font = `900 ${size}px "Yu Gothic UI", "Microsoft JhengHei", sans-serif`;
    g.textAlign = 'center';
    g.fillText(text, CELL / 2, y);
  };
  // A dial with its needle far over.
  board(CELLS.trap, ACCENT, SALT);
  g.strokeStyle = SALT;
  g.lineWidth = 20;
  g.beginPath();
  g.arc(128, 142, 70, Math.PI * 0.95, Math.PI * 2.05);
  g.stroke();
  g.lineWidth = 14;
  g.beginPath();
  g.moveTo(122, 146);
  g.lineTo(176, 98);
  g.stroke();
  words('測定', 222, 54, SALT);
  // Two chevrons between a start and a finish line.
  board(CELLS.zone, SEA, SALT);
  g.fillStyle = SALT;
  g.fillRect(34, 42, 14, 112);
  g.fillRect(208, 42, 14, 112);
  for (const x of [72, 126]) {
    g.beginPath();
    g.moveTo(x, 46); g.lineTo(x + 26, 46); g.lineTo(x + 60, 98); g.lineTo(x + 26, 150); g.lineTo(x, 150); g.lineTo(x + 34, 98);
    g.fill();
  }
  words('区間', 222, 54, SALT);
  // Two tyre marks swinging out.
  board(CELLS.drift, INK, ACCENT);
  g.strokeStyle = ACCENT;
  g.lineWidth = 17;
  g.lineCap = 'round';
  for (const d of [0, 40]) {
    g.beginPath();
    g.moveTo(58 + d, 158);
    g.bezierCurveTo(58 + d, 84, 118 + d * 0.6, 66 + d * 0.3, 196, 50 + d);
    g.stroke();
  }
  words('滑走', 222, 54, SALT);
  board(CELLS.end, SALT, INK);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) if ((x + y) % 2) { g.fillStyle = INK; g.fillRect(38 + x * 30, 34 + y * 30, 30, 30); }
  words('終点', 222, 54, INK);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Boxes and boards in one geometry. `glow`: x lights up at night, y flashes with trap y - 1.
function createMesher() {
  const position = [], normal = [], uv = [], color = [], glow = [], index = [];
  const tint = new THREE.Color();
  let x0 = 0, y0 = 0, z0 = 0, cos = 1, sin = 0;
  const quad = (corners, n, [u0, u1], hex, shine) => {
    const first = position.length / 3;
    tint.set(hex);
    corners.forEach(([x, y, z], i) => {
      position.push(x0 + x * cos + z * sin, y0 + y, z0 - x * sin + z * cos);
      normal.push(n[0] * cos + n[2] * sin, n[1], -n[0] * sin + n[2] * cos);
      uv.push(i === 0 || i === 3 ? u0 : u1, u1 - u0 < 0.01 ? 0.5 : i < 2 ? 0 : 1);
      color.push(tint.r, tint.g, tint.b);
      glow.push(...shine);
    });
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  const PLAIN = [0.775, 0.7751]; // the light ground beside the chequers of the finish board
  const m = {
    // Local z looks back along the road, at the car that comes.
    place(p, yaw) { x0 = p.x; y0 = p.y; z0 = p.z; cos = Math.cos(yaw); sin = Math.sin(yaw); },
    box(x, y, z, hx, hy, hz, hex, shine = [0, 0]) {
      const c = [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]].map(([a, b, d]) => [x + a * hx, y + b * hy, z + d * hz]);
      for (const [k, n] of [[[0, 1, 2, 3], [0, 0, 1]], [[5, 4, 7, 6], [0, 0, -1]], [[1, 5, 6, 2], [1, 0, 0]], [[4, 0, 3, 7], [-1, 0, 0]], [[3, 2, 6, 7], [0, 1, 0]]]) quad(k.map((i) => c[i]), n, PLAIN, hex, shine);
    },
    board(cell, y, half) {
      const u = [cell / 4 + 0.001, (cell + 1) / 4 - 0.001];
      quad([[-half, y - half, 0.045], [half, y - half, 0.045], [half, y + half, 0.045], [-half, y + half, 0.045]], [0, 0, 1], u, '#ffffff', [1, 0]);
      m.box(0, y, 0, half, half, 0.035, '#8d9498');
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      for (const [name, list, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', color, 3], ['glow', glow, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
      g.setIndex(index);
      return g;
    },
  };
  return m;
}

export function createPosts(ctx, list) {
  const { track, world, quality } = ctx;
  const object3d = new THREE.Group();
  object3d.name = 'stunts';
  const flash = { value: new THREE.Vector2(-1, 0) };
  const api = {
    object3d,
    placed: 0,
    flash(stunt) { flash.value.set(list.indexOf(stunt) + 1, 1); },
    update(dt) { if (flash.value.y > 0) flash.value.y = Math.max(0, flash.value.y - dt * 4); },
    dispose() {
      object3d.traverse((o) => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
      });
    },
  };
  if (!track || !world?.ground) return api;

  const at = {}, ground = { height: 0, normal: new THREE.Vector3(), surface: '' }, near = [], spot = new THREE.Vector3();
  // A free place beside the road, as close to it as it goes; null if there is none.
  function beside(s, hand) {
    for (const shift of [0, -5, 5, -10, 10]) {
      track.sample(((s + shift) % track.length + track.length) % track.length, at);
      const flat = Math.hypot(at.right.x, at.right.z) || 1, rx = at.right.x / flat, rz = at.right.z / flat;
      for (let out = at.width / 2 + 1.5; out < at.width / 2 + 4.6; out += 0.3) {
        const x = at.pos.x + rx * out * hand, z = at.pos.z + rz * out * hand;
        const h = (world.ground(x, z, at.pos.y + 0.5, ground) ?? ground).height;
        if (!(Math.abs(h - at.pos.y) < 1.1)) continue;
        world.colliders.query(x, z, 1.6, near);
        const taken = near.some((b) => {
          if (b.cy + b.hy < h + 0.1 || b.cy - b.hy > h + 4.5) return false;
          const c = Math.cos(b.yaw), n = Math.sin(b.yaw), dx = x - b.cx, dz = z - b.cz;
          return Math.hypot(Math.max(0, Math.abs(dx * c - dz * n) - b.hx), Math.max(0, Math.abs(dx * n + dz * c) - b.hz)) < 0.75;
        });
        if (taken || world.isRoad?.(x, z, 0.9)) continue;
        // Facing back along the road and a little inwards.
        return { p: spot.set(x, h, z).clone(), yaw: Math.atan2(-at.tangent.x, -at.tangent.z) + hand * 0.16 };
      }
    }
    return null;
  }

  const m = createMesher();
  function stand(s, hand, cell, trap = 0) {
    const free = beside(s, hand);
    if (!free) return;
    api.placed++;
    m.place(free.p, free.yaw);
    const tall = trap ? 2.5 : 2.2;
    m.box(0, tall / 2 - 0.2, -0.06, 0.045, tall / 2 + 0.2, 0.045, '#5f666a');
    m.box(0, 0.04, -0.06, 0.2, 0.06, 0.2, '#7d8386');
    m.board(cell, tall, trap ? 0.52 : 0.46);
    if (!trap) return;
    // The mast goes on up and carries the camera and its flash.
    m.box(0, 3.5, -0.06, 0.04, 0.75, 0.04, '#5f666a');
    m.box(0, 4.25, 0.02, 0.24, 0.16, 0.2, '#2b3338');
    m.box(-0.1, 4.25, 0.225, 0.08, 0.09, 0.006, '#0b1014');
    m.box(0.11, 4.25, 0.225, 0.075, 0.1, 0.006, '#e9edf0', [0.3, trap]);
  }
  list.forEach((stunt, i) => {
    for (const hand of HANDS) {
      stand(stunt.s, hand, CELLS[stunt.kind], stunt.kind === 'trap' ? i + 1 : 0);
      if (stunt.end) stand(stunt.end, hand, CELLS.end);
    }
  });
  if (!api.placed) return api;

  const map = drawBoards();
  const uniforms = { uFlash: flash, uNight: { value: 0.12 + 0.55 * (ctx.daytime?.lamps ?? 0) } };
  let material;
  if (quality.detail < 2) {
    material = liteMaterial(ctx, {
      name: 'stunts-lite', map, vertexColors: true, uniforms,
      pars: 'attribute vec2 glow; uniform vec2 uFlash; uniform float uNight;',
      vertex: 'lit.w = max( lit.w, glow.x * uNight / 8.0 + ( abs( glow.y - uFlash.x ) < 0.5 ? uFlash.y * 2.0 : 0.0 ) );',
    });
  } else {
    material = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.62, metalness: 0 });
    material.name = 'stunts';
    material.customProgramCacheKey = () => 'stunts';
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 glow;\nuniform vec2 uFlash;\nuniform float uNight;\nvarying float vOwn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = glow.x * uNight + ( abs( glow.y - uFlash.x ) < 0.5 ? uFlash.y * 40.0 : 0.0 );');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vOwn;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vOwn;');
    };
  }
  const mesh = new THREE.Mesh(m.geometry(), material);
  mesh.name = 'stunts';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false; // it is spread over the whole course
  object3d.add(mesh);
  return api;
}
