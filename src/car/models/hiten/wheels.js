// Nine turbine blades: flat at the hub, twisted into the wind, the tips drawn back and laid
// onto the rim
// (what the numbers mean: car/wheels.js).
import { lerp, smoothstep } from '../../../core/math.js';
import { ontoLip } from '../../wheels.js';

const TAU = Math.PI * 2, BLADES = 9, FOOT = 0.046;
const each = (visit) => Array.from({ length: BLADES }, (_, s) => visit((s / BLADES) * TAU));
const bend = (t) => -0.30 * t ** 1.5, twist = (t) => lerp(0.14, 0.78, smoothstep(0, 0.95, t));
const chord = (t) => lerp(0.0185, 0.0265, t) + 0.005 * smoothstep(0.22, 0, t);
// Section of a blade: [share of the half chord, + is the edge that dips into the wheel;
// metres above the chord; light]. The face is a shallow hollow, the proud edge is cut flat
const FACE = [[1, -0.0040, 0.7], [0.93, 0.0000, 0.8], [0.50, -0.0010, 0.9], [0, -0.0004, 1], [-0.50, 0.0016, 1], [-0.90, 0.0044, 1], [-1, 0.0036, 1], [-1, -0.0040, 0.9]];
const BACK = [[-0.90, -0.0056, 0.5], [1, -0.0060, 0.4]], PLAIN = [FACE[0], FACE[3], FACE[5], FACE[7]];

const blade = (r0, hub, stops, section) => stops.map((t) => {
  const r = lerp(FOOT, r0 + 0.003, t), p = twist(t), c = chord(t);
  // The proud edge runs from the hub up onto the lip of the rim
  const edge = ontoLip(hub * (1 - ((r - FOOT) / (r0 - FOOT - 0.006)) ** 1.7));
  // and the rest of the blade turns flat to meet it there
  const foot = smoothstep(0.84, 1, t);
  return section.map(([s, n, light]) => {
    // Around the axle, so that the end of the blade follows the rim
    const angle = bend(t) + (s * c * Math.cos(p) + n * Math.sin(p)) / r;
    return [edge + ((1 + s) * c * Math.sin(p) - n * Math.cos(p)) * (1 - foot) + (1 + s) * 0.0004 * foot, r * Math.cos(angle), r * Math.sin(angle), light];
  });
});

export const wheels = {
  handed: true, hub: 0.060, hubRear: 0.098, valve: TAU / 18 - 0.3,
  color: '#b9bfc6', barrel: '#2b2d31', edge: '#f2f5f7', nut: '#e8662a',
  full: (r0, q, hub) => each((angle) => ({ angle, smooth: 0.8, ...(q < 1 ? { edges: [2], rows: blade(r0, hub, [0, 0.20, 0.40, 0.60, 0.78, 0.89, 0.96, 1], [...PLAIN, BACK[1]]) } : { edges: [6], rows: blade(r0, hub, [0, 0.14, 0.28, 0.42, 0.55, 0.67, 0.78, 0.87, 0.93, 0.97, 1], [...FACE, ...BACK]) }) })),
  simple: (r, hub) => each((angle) => ({ angle, smooth: 0.8, edges: [2], rows: blade(r, hub, [0, 0.38, 0.74, 0.96], PLAIN) })),
  shadow(strip) {
    each((a) => { for (const [s, t] of [[0, 0.5], [0.5, 1]]) strip(lerp(0.12, 0.74, s), a + bend(s), 0.045, lerp(0.12, 0.74, t), a + bend(t), 0.045); });
  },
};
