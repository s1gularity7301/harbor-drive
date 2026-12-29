// The start and finish structure: a lattice gantry over the road with the race lights and
// the board, and a lamp post beside the grid. The post stands to the right: the numbers
// of the countdown fill the left of the screen, and at this height the lamps clear both
// the guard rail and the mirror in the cockpit.
//
// Local axes: x to the driver's right, y up from the road surface under the beam, z back
// towards the grid, so every front faces +z.
export const LAMPS = { first: [1, 0, 0, 0], second: [0, 1, 0, 0], amber: [0, 0, 1, 0], green: [0, 0, 0, 1] };
const GLASS = { first: '#3c0a08', second: '#3c0a08', amber: '#402706', green: '#07372a' };

const STEEL = '#c3c8ca', DARK = '#121415';
export const LEFT_LEG = -7.3, RIGHT_LEG = 7.95;
const SIZE = 0.42, BEAM = 5.74; // the lowest part of the beam stays more than 5.2 m up
const LEG_TOP = BEAM + SIZE / 2;
export const POST = { x: 7.4, z: 7.4, yaw: -0.4 };

// `detail` is the tier's: 0 for drawing on the processor, 1 for built-in graphics.
export function buildGantry(kit, { detail, ground, colliders }) {
  const low = detail < 2, lite = detail < 1;
  const lattice = low ? { bay: 0.95, sides: 3, thin: 3, chord: 0.03, brace: 0.018 } : { bay: 0.5 };
  const lamp = lite ? { segments: 8, hood: 3, bezel: false } : low ? { segments: 10, hood: 5 } : {};
  const truss = (a, b) => (lite ? kit.girder(a, b, SIZE) : kit.truss(a, b, SIZE, lattice));
  const steel = () => kit.paint(STEEL, 0.42, 0.75);

  kit.place();
  steel();
  // Beam, with solid corner blocks where it meets the legs.
  truss([LEFT_LEG + SIZE / 2, BEAM, 0], [RIGHT_LEG - SIZE / 2, BEAM, 0]);
  for (const x of [LEFT_LEG, RIGHT_LEG]) {
    const foot = ground(x, 0);
    steel();
    truss([x, foot + 0.06, 0], [x, BEAM - SIZE / 2, 0]);
    kit.paint('#8f979b', 0.5, 0.6).box(x, BEAM - SIZE / 2, 0, SIZE, SIZE, SIZE);
    leg(kit, x, foot, { low, colliders });
  }
  banner(kit, LEFT_LEG, 'bannerL', { low, lite });
  banner(kit, RIGHT_LEG, 'bannerR', { low, lite });
  board(kit, low);
  lights(kit, lamp, low);
  flags(kit, { low, lite });
  if (!low) wiring(kit, ground);
  post(kit, { low, lamp, ground, colliders });
}

// Foot plate, outriggers along the road and the weights that hold it all down.
function leg(kit, x, foot, { low, colliders }) {
  kit.paint('#7d8487', 0.55, 0.6);
  kit.box(x, foot, 0, 0.9, 0.05, 0.9, 'b');
  kit.box(x, foot + 0.05, 0, 0.12, 0.1, 3.5, 'b');
  for (const end of [1, -1]) {
    const z = end * 1.35;
    kit.paint('#ffffff', 0.92, 0, { cell: 'concrete' }).box(x, foot, z, 0.78, 0.58, 0.62, 'b');
    kit.paint('#ffffff', 0.7, 0, { cell: 'hazard', solid: false }).box(x, foot + 0.4, z, 0.79, 0.12, 0.63, 'tb');
    if (low) continue;
    kit.paint('#5b6164', 0.6, 0.7, { solid: false }); // lifting eye, turnbuckle and stay
    kit.tube([[x - 0.09, foot + 0.58, z], [x - 0.05, foot + 0.69, z], [x + 0.05, foot + 0.69, z], [x + 0.09, foot + 0.58, z]], 0.012, 4);
    kit.tube([[x, foot + 0.5, z + end * 0.33], [x, foot + 1.05, end * 1.43]], 0.02, 5);
    kit.tube([[x, foot + 1.05, end * 1.43], [x, 4.7, end * SIZE * 0.5]], 0.008, 3);
  }
  colliders.push({ x, z: 0, hx: 0.24, hz: 0.24, y0: foot, y1: LEG_TOP, kind: 'pole' });
  colliders.push({ x, z: 0, hx: 0.42, hz: 1.72, y0: foot, y1: foot + 0.6, kind: 'barrier' });
}

