// The tunnel: lining, walkway, lamps and portals, with lamplight baked into
// the vertices so the bore needs no real lights.
import { clamp, saturate, smoothstep } from '../core/math.js';
import { CAST, HARD, below } from './roadMesher.js';
import { SIGN } from './roadTextures.js';
import { LEFT, RIGHT, TUNNEL } from './trackProfile.js';
import { now } from '../core/daytime.js';
import { LAMP, addLamp } from '../fx/lamps.js';

const { half, wallHeight, crown, lampSpacing } = TUNNEL;
const ARCH = crown - wallHeight;
export const LAMP_L = 4.15;
export const LAMP_Y = wallHeight + ARCH * Math.sqrt(1 - (LAMP_L / half) ** 2) - 0.16;

const archHeight = (l) => wallHeight + ARCH * Math.sqrt(Math.max(0, 1 - (l / half) ** 2));

// Sun, sky and lamplight reaching a surface point in or near the bore.
export function createTunnelLight(track, profile, sun) {
  const { s0, s1 } = profile.tunnel, a = {}, b = {};
  track.sample(s0, a);
  track.sample(s1, b);
  const first = Math.ceil(s0 / lampSpacing) * lampSpacing + 2;
  return (x, y, z, nx, ny, nz, out) => {
    const at = track.locate(x, z, -1), { s, l } = at, h = y - at.y;
    const deep = Math.min(s - s0, s1 - s);
    if (deep <= 0) { out[0] = out[1] = 1; out[2] = 0; out[3] = 0; return out; }
    // Follow the sun out through whichever mouth it can enter.
    const ahead = sun.x * at.hx + sun.z * at.hz, exit = ahead > 0 ? s1 - s : s - s0;
    const t = exit / Math.max(Math.abs(ahead), 1e-3), across = sun.x * at.hz - sun.z * at.hx;
    const le = l + t * across, he = h + t * sun.y;
    out[0] = smoothstep(0.5, -0.3, Math.max(Math.abs(le) - half, he - archHeight(clamp(le, -half, half))));
    out[1] = 0.035 + 0.965 * Math.pow(1 - deep / Math.sqrt(deep * deep + 30), 1.35);
    // Two rows of lamps; night-side bounce keeps the crown from going black.
    let e = 0.11;
    const k = Math.round((s - first) / lampSpacing);
    for (let q = k - 2; q <= k + 2; q++) {
      const ls = first + q * lampSpacing;
      if (ls < s0 + 1 || ls > s1 - 1) continue;
      for (const ll of [-LAMP_L, LAMP_L]) {
        const ds = ls - s, dl = ll - l, dh = LAMP_Y - h, r2 = ds * ds + dl * dl + dh * dh + 0.25, r = Math.sqrt(r2);
        const nl = nx * at.hz - nz * at.hx, nt = nx * at.hx + nz * at.hz;
        const facing = Math.max(0, (nt * ds + nl * dl + ny * dh) / r);
        const down = saturate((dh / r) * 0.85 + 0.25);
        e += (15 * facing * down) / r2;
      }
    }
    // Extra lamps at the mouths help eyes adapt.
    e *= (1 + 0.5 * smoothstep(50, 8, deep)) * smoothstep(-0.5, 5, deep);
    out[2] = e / 4;
    out[3] = 0;
    return out;
  };
}

// Points from the left footing over the crown to the right one: lateral, height, the
// way inwards, and the distance run.
export function tunnelSection(arcs) {
  const section = [[half, 0], [half, wallHeight]];
  for (let i = 1; i < arcs; i++) section.push([half * Math.cos((i / arcs) * Math.PI), wallHeight + ARCH * Math.sin((i / arcs) * Math.PI)]);
  section.push([-half, wallHeight], [-half, 0]);
  let run = 0;
  return section.map(([l, h], i) => {
    const p = section[Math.max(0, i - 1)], n = section[Math.min(section.length - 1, i + 1)], k = 1 / Math.hypot(n[0] - p[0], n[1] - p[1]);
    let nl = -(n[1] - p[1]) * k, nh = (n[0] - p[0]) * k;
    if (nl * l + nh * (h - wallHeight) > 0) { nl = -nl; nh = -nh; }
    if (i) run += Math.hypot(l - section[i - 1][0], h - section[i - 1][1]);
    return [l, h, nl, nh, run];
  });
}

