// What is drawn when. A mesh keeps several runs of triangles behind one another in its
// index: small things, everything, the coarse stand-in for afar, and the much shorter
// run that the sun sees. Shadow passes draw that last one and nothing else.
import * as THREE from 'three';

export { leeward } from './roadSun.js';

// near: only within `reach` metres of the mesh; far: only beyond; both: always.
export function indexInRuns(mesh, { near = [], both = [], far = [], shade = [] }, reach = Infinity) {
  const { geometry } = mesh, runs = [near, both, far, shade], at = [0];
  for (const run of runs) at.push(at[at.length - 1] + run.length);
  const index = new (geometry.attributes.position.count > 65535 ? Uint32Array : Uint16Array)(at[4]);
  runs.forEach((run, i) => index.set(run, at[i]));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  const close = () => geometry.setDrawRange(0, at[2]);
  close();
  mesh.userData.solid = at[2]; // how much of the index is there to be seen from near
  mesh.castShadow = shade.length > 0;
  mesh.onBeforeShadow = () => geometry.setDrawRange(at[3], shade.length);
  mesh.onAfterShadow = close;
  if (near.length + far.length === 0) return;
  const { center, radius } = geometry.boundingSphere;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    const e = camera.matrixWorld.elements, x = center.x - e[12], y = center.y - e[13], z = center.z - e[14], d = reach + radius;
    if (x * x + y * y + z * z < d * d) close(); else geometry.setDrawRange(at[1], at[3] - at[1]);
  };
}

export const indexWithShade = (mesh, seen, shade) => indexInRuns(mesh, { both: seen, shade });
