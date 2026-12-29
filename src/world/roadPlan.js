// What the road and the land are made of in each quality tier. `lite` and `low` have
// geometry of their own: everything beside the road in one mesh and one material per
// block, light and colour in the vertices, small things in the texture.
const FULL = {
  cheap: false, near: 230, beds: { least: 0.4, most: 1.3 }, // reach of small things, height of a rock bed
  // cells along a side, the least side, what may be left out, half cells on broken ground
  tiles: { cells: 64, least: 128, slack: 1, cover: 1, half: true, wanted: (d) => (d < 110 ? 4 : d < 460 ? 8 : d < 1300 ? 16 : d < 2800 ? 32 : 64), crowns: true },
};
const PLANS = [
  { // lite: the processor draws. Rows of 4 m, because shade is worked out at the vertices.
    cheap: true, pixels: 256, anisotropy: 1, stored: true, // texture read without conversion to linear light
    row: 4, stray: 0.06, farRow: 24, farStray: 0.5, block: 250, near: 100, posts: 8, small: 0.5,
    tiles: { cells: 16, least: 64, slack: 9, cover: 3, half: false, wanted: (d) => (d < 40 ? 8 : d < 150 ? 16 : d < 600 ? 32 : d < 1500 ? 64 : 128), crowns: false },
  },
  { // low: built-in graphics.
    cheap: true, pixels: 512, anisotropy: 2,
    row: 3.2, stray: 0.02, farRow: 12, farStray: 0.2, block: 250, near: 220, posts: 4, small: 1, beds: { least: 0.8, most: 2 },
    tiles: { cells: 16, least: 64, slack: 3, cover: 1.6, half: false, wanted: (d) => (d < 80 ? 8 : d < 300 ? 16 : d < 900 ? 32 : d < 2400 ? 64 : 128), crowns: false },
  },
  { ...FULL, tier: 'medium' },
  { ...FULL, tier: 'high' },
];
export const planFor = (quality) => PLANS[quality?.detail ?? 3];
