import * as THREE from 'three';

const SIZE = 256;
const _black = new THREE.Color(0, 0, 0);
const _clear = new THREE.Color();

// Live reflections for the car. Each step draws one cube face of the world and
// filters just that face for every roughness level, so the cost is even and no
// reflection ever jumps as a whole.
export function createProbe(renderer, scene) {
  const generator = new THREE.PMREMGenerator(renderer);
  const seedScene = new THREE.Scene();
  const target = generator.fromScene(seedScene, 0, 0.1, 10, { size: SIZE });
  const source = generator._getSourceTarget(true);
  const cube = new THREE.CubeCamera(0.3, 900, source);
  // Layer 0 is the world without small things; layer 2 holds what stands in for it here
  // only, such as the town's plain blocks.
  for (const eye of [cube, ...cube.children]) { eye.layers.set(0); eye.layers.enable(2); }
  cube.coordinateSystem = renderer.coordinateSystem;
  cube.updateCoordinateSystem();

  // The filter shaders come from three's own generator, so the levels match what
  // its materials expect. The version is pinned; if these names go, fall back to
  // filtering all six faces at once.
  const ggx = generator._ggxMaterial, wide = generator._integrationMaterial;
  const split = !!(ggx && wide && generator._boxMesh);
  const box = generator._boxMesh;
  const filterCube = new THREE.CubeCamera(0.1, 10, target);
  filterCube.coordinateSystem = renderer.coordinateSystem;
  filterCube.updateCoordinateSystem();
  filterCube.updateMatrixWorld(true);
  const levels = target.texture.mipmaps.length;

  const excluded = [];
  const shown = [];
  let face = 0;
  let passes = 0;

  function filterFace(index) {
    for (let lod = 0; lod < levels; lod++) {
      const roughness = THREE.PMREMGenerator.lodToRoughness(lod, levels - 1);
      let material;
      if (lod > levels - 1 - 3) {
        material = wide;
        material.uniforms.sourceLod.value = Math.log2(SIZE / 16);
      } else {
        material = ggx;
        material.uniforms.lodBias.value = roughness > 0
          ? Math.log2(SIZE) + 0.5 * Math.log2(6 / (256 * roughness ** 4)) + 0.5 : 0;
      }
      material.uniforms.envMap.value = source.texture;
      material.uniforms.roughness.value = roughness;
      box.material = material;
      const size = SIZE >> lod;
      target.viewport.set(0, 0, size, size);
      renderer.setRenderTarget(target, index, lod);
      renderer.render(box, filterCube.children[index]);
    }
    target.viewport.set(0, 0, SIZE, SIZE);
  }

  const probe = {
    texture: target.texture,
    position: cube.position,
    // Draw a face every n frames.
    interval: 1,
    enabled: true,
    lastFace: 0,

    // Use the live reflections on every standard or physical material below root.
    attach(root, intensity) {
      const apply = (material) => {
        if (!material?.isMeshStandardMaterial) return;
        material.envMap = target.texture;
        if (intensity !== undefined) material.envMapIntensity = intensity;
        material.needsUpdate = true;
      };
      if (root.isMaterial) apply(root);
      else root.traverse((o) => (Array.isArray(o.material) ? o.material.forEach(apply) : apply(o.material)));
    },
    // Never drawn into the reflections, on top of everything on layer 1.
    exclude(object3d) {
      if (!excluded.includes(object3d)) excluded.push(object3d);
    },

    step(count = 1) {
      const previous = renderer.getRenderTarget();
      const autoUpdate = renderer.shadowMap.autoUpdate;
      const autoClear = renderer.autoClear;
      const toneMapping = renderer.toneMapping;
      const alpha = renderer.getClearAlpha();
      renderer.getClearColor(_clear);
      renderer.shadowMap.autoUpdate = false;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setClearColor(_black, 1);
      for (let i = 0; i < excluded.length; i++) {
        shown[i] = excluded[i].visible;
        excluded[i].visible = false;
      }
      cube.updateMatrixWorld(true);
      renderer.autoClear = true;
      const first = face;
      for (let i = 0; i < count; i++) {
        renderer.setRenderTarget(source, face);
        renderer.render(scene, cube.children[face]);
        face = (face + 1) % 6;
      }
      for (let i = 0; i < excluded.length; i++) excluded[i].visible = shown[i];
      renderer.autoClear = false;
      if (split) for (let i = 0; i < count; i++) filterFace((first + i) % 6);
      else if (face === 0) generator._applyPMREM(target);
      renderer.setRenderTarget(previous);
      renderer.setClearColor(_clear, alpha);
      renderer.autoClear = autoClear;
      renderer.toneMapping = toneMapping;
      renderer.shadowMap.autoUpdate = autoUpdate;
      probe.lastFace = face;
      passes += count;
    },
    get ready() { return passes >= 6; },

    dispose() {
      target.dispose();
      generator.dispose();
    },
  };
  return probe;
}
