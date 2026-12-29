// Surface layers of the town and the faces box() can leave out. Kept apart from the
// mesher so that the painters run in a worker without three.js.
export const L = {
  plaster: 0, lap: 1, vboard: 2, lysin: 3, siding: 4, corr: 5, kawara: 6, kawaraNear: 7, seam: 8, concrete: 9,
  block: 10, stone: 11, asphalt: 12, slab: 13, wood: 14, paint: 15, shutter: 16, namako: 17, ceramic: 18, fabric: 19,
  granite: 20, dirt: 21, foliage: 22, glass: 23, sign: 24,
};
// Skip masks for box().
export const S = { right: 1, left: 2, top: 4, bottom: 8, front: 16, back: 32 };
