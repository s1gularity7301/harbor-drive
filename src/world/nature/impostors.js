// Pictures of every tree from eight sides, level and from above, drawn at load.
// Far trees, tree shadows and the trees in reflections are cards carrying these.
import * as THREE from 'three';
import { bakeAtlas } from './bake.js';

const SIZE = 2048, HEIGHT = 4352;
const SIDES = 8;
const ROWS = [0.06, 0.7]; // elevation of the eye in each row, radians
// Picture size in texels by kind; kinds left out have no far version.
const PICTURE = {
  cedar: [80, 224], cypress: [80, 224], broad: [128, 128], pine: [128, 176], bamboo: [96, 128],
  citrus: [64, 64], camphor: [128, 96], persimmon: [96, 96], cherry: [96, 96],
  dome: [128, 96], scrub: [64, 64], maple: [96, 96], ginkgo: [96, 128], tussock: [96, 64], cover: [96, 64], susuki: [64, 80],
};

// The deep gaps between the boughs of these are finer than a picture holds.
const SHADE = { cedar: [0.02, 0.84], cypress: [0.02, 0.84] };

const VERTEX = /* glsl */`
attribute vec3 offset;
attribute vec4 misc;
attribute vec4 frame;   // clip-space centre and half size of the picture
attribute vec2 angle;   // azimuth and elevation of the eye
uniform vec4 box;
varying vec2 vUv;
varying vec3 vN, vBark;
varying vec2 vOpen;
void main() {
  vUv = uv;
  vBark = misc.w > 0.02 ? vec3(1.0) : mix(vec3(0.9, 0.95, 1.0), vec3(1.75, 1.05, 0.72), misc.y);
  vN = normal;
  vOpen = vec2(misc.z, misc.w);
  vec3 p = position + offset * (misc.x > 0.6 ? 1.0 + (misc.x * 2.0 - 1.0) * 0.3 : 1.0) - vec3(0.0, box.z, 0.0);
  float ca = cos(angle.x), sa = sin(angle.x), ce = cos(angle.y), se = sin(angle.y);
  float x = p.x * ca - p.z * sa, d = p.x * sa + p.z * ca;
  float y = angle.y < 0.3 ? p.y : p.y * ce - d * se, z = d * ce + p.y * se;
  gl_Position = vec4(frame.xy + vec2(x / box.x, y / box.y) * frame.zw * 0.98, -z / box.w, 1.0);
}`;

const FRAGMENT = /* glsl */`
layout(location = 0) out vec4 outColour;
layout(location = 1) out vec4 outNormal;
uniform sampler2D map;
uniform float cut;
uniform vec2 shade;     // darkest folds, open leaves
varying vec2 vUv;
varying vec3 vN, vBark;
varying vec2 vOpen;
void main() {
  vec4 c = texture2D(map, vUv);
  if (c.a < cut) discard;
  outColour = vec4(c.rgb * vBark * (vOpen.y > 0.02 ? mix(shade.x, shade.y, vOpen.x) : 0.25 + 0.75 * vOpen.x), 1.0);
  outNormal = vec4(normalize(vN + vec3(0.0, 1e-4, 0.0)) * 0.5 + 0.5, vOpen.y > 0.02 ? 0.5 + 0.5 * min(1.0, vOpen.x * vOpen.y) : 0.0); // wood, or how much light comes through
}`;

export const pictureMaterial = (map = null, box = new THREE.Vector4(), cut = 0.5, shade = [0.17, 0.92]) => new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, side: THREE.DoubleSide, toneMapped: false, vertexShader: VERTEX, fragmentShader: FRAGMENT,
  uniforms: { map: { value: map }, box: { value: box }, cut: { value: cut }, shade: { value: new THREE.Vector2(...shade) } },
});
export function createImpostors(renderer, variants, leaves) {
  const shown = variants.filter((v) => PICTURE[v.kind]);
  const cells = variants.map(() => new THREE.Vector4()), boxes = variants.map(() => new THREE.Vector4(1, 1, 1, 0));
  // Shelves, tallest pictures first.
  const shelves = [];
  let top = 0;
  for (const v of [...shown].sort((a, b) => PICTURE[b.kind][1] - PICTURE[a.kind][1])) {
    const [w, h] = PICTURE[v.kind], width = w * SIDES, height = h * ROWS.length;
    let shelf = shelves.find((s) => s.height >= height && s.x + width <= SIZE);
    if (!shelf) { shelf = { x: 0, y: top, height }; top += height; shelves.push(shelf); }
    cells[v.id].set(shelf.x / SIZE, shelf.y / HEIGHT, w / SIZE, h / HEIGHT);
    shelf.x += width;
    const half = v.height / 2, e = ROWS[1];
    boxes[v.id].set(v.radius * 1.03, Math.max(half, half * Math.cos(e) + v.radius * Math.sin(e)) * 1.02, half, v.radius + v.height);
  }
  if (top > HEIGHT) throw new Error(`tree pictures need ${top} of ${HEIGHT} texels`);

  const scene = new THREE.Scene(), made = [];
  for (const v of shown) {
    const g = new THREE.InstancedBufferGeometry(), cell = cells[v.id], n = SIDES * ROWS.length;
    for (const name of ['position', 'offset', 'normal', 'uv', 'misc']) g.setAttribute(name, v.geometry.getAttribute(name));
    g.setIndex(v.geometry.index);
    const frame = new Float32Array(n * 4), angle = new Float32Array(n * 2);
    for (let r = 0; r < ROWS.length; r++) {
      for (let i = 0; i < SIDES; i++) {
        const k = r * SIDES + i;
        frame.set([(cell.x + (i + 0.5) * cell.z) * 2 - 1, (cell.y + (r + 0.5) * cell.w) * 2 - 1, cell.z, cell.w], k * 4);
        angle.set([(i / SIDES) * Math.PI * 2, ROWS[r]], k * 2);
      }
    }
    g.setAttribute('frame', new THREE.InstancedBufferAttribute(frame, 4));
    g.setAttribute('angle', new THREE.InstancedBufferAttribute(angle, 2));
    g.instanceCount = n;
    const material = pictureMaterial(leaves.map, boxes[v.id], v.kind === 'susuki' ? 0.16 : 0.5, SHADE[v.kind]); // susuki: else its stalks were lost and the plumes hung in the air
    const mesh = new THREE.Mesh(g, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    made.push(g, material);
  }
  const atlas = bakeAtlas(renderer, scene, { size: SIZE, height: HEIGHT, normalSize: SIZE / 2, gainAt: (cell, level) => 1 + 0.12 * level });
  // The attributes are shared with the trees, so only the picture frames go.
  for (const m of made) { if (m.isMaterial) m.dispose(); else for (const name of ['frame', 'angle']) m.deleteAttribute(name); }
  return { ...atlas, cells, boxes, variants: variants.length, has: variants.map((v) => !!PICTURE[v.kind]) };
}
