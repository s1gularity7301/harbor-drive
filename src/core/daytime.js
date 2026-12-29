// The time of day. Chosen once per page load, like the picture quality: the sky, the
// shadows and the light of the cheap tiers are painted while loading. Everything that
// makes one time look different from another stands here as numbers; the shaders are
// written from them (src/fx/atmosphere.js, clouds.js, src/world/sky.js), so the afternoon
// carries nothing it does not use.
//
//   sun      direction towards the light that casts the shadows (at night the moon)
//   lamps    0..1, how much street lamps, windows and signs light up
//   beams    0..1, how strongly the headlights show on the road (0: not even computed)
//   light    colour and strength of that sun or moon
//   sky      colours of the clear sky, see atmosphere.js; `disc` is what stands in it
//   band     a second colour band above the horizon: colour, height, width, share
//   haze     extinction per metre at sea level
//   mist     a layer of fog on the sea: extinction per metre, height in metres
//   clouds   colours of the painted clouds; cover widens (below 0) or narrows the field
//   stars    0..1
//   ground   what the land beyond the course throws back, times its daylight colours
//   sea      water: its own colour times this, foam in the shade, quay walls it mirrors,
//            and how bright the glitter may get
//   fill     how much light from what is not modelled is added to the sky
//   shafts, cloudShade   strength of the sun's rays in the air and of moving cloud shadows
//   exposure, meter      picture brightness, and how far the eye may adapt from it (stops)
//   shade, bright        the grade: tint of the dark and of the light parts
import { t } from './lang.js';
const AFTERNOON = {
  label: t('午後', 'Afternoon'), sun: [-0.86, 0.29, 0.42], lamps: 0, beams: 0,
  light: { color: [1, 0.80, 0.555], intensity: 5.4 },
  sky: {
    away: [0.560, 0.665, 0.790], toward: [0.86, 0.80, 0.68], at: [1.24, 0.92, 0.56],
    zenith: [0.105, 0.235, 0.485], middle: [0.255, 0.440, 0.700], middleToward: [0.56, 0.62, 0.69],
    rise: 2.4, low: [9.5, 7.0],
    wide: [1.08, 0.77, 0.42], wideShare: 0.50, halo: [1.0, 0.80, 0.52], haloGain: 0.36,
    glow: [1.0, 0.88, 0.68], tight: [0.55, 1.6], disc: [1.0, 0.86, 0.62], discGain: 46, discSize: 0.00465,
    spot: [1.0, 0.84, 0.60], spotGain: 1, near: [1.0, 0.82, 0.56], nearGain: 0.30,
  },
  band: null, haze: 0.00021, mist: null, stars: 0,
  clouds: {
    lit: [1.0, 0.865, 0.68], gain: 1.42, under: [0.255, 0.305, 0.385], over: [0.40, 0.47, 0.58],
    tuft: [1.0, 0.87, 0.70], tuftGain: 1.30, tuftUnder: [0.30, 0.355, 0.44], tuftOver: [0.42, 0.47, 0.55],
    veil: [1.0, 0.92, 0.80], veilGain: 0.78, veilUnder: [0.10, 0.13, 0.17], cover: 0, clear: 0.972,
  },
  ground: [1, 1, 1], sea: { body: [1, 1, 1], foam: [0.30, 0.38, 0.47], wall: [0.075, 0.066, 0.058], glint: 3.5 }, fill: 1.3, shafts: 1, cloudShade: 1,
  exposure: 1, meter: [-3.1, -0.30, 0.90], shade: [0.995, 1.0, 1.008], bright: [1.022, 1.0, 0.965],
};

const other = (o) => ({ ...AFTERNOON, ...o, sky: { ...AFTERNOON.sky, ...o.sky }, clouds: { ...AFTERNOON.clouds, ...o.clouds } });

