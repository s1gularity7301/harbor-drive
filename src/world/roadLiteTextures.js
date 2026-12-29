// The texture of the cheap tiers: its pixels are painted by a worker while the main
// thread builds the world, then signs and lettering are laid over them.
import * as THREE from 'three';
import { HARD } from './roadLayers.js';
import { cellsIn, halve, joinLite, layersFor, LITE, paintLite, WORDS } from './roadLiteLayers.js';
import { drawMarks, drawSigns } from './roadTextures.js';

export { LITE, ROAD_REPEAT, ROAD_U } from './roadLiteLayers.js';

// `begun`: a worker cannot load while the main thread is busy. `done(renderer)` waits for
// the pixels and sends them to the graphics card, once a material has set the texture up.
export function createLiteTexture({ pixels: n, anisotropy }) {
  const layers = layersFor(n), texture = new THREE.DataArrayTexture(null, n, n, layers);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  texture.colorSpace = THREE.SRGBColorSpace;

  const painters = [0, 1].map((part) => {
    if (typeof Worker === 'undefined') return { begun: null, painted: null };
    let begin, finish;
    const begun = new Promise((r) => { begin = r; }), painted = new Promise((r) => { finish = r; });
    const worker = new Worker(new URL('./roadPainter.js', import.meta.url), { type: 'module' });
    const end = (pixels) => { worker.terminate(); begin(); finish(pixels); };
    worker.onmessage = ({ data }) => { if (data !== 'begun') { end(data); return; } worker.postMessage({ lite: n, part }); begin(); };
    worker.onerror = () => end(null);
    return { begun, painted };
  });
  // Every word on the road gets a square of its own, whatever its shape on the road:
  // it is read from close by. rects: [u0, v0, u1, v1, layer].
  const signs = drawSigns(n), { canvas, rects: from } = drawMarks(1024), rects = {}, words = [];
  const small = document.createElement('canvas'), across = Math.sqrt(cellsIn(n)), cell = n / across, rim = 2;
  small.width = small.height = n;
  const g = small.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  for (let layer = LITE.words, i = 0; layer < layers; layer++) {
    g.clearRect(0, 0, n, n);
    for (let k = 0; k < across * across && i < WORDS.length; k++, i++) {
      const [u0, v0, u1, v1] = from[WORDS[i]], N = canvas.width, x = (k % across) * cell + rim, y = Math.floor(k / across) * cell + rim, w = cell - 2 * rim;
      g.drawImage(canvas, u0 * N, (1 - v1) * N, (u1 - u0) * N, (v1 - v0) * N, x, y, w, w);
      rects[WORDS[i]] = [x / n, 1 - (y + w) / n, (x + w) / n, 1 - y / n, layer];
    }
    words.push(g.getImageData(0, 0, n, n).data);
  }

  return {
    texture, rects, begun: Promise.all(painters.map((q) => q.begun)),
    async done(renderer) {
      const [most, loose] = (await Promise.all(painters.map((q) => q.painted))).map((q, part) => q ?? paintLite(n, part));
      const levels = joinLite(n, most, loose), [data] = levels;
      const lay = (index, image, over) => {
        const base = index * n * n * 4;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          const o = base + ((n - 1 - y) * n + x) * 4, p = (y * n + x) * 4, a = over ? image[p + 3] / 255 : 1;
          for (let k = 0; k < 3; k++) data[o + k] += (image[p + k] - data[o + k]) * a;
        }
        for (let k = 1; k < levels.length; k++) halve(levels[k - 1], n >> (k - 1), index, index, levels[k]);
      };
      lay(HARD.signs, signs, false);
      words.forEach((image, k) => lay(LITE.words + k, image, true));
      texture.image.data = data;
      texture.needsUpdate = true;
      if (!renderer) return;
      renderer.initTexture(texture);
      // All layers of a size at once: none can be left without its smaller sizes.
      const whole = new THREE.Box3();
      for (let k = 1; k < levels.length; k++) {
        const size = n >> k, part = new THREE.DataTexture(levels[k], size, size, THREE.RGBAFormat);
        part.colorSpace = texture.colorSpace;
        whole.max.set(size, size, layers);
        whole.min.set(0, 0, 0);
        renderer.copyTextureToTexture(part, texture, whole, null, 0, k);
      }
    },
  };
}

// Shader parts that lay the stones of the asphalt over the road within 24 m of the eye,
// where the road's own texture is stretched too far. Nothing is looked up elsewhere.
export function grainOver({ stored }, vertex) {
  const isRoad = `( layer >= ${LITE.dashed}.0 && layer <= ${LITE.yellow}.0 ) || layer >= ${LITE.words}.0`;
  return {
    pars: 'attribute vec4 tint4; varying vec3 vClose;',
    vertex: `${vertex} vClose = vec3( at.xz / 1.9, ${isRoad} ? 1.0 - distance( at, cameraPosition ) / 24.0 : -1.0 );`,
    pixelPars: 'varying vec3 vClose;',
    // Less on paint, which fills the gaps between them. Middle grey changes nothing; read as stored it is a half, in linear light 0.216.
    pixel: `if ( vClose.z > 0.0 ) texel.rgb *= 1.0 + min( vClose.z * 2.5, 1.0 ) * ( 1.0 - 0.75 * texel.r ) * ( textureLod( uMap, vec3( vClose.xy, ${LITE.grain}.0 ), max( 0.0, 5.0 - 6.0 * vClose.z ) ).r * ${stored ? '2.0' : '4.6'} - 1.0 );`,
  };
}
