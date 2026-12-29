// Surface kinds. The first eight take their colour and roughness from the palette
// of each figure or vehicle; the rest are the same everywhere.
import * as THREE from 'three';

const kind = (name, color, rough, more) => ({ name, color: new THREE.Color(color), rough, ...more });

export const REGIONS = [
  kind('SKIN', '#ffffff', 0.55), kind('HAIR', '#ffffff', 0.5, { cloth: 1.1 }),
  kind('TOP', '#ffffff', 0.85, { cloth: 0.45 }), kind('BOTTOM', '#ffffff', 0.85, { cloth: 0.42 }),
  kind('SHOE', '#ffffff', 0.6), kind('OVER', '#ffffff', 0.6, { cloth: 0.42 }),
  kind('INNER', '#ffffff', 0.85, { cloth: 0.5 }), kind('HAT', '#ffffff', 0.85, { cloth: 0.35 }),
  kind('FACE', '#ffffff', 0.55, { art: true, palette: 0 }),
  kind('SOLE', '#d9d6cc', 0.85),
  kind('CHROME', '#c9ccce', 0.22, { metal: 1 }),
  kind('BLACK', '#17181a', 0.6),
  kind('RUBBER', '#1b1b1c', 0.92),
  kind('STRAP', '#2a211a', 0.6),
  kind('WHITE', '#e8e6df', 0.7, { cloth: 0.3 }),
  kind('DARKGLASS', '#0b0f10', 0.06),
  kind('SEAT', '#4a4b4e', 0.9),
  kind('INTERIOR', '#2b2c2e', 0.85),
  kind('LAMP_HEAD', '#a9b1b5', 0.12, { lamp: 4, art: true }),
  kind('LAMP_BRAKE', '#8d0a0c', 0.18, { lamp: 1, art: true }),
  kind('LAMP_LEFT', '#c96a12', 0.2, { lamp: 2 }),
  kind('LAMP_RIGHT', '#c96a12', 0.2, { lamp: 3 }),
  kind('PLATE', '#e9e9e4', 0.5, { art: true }),
  kind('ALU', '#c3c6c7', 0.5, { metal: 0.4, art: true }),
  kind('STEEL', '#8b8f92', 0.5, { metal: 0.6 }),
  kind('WOOD', '#a17c52', 0.8),
  kind('GLASS', '#0d1413', 0.04),
  kind('NET', '#3f5a50', 0.95, { cloth: 1 }),
  kind('DARK', '#0c0c0d', 0.95),
  kind('BILL', '#d9a32a', 0.5),
  kind('PAINT_ART', '#ffffff', 0.2, { art: true, palette: 0 }),   // paint 0 with line art over it
  kind('PAINT2_ART', '#ffffff', 0.2, { art: true, palette: 1 }),  // paint 1 with line art over it
  kind('ORANGE', '#e0671f', 0.6),
  kind('FOAM', '#ecebe4', 0.9),
  kind('BLUE', '#2a62a8', 0.55),
  kind('PINK', '#c98b84', 0.7),
  kind('EYE', '#12100c', 0.1),
  kind('MIRROR', '#dfe6ea', 0.05, { metal: 1 }),
  kind('PAINT', '#ffffff', 0.2, { palette: 0 }), kind('PAINT2', '#ffffff', 0.2, { palette: 1 }),
];

export const R = Object.fromEntries(REGIONS.map((r, i) => [r.name, i]));
