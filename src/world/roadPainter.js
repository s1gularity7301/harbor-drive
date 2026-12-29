// Worker: paints the pixels of one named recipe, or those of the cheap tiers, and hands
// the buffers back.
import { RECIPES } from './roadLayers.js';
import { paintLite } from './roadLiteLayers.js';

self.onmessage = ({ data: wanted }) => {
  if (wanted.lite) {
    const levels = paintLite(wanted.lite, wanted.part);
    self.postMessage(levels, levels.map((q) => q.buffer));
    return;
  }
  const { colour, detail } = RECIPES[wanted]();
  self.postMessage({ colour, detail }, [colour.buffer, detail.buffer]);
};
// Not until this script has finished running: the page holds back every message to
// a worker until it has heard of that, and is about to be too busy to listen.
setTimeout(() => self.postMessage('begun'));
