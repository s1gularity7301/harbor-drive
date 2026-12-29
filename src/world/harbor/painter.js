// Worker: paints the harbour's surface textures away from the main thread.
import { surfacePixels } from './textures.js';

self.onmessage = () => {
  const pixels = surfacePixels();
  self.postMessage(pixels, [pixels.colour.buffer, pixels.detail.buffer]);
};