function banner(kit, x, cell, { low, lite }) {
  const z = SIZE / 2 + 0.07;
  kit.paint('#e8e6df', 0.5, 0.2);
  if (!lite) for (const y of [5.22, 1.44]) kit.tube([[x - 0.42, y, z], [x + 0.42, y, z]], 0.018, low ? 3 : 5);
  kit.paint('#ffffff', 0.86, 0);
  kit.cloth(x, 5.2, z, 0.72, 3.74, cell, { across: low ? 1 : 3, down: lite ? 1 : low ? 3 : 8, blow: 0.55, held: true, bow: low ? 0 : 0.02 });
}

// The board over the beam, printed on both sides.
const BOARD = { w: 9.6, h: 1.2, y: 6.16, d: 0.09, x: 0 };
function board(kit, low) {
  const { w, h, y, d, x } = BOARD, x0 = x - w / 2, x1 = x + w / 2, z = d / 2 + 0.06;
  kit.paint('#ffffff', 0.62, 0, { cell: 'board' });
  kit.face([x0, y, z], [x1, y, z], [x1, y + h, z], [x0, y + h, z]);
  kit.face([x1, y, -z], [x0, y, -z], [x0, y + h, -z], [x1, y + h, -z]);
  kit.paint('#2a2f33', 0.5, 0.4);
  kit.box(x, y - 0.05, 0, w + 0.1, 0.05, z * 2 + 0.03);
  kit.box(x, y + h, 0, w + 0.1, 0.05, z * 2 + 0.03);
  kit.box(x0 - 0.025, y, 0, 0.05, h, z * 2 + 0.03, 'tb');
  kit.box(x1 + 0.025, y, 0, 0.05, h, z * 2 + 0.03, 'tb');
  kit.paint(STEEL, 0.42, 0.75, { solid: false });
  const feet = low ? [-3.6, 3.6] : [-4, -1.35, 1.35, 4];
  for (const u of feet) kit.box(u, LEG_TOP - 0.02, 0, 0.09, y - LEG_TOP, 0.14, 'tb');
}

// Race lights in the middle of the beam. The pairs light from the outside inwards and
// meet at the two greens, so the count can be read without looking for it.
const ROW = ['first', 'second', 'amber', 'green', 'green', 'amber', 'second', 'first'];
function lights(kit, lamp, low) {
  const pitch = 0.63, w = ROW.length * pitch + 0.16, h = 0.7, z = SIZE / 2 + 0.2, y = BEAM - h / 2 + 0.02;
  kit.paint(DARK, 0.55, 0.1).box(0, y, z - 0.1, w, h, 0.2);
  kit.paint('#ece8dd', 0.6, 0, { solid: false }); // light rim that sets the box off against the sky
  const t = 0.035, f = z + 0.012;
  for (const [cx, cy, cw, ch] of [[0, y, w, t], [0, y + h - t, w, t], [-w / 2 + t / 2, y, t, h], [w / 2 - t / 2, y, t, h]]) kit.box(cx, cy, f - 0.012, cw, ch, 0.03, 'k');
  ROW.forEach((name, i) => kit.lamplight((i - (ROW.length - 1) / 2) * pitch, y + h / 2, z + 0.004, 0.235, GLASS[name], LAMPS[name], lamp));
  if (low) return;
  kit.paint('#5b6164', 0.6, 0.6, { solid: false }); // brackets and cooling ribs at the back
  for (let i = -4; i <= 4; i++) kit.box(i * 0.6, y + 0.06, z - 0.215, 0.03, h - 0.12, 0.03, 'f');
}

function flags(kit, { low, lite }) {
  const inner = 2.62 + 0.2, w = 1.26, gap = 0.12;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = side * (inner + w / 2 + i * (w + gap));
      const cell = `flag${side < 0 ? 2 - i : 3 + i}`;
      kit.paint('#ffffff', 0.88, 0);
      kit.cloth(x, BEAM + 0.25, SIZE / 2 + 0.05, w, 0.74, cell, { across: lite ? 1 : low ? 2 : 6, down: low ? 1 : 3, blow: 1, bow: low ? 0 : 0.035 });
    }
  }
  if (lite) return;
  kit.paint('#e8e6df', 0.7, 0, { solid: false });
  for (const side of [-1, 1]) kit.tube([[side * (inner - 0.1), BEAM + 0.255, SIZE / 2 + 0.05], [side * 7, BEAM + 0.255, SIZE / 2 + 0.05]], 0.009, 3);
}

