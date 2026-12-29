// Stand-in for the shadow pass: one light shell with wheels and wing, a little inside
// the visible skin. The dense meshes themselves cast nothing.
import * as THREE from 'three';
import { wheelShadow } from '../wheels.js';
import { BONE, Packer, RIG_VERTEX } from './rig.js';

function build({ spec, shadow, wheels }, fine) {
  const { opaque, windows, wing } = shadow(fine);
  const P = new Packer(() => [0, 0, 0, 0, 0, 0]);
  P.add(opaque, '', { side: 0 }).add(wing, '', { bone: BONE.wing });
  for (let i = 0; i < 4; i++) {
    const w = wheelShadow(i < 2 ? spec.tyre.front : spec.tyre.rear, fine ? 30 : 16, wheels);
    P.add((i % 2 && w.right) || w, '', { bone: BONE.spin + i });
  }
  const closed = P.triangles * 3;
  P.add(windows, '', { side: 0 });
  const geometry = P.build({ uv: false });
  geometry.userData.closed = closed;
  geometry.userData.all = P.triangles * 3;
  geometry.deleteAttribute('normal');
  geometry.deleteAttribute('tint');
  return geometry;
}

export function createCaster(rig, fine) {
  const quiet = new THREE.MeshBasicMaterial({ name: 'caster', colorWrite: false, depthWrite: false, fog: false, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  quiet.visible = true;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), quiet);
  mesh.name = 'caster';
  mesh.castShadow = true;
  mesh.customDepthMaterial = new THREE.ShaderMaterial({
    name: 'casterDepth', uniforms: { uBones: rig.uniform }, side: THREE.DoubleSide,
    vertexShader: `${RIG_VERTEX.replace('attribute vec4 tint;', '')}
      void main() { gl_Position = projectionMatrix * modelViewMatrix * uBones[ int( surf.w + 0.5 ) ] * vec4( position, 1.0 ); }`,
    fragmentShader: 'void main() { gl_FragColor = vec4( 1.0 ); }',
  });
  // Outside the shadow pass the draw range is empty, and three skips the draw call
  const off = () => mesh.geometry.setDrawRange(1e9, 0);
  mesh.userData.inside = false;
  mesh.onBeforeShadow = () => {
    const { closed, all } = mesh.geometry.userData;
    mesh.geometry.setDrawRange(0, mesh.userData.inside ? closed : all);
  };
  mesh.onAfterShadow = off;
  off();
  mesh.wear = (model) => { mesh.geometry.dispose(); mesh.geometry = build(model, fine); off(); };
  return mesh;
}
