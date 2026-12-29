// What is drawn into the picture of the Nowaki (exterior/picture.js).
import { lerp } from '../../../core/math.js';
import { createPicture, WINDOW } from '../../exterior/picture.js';
import { drawName } from '../../exterior/pieces.js';
import { PICTURE } from '../../exterior/shape.js';
import { DOOR, HANDLE, LAMP, lines, LIP, MOUTH, onEnd as placeOn, onFlank, PORTS, SCOOP, TAIL, tailEdge, uBonnet, uDeck } from './body.js';
import { BLADES, bladeY, CORNERS, noseY } from './structure.js';
import { beltAt, doorAt, NV, shape as skin } from './surface.js';

// Its own corners of the picture: the name in light letters, and the engine cover from
// above, as wide and long as this
const BAR = { x: 1732, y: 740, w: 304, h: 48 };
export const NAME = (a, b) => [(BAR.x + 3 + a * (BAR.w - 6)) / PICTURE.w, (BAR.y + 3 + b * (BAR.h - 6)) / PICTURE.h];
export const PORT_AREA = { x: 0.46, z: -0.50, l: 1.10 };

// Belt and door share their places in the picture, but not where these lie on the car: so
// it has to be said on which of them something is
const at = (z, y, on) => { const p = onFlank(z, y, on); return [p.u, p.v]; };

export const picture = (kind) => createPicture(skin, kind, ({ g, small, full, onEnd, shape, fine, zy, end, seam, fill, slats, foot, face }) => {
  const door = (corners) => shape(corners).map(([z, y]) => at(z, y, doorAt));
  // Bare carbon below the paint
  if (!full) {
    foot(Array.from({ length: 30 }, (_, k) => onEnd(k * 0.05, 0.172)));
    foot(zy(lines.sill));
    foot(Array.from({ length: 36 }, (_, k) => onEnd(k * 0.04, tailEdge(placeOn(k * 0.04, 0.38, true).x), true)));
  }

  seam(zy(lines.nose), 2.5);
  seam(zy(lines.tail), 2.5);
  seam(shape(DOOR).filter(([, y]) => y < 0.92).map(([z, y]) => at(z, y, z < -0.2 ? beltAt : doorAt)));
  seam(Array.from({ length: 48 }, (_, k) => [uBonnet, (k / 47) * 9.4]), 5);
  seam(Array.from({ length: 48 }, (_, k) => [uDeck, lerp(12.6, NV - 1, k / 47)]), 5);
  if (full) return;
  seam(fine(LIP.slice(1), 0.03).map(([z, y]) => at(z, y, beltAt)));
  fill(door(HANDLE), '#050505');

  // Openings, dark inside, with their blades: white is the paint of the car
  fill(door([...SCOOP.slice(0, 3), [-0.085, 0.53, 0], [-0.030, 0.60, 0], [0.012, 0.70, 0], [0.028, 0.757, 0]]), '#040405');
  fill(end(MOUTH), '#070708');
  fill(end(TAIL, true), '#070708');
  if (small) {
    slats([Array.from({ length: 22 }, (_, k) => { const s = k * 0.0495; return onEnd(s, noseY(s)); })], '#fff', 13);
    slats(CORNERS.map(([s0, s1, y0, y1]) => Array.from({ length: 5 }, (_, k) => onEnd(lerp(s0, s1, k / 4), lerp(y0, y1, k / 4)))), '#fff', 8);
    slats(BLADES.map((b) => Array.from({ length: 24 }, (_, k) => { const s = b.end * k / 23; return onEnd(s, bladeY(b, s), true); })), '#fff', 12);
  }
  fill(end(LAMP), '#08090b');

  // Engine cover from above, v runs aft: slots, each with a light edge behind it
  {
    const { x: X, y: Y, w, h } = WINDOW, at = ([x, z]) => [X + 4 + (x / PORT_AREA.x) * (w - 8), Y + 4 + ((PORT_AREA.z - z) / PORT_AREA.l) * (h - 8)];
    g.fillStyle = '#fff'; g.fillRect(X, Y, w, h);
    for (const corners of PORTS) {
      g.beginPath(); corners.forEach((c) => g.lineTo(...at(c))); g.closePath();
      g.fillStyle = '#050506'; g.fill();
      g.strokeStyle = '#050506'; g.lineWidth = 5; g.stroke();
    }
  }
  g.save();
  g.translate(BAR.x, BAR.y);
  g.fillStyle = '#08090a'; g.fillRect(0, 0, BAR.w, BAR.h);
  g.translate(42, 9); g.scale(0.235, 0.235);
  g.strokeStyle = '#c3c6ca';
  drawName(g);
  g.restore();

  // Wheel face: a star of five split points over a dark well, disc and barrel
  face((ring) => {
    ring(128, '#8f8b83'); ring(119, '#131212'); ring(92, '#3b3a39'); ring(56, '#141416');
    g.strokeStyle = '#a9a59c';
    for (let s = 0; s < 5; s++) {
      const a = (s / 5) * Math.PI * 2, at = (r, b) => [Math.cos(b) * r, Math.sin(b) * r];
      for (const f of [-1, 1]) {
        g.lineWidth = 15; g.beginPath(); g.moveTo(...at(22, a + f * 0.42)); g.quadraticCurveTo(...at(76, a + 0.04 + f * 0.13), ...at(123, a + 0.13 + f * 0.165)); g.stroke();
      }
    }
    ring(24, '#a9a59c'); ring(16, '#8e0f17'); ring(8, '#2a0507');
  });
});