export const DAYTIMES = {
  afternoon: AFTERNOON,
  sunset: other({
    label: t('黃昏', 'Sunset'), sun: [-0.86, 0.098, 0.42], lamps: 0.45, beams: 0.35,
    light: { color: [1, 0.50, 0.20], intensity: 8.2 },
    sky: {
      away: [0.42, 0.36, 0.47], toward: [1.02, 0.52, 0.30], at: [2.1, 0.92, 0.27],
      zenith: [0.075, 0.125, 0.285], middle: [0.17, 0.215, 0.40], middleToward: [0.52, 0.34, 0.36],
      rise: 2.1, low: [8.0, 5.0],
      wide: [1.35, 0.62, 0.24], wideShare: 0.46, halo: [1.0, 0.52, 0.20], haloGain: 0.7,
      glow: [1.0, 0.66, 0.34], tight: [0.7, 2.4], disc: [1.0, 0.56, 0.22], discGain: 40, discSize: 0.0062,
      spot: [1.0, 0.56, 0.24], near: [1.0, 0.55, 0.22], nearGain: 0.45,
    },
    band: { color: [0.66, 0.33, 0.36], toward: [1.0, 0.44, 0.27], height: 0.13, width: 0.10, share: 0.55 },
    haze: 0.00024,
    clouds: {
      lit: [1.0, 0.44, 0.20], gain: 2.0, under: [0.20, 0.175, 0.27], over: [0.26, 0.23, 0.34],
      tuft: [1.0, 0.45, 0.24], tuftGain: 1.7, tuftUnder: [0.27, 0.20, 0.30], tuftOver: [0.34, 0.26, 0.36],
      veil: [1.0, 0.50, 0.32], veilGain: 0.95, veilUnder: [0.10, 0.08, 0.13], clear: 0.985,
    },
    ground: [0.62, 0.42, 0.36], sea: { body: [0.75, 0.62, 0.66], foam: [0.27, 0.25, 0.32], wall: [0.060, 0.044, 0.044], glint: 3.5 }, fill: 1.15, shafts: 1.2, cloudShade: 0.5,
    exposure: 1, meter: [-3.0, -0.35, 0.80], shade: [0.985, 0.99, 1.03], bright: [1.02, 1.0, 0.97],
  }),
  night: other({
    label: t('夜晚', 'Night'), sun: [-0.72, 0.36, 0.66], lamps: 1, beams: 1,
    light: { color: [0.62, 0.76, 1.0], intensity: 1.3 },
    sky: {
      away: [0.022, 0.035, 0.062], toward: [0.045, 0.063, 0.095], at: [0.075, 0.098, 0.135],
      zenith: [0.0045, 0.0095, 0.026], middle: [0.010, 0.020, 0.046], middleToward: [0.022, 0.036, 0.066],
      rise: 2.0, low: [8.0, 6.0],
      wide: [0.075, 0.098, 0.14], wideShare: 0.35, halo: [0.55, 0.70, 1.0], haloGain: 0.06,
      glow: [0.75, 0.86, 1.0], tight: [0.05, 0.45], disc: [1.0, 0.98, 0.90], discGain: 3.2, discSize: 0.0125,
      spot: [0.75, 0.85, 1.0], spotGain: 0.12, near: [0.55, 0.70, 1.0], nearGain: 0.05,
    },
    haze: 0.00017, stars: 1,
    clouds: {
      lit: [0.62, 0.76, 1.0], gain: 0.17, under: [0.010, 0.015, 0.026], over: [0.017, 0.024, 0.040],
      tuft: [0.62, 0.76, 1.0], tuftGain: 0.15, tuftUnder: [0.012, 0.018, 0.030], tuftOver: [0.018, 0.026, 0.042],
      veil: [0.62, 0.76, 1.0], veilGain: 0.09, veilUnder: [0.008, 0.012, 0.020], clear: 0.9985,
    },
    ground: [0.050, 0.062, 0.088], sea: { body: [0.10, 0.12, 0.17], foam: [0.022, 0.030, 0.048], wall: [0.008, 0.009, 0.012], glint: 0.75 }, fill: 2.0, shafts: 0, cloudShade: 0,
    exposure: 1.25, meter: [-5.2, -0.25, 0.35], shade: [0.97, 0.995, 1.05], bright: [1.01, 1.0, 0.985],
  }),
  dawn: other({
    label: t('清晨', 'Dawn'), sun: [0.80, 0.165, 0.60], lamps: 0.25, beams: 0.3,
    light: { color: [1, 0.76, 0.58], intensity: 4.4 },
    sky: {
      away: [0.45, 0.55, 0.69], toward: [0.84, 0.74, 0.74], at: [1.36, 1.00, 0.76],
      zenith: [0.105, 0.205, 0.40], middle: [0.23, 0.35, 0.54], middleToward: [0.54, 0.54, 0.58],
      rise: 2.2, low: [7.0, 5.0],
      wide: [1.08, 0.82, 0.66], wideShare: 0.40, halo: [1.0, 0.78, 0.52], haloGain: 0.45,
      glow: [1.0, 0.84, 0.62], tight: [0.6, 1.8], disc: [1.0, 0.80, 0.52], discGain: 42, discSize: 0.0052,
      spot: [1.0, 0.78, 0.52], near: [1.0, 0.76, 0.50], nearGain: 0.35,
    },
    band: { color: [0.60, 0.51, 0.61], toward: [0.98, 0.69, 0.61], height: 0.10, width: 0.09, share: 0.45 },
    haze: 0.00036, mist: { density: 0.0024, height: 38 },
    clouds: {
      lit: [1.0, 0.72, 0.52], gain: 1.45, under: [0.24, 0.28, 0.37], over: [0.35, 0.40, 0.50],
      tuft: [1.0, 0.72, 0.54], tuftGain: 1.3, tuftUnder: [0.28, 0.31, 0.41], tuftOver: [0.38, 0.41, 0.50],
      veil: [1.0, 0.78, 0.64], veilGain: 0.80,
    },
    ground: [0.62, 0.62, 0.68], sea: { body: [0.80, 0.80, 0.86], foam: [0.27, 0.33, 0.42], wall: [0.058, 0.056, 0.058], glint: 3.5 }, shafts: 1.2, cloudShade: 0.6,
    meter: [-3.05, -0.30, 0.85], shade: [0.975, 1.0, 1.035], bright: [1.0, 1.0, 1.0],
  }),
};
const SETTINGS = 'harbor-drive.settings';

// What this page shows. Shaders are written from it, also by files that never see ctx.
export let now = AFTERNOON;

// The address (?time=night) goes before the player's choice.
export function chooseDaytime(params) {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(SETTINGS))?.daytime;
  } catch { /* no storage: the afternoon */ }
  const id = [params.get('time'), saved].find((name) => name && Object.hasOwn(DAYTIMES, name)) ?? 'afternoon';
  now = DAYTIMES[id];
  return { id, ...now };
}

// Numbers as GLSL, always with a decimal point.
export const glslFloat = (x) => {
  const s = Number(x).toFixed(6);
  return s.includes('.') ? s : `${s}.0`;
};
export const glslVec3 = (v, times = [1, 1, 1]) => `vec3(${v.map((x, i) => glslFloat(x * times[i])).join(', ')})`;

// Colours that were matched to the afternoon by hand, carried over to the time of day:
// `part` of the sky ('middle', 'away', 'toward'), and the land under it.
export const skyLike = (v, part = 'middle') => v.map((x, i) => (x * now.sky[part][i]) / AFTERNOON.sky[part][i]);
export const landLike = (v) => v.map((x, i) => x * now.ground[i]);
