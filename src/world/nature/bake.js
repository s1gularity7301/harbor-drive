// Draws plant textures once at load: a scene is rendered with antialiased coverage
// into colour and normal targets, then resolved into textures whose mip levels keep
// both the leaf colour under transparent texels and the leaf area at a distance.
import * as THREE from 'three';

const FULL = /* glsl */`
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function mipTarget(width, height, srgb) {
  const levels = Math.floor(Math.log2(Math.min(width, height))) - 1;
  const target = new THREE.WebGLRenderTarget(width, height, {
    depthBuffer: false, generateMipmaps: false,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  const { texture } = target;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  for (let i = 0; i < levels; i++) texture.mipmaps.push({});
  return target;
}

const resolveMaterial = (colour = null) => {
  return new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false, vertexShader: FULL,
    uniforms: { colour: { value: colour }, source: { value: null }, level: { value: 0 }, gains: { value: new Float32Array(64) }, wantNormal: { value: false } },
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform sampler2D colour, source;
      uniform float level, gains[64];
      uniform bool wantNormal;
      void main() {
        float a = textureLod(colour, vUv, level).a, l = level, w = a;
        // Climb the pyramid until something was drawn here: that colour fills the gap.
        for (int i = 0; i < 9; i++) {
          if (w > 0.12) break;
          l += 1.0;
          w = textureLod(colour, vUv, l).a;
        }
        ivec2 cell = ivec2(vUv * 8.0);
        float gain = gains[cell.x + 8 * cell.y];
        vec4 c = textureLod(source, vUv, l) / max(w, 0.004);
        gl_FragColor = wantNormal ? clamp(c, 0.0, 1.0) : vec4(clamp(c.rgb, 0.0, 1.0), min(a * gain, 1.0));
      }`,
  });
};

// Building the three drawing programs takes the driver up to a second. Asked for early it
// does that beside the planting. Returns a function to call when the pictures are drawn.
export function warmUp(renderer, materials) {
  const scene = new THREE.Scene(), geometry = new THREE.PlaneGeometry(), target = new THREE.WebGLRenderTarget(4, 4), before = renderer.getRenderTarget();
  const all = [...materials, resolveMaterial()];
  for (const material of all) scene.add(new THREE.Mesh(geometry, material));
  renderer.setRenderTarget(target);
  renderer.compile(scene, new THREE.Camera());
  renderer.setRenderTarget(before);
  return () => { for (const material of all) material.dispose(); geometry.dispose(); target.dispose(); };
}

// `scene` is drawn in clip space of the atlas by materials writing two outputs:
// [linear colour, 1] and [normal * 0.5 + 0.5, extra].
// gainAt(cell, level) lifts the coverage of one cell of an 8 by 8 grid at a mip level.
export function bakeAtlas(renderer, scene, { size, height = size, normalSize, gainAt, anisotropy = 2 }) {
  const raw = new THREE.WebGLRenderTarget(size, height, {
    count: 2, samples: 4, generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  raw.textures[0].colorSpace = THREE.SRGBColorSpace;

  const target = renderer.getRenderTarget();
  const autoUpdate = renderer.shadowMap.autoUpdate, { autoClear } = renderer;
  const clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  renderer.shadowMap.autoUpdate = false;
  renderer.autoClear = true;
  renderer.setClearColor(0x000000, 0);
  const camera = new THREE.Camera();
  renderer.setRenderTarget(raw);
  renderer.render(scene, camera);

  const material = resolveMaterial(raw.textures[0]);
  const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position',
    new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), material);
  quad.frustumCulled = false;
  const stage = new THREE.Scene();
  stage.add(quad);

  const resolve = (px, wantNormal) => {
    const py = (px * height) / size, out = mipTarget(px, py, !wantNormal), first = Math.log2(size / px);
    material.uniforms.wantNormal.value = wantNormal;
    material.uniforms.source.value = raw.textures[wantNormal ? 1 : 0];
    for (let i = 0; i < out.texture.mipmaps.length; i++) {
      material.uniforms.level.value = first + i;
      // Thin leaves fade out in plain averages and dense ones close up: each keeps its area.
      for (let c = 0; c < 64; c++) material.uniforms.gains.value[c] = gainAt(c, first + i);
      out.viewport.set(0, 0, px >> i, py >> i);
      renderer.setRenderTarget(out, 0, i);
      renderer.render(stage, camera);
    }
    out.viewport.set(0, 0, px, py);
    out.texture.anisotropy = anisotropy;
    return out;
  };
  const colour = resolve(size, false), normal = resolve(normalSize, true);

  renderer.setRenderTarget(target);
  renderer.setClearColor(clear, alpha);
  renderer.autoClear = autoClear;
  renderer.shadowMap.autoUpdate = autoUpdate;
  raw.dispose();
  material.dispose();
  quad.geometry.dispose();
  return {
    map: colour.texture, normalMap: normal.texture,
    bytes: (size * height * 4 + (normalSize * normalSize * 4 * height) / size) * (4 / 3),
    dispose() { colour.dispose(); normal.dispose(); },
  };
}
