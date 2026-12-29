// Worker: paints the picture sheet, and for the strong tiers the tiling layers.
import { paintSheet } from './sheet.js';
import { paintLayers } from './textures.js';

const clock = () => Math.round(performance.timeOrigin + performance.now());
self.onmessage = ({ data: { tier, rich } }) => {
  const start = clock();
  const image = paintSheet(tier, true).transferToImageBitmap();
  self.postMessage({ sheet: image, took: { start, sheet: clock() - start } }, [image]);
  if (!rich) return;
  const layers = paintLayers();
  self.postMessage({ layers, took: { layers: clock() - start } }, [layers.colour.buffer, layers.detail.buffer]);
};
// Not until this script has finished running: see terrainWorker.js.
setTimeout(() => self.postMessage('begun'));
