// Things people hold, push or sit on. Held things are modelled about the right
// palm with the fingers along -y; the rest stands on the ground, +z ahead.
import { lerp } from '../core/math.js';
import { Geo } from './mesh.js';
import { R } from './regions.js';
import { Field } from './sdf.js';

const blob = (geo, field, c, [nu, nv], region, far = 1.2, scale = 1) => geo.chart(field.seal(), {
  nu, nv, closed: true, region, ao: 0.05, uv: (x, y, z) => [(x + z) * scale, (y + z) * scale],
  ray(u, v, r) { const a = u * Math.PI * 2, e = lerp(-1.5706, 1.5706, v); [r.ox, r.oy, r.oz] = c; r.dx = Math.cos(a) * Math.cos(e); r.dy = Math.sin(e); r.dz = Math.sin(a) * Math.cos(e); r.far = far; },
});

export const PROPS = {
  foamBox(geo) {
    geo.box([0, 0, 0], [0.245, 0.085, 0.165], R.FOAM, { bevel: 0.015 });
    geo.box([0, 0.1, 0], [0.255, 0.022, 0.175], R.FOAM, { bevel: 0.012 });
    geo.box([0, 0, 0.1655], [0.09, 0.03, 0.001], R.BLUE);
  },
  fishBox(geo) {
    const w = 0.245, d = 0.17, h = 0.075;
    geo.box([0, -h, 0], [w, 0.008, d], R.BLUE);
    for (const s of [1, -1]) { geo.box([s * w, 0, 0], [0.009, h, d], R.BLUE); geo.box([0, 0, s * d], [w, h, 0.009], R.BLUE); geo.box([s * (w + 0.008), h, 0], [0.012, 0.01, d + 0.015], R.BLUE); geo.box([0, h, s * (d + 0.008)], [w + 0.015, 0.01, 0.012], R.BLUE); }
    geo.box([0, 0.03, 0], [w - 0.01, 0.012, d - 0.01], R.FOAM);
    for (let i = 0; i < 7; i++) { const z = -0.12 + i * 0.04, f = new Field(0.02).ellipsoid([(i % 3) * 0.02 - 0.02, 0.055, z], [0.17, 0.02, 0.026]); blob(geo, f, [(i % 3) * 0.02 - 0.02, 0.055, z], [8, 4], i & 1 ? R.STEEL : R.MIRROR, 0.3); }
  },
  // From the upper grip (origin) down -y to the tip at 1.35.
  broom(geo) {
    geo.tube([[0, 0.06, 0], [0, -1.02, 0]], 0.0115, 6, R.WOOD);
    geo.tube([[0, -0.96, 0], [0, -1.06, 0]], 0.024, 7, R.STRAP);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2, q = i % 3 === 0 ? 0.4 : 1;
      geo.tube([[Math.cos(a) * 0.012, -1.02, Math.sin(a) * 0.012], [Math.cos(a) * 0.05 * q, -1.2, Math.sin(a) * 0.03 * q], [Math.cos(a) * 0.1 * q, -1.38, Math.sin(a) * 0.045 * q]], [0.012, 0.014, 0.004], 4, R.WOOD, { ao: 0.7 });
    }
  },
  phone(geo) { geo.box([0.012, -0.085, 0.03], [0.005, 0.072, 0.036], R.BLACK, { bevel: 0.003 }); geo.box([0.0175, -0.085, 0.03], [0.0005, 0.066, 0.032], R.DARKGLASS); },
  // Along +z through both hands, right palm at the origin; the line hangs straight
  // down when the rod is held at its usual slope.
  rod(geo) {
    geo.tube([[0, 0, -0.32], [0, 0, 0.42]], 0.014, 6, R.BLACK);
    geo.tube([[0, 0, 0.4], [0, 0.2, 1.7], [0, 0.42, 2.9]], [0.009, 0.006, 0.003], 5, R.STRAP);
    geo.tube([[0, 0.42, 2.9], [0, -1.4, 2.2], [0, -3.7, 1.32]], 0.0016, 3, R.WHITE, { caps: false });
    geo.lathe([[0.001, -0.025], [0.032, -0.025], [0.032, 0.025], [0.001, 0.025]], 10, R.STEEL, { at: [0, -0.045, 0.1] });
  },
  cart(geo) {
    const bar = (r, region, ...p) => geo.tube(p, r, 6, region);
    for (const s of [1, -1]) {
      bar(0.011, R.STEEL, [s * 0.17, 0.83, 0.36], [s * 0.18, 0.7, 0.42], [s * 0.18, 0.09, 0.66]);
      bar(0.011, R.STEEL, [s * 0.18, 0.4, 0.54], [s * 0.18, 0.09, 0.32]);
      for (const z of [0.3, 0.68]) geo.lathe([[0.001, -0.014], [0.06, -0.014], [0.065, 0], [0.06, 0.014], [0.001, 0.014]], 10, R.RUBBER, { at: [s * 0.18, 0.065, z] });
    }
    bar(0.014, R.BLACK, [-0.17, 0.83, 0.36], [0.17, 0.83, 0.36]);
    bar(0.009, R.STEEL, [-0.18, 0.12, 0.62], [0.18, 0.12, 0.62]);
    blob(geo, new Field(0.04).box([0, 0.36, 0.55], [0.16, 0.2, 0.11], 0.05), [0, 0.36, 0.55], [14, 8], R.OVER, 0.4);
    geo.box([0, 0.57, 0.52], [0.16, 0.018, 0.12], R.OVER, { bevel: 0.012 });
  },
  crateSeat(geo) {
    const h = 0.155;
    for (const s of [1, -1]) for (const y of [0.05, 0.155, 0.26]) { geo.box([s * 0.2, y, 0], [0.008, 0.042, 0.15], R.BLUE); geo.box([0, y, s * 0.15], [0.2, 0.042, 0.008], R.BLUE); }
    for (const x of [1, -1]) for (const z of [1, -1]) geo.box([x * 0.195, h, z * 0.145], [0.014, h, 0.014], R.BLUE);
    geo.box([0, 0.305, 0], [0.205, 0.01, 0.155], R.BLUE);
  },
  net(geo) {
    // A heap in front of the feet, one end drawn up over the knees.
    const f = new Field(0.1).ellipsoid([0.1, 0.05, 0.98], [0.52, 0.17, 0.28]).ellipsoid([-0.32, 0.04, 0.76], [0.3, 0.12, 0.24]).cone([0, 0.4, 0.42], [0.02, 0.3, 0.6], 0.03, 0.03, { sx: 7.5 }).cone([0.02, 0.3, 0.6], [0.06, 0.08, 0.85], 0.03, 0.11, { sx: 4 });
    blob(geo, f, [0.04, 0.12, 0.82], [30, 18], R.NET, 1, 2.6);
    for (let i = 0; i < 7; i++) { const a = i * 0.9; geo.tube([[0.1 + 0.4 * Math.cos(a), 0.13 + 0.03 * (i % 3), 0.95 + 0.22 * Math.sin(a)], [0.1 + 0.4 * Math.cos(a) + 0.05, 0.14 + 0.03 * (i % 3), 0.95 + 0.22 * Math.sin(a) + 0.06]], 0.026, 7, R.ORANGE); }
  },
  bucket(geo) {
    geo.lathe([[0.001, 0.006], [0.115, 0.006], [0.115, 0], [0.145, 0.26], [0.152, 0.262], [0.152, 0.25], [0.14, 0.245], [0.112, 0.02]], 16, R.BLUE, { axis: 'y', at: [0.42, 0, 0.2] });
    geo.lathe([[0.001, 0.17], [0.13, 0.17]], 14, R.DARKGLASS, { axis: 'y', at: [0.42, 0, 0.2] });
  },
};

export function buildProps() {
  return Object.fromEntries(Object.entries(PROPS).map(([name, make]) => {
    const geo = new Geo();
    make(geo);
    return [name, geo.build()];
  }));
}
