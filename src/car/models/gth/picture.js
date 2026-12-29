// What is drawn into the picture of the GT-H (exterior/picture.js).
import { lerp } from '../../../core/math.js';
import { createPicture, WINDOW } from '../../exterior/picture.js';
import { CURTAIN, DOOR, FUEL, HANDLE, INTAKE, LAMP, LAMP_ROW, MESH, MOUTH, TAIL, TAIL_ROW, VENT, lines, tailEdge, uBonnet, uDeck } from './body.js';
import { shape as skin } from './surface.js';

export const picture = (kind) => createPicture(skin, kind, ({ g, small, full, locate, onEnd, under, fine, shape, flank, zy, end, seam, fill, slats, foot, face }) => {
  // Bare carbon below the paint
  if (!full) {
    foot(Array.from({ length: 30 }, (_, k) => onEnd(k * 0.05, 0.176)));
    foot(zy(lines.sill));
    foot(Array.from({ length: 40 }, (_, k) => onEnd(k * 0.04, tailEdge(k * 0.04), true)));
  }

  seam(zy(lines.bumper));
  seam(zy(lines.rear));
  seam(flank(DOOR));
  seam(Array.from({ length: 48 }, (_, k) => { const v = (k / 47) * 9.4; return [uBonnet(v), v]; }), 5);
  seam(Array.from({ length: 48 }, (_, k) => [uDeck, lerp(12.6, 21, k / 47)]), 5);
  seam(Array.from({ length: 25 }, (_, k) => locate(FUEL.z + FUEL.r * Math.cos(k / 24 * 6.2832), FUEL.y + FUEL.r * Math.sin(k / 24 * 6.2832))), 2.5);
  // Rear bumper: a line that parts it from the lower valance, a towing-eye cover, a
  // reflector and a small air outlet on each side. The straight view from behind is what
  // the player sees most, and there it was one plain red surface.
  const back = (pts) => fine(pts, 0.03).map(([s, y]) => onEnd(s, y, true));
  seam(back([[0.245, 0.520], [0.62, 0.500], [0.90, 0.486], [1.06, 0.470], [1.22, 0.440]]), small ? 4 : 2.5);
  fill(end([[0.52, 0.452, 0.006], [0.77, 0.442, 0.006], [0.755, 0.416, 0.006], [0.535, 0.424, 0.006]], true), '#020202');
  fill(end([[0.50, 0.486, 0.003], [0.80, 0.474, 0.003], [0.80, 0.463, 0.003], [0.50, 0.475, 0.003]], true), full ? '#fff' : '#6a0a10');
  if (!small) seam(end([[0.300, 0.474, 0.01], [0.375, 0.472, 0.01], [0.375, 0.424, 0.01], [0.300, 0.426, 0.01]], true), 2);
  if (full) return;
  fill(flank(HANDLE), '#050505');

  // Openings, dark inside, with their fins
  fill(flank(INTAKE), '#050506');
  slats([[0.425, -0.555, -0.755], [0.515, -0.540, -0.782], [0.605, -0.600, -0.794], [0.690, -0.660, -0.798]].map(([y, a, b]) => zy([[a, y], [b, y + 0.03]])), '#33353a', 5);
  fill(end(VENT, true), '#050506');
  slats([0.515, 0.565, 0.612].map((y) => [onEnd(0.94, y, true), onEnd(1.035, y, true)]), '#2c2e33', 5);
  fill(end(CURTAIN), '#050506');
  slats([0.31, 0.36, 0.405].map((y) => [onEnd(1.0, y), onEnd(1.045, y)]), '#2c2e33', 5);
  for (const [corners, rear] of [[MOUTH, false], [MESH, true]]) fill(end(corners, rear), '#070708');
  if (small) { // blades of the nose intake
    slats([Array.from({ length: 16 }, (_, k) => onEnd(k * 0.052, 0.285))], '#26282c', 8);
    slats([[onEnd(0.335, 0.385), onEnd(0.335, 0.2)]], '#fff', 9);
  }
  fill(shape(LAMP).map(([s, a]) => under(LAMP_ROW, s, a)), '#08090b');
  fill(shape(TAIL).map(([s, a]) => under(TAIL_ROW, s, a, true)), '#0c0203');

  // Engine window seen from above: red plenums between dark louvres; v runs aft
  {
    const { x: X, y: Y } = WINDOW;
    g.fillStyle = '#08090a'; g.fillRect(X, Y, 256, 352);
    g.fillStyle = '#5a0a0f'; g.beginPath(); g.roundRect(X + 36, Y + 70, 92, 190, 26); g.fill();
    g.fillStyle = '#7c1016'; g.beginPath(); g.roundRect(X + 50, Y + 80, 46, 170, 18); g.fill();
    g.fillStyle = '#3a3d41'; g.fillRect(X, Y + 262, 90, 60);
    g.fillStyle = '#9a4a14'; g.fillRect(X + 96, Y + 256, 70, 7);
    g.fillStyle = '#030304';
    for (let k = 0; k < 5; k++) g.fillRect(X, Y + 84 + k * 44, 256, 21);
  }
  // Wheel face: seven forked spokes over a dark well, disc and barrel
  face((ring) => {
    ring(128, '#6d7177'); ring(119, '#101113'); ring(90, '#3b3a39'); ring(56, '#141416');
    g.strokeStyle = '#8b9097';
    for (let s = 0; s < 7; s++) {
      const a = (s / 7) * Math.PI * 2, at = (r, b) => [Math.cos(b) * r, Math.sin(b) * r];
      g.lineWidth = 17; g.beginPath(); g.moveTo(0, 0); g.lineTo(...at(58, a)); g.stroke();
      g.lineWidth = 9;
      for (const f of [-1, 1]) { g.beginPath(); g.moveTo(...at(46, a)); g.quadraticCurveTo(...at(84, a + f * 0.05), ...at(122, a + f * 0.235)); g.stroke(); }
    }
    ring(23, '#8b9097'); ring(16, '#8e0f17'); ring(8, '#2a0507');
  });
});
