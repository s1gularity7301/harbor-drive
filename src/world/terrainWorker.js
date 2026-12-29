// Worker: works out one share of the ground and hands the buffers back.
import { planFor } from './roadPlan.js';
import { shapeShare, survey } from './terrainShape.js';

self.onmessage = ({ data: { share, hands, sun, detail } }) => {
  const clock = () => performance.timeOrigin + performance.now(), start = clock(), own = survey(), surveyed = clock();
  const result = shapeShare(share, hands, sun, own, planFor({ detail }).tiles), buffers = new Set();
  result.took = { share, start, survey: Math.round(surveyed - start), shape: Math.round(clock() - surveyed) };
  const collect = (value) => {
    if (ArrayBuffer.isView(value)) buffers.add(value.buffer);
    else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  };
  collect(result);
  self.postMessage(result, [...buffers]);
};
// Not until this script has finished running: the page holds back every message to
// a worker until it has heard of that, and is about to be too busy to listen.
setTimeout(() => self.postMessage('begun'));
