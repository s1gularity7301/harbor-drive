// The engine sound of each car. What every number does is told where it is used, in
// engine.worklet.js (the exhaust) and engine.js (the tone after it).
//   banks: which pipe each firing goes to, in firing order; its length is the cylinder count
//   weak: firings that run short at idle, the lope
//   pulse, recoil: crank degrees of blow-down and up to the end of the suction behind it
//   pipes: ms there and back in each pipe; echo: how much of it returns; dark: Hz it loses above
//   rasp: noise in the pulse; drive: how hard it leans on the clipper; level
//   bright: of the tone; bark [Hz, dB], body [Hz, dB]: two broad peaks; intake: of the airbox
//   orders: rpm/60 harmonics for browsers without worklets
const gth = {
  banks: [0, 1, 0, 1, 0, 1, 0, 1], weak: [1, 5], pulse: 120, recoil: 175, lope: 1, // 1-5-3-7-4-8-2-6
  pipes: [4.0, 4.2], echo: 0.45, dark: 3000, rasp: 1, drive: [1.5, 2.5], level: 1,
  bright: 0.75, bark: [2500, 3], body: [600, 4], intake: 1,
  orders: { 2: 0.25, 4: 1, 6: 0.12, 8: 0.6, 12: 0.35, 16: 0.22, 20: 0.12 },
};
// Twelve small pulses 60 degrees apart, smooth low down and a scream at the top.
const v12 = {
  ...gth, banks: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1], weak: [4], pulse: 84, recoil: 118, lope: 0.45,
  pipes: [2.7, 2.85], echo: 0.52, dark: 4600, rasp: 0.6, drive: [1.3, 2.1], level: 1.1,
  bright: 1.05, bark: [3100, 4], body: [820, 3], intake: 1.6,
  orders: { 3: 0.22, 6: 1, 9: 0.18, 12: 0.7, 18: 0.4, 24: 0.25 },
};
export const VOICES = {
  gth,
  nowaki: v12,
  raimei: { ...v12, pipes: [2.45, 2.6], echo: 0.5, dark: 4000, rasp: 0.75, drive: [1.5, 2.4], bright: 0.95, bark: [2700, 4], body: [700, 4], intake: 1.2 },
  oroshi: { ...gth, pipes: [5.1, 5.6], echo: 0.5, dark: 2300, rasp: 1.6, drive: [1.8, 3], bright: 0.68, bark: [1900, 4], body: [430, 5], intake: 1.4, lope: 1.2 },
  hiten: { ...v12, pipes: [1.9, 2.0], echo: 0.58, dark: 6000, rasp: 0.5, drive: [1.4, 2.6], level: 1, bright: 1.25, bark: [3700, 5], body: [1000, 3], intake: 1.8, lope: 0.7 },
};
