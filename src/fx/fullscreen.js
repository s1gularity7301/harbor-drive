import * as THREE from 'three';

const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));

export const FULLSCREEN_VERTEX = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const camera = new THREE.Camera();

// A fullscreen draw into the currently bound target.
export class Fullscreen {
  constructor(options) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX, depthTest: false, depthWrite: false,
      blending: THREE.NoBlending, toneMapped: false, ...options,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.uniforms = this.material.uniforms;
  }

  render(renderer, target) {
    renderer.setRenderTarget(target);
    renderer.render(this.mesh, camera);
  }

  dispose() { this.material.dispose(); }
}

// Hands a shader to the driver, which compiles it beside whatever happens next. Without
// this the first draw waits for it, for seconds with the large ones.
export function precompile(renderer, mesh, target) {
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.compile(mesh, camera);
  renderer.setRenderTarget(previous);
}

// One-off bake to a texture, without disturbing the renderer's state: the shader is
// requested now and drawn at paint(). Large bakes are split into tiles so no single
// draw can trip the driver watchdog.
export function prepare(renderer, target, options, { tiles = 1 } = {}) {
  const pass = new Fullscreen(options);
  precompile(renderer, pass.mesh, target);
  return {
    target, uniforms: pass.uniforms,
    paint(into = target, last = true) {
      const previous = renderer.getRenderTarget();
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      const mips = into.texture.generateMipmaps;
      for (let i = 0; i < tiles; i++) {
        const x0 = Math.floor((into.width * i) / tiles);
        const x1 = Math.floor((into.width * (i + 1)) / tiles);
        into.texture.generateMipmaps = mips && i === tiles - 1;
        into.scissorTest = true;
        into.scissor.set(x0, 0, x1 - x0, into.height);
        pass.render(renderer, into);
        renderer.getContext().flush();
      }
      into.scissorTest = false;
      into.texture.generateMipmaps = mips;
      renderer.setRenderTarget(previous);
      renderer.autoClear = autoClear;
      if (last) pass.dispose();
      return into;
    },
  };
}

export const bake = (renderer, target, options, how) => prepare(renderer, target, options, how).paint();
