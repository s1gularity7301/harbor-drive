// The cars there are, in the order of the menu. Their numbers are here from the start; the
// bodies are loaded when they are wanted.
import { SPEC as gth } from './models/gth/spec.js';
import { SPEC as hiten } from './models/hiten/spec.js';
import { SPEC as nowaki } from './models/nowaki/spec.js';
import { SPEC as oroshi } from './models/oroshi/spec.js';
import { SPEC as raimei } from './models/raimei/spec.js';
import { t } from '../core/lang.js';

// about: what the car page says. power in PS, weight in kg without driver; dash (s to
// 100 km/h) and top (km/h) are what src/physics/test/cars.js measures. bars: speed, launch,
// grip and brakes out of ten, against each other. paint: the colour it is shown in first.
export const CARS = {
  gth: {
    spec: gth, load: () => import('./models/gth/index.js'),
    about: {
      name: 'GT-H', kanji: '疾風', layout: t('雙渦輪 V8 油電・四輪驅動', 'Twin-turbo V8 hybrid · All-wheel drive'), power: 1000, weight: 1675, dash: 2.3, top: 343,
      bars: [8.4, 10, 7.8, 7.7], paint: '#a80f1a',
      text: t('前輪由電動馬達驅動，起步最猛，什麼情況都站得穩，最容易上手。', 'Electric motors drive the front wheels. The hardest launch, steady everywhere, and the easiest to get into.'),
    },
  },
  nowaki: {
    spec: nowaki, load: () => import('./models/nowaki/index.js'),
    about: {
      name: 'Nowaki', kanji: '野分', layout: t('自然進氣 V12・後輪驅動', 'Naturally aspirated V12 · Rear-wheel drive'), power: 840, weight: 1585, dash: 3.1, top: 337,
      bars: [7.8, 8, 8, 8.2], paint: '#a80f1a',
      text: t('沒有渦輪也沒有電，全靠轉速。把引擎拉到九千轉，出彎時油門慢慢加。', 'No turbos, no battery, only revs. Wind it up to nine thousand and feed in the throttle out of corners.'),
    },
  },
  raimei: {
    spec: raimei, load: () => import('./models/raimei/index.js'),
    about: {
      name: 'Raimei', kanji: '雷鳴', layout: t('V12 油電・後輪驅動', 'V12 hybrid · Rear-wheel drive'), power: 963, weight: 1565, dash: 3.0, top: 352,
      bars: [9.2, 8.3, 8.3, 8.5], paint: '#e0a008',
      text: t('馬達補足低轉的力道，V12 接手往上衝。中高速最順，直線尾速最快。', 'The motor fills in at low revs, then the V12 takes over. Smoothest at speed and the fastest in a straight line.'),
    },
  },
  oroshi: {
    spec: oroshi, load: () => import('./models/oroshi/index.js'),
    about: {
      name: 'Oroshi', kanji: '颪', layout: t('雙渦輪 V8 油電・後輪驅動', 'Twin-turbo V8 hybrid · Rear-wheel drive'), power: 916, weight: 1505, dash: 2.8, top: 345,
      bars: [8.6, 8.8, 8.6, 8.8], paint: '#b9c0c4',
      text: t('大渦輪慢一拍才全力湧上來。尾翼在高速把車壓住，快彎很敢進。', 'Big turbos that take a beat, then hit hard. The rear wing pins it down in fast corners.'),
    },
  },
  hiten: {
    spec: hiten, load: () => import('./models/hiten/index.js'),
    about: {
      name: 'Hiten', kanji: '飛天', layout: t('V12 油電・後輪驅動・賽道取向', 'V12 hybrid · Rear-wheel drive · Track focused'), power: 1140, weight: 1315, dash: 2.7, top: 350,
      bars: [10, 8.9, 10, 10], paint: '#e9ebe8',
      text: t('最輕，一萬一千轉，車底的氣流把它吸在路上。速度愈快，彎愈能過。', 'The lightest, eleven thousand revs, and sucked to the road by the air beneath it. The faster you go, the harder it corners.'),
    },
  },
};

// ?car=... or the one chosen last
export function firstCar() {
  let id = new URLSearchParams(globalThis.location?.search ?? '').get('car');
  try { id ??= JSON.parse(localStorage.getItem('harbor-drive.settings'))?.car; } catch { /* no storage: the first one */ }
  return id in CARS ? id : Object.keys(CARS)[0];
}
