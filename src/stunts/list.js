// The challenges along the road. trap: speed at one spot. zone: mean speed between two.
// drift: points for sliding between two. stars: what one, two and three of them take
// (km/h or points), measured with the car as it is (see docs/ARCHITECTURE.md).
import { t } from '../core/lang.js';
export const STUNTS = [
  { id: 'harbour', kind: 'trap', name: t('漁港直線', 'Harbour Straight'), s: 490, stars: [245, 275, 295] },
  { id: 'village', kind: 'zone', name: t('漁村街道', 'Village Street'), s: 830, end: 1340, stars: [145, 165, 182] },
  { id: 'hairpin1', kind: 'drift', name: t('一號髮夾彎', 'First Hairpin'), s: 1385, end: 1535, stars: [350, 900, 1700] },
  { id: 'hairpin2', kind: 'drift', name: t('二號髮夾彎', 'Second Hairpin'), s: 1785, end: 1905, stars: [300, 750, 1400] },
  { id: 'upper', kind: 'zone', name: t('山腰道路', 'Hillside Road'), s: 2010, end: 2450, stars: [125, 145, 160] },
  { id: 'cliff', kind: 'zone', name: t('海崖公路', 'Cliff Road'), s: 2990, end: 3470, stars: [155, 180, 196] },
  { id: 'lighthouse', kind: 'trap', name: t('海崖直線', 'Cliff Straight'), s: 3620, stars: [225, 248, 264] },
  { id: 'bridge', kind: 'trap', name: t('跨海大橋', 'Sea Bridge'), s: 4120, stars: [200, 222, 236] },
];
export const KINDS = { trap: t('測速點', 'Speed Trap'), zone: t('區間測速', 'Speed Zone'), drift: t('甩尾區', 'Drift Zone') };
export const UNITS = { trap: 'km/h', zone: 'km/h', drift: t('分', 'pts') };
export const starsFor = (stunt, value) => stunt.stars.filter((least) => value >= least).length;
