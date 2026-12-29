// The challenges along the road. trap: speed at one spot. zone: mean speed between two.
// drift: points for sliding between two. stars: what one, two and three of them take
// (km/h or points), measured with the car as it is (see docs/ARCHITECTURE.md).
export const STUNTS = [
  { id: 'harbour', kind: 'trap', name: '漁港直線', s: 490, stars: [245, 275, 295] },
  { id: 'village', kind: 'zone', name: '漁村街道', s: 830, end: 1340, stars: [145, 165, 182] },
  { id: 'hairpin1', kind: 'drift', name: '一號髮夾彎', s: 1385, end: 1535, stars: [350, 900, 1700] },
  { id: 'hairpin2', kind: 'drift', name: '二號髮夾彎', s: 1785, end: 1905, stars: [300, 750, 1400] },
  { id: 'upper', kind: 'zone', name: '山腰道路', s: 2010, end: 2450, stars: [125, 145, 160] },
  { id: 'cliff', kind: 'zone', name: '海崖公路', s: 2990, end: 3470, stars: [155, 180, 196] },
  { id: 'lighthouse', kind: 'trap', name: '海崖直線', s: 3620, stars: [225, 248, 264] },
  { id: 'bridge', kind: 'trap', name: '跨海大橋', s: 4120, stars: [200, 222, 236] },
];
export const KINDS = { trap: '測速點', zone: '區間測速', drift: '甩尾區' };
export const UNITS = { trap: 'km/h', zone: 'km/h', drift: '分' };
export const starsFor = (stunt, value) => stunt.stars.filter((least) => value >= least).length;
