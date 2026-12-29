import * as THREE from 'three';

const parse = (text) => text?.split(',').map(Number);

// Development aids: a fixed view and stand-in lights, used only when the module
// that would normally provide them is absent or a view is asked for in the URL.
export function createDevView(ctx, modules) {
  const { params, scene, camera, sun } = ctx;
  if (!modules.sky) {
    const light = new THREE.DirectionalLight(sun.color, 3);
    light.position.copy(sun.direction).multiplyScalar(100);
    scene.add(light, new THREE.HemisphereLight(0xaec8e8, 0x6b6658, 1.4));
    scene.background = new THREE.Color(0xa9c4dc);
  }

  const cam = parse(params.get('cam'));
  const look = parse(params.get('look')) ?? [0, 0, 0];
  const s = params.has('trackcam') ? Number(params.get('trackcam')) : null;
  if (!cam && s === null && modules.cameras) return null;

  const eye = new THREE.Vector3(...(cam ?? [250, 900, 1500]));
  const target = new THREE.Vector3(...look);
  if (s !== null && ctx.track) {
    const out = {
      pos: new THREE.Vector3(), tangent: new THREE.Vector3(),
      up: new THREE.Vector3(), right: new THREE.Vector3(),
    };
    const at = ctx.track.sample(s, out) ?? out;
    eye.copy(at.pos).addScaledVector(at.up, 1.4);
    target.copy(eye).add(at.tangent);
  }
  return {
    update() {
      camera.position.copy(eye);
      camera.up.set(0, 1, 0);
      camera.lookAt(target);
    },
  };
}
