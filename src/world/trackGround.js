// The ground under any point, evaluated from the same definitions the meshes
// are built from. Called several times per physics step: no allocation.
import { BRIDGE, LEFT, QUAY, RIGHT, TUNNEL } from './trackProfile.js';

export function createGround({ track, profile, field, stations, terrain, verges, marks }) {
  const { tunnel, bridge } = profile;
  const { info } = field;
  const shared = { height: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'asphalt' };
  const probe = { s: 0, l: 0, i: 0, f: 0, hx: 1, hz: 0, y: 0, tb: 0, hw: 0 };

  const copy = (at) => {
    probe.s = at.s; probe.l = at.l; probe.i = at.i; probe.f = at.f; probe.hx = at.hx; probe.hz = at.hz;
    probe.y = at.y; probe.tb = at.tb; probe.hw = at.hw;
    return probe;
  };

  // Which chunk of the road each metre belongs to.
  const chunks = Uint8Array.from({ length: Math.ceil(track.length) + 1 }, (_, s) => stations.chunkAt(Math.min(s + 0.5, track.length - 0.01)).index);

  // Squares of 8 m in which the road, a strip beside it or a portal can lie. Everywhere
  // else, which is most of the land, the tiles alone say how high it is.
  const SQUARE = 8, X0 = -1000, Z0 = -900, ACROSS = 300, beside = new Uint8Array(ACROSS * ACROSS);
  {
    const spot = {}, stamp = (x, z) => {
      for (const dx of [-5, 0, 5]) for (const dz of [-5, 0, 5]) {
        const c = Math.floor((x + dx - X0) / SQUARE), r = Math.floor((z + dz - Z0) / SQUARE);
        if (c >= 0 && r >= 0 && c < ACROSS && r < ACROSS) beside[r * ACROSS + c] = 1;
      }
    };
    for (let s = 0; s < track.length; s += 2) {
      track.sample(s, spot);
      const { pos, tangent, width } = spot, k = 1 / Math.hypot(tangent.x, tangent.z), mouth = s > tunnel.s0 - 4 && s < tunnel.s1 + 4;
      for (const side of [LEFT, RIGHT]) {
        const out = mouth ? 28 : width / 2 + profile.valueAt('reach', side, s), sign = side === LEFT ? k : -k;
        for (let l = 0; l < out + 4; l += 4) stamp(pos.x + tangent.z * sign * Math.min(l, out), pos.z - tangent.x * sign * Math.min(l, out));
      }
    }
    for (let x = QUAY.x0; x <= QUAY.x1; x += 4) for (let z = 560; z <= QUAY.edgeZ; z += 4) stamp(x, z);
  }
  const clear = (x, z) => {
    const c = Math.floor((x - X0) / SQUARE), r = Math.floor((z - Z0) / SQUARE);
    return !(c >= 0 && r >= 0 && c < ACROSS && r < ACROSS) || !beside[r * ACROSS + c];
  };

  // The ground is where it is drawn: on the strips beside the road, or on the
  // tiles beyond. A few places have a formula only.
  function terrainAt(at, x, z) {
    if (!terrain.covered(at, x, z, 0)) return terrain.tileHeight(x, z);
    if (!terrain.inQuay(x, z, at.l > 0 ? LEFT : RIGHT)) {
      const chunk = chunks[at.s | 0];
      let h = verges.heightIn(chunk, x, z);
      // Where chunks meet, look next door.
      if (h !== h) h = verges.heightIn(chunk > 0 ? chunk - 1 : stations.chunks.length - 1, x, z);
      if (h !== h) h = verges.heightIn((chunk + 1) % stations.chunks.length, x, z);
      if (h === h) return Math.max(h, terrain.borderHeight(x, z));
    }
    return field.roadside(at, x, z);
  }

  function terrainHeight(x, z) {
    if (clear(x, z)) return terrain.tileHeight(x, z);
    const at = track.locate(x, z, -1), a = at.l < 0 ? -at.l : at.l;
    if (a < at.hw && !(at.s > tunnel.s0 && at.s < tunnel.s1) && !(at.s > bridge.s0 && at.s < bridge.s1)) return at.y + at.l * at.tb;
    return terrainAt(at, x, z);
  }

  // Normal of the open ground from the slope of the surface beside this point.
  function slopeNormal(at, x, z, h, out) {
    const e = 0.35;
    const gx = (terrainHeight(x + e, z) - h) / e, gz = (terrainHeight(x, z + e) - h) / e;
    const inv = 1 / Math.sqrt(gx * gx + gz * gz + 1);
    out.x = -gx * inv; out.y = inv; out.z = -gz * inv;
  }

  // Raised strip beside the tunnel road, relative to the road edge.
  const ledge = (side, d) => {
    const walk = side === TUNNEL.walkSide ? TUNNEL.walkHeight : 0.12;
    return d < TUNNEL.gutter ? (-0.02 * d) / TUNNEL.gutter : d < TUNNEL.gutter + 0.03 ? -0.02 + ((walk + 0.02) * (d - TUNNEL.gutter)) / 0.03 : walk;
  };
  const curb = (d) => (d < 0.1 ? -0.15 * d : d < 0.13 ? -0.015 + ((BRIDGE.curb + 0.015) * (d - 0.1)) / 0.03 : BRIDGE.curb);

  function ground(x, z, yHint, out = shared) {
    const at = track.locate(x, z, -1), { s, l, hw } = at, n = out.normal;
    const side = l > 0 ? LEFT : RIGHT, d = (l > 0 ? l : -l) - hw;
    const inTunnel = s > tunnel.s0 && s < tunnel.s1, onBridge = !inTunnel && s > bridge.s0 && s < bridge.s1;
    const known = yHint === yHint && yHint !== undefined && yHint !== null;

    let structure = 0;
    if (inTunnel) {
      // Below the crown belongs to the bore, above it to the hill.
      if (d < TUNNEL.half - hw && (!known || yHint < at.y + TUNNEL.crown + 1.5)) structure = 1;
    } else if (onBridge) {
      if (d < BRIDGE.edge && (!known || yHint > at.y + l * at.tb - 1.6)) structure = 2;
    }

    if (d <= 0 && (structure || !(inTunnel || onBridge))) {
      out.height = at.y + l * at.tb;
      track.normalAt(at, n);
      out.surface = marks.painted(s, l, hw) ? 'paint' : 'asphalt';
      return out;
    }
    if (structure) {
      const e = at.y + (l > 0 ? hw : -hw) * at.tb;
      out.height = e + (structure === 1 ? ledge(side, d) : curb(d));
      track.normalAt(at, n);
      out.surface = 'concrete';
      return out;
    }

    copy(at);
    if (!inTunnel && !onBridge) {
      const strip = field.readStrip(side, probe.i, probe.f);
      if (d <= strip.width) {
        out.height = field.roadside(probe, x, z);
        track.normalAt(probe, n);
        out.surface = 'concrete';
        return out;
      }
    }
    const h = terrainAt(probe, x, z);
    const quay = terrain.inQuay(x, z, side);
    const shelf = profile.at('shelf', side, probe.i, probe.f);
    out.height = h;
    if (quay && d > 3) { n.x = 0; n.y = 1; n.z = 0; } else slopeNormal(probe, x, z, h, n);
    // Too steep for turf is rock or earth.
    out.surface = quay ? 'concrete' : (shelf > 11 && d < shelf) || n.y < 0.78 || d < 1.6 ? 'gravel' : 'grass';
    return out;
  }

  return {
    ground,
    terrainHeight,
    // How closed the woodland canopy is here, 0..1. Where it is above zero,
    // terrainHeight() is the top of the trees rather than the soil.
    canopyAt(x, z) {
      field.height(x, z);
      return info.canopy;
    },
  };
}
