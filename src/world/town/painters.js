// Textures of the town. A worker paints them while the main thread goes on building, and
// they are filled in when it is done; without workers, or if one fails, it is done here.
import * as THREE from 'three';
import { paintSheet } from './sheet.js';
import { LAYER_SIZE, SURFACES, paintLayers } from './textures.js';

const crisp = (texture, anisotropy, colour = true) => {
  if (colour) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.generateMipmaps = true;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
};
export function canvasTexture(canvas, anisotropy) {
  const texture = crisp(new THREE.Texture(canvas), anisotropy);
  texture.needsUpdate = true;
  return texture;
}

let worker = null, failed = false, hear = null;
const ready = new Promise((resolve) => {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') { failed = true; resolve(); return; }
  try {
    worker = new Worker(new URL('./paintWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { if (data === 'begun') resolve(); else hear?.(data); };
    worker.onerror = () => { failed = true; resolve(); hear?.(null); };
  } catch { failed = true; resolve(); }
});

export function hirePainters(tier, rich, anisotropy) {
  const sheet = crisp(new THREE.Texture(), anisotropy);
  const layers = rich ? [true, false].map((colour) => {
    const texture = crisp(new THREE.DataArrayTexture(null, LAYER_SIZE, LAYER_SIZE, SURFACES), anisotropy, colour);
    texture.format = THREE.RGBAFormat; texture.type = THREE.UnsignedByteType;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return texture;
  }) : [];
  const took = {}, got = {}, waiting = {};
  const hand = (key, value) => { got[key] = value; waiting[key]?.(value); };
  hear = (data) => {
    if (data) Object.assign(took, data.took);
    for (const key of ['sheet', 'layers']) if (!data) { if (!(key in got)) hand(key, null); } else if (data[key]) hand(key, data[key]);
  };
  ready.then(() => { if (failed) hear(null); else worker.postMessage({ tier, rich }); });
  const result = (key) => (key in got ? got[key] : new Promise((resolve) => { waiting[key] = resolve; }));
  return {
    sheet, layers, took,
    // Puts the pictures into the textures as soon as they are painted.
    async deliver() {
      const image = await result('sheet');
      sheet.image = image ?? paintSheet(tier);
      sheet.flipY = !image;
      sheet.needsUpdate = true;
      if (rich) {
        const data = (await result('layers')) ?? paintLayers();
        layers[0].image.data = data.colour; layers[1].image.data = data.detail;
        for (const texture of layers) texture.needsUpdate = true;
      }
      worker?.terminate(); worker = null;
    },
  };
}