// Control box at the foot of the right leg, its cable up to the lights and along the quay
// to the lamp post.
function wiring(kit, ground) {
  const x = RIGHT_LEG + 0.88, z = -0.62, y = ground(x, z);
  kit.paint('#7f8c86', 0.6, 0.2).box(x, y + 0.08, z, 0.62, 0.92, 0.36, 'b');
  kit.paint('#4a4f4d', 0.7, 0.2, { solid: false }).box(x, y, z, 0.66, 0.08, 0.4, 'b').box(x, y + 1, z, 0.68, 0.035, 0.42);
  kit.paint('#ffffff', 0.6, 0, { cell: 'plate', solid: false });
  const f = z + 0.184;
  kit.face([x - 0.2, y + 0.56, f], [x + 0.2, y + 0.56, f], [x + 0.2, y + 0.81, f], [x - 0.2, y + 0.81, f]);
  kit.paint('#101112', 0.75, 0, { solid: false });
  const lx = RIGHT_LEG, inside = SIZE / 2 - 0.03, drop = BEAM - 0.13;
  const up = [[x - 0.31, y + 0.3, z], [lx + 0.5, y + 0.2, z + 0.12], [lx + inside, y + 0.35, -0.12]];
  for (let h = 1.4; h < BEAM; h += 0.9) up.push([lx + inside + 0.02 * Math.sin(h * 5), h, -0.13]);
  up.push([lx - 0.05, drop, -0.1]);
  for (let i = 1; i <= 12; i++) up.push([lx - 0.05 + (i / 12) * (2.6 - lx + 0.05), drop - (i % 2 ? 0.035 : 0), -0.1]);
  up.push([2.2, BEAM + 0.05, 0.12]);
  kit.tube(up, 0.022, 5);
  const run = [[x - 0.1, y + 0.2, z + 0.19]], from = z + 0.45, to = POST.z - 0.2;
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, wz = from + t * (to - from), wx = x + 0.12 + 0.16 * Math.sin(t * 7) + (POST.x - x - 0.12) * t ** 3;
    run.push([wx, ground(wx, wz) + 0.016, wz]);
  }
  run.push([POST.x, 1.7, POST.z - 0.1]);
  kit.tube(run, 0.018, 4);
}

// The lamp post: the same four lamps upright.
const STACK = ['first', 'second', 'amber', 'green'];
function post(kit, { low, lamp, ground, colliders }) {
  const { x, z, yaw } = POST, foot = ground(x, z), pitch = 0.43, w = 0.5, h = STACK.length * pitch + 0.12, y = 1.8;
  kit.place([x, 0, z], yaw);
  kit.paint('#ffffff', 0.92, 0, { cell: 'concrete' }).box(0, foot, 0, 0.62, 0.24, 0.56, 'b');
  kit.paint('#ffffff', 0.7, 0, { cell: 'hazard', solid: false }).box(0, foot + 0.09, 0, 0.63, 0.1, 0.57, 'tb');
  kit.paint(STEEL, 0.42, 0.7).tube([[0, foot + 0.24, -0.06], [0, y + h - 0.1, -0.06]], 0.045, low ? 4 : 10);
  if (!low) kit.box(0, foot + 0.24, -0.06, 0.22, 0.03, 0.22, 'b');
  kit.paint(DARK, 0.55, 0.1).box(0, y, 0.06, w, h, 0.16);
  kit.paint('#ece8dd', 0.6, 0, { solid: false });
  const t = 0.03, f = 0.145;
  for (const [cx, cy, cw, ch] of [[0, y, w, t], [0, y + h - t, w, t], [-w / 2 + t / 2, y, t, h], [w / 2 - t / 2, y, t, h]]) kit.box(cx, cy, f, cw, ch, 0.025, 'k');
  STACK.forEach((name, i) => kit.lamplight(0, y + h - 0.06 - (i + 0.5) * pitch, 0.144, 0.165, GLASS[name], LAMPS[name], { ...lamp, reach: 1.25 }));
  kit.place();
  colliders.push({ x, z, hx: 0.3, hz: 0.28, y0: foot, y1: y + h, kind: 'pole' });
}
