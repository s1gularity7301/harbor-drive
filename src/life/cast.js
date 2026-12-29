// Who lives here: outfits, heads, colours and how each kind of person moves.
import * as THREE from 'three';
import { HEADS } from './heads.js';
import { OUTFITS } from './body.js';

export const ROLES = {
  fisher: { heads: ['manTowel', 'manCap', 'manCrop'], pace: 1.35, tops: ['#3d5a78', '#5b6a6a', '#7a3f38', '#40434a'], bottoms: ['#d9682b', '#e08a2a', '#2f5f86'], shoes: ['#e8e8e2', '#26282a'], over: ['#d9682b'], shine: 0.45 },
  packer: { heads: ['manCap', 'manTowel', 'manFringe'], pace: 1.4, tops: ['#2d4a5e', '#58606a', '#6e7a60'], bottoms: ['#3a3c40', '#2e3a4e'], shoes: ['#e8e8e2', '#d9d6cc'], over: ['#2f5a48', '#2a5a86', '#23262a'], overShine: 0.4 },
  seller: { heads: ['womanScarf', 'womanScarf', 'womanTail'], pace: 1.2, tops: ['#b0606a', '#6f8f86', '#c9a25a', '#8a7aa0'], bottoms: ['#3d4048', '#45505e'], shoes: ['#2f4a6b', '#e8e8e2'], over: ['#d86f2e', '#3f7a8a', '#c9c4b4'], overShine: 0.45 },
  keeper: { heads: ['manParted', 'manFringe', 'manTowel'], pace: 1.2, tops: ['#e4e2da', '#c9d3d8', '#5f6b5a'], bottoms: ['#5a5348', '#33383f'], shoes: ['#3d3a36', '#23211f'], over: ['#2f4a6b', '#28402f', '#5e2f2a'] },
  hostess: { heads: ['womanTail', 'womanBob', 'womanScarf'], pace: 1.2, tops: ['#d7c9b0', '#e6dfd2', '#9fb0a4'], bottoms: ['#38465c', '#4a4440'], shoes: ['#a89c8a', '#5e463a'], over: ['#8a2f34', '#33506b', '#7d6a48'] },
  suit: { heads: ['manParted', 'manFringe', 'manCrop'], pace: 1.5, tops: ['#2a3040', '#3b3d42', '#4a4238'], bottoms: ['same'], shoes: ['#1a1412', '#2c1d15'], over: ['#7a1f28', '#24476e', '#3c5a48', '#6b5a2a'], pattern: 3 },
  office: { heads: ['womanBob', 'womanLong', 'womanTail'], pace: 1.4, tops: ['#8fa3b5', '#c4b7a4', '#5e6a78', '#b08d8d'], bottoms: ['#2e3340', '#5a5550', '#7a6a5e'], shoes: ['#1f1c1c', '#6b4a38'], over: ['#6e4a34', '#24262b'] },
  boy: { heads: ['boyHat'], pace: 1.15, tops: ['#3f78b5', '#4f8a5b', '#c25a3a', '#e3dfd4'], bottoms: ['#39424f', '#5e5a4e'], shoes: ['#cfd0d0', '#3b4a68', '#2c5a86'], over: ['#1d2230', '#20304a'], hat: ['#f2c21a'], kid: true },
  girl: { heads: ['girlTails', 'girlHat'], pace: 1.15, tops: ['#e8e4dc', '#e7b8bd', '#a9c7d9'], bottoms: ['#2e3c5e', '#6a3f4e'], shoes: ['#d9d5cf', '#a44a52'], over: ['#b32a30', '#c96a86', '#7f4a9a'], hat: ['#f2c21a'], kid: true },
  grandma: { heads: ['grandmaPerm', 'grandmaStraw'], pace: 0.75, tops: ['#8c6f86', '#7a8a78', '#a4857a', '#6f7f99'], bottoms: ['#55504e', '#4a5058'], shoes: ['#6b5a50'], over: ['#7a4a50', '#4d5f6e'], hat: ['#d8c79a', '#c9b48a'], stoop: 0.5, swing: 0.6, pattern: 4 },
  grandpa: { heads: ['grandpaThin', 'grandpaCap'], pace: 0.85, tops: ['#7d7a62', '#6f6a60', '#4f5f6a', '#8a7a64'], bottoms: ['#5c564c', '#4a4a46'], shoes: ['#3a2c22', '#6e675e'], over: ['#444444'], hat: ['#5f6a55', '#7a6a50'], stoop: 0.28, swing: 0.7, pattern: 2 },
  tourist: { heads: ['manBucket', 'manCrop', 'manFringe'], pace: 1.05, tops: ['#e2dccb', '#c9574a', '#6fa0b8'], bottoms: ['#8a8467', '#6a6f58', '#4f5a66'], shoes: ['#8f887c', '#8a5a3a', '#3a3d42'], over: ['#c25a2c', '#33566b', '#3a3d42'], hat: ['#d9cfb4', '#5f6f5a'], pattern: 2, light: true },
  visitor: { heads: ['womanLong', 'womanHat', 'womanBob'], pace: 1.05, tops: ['#c9b49a', '#d8d2c6', '#b8685a', '#7f97a8'], bottoms: ['#3a4a66', '#6a6256', '#e0d9cc'], shoes: ['#b3aa9c', '#7a5240', '#33302e'], over: ['#7c6a4e', '#3d4a58'], hat: ['#d8c8a4', '#e6e0d2'], pattern: 1, light: true },
  casual: { heads: ['manCrop', 'manFringe', 'manCap', 'manParted'], pace: 1.35, tops: ['#5b6470', '#2f4f4a', '#8a3a36', '#c7b98f', '#1f2937'], bottoms: ['#2f3b52', '#3d3f44', '#6b6250'], shoes: ['#83868a', '#23262a', '#5b4636'], over: ['#444444'], pattern: 1 },
};