export function buildTunnel({ track, profile, stations, meshers, colliders, light, plan }) {
  const { s0, s1 } = profile.tunnel;
  const PANEL = [1, 0.99, 0.95], SOOT = [0.62, 0.6, 0.56], CONCRETE = [0.95, 0.94, 0.9];

  // Section from the left footing over the crown to the right footing.
  const section = [];
  for (const y of [0, 0.8, 1.6, wallHeight]) section.push([half, y]);
  const arcs = 20;
  for (let i = 1; i < arcs; i++) {
    const a = (i / arcs) * Math.PI;
    section.push([half * Math.cos(a), wallHeight + ARCH * Math.sin(a)]);
  }
  for (const y of [wallHeight, 1.6, 0.8, 0]) section.push([-half, y]);
  const runs = [0];
  for (let i = 1; i < section.length; i++) runs.push(runs[i - 1] + Math.hypot(section[i][0] - section[i - 1][0], section[i][1] - section[i - 1][1]));

  for (const chunk of plan.cheap ? [] : stations.chunks) {
    if (chunk.kind !== 'tunnel') continue;
    const m = meshers.for(chunk);
    m.lightAt = light;
    const rings = chunk.stations;

    // Lining in two materials: washable panels below, sooty concrete above.
    for (const lower of [true, false]) {
      let previous = -1;
      for (const st of rings) {
        const start = m.count;
        for (let i = 0; i < section.length; i++) {
          const [l, h] = section[i];
          const p = section[Math.max(0, i - 1)], n = section[Math.min(section.length - 1, i + 1)];
          let nl = -(n[1] - p[1]), nh = n[0] - p[0];
          const k = 1 / Math.hypot(nl, nh);
          nl *= k; nh *= k;
          // Section runs left to right over the top: the normal must face inwards.
          if (nl * l + nh * (h - wallHeight) > 0) { nl = -nl; nh = -nh; }
          m.style(lower ? HARD.lining : HARD.concrete, lower ? PANEL : SOOT);
          m.vertex(st.x + st.lx * l, st.y + h, st.z + st.lz * l, st.lx * nl, nh, st.lz * nl, st.s, runs[i]);
        }
        if (previous >= 0) {
          for (let i = 0; i + 1 < section.length; i++) {
            const panel = Math.max(section[i][1], section[i + 1][1]) <= wallHeight + 0.01;
            if (panel !== lower) continue;
            const a = previous + i, b = start + i;
            m.quad(a, a + 1, b + 1, b);
          }
        }
        previous = start;
      }
    }

    // The bore keeps the sun out with the same section on fewer rings. A coarser
    // section would leave slivers of light where it meets the portal.
    for (let r = 0; r + 1 < rings.length; r += 4) {
      const a = rings[r], b = rings[Math.min(r + 4, rings.length - 1)];
      const at = (st, i) => [st.x + st.lx * section[i][0], st.y + section[i][1], st.z + st.lz * section[i][0]];
      for (let i = 1; i < section.length; i++) m.screen(at(a, i - 1), at(a, i), at(b, i), at(b, i - 1));
    }

    // Gutter both sides, raised walkway on the left, narrow ledge on the right.
    for (const side of [LEFT, RIGHT]) {
      const sign = side === LEFT ? 1 : -1, walk = side === TUNNEL.walkSide ? TUNNEL.walkHeight : 0.12;
      let previous = -1;
      for (const st of rings) {
        const g = TUNNEL.gutter, wall = half - st.hw;
        const line = [[0, 0], [g, -0.02], [g + 0.03, walk], [wall + 0.05, walk]];
        const start = m.count;
        for (let i = 0; i + 1 < line.length; i++) {
          const [d0, h0] = line[i], [d1, h1] = line[i + 1], len = Math.hypot(d1 - d0, h1 - h0);
          const nl = (-(h1 - h0) / len) * sign, nh = (d1 - d0) / len;
          m.style(HARD.concrete, i === 1 ? [1.15, 1.12, 1.0] : CONCRETE);
          for (const [d, h] of [[d0, h0], [d1, h1]]) {
            const l = sign * (st.hw + d), e = st.y + sign * st.hw * st.tb;
            m.vertex(st.x + st.lx * l, e + h, st.z + st.lz * l, st.lx * nl, nh, st.lz * nl, st.s, d + h);
          }
        }
        if (previous >= 0) {
          for (let k = 0; k < 6; k += 2) {
            const a = previous + k, b = start + k;
            if (side === LEFT) m.quad(a, b, b + 1, a + 1); else m.quad(a, a + 1, b + 1, b);
          }
        }
        previous = start;
      }
      // Close the open end of the walkway at each portal.
      for (const [st, out] of [[chunk.stations[0], -1], [chunk.stations[chunk.stations.length - 1], 1]]) {
        if (Math.abs(st.s - (out < 0 ? s0 : s1)) > 0.01) continue;
        const e = st.y + sign * st.hw * st.tb, N = [st.hx * out, 0, st.hz * out];
        const at = (d, h) => { const l = sign * (st.hw + d); return [st.x + st.lx * l + N[0] * 0.02, e + h, st.z + st.lz * l + N[2] * 0.02]; };
        const g = TUNNEL.gutter, wall = half - st.hw + 0.1, start = m.count;
        m.style(HARD.concrete, CONCRETE);
        for (const [d, h] of [[0, -0.6], [0, 0], [g, -0.02], [g + 0.03, walk], [wall, walk], [wall, -0.6]]) m.vertex(...at(d, h), ...N, d, h);
        for (let i = 1; i < 5; i++) if (sign * out > 0) m.tri(start, start + i + 1, start + i); else m.tri(start, start + i, start + i + 1);
      }
      // Cable conduits along the wall.
      previous = -1;
      m.style(HARD.steel, [0.55, 0.55, 0.53]);
      for (const st of rings) {
        const start = m.count, l0 = sign * (half - 0.02), l1 = sign * (half - 0.16);
        for (const [l, h, nl, nh] of [[l0, 2.75, 0, 1], [l1, 2.75, -sign, 0.3], [l1, 2.55, -sign, -0.3], [l0, 2.55, 0, -1]]) {
          m.vertex(st.x + st.lx * l, st.y + h, st.z + st.lz * l, st.lx * nl, nh, st.lz * nl, st.s, h);
        }
        if (previous >= 0) for (let k = 0; k < 3; k++) m.quad(previous + k, previous + k + 1, start + k + 1, start + k);
        previous = start;
      }
    }
    m.lightAt = null;
    m.lit = [1, 1, 0, 0];
  }

  // Lamps, exit signs and hydrant boxes.
  const first = Math.ceil(s0 / lampSpacing) * lampSpacing + 2;
  for (let s = first; s < s1 - 1 && !plan.cheap; s += lampSpacing) {
    if (s < s0 + 1) continue;
    const st = stations.station(s), m = meshers.for(stations.chunkAt(s));
    const X = [st.lx, 0, st.lz], Z = [st.hx, 0, st.hz];
    for (const l of [-LAMP_L, LAMP_L]) {
      const o = [st.x + st.lx * l, st.y + LAMP_Y + 0.1, st.z + st.lz * l];
      m.lit = [0, 0.05, 0.3, 0];
      m.style(HARD.steel, [0.5, 0.5, 0.48]).box(o, X, [0, 1, 0], Z, 0.17, 0.07, 0.62);
      const uv = [[SIGN.lamp[0], SIGN.lamp[2]], [SIGN.lamp[1], SIGN.lamp[3]]];
      const y = o[1] - 0.075, a = 0.13, b = 0.56;
      const q = (i, j) => [o[0] + st.lx * a * i + st.hx * b * j, y, o[2] + st.lz * a * i + st.hz * b * j];
      m.style(HARD.signs, [1.0, 0.74, 0.42], 6).face(q(-1, -1), q(1, -1), q(1, 1), q(-1, 1), uv[0], uv[1]);
    }
  }
  for (let s = s0 + 25, k = 0; s < s1 - 10 && !plan.cheap; s += 25, k++) {
    const st = stations.station(s), m = meshers.for(stations.chunkAt(s));
    const side = k & 1 ? 1 : -1, l = side * (half - 0.05), n = [-st.lx * side, 0, -st.lz * side];
    const r = [n[2], 0, -n[0]], exit = (k & 1) === 0, w = exit ? 0.45 : 0.32, h = exit ? 0.225 : 0.32, y = st.y + (exit ? 1.9 : 1.05);
    const rect = exit ? SIGN.exit : SIGN.hydrant;
    const c = [st.x + st.lx * l + n[0] * 0.06, y, st.z + st.lz * l + n[2] * 0.06];
    m.lit = [0, 0.05, 0.25, 0];
    m.style(HARD.signs, [1, 1, 1], exit ? 1.3 : 0.12);
    m.face([c[0] - r[0] * w, y - h, c[2] - r[2] * w], [c[0] + r[0] * w, y - h, c[2] + r[2] * w],
      [c[0] + r[0] * w, y + h, c[2] + r[2] * w], [c[0] - r[0] * w, y + h, c[2] - r[2] * w], [rect[0], rect[2]], [rect[1], rect[3]]);
  }
  for (const m of meshers.all()) m.lit = [1, 1, 0, 0];

  portal(s0, -1);
  portal(s1, 1);

  // Walls the car can lean on.
  const n = Math.ceil((s1 - s0) / 5);
  for (let i = 0; i < n; i++) {
    const a = stations.station(s0 + ((s1 - s0) * i) / n), b = stations.station(s0 + ((s1 - s0) * (i + 1)) / n);
    for (const sign of [1, -1]) {
      const l = sign * (half + 0.25), ax = a.x + a.lx * l, az = a.z + a.lz * l, bx = b.x + b.lx * l, bz = b.z + b.lz * l;
      colliders.add({
        cx: (ax + bx) / 2, cy: (a.y + b.y) / 2 + 1.7, cz: (az + bz) / 2, hx: 0.25, hy: 2.2,
        hz: Math.hypot(bx - ax, bz - az) / 2 + 0.06, yaw: Math.atan2(bx - ax, bz - az), kind: 'wall', dynamic: false,
      });
    }
  }

  // Face wall with a proud arch ring, seen from outside. `out` is the direction
  // along the track in which the open air lies.
  function portal(s, out) {
    const st = stations.station(s), m = meshers.for(stations.chunkAt(s - out * 0.5 + out)), W = TUNNEL.faceHalf, T = TUNNEL.faceTop;
    const at = (l, h, o) => [st.x + st.lx * l + st.hx * o * out, st.y + h, st.z + st.lz * l + st.hz * o * out];
    const N = [st.hx * out, 0, st.hz * out];
    const front = 0.35, back = -1.2;
    // Inner edge and matching outer edge, right footing over the crown to the left.
    const inner = [[-half, -1.2], [-half, wallHeight]], outer = [[-W, -1.2], [-W, wallHeight]];
    const corner = Math.atan2(T - wallHeight, W), angles = [corner, Math.PI - corner];
    const arcs = plan.cheap ? 14 : 28; // twice as many as the cheap lining has, so that their corners meet
    for (let i = 1; i < arcs; i++) angles.push((i / arcs) * Math.PI);
    angles.sort((a, b) => a - b);
    for (const a of angles) {
      const c = -Math.cos(a), q = Math.sin(a), t = Math.min(W / Math.max(Math.abs(c), 1e-6), (T - wallHeight) / Math.max(q, 1e-6));
      inner.push([half * c, wallHeight + ARCH * q]);
      outer.push([c * t, wallHeight + q * t]);
    }
    inner.push([half, wallHeight], [half, -1.2]);
    outer.push([W, wallHeight], [W, -1.2]);

    // In the fine tiers the face shows the formwork it was cast in, and what the rain and the
    // traffic have left on it: soot above the crown, streaks below the coping.
    const dress = (tint, h) => m.style(HARD.concrete + (plan.cheap ? 0 : CAST), tint, plan.cheap ? 0 : below(T - h));
    m.style(HARD.concrete, [0.93, 0.91, 0.86]).casts(true, true);
    if (now.lamps || !plan.cheap) for (const l of [half + 2.5, -half - 2.5]) lantern(l);
    if (now.lamps) {
      // What light the bore throws out.
      const [x, y, z] = at(0, 3.6, front + 1.5);
      addLamp({ x, y, z, color: [1.0, 0.81, 0.58], power: 16, reach: 15, hood: 0, glow: 0 });
    }
    // A lamp on either side of the arch, on an arm from the face.
    function lantern(l) {
      const [x, y, z] = at(l, 7.3, front + 1.0), X = [st.lx, 0, st.lz], Y = [0, 1, 0], Z = [st.hx, 0, st.hz];
      addLamp({ x, y, z, color: LAMP.sodium, power: 60, reach: 21, glow: 0.42, glare: 7 });
      if (plan.cheap) {
        m.box(at(l, 7.42, front + 0.5), X, Y, Z, 0.05, 0.05, 0.5);
        m.box(at(l, 7.40, front + 0.95), X, Y, Z, 0.17, 0.07, 0.28);
        return;
      }
      const lit = m.lit;
      m.casts(false).style(HARD.steel, [0.6, 0.61, 0.6]);
      m.box(at(l, 7.62, front + 0.02), X, Y, Z, 0.11, 0.16, 0.02);
      m.box(at(l, 7.62, front + 0.36), X, Y, Z, 0.028, 0.028, 0.36);
      m.box(at(l, 7.42, front + 0.2), X, [0, 0.72, 0], [st.hx, 0.72 * out, st.hz], 0.016, 0.02, 0.22);
      // The housing: a deep back that slopes to a thin lip, and the glass set into its underside.
      const side = [[0.62, 7.40], [0.62, 7.60], [0.80, 7.63], [1.30, 7.50], [1.30, 7.40]], cheek = (w) => side.map(([o, h]) => at(l + w, h, front + o));
      const a = cheek(-0.17), b = cheek(0.17), flip = out > 0;
      for (let i = 0; i < 4; i++) if (flip) m.face(a[i], b[i], b[i + 1], a[i + 1]); else m.face(b[i], a[i], a[i + 1], b[i + 1]);
      for (const [q, turn] of [[a, flip], [b, !flip]]) for (let i = 1; i < 4; i++) if (turn) m.face(q[0], q[i], q[i + 1], q[0]); else m.face(q[0], q[i + 1], q[i], q[0]);
      m.style(HARD.signs, [1, 0.72, 0.40], now.lamps * 5);
      const u = [SIGN.lamp[0], SIGN.lamp[2]], v = [SIGN.lamp[1], SIGN.lamp[3]];
      if (flip) m.face(b[0], a[0], a[4], b[4], u, v); else m.face(a[0], b[0], b[4], a[4], u, v);
      m.lit = lit;
      m.style(HARD.concrete, [0.93, 0.91, 0.86]).casts(true, true);
    }
    const plane = (a, b, o, tint = null, sooty = 1) => {
      const start = m.count;
      for (let i = 0; i < a.length; i++) for (const [[l, h], dark] of [[a[i], sooty], [b[i], 1]]) {
        const k = 1 - (1 - dark) * Math.min(1, Math.max(0, (h - wallHeight - 1) / 2.5));
        if (tint) dress(tint.map((v) => v * k), h);
        m.vertex(...at(l, h, o), ...N, l, h);
      }
      for (let i = 0; i + 1 < a.length; i++) {
        const k = start + i * 2;
        if (out > 0) m.quad(k, k + 2, k + 3, k + 1); else m.quad(k, k + 1, k + 3, k + 2);
      }
    };
    plane(inner, outer, front, [0.93, 0.91, 0.86], 0.45);
    // Coping and ends, running back into the hillside.
    const edge = (p, q, n) => {
      const i = m.vertex(...at(p[0], p[1], front + 0.12), ...n, 0, 0);
      m.vertex(...at(q[0], q[1], front + 0.12), ...n, Math.hypot(q[0] - p[0], q[1] - p[1]), 0);
      m.vertex(...at(q[0], q[1], back), ...n, Math.hypot(q[0] - p[0], q[1] - p[1]), 1.6);
      m.vertex(...at(p[0], p[1], back), ...n, 0, 1.6);
      m.quad(i, i + 1, i + 2, i + 3);
    };
    const up = [0, 1, 0], L = [st.lx, 0, st.lz], R = [-st.lx, 0, -st.lz];
    edge([-W - 0.15, T + 0.35], [W + 0.15, T + 0.35], up);
    edge([-W, -1.2], [-W, T], R);
    edge([W, T], [W, -1.2], L);
    // Coping face and the arch ring stand 0.12 and 0.2 proud.
    m.style(HARD.concrete, [1.05, 1.03, 0.98]);
    plane([[-W - 0.15, T - 0.2], [W + 0.15, T - 0.2]], [[-W - 0.15, T + 0.35], [W + 0.15, T + 0.35]], front + 0.12);
    // Parapet on the coping, with its own cap: it holds back what comes down the hill.
    const X = [st.lx, 0, st.lz], Y = [0, 1, 0], Z = [st.hx, 0, st.hz];
    m.box(at(0, T + 0.72, front - 0.2), X, Y, Z, W + 0.05, 0.38, 0.14, 'b');
    m.box(at(0, T + 1.15, front - 0.2), X, Y, Z, W + 0.13, 0.055, 0.21);
    // The drain behind it runs off through a pipe at either end.
    for (const sign of [1, -1]) {
      const l = sign * (half + 0.95);
      m.style(HARD.concrete, [0.8, 0.79, 0.76]).box(at(l, T - 0.42, front + 0.17), X, Y, Z, 0.24, 0.2, 0.17);
      m.style(HARD.concrete, [0.5, 0.51, 0.5]);
      if (plan.cheap) m.box(at(l, T / 2 - 0.25, front + 0.09), X, Y, Z, 0.075, T / 2 - 0.35, 0.075, 'b');
      else { const [x, y, z] = at(l, 0, front + 0.1); m.post(x, y, z, 0.07, T - 0.55, 9, false); }
      for (let h = 1.4; h < T - 1; h += 2.1) m.box(at(l, h, front + 0.09), X, Y, Z, 0.12, 0.03, 0.095);
    }
    m.style(HARD.concrete, [1.05, 1.03, 0.98]);
    const ring = inner.map(([l, h]) => (h <= wallHeight ? [Math.sign(l) * (half + 0.62), h]
      : [(l / half) * (half + 0.62), wallHeight + ((h - wallHeight) / ARCH) * (ARCH + 0.62)]));
    plane(inner, ring, front + 0.2, [1.05, 1.03, 0.98], 0.6);
    // Soffit of the ring and its outer lip.
    const lip = (line, o0, o1, flip) => {
      const start = m.count;
      for (const [l, h] of line) {
        const nl = h <= wallHeight ? Math.sign(l) : l / half, nh = h <= wallHeight ? 0 : (h - wallHeight) / ARCH, k = (flip ? -1 : 1) / Math.hypot(nl, nh);
        const nn = [st.lx * nl * k, nh * k, st.lz * nl * k];
        m.vertex(...at(l, h, o0), ...nn, l + h, 0);
        m.vertex(...at(l, h, o1), ...nn, l + h, o0 - o1);
      }
      // Seen from inside the arch or from around it, at either end of the tunnel.
      const turned = flip ? out < 0 : out > 0;
      for (let i = 0, k = start; i + 1 < line.length; i++, k += 2) { if (turned) m.quad(k, k + 2, k + 3, k + 1); else m.quad(k, k + 1, k + 3, k + 2); }
    };
    // A hair wider than the lining it overlaps, so the two never fight.
    lip(inner.map(([l, h]) => [l * 1.005, h > wallHeight ? wallHeight + (h - wallHeight) * 1.008 : h]), front + 0.2, plan.cheap ? -1.2 : -0.3, true);
    lip(ring, front + 0.2, front, false);
    m.casts(false);
    // Name plate over the arch.
    const y = 8.15, w = 1.9, h = 0.475, r = [N[2], 0, -N[0]], c = at(0, y, front + 0.07);
    if (!plan.cheap) {
      // It lies in a frame of dressed stone with a sill of its own.
      m.style(HARD.concrete, [1.16, 1.13, 1.06]);
      for (const f of [-1, 1]) {
        m.box(at(0, y + f * (h + 0.07), front + 0.06), X, Y, Z, w + 0.14, 0.07, 0.075);
        m.box(at(f * (w + 0.07), y, front + 0.06), X, Y, Z, 0.07, h, 0.075);
      }
      m.style(HARD.concrete, [0.98, 0.95, 0.89]).box(at(0, y - h - 0.19, front + 0.08), X, Y, Z, w + 0.24, 0.05, 0.11);
    }
    m.style(HARD.signs);
    m.face([c[0] - r[0] * w, c[1] - h, c[2] - r[2] * w], [c[0] + r[0] * w, c[1] - h, c[2] + r[2] * w],
      [c[0] + r[0] * w, c[1] + h, c[2] + r[2] * w], [c[0] - r[0] * w, c[1] + h, c[2] - r[2] * w], [0, 1], [SIGN.plate[1], SIGN.plate[3]]);
    // Hazard stripes on the jambs.
    for (const sign of [1, -1]) {
      const l0 = sign * (half + 0.06), l1 = sign * (half + 0.56), a = at(l0, 0.25, front + 0.215), b = at(l1, 0.25, front + 0.215);
      const flip = sign * out > 0;
      const p = flip ? a : b, q = flip ? b : a;
      m.style(HARD.signs);
      m.face(p, q, [q[0], q[1] + 1.5, q[2]], [p[0], p[1] + 1.5, p[2]], [SIGN.stripe[0], 0.16], [SIGN.stripe[1], SIGN.stripe[3]]);
    }
    for (const sign of [1, -1]) {
      const l = sign * (half + (W - half) / 2), p = at(l, 2, -0.4);
      colliders.add({
        cx: p[0], cy: st.y + 2, cz: p[2], hx: (W - half) / 2, hy: 3, hz: 0.75,
        yaw: Math.atan2(st.hx, st.hz), kind: 'wall', dynamic: false,
      });
    }
  }
}
