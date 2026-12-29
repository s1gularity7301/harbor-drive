import * as THREE from 'three';
import { Kit, Part, plate, roundBox, roundPath, sweep, curve } from './geo.js';
import { ellipsePath } from './geo.js';
import { INK, mm } from './parts.js';
import { canopy, EYE } from './layout.js';

const AT = [0.004, 0.985, 0.488];
const RATE = 1 / 12;
const OUTLINE = mm([[-104, -17, 14], [-90, -25, 12], [90, -25, 12], [104, -17, 14], [109, 15, 14], [96, 24, 12], [-96, 24, 12], [-109, 15, 14]]);

// Face-space frame turned so the driver looks straight back.
function frame() {
  const eye = new THREE.Vector3(EYE.x - AT[0], EYE.y - AT[1], EYE.z - AT[2]).normalize();
  const z = eye.add(new THREE.Vector3(0, -0.03, -1).normalize()).normalize();
  const x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(...AT);
}

export function buildMirror(fine) {
  const kit = new Kit(), m = frame(), s = fine ? 6 : 2, k = new Kit();
  const o = roundPath(OUTLINE, s, true), scale = (f, g) => o.map(([x, y]) => [x * f, y * g]);
  k.add('gloss', plate(scale(1.035, 1.10), -0.012, 0.003, 0.0022, fine ? 3 : 1, { holes: [scale(0.985, 0.945)], cap: 'front' }), INK.black);
  k.add('matte', roundBox(0.207, 0.045, 0.032, 0.015, fine ? 3 : 2).move(0, 0, -0.021), INK.soft);
  if (fine) k.add('alu', roundBox(0.020, 0.004, 0.012, 0.0015, 1).move(0, -0.028, -0.008));
  kit.merge(k, m);
  // Stalk to a pad on the windscreen.
  const foot = canopy(0, 0.40, 0.012), back = new THREE.Vector3(0, 0.012, -0.034).applyMatrix4(m);
  kit.add('matte', sweep(curve([[back.x, back.y, back.z], [back.x * 0.6, back.y + 0.022, back.z - 0.012], [0, foot[1] - 0.012, foot[2] + 0.004], foot], fine ? 16 : 6), () => ellipsePath(0.008, 0.011, fine ? 12 : 6), { up: [1, 0, 0] }), INK.soft);
  kit.add('matte', roundBox(0.075, 0.016, 0.062, 0.007, 2).place(foot[0], foot[1] + 0.004, foot[2], 0.42), INK.black);
  return kit;
}

// The glass without a live view, as a plain part.
export function mirrorPane(fine) {
  const o = roundPath(OUTLINE, fine, true), n = o.length, pos = [0, 0, 0.0006], idx = [];
  o.forEach(([x, y], i) => { pos.push(x * 0.99, y * 0.955, 0.0006); idx.push(0, 1 + i, 1 + ((i + 1) % n)); });
  const nrm = new Float32Array(pos.length).map((_, i) => (i % 3 === 2 ? 1 : 0));
  return new Part(new Float32Array(pos), nrm, new Float32Array((n + 1) * 2), new Uint32Array(idx)).apply(frame());
}

// Live glass: a small target refreshed about 12 times a second from a camera
// just behind the cabin, so the car itself is never drawn twice.
export function createMirrorView(ctx) {
  const W = 512, H = 128;
  const target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: false });
  const cam = new THREE.PerspectiveCamera(10.5, W / H, 1.6, 420);
  // Like the car's reflection probe: the plain houses and the flat sea on layer 2 instead
  // of the detailed ones on layer 1.
  cam.layers.enable(2);
  const o = roundPath(OUTLINE, 6, true).map(([x, y]) => new THREE.Vector2(x * 0.99, y * 0.955));
  const geo = new THREE.ShapeGeometry(new THREE.Shape(o));
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 - p.getX(i) / 0.218, 0.5 + p.getY(i) / 0.05);
  const live = new THREE.MeshBasicMaterial({ map: target.texture, color: 0xc4ccd0 });
  live.name = 'cabin-mirror';
  const mesh = new THREE.Mesh(geo, live);
  mesh.name = 'mirror-glass';
  mesh.applyMatrix4(frame());
  mesh.translateZ(0.0004);

  // Never in low and lite: a second picture of the scene costs too much there.
  const enabled = ctx.quality.detail >= 2 && ctx.quality.mirror !== false;
  // Without the live view the glass falls back to a dim reflective pane.
  if (!enabled) { live.map = null; live.color.set(0x59646b); }
  let clock = 1;
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), up = new THREE.Vector3();
  return {
    mesh,
    enabled,
    update(dt, object3d) {
      clock += dt;
      if (!enabled || clock < RATE) return;
      clock = 0;
      const { renderer, scene } = ctx, m = object3d.matrixWorld;
      pos.set(0, 1.02, -0.72).applyMatrix4(m);
      look.set(0, 0.86, -8).applyMatrix4(m);
      up.set(0, 1, 0).transformDirection(m);
      cam.position.copy(pos);
      cam.up.copy(up);
      cam.lookAt(look);
      cam.updateMatrixWorld();
      const car = ctx.modules?.car?.object3d ?? object3d, shown = car.visible;
      const was = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate, reset = renderer.info.autoReset;
      const moved = scene.matrixWorldAutoUpdate;
      car.visible = false;
      scene.matrixWorldAutoUpdate = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.setRenderTarget(was);
      renderer.shadowMap.autoUpdate = auto;
      renderer.info.autoReset = reset;
      car.visible = shown;
      scene.matrixWorldAutoUpdate = moved;
    },
    dispose() { target.dispose(); geo.dispose(); live.dispose(); },
  };
}