const SKIN = ['#dcae8a', '#d29d76', '#e3b896', '#c78f68', '#e0b08c'];
const DARK = ['#1d1713', '#211a15', '#2b1f17', '#171412', '#3a271b'];
const GREY = ['#a5a29c', '#c2c0bb', '#86827c'];
const HATS = ['#2d3f5c', '#5e2f2e', '#33473a', '#8a8d8c'];

const color = (hex) => new THREE.Color(hex);
const vary = (c, random, k = 0.06) => { const hsl = {}; c.getHSL(hsl); return c.setHSL(hsl.h + random.range(-0.012, 0.012), Math.min(1, hsl.s * random.range(0.85, 1.1)), Math.min(0.92, hsl.l * random.range(1 - k, 1 + k * 1.4))); };

export function dress(role, random) {
  const r = ROLES[role], old = role.startsWith('grand'), headName = r.heads[random.int(0, r.heads.length - 1)];
  const top = vary(color(random.pick(r.tops)), random), bottom = r.bottoms[0] === 'same' ? top.clone() : vary(color(random.pick(r.bottoms)), random);
  const skin = color(random.pick(SKIN));
  if (role === 'fisher' || old) skin.multiplyScalar(0.9);
  const hat = headName === 'manTowel' || headName === 'womanScarf' ? color(random.pick(['#e9e7e0', '#dfe6ea', '#e6d2cf'])) : headName === 'manCap' ? color(random.pick(HATS)) : color(random.pick(r.hat ?? HATS));
  return {
    role, headName, face: HEADS[headName].face, rig: OUTFITS[role].rig,
    palette: [
      [skin, 0.55], [color(random.pick(old ? GREY : DARK)), 0.55], [top, 0.86], [bottom, r.shine ?? 0.86],
      [color(random.pick(r.shoes)), role === 'fisher' || role === 'suit' ? 0.35 : 0.65], [vary(color(random.pick(r.over)), random), r.overShine ?? 0.7],
      [color(random.pick(['#eceae4', '#e2e6ea', '#d8cfc0', '#c9d6df'])), 0.86], [hat, 0.82],
    ],
    pattern: r.pattern && random.chance(0.5) ? r.pattern : 0,
    scale: r.pattern === 3 ? 60 : r.pattern === 2 ? 12 : r.pattern === 4 ? 26 : 16,
    tall: random.range(0.95, 1.05) * (r.kid ? random.range(0.9, 1.04) : 1), wide: random.range(0.95, 1.1),
    pace: r.pace * random.range(0.88, 1.12), kid: !!r.kid, light: !!r.light,
    top: old ? 3.6 : r.kid ? 4.2 : 5.4,
    style: { stride: random.range(0.94, 1.05), swing: (r.swing ?? 1) * random.range(0.75, 1.15), stoop: (r.stoop ?? 0) * random.range(0.7, 1.3), sway: random.range(0.7, 1.3), spread: random.range(0.045, 0.07), wide: random.range(0, 0.06), armsBusy: false },
  };
}
