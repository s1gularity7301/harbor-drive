// A round, tilted, heading-up map in the bottom left: what comes next is always
// above the arrow, large enough to show the shape of the next few corners.
import * as THREE from 'three';
import { el } from './dom.js';
import { t } from '../core/lang.js';

const STEP = 6; // m between stored points
const SIZE = 340; // design units
const MID = SIZE / 2;
const CAR_Y = SIZE * 0.64;

export function createMinimap(ctx) {
  const node = el('div', 'hd-map');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', t('前方路線圖', 'Map of the road ahead'));
  const canvas = el('canvas');
  node.append(canvas);
  node.hidden = true;
  const g = canvas.getContext('2d');
  let k = 0, track = null, points = null, count = 0, lastKey = -1, lastHead = 99;
  let px = 0, pz = 0, fx = 1, fz = 0, scale = 0.6;

  function readTrack() {
    track = ctx.track;
    const out = { pos: new THREE.Vector3(), tangent: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3() };
    count = Math.ceil(track.length / STEP);
    points = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const at = track.sample((i / count) * track.length, out) ?? out;
      points[i * 2] = at.pos.x;
      points[i * 2 + 1] = at.pos.z;
    }
  }

  // Appends stations from..to to the current path, in map units.
  function trace(from, to) {
    for (let n = from; n <= to; n++) {
      const i = ((n % count) + count) % count;
      const dx = points[i * 2] - px, dz = points[i * 2 + 1] - pz;
      const x = MID + (dz * fx - dx * fz) * scale;
      const y = CAR_Y - (dx * fx + dz * fz) * scale;
      if (n === from) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
  }

  function line(from, to, width, colour) {
    g.beginPath();
    trace(from, to);
    g.lineWidth = width;
    g.strokeStyle = colour;
    g.stroke();
  }

  // The challenges on the road shown: a dot where each begins, filled once it has a star.
  function marks(from, to) {
    for (const one of ctx.modules?.stunts?.list ?? []) {
      let n = Math.round((one.s / track.length) * count);
      while (n < from) n += count;
      if (n > to) continue;
      const i = n % count, dx = points[i * 2] - px, dz = points[i * 2 + 1] - pz;
      g.beginPath();
      g.arc(MID + (dz * fx - dx * fz) * scale, CAR_Y - (dx * fx + dz * fz) * scale, 10, 0, Math.PI * 2);
      g.lineWidth = 5;
      g.strokeStyle = '#0b1116';
      g.stroke();
      g.fillStyle = one.won ? '#ff7a3c' : '#f7f4ee';
      g.fill();
      g.beginPath();
      g.arc(MID + (dz * fx - dx * fz) * scale, CAR_Y - (dx * fx + dz * fz) * scale, 4, 0, Math.PI * 2);
      g.fillStyle = '#0b1116';
      g.fill();
    }
  }

  function draw(s) {
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, SIZE, SIZE);
    g.save();
    g.beginPath();
    g.arc(MID, MID, MID - 8, 0, Math.PI * 2);
    g.fillStyle = 'rgba(9,15,21,0.56)';
    g.fill();
    g.clip();
    g.lineJoin = g.lineCap = 'round';
    const here = Math.floor((s / track.length) * count);
    const back = 24, ahead = Math.ceil((SIZE * 0.95) / scale / STEP);
    line(here - back, here + ahead, 20, 'rgba(6,10,14,0.85)');
    line(here - back, here, 8, 'rgba(247,244,238,0.4)');
    line(here, here + ahead, 11, '#f7f4ee');

    // Start line: a chequered bar across the road at s = 0.
    const n = Math.round(here / count) * count;
    if (n >= here - back && n <= here + ahead) {
      const dx = points[2] - points[0], dz = points[3] - points[1];
      const inv = 1 / (Math.hypot(dx, dz) || 1);
      const rx = points[0] - px, rz = points[1] - pz;
      const ux = (dz * fx - dx * fz) * inv, uy = -(dx * fx + dz * fz) * inv; // along the road, on the map
      g.translate(MID + (rz * fx - rx * fz) * scale, CAR_Y - (rx * fx + rz * fz) * scale);
      g.rotate(Math.atan2(uy, ux));
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 6; col++) {
          g.fillStyle = (row + col) % 2 ? '#0b1116' : '#f7f4ee';
          g.fillRect(-6 + row * 6, -18 + col * 6, 6, 6);
        }
      }
    }
    g.restore();
    g.save();
    g.beginPath();
    g.arc(MID, MID, MID - 8, 0, Math.PI * 2);
    g.clip();
    marks(here - back, here + ahead);
    g.restore();

    g.beginPath();
    g.arc(MID, MID, MID - 8, 0, Math.PI * 2);
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(247,244,238,0.8)';
    g.stroke();

    g.beginPath();
    g.moveTo(MID, CAR_Y - 22);
    g.lineTo(MID + 16, CAR_Y + 16);
    g.lineTo(MID, CAR_Y + 7);
    g.lineTo(MID - 16, CAR_Y + 16);
    g.closePath();
    g.lineWidth = 6;
    g.strokeStyle = '#0b1116';
    g.stroke();
    g.fillStyle = '#ff7a3c';
    g.fill();
  }

  return {
    node,
    resize(u, dpr) {
      const next = u * dpr;
      if (next === k) return;
      k = next;
      canvas.width = canvas.height = Math.round(SIZE * k);
      lastKey = -1;
    },
    update(state) {
      if (ctx.track && ctx.track !== track) {
        readTrack();
        node.hidden = false;
        lastKey = -1;
      }
      if (!points || !k || !state?.position || !state.quaternion) return;
      const q = state.quaternion;
      let hx = 2 * (q.x * q.z + q.w * q.y), hz = 1 - 2 * (q.x * q.x + q.y * q.y);
      const flat = Math.hypot(hx, hz) || 1;
      hx /= flat;
      hz /= flat;
      const heading = Math.atan2(hz, hx);
      // Closer in when slow, further ahead at speed.
      const want = 0.82 - 0.32 * Math.min(1, Math.abs(state.speed || 0) / 70);
      const zoom = Math.round((scale + (want - scale) * 0.04) * 1000) / 1000;
      const key = Math.round(state.position.x * 1.5) * 100000 + Math.round(state.position.z * 1.5);
      if (key === lastKey && Math.abs(heading - lastHead) < 0.012 && zoom === scale) return;
      lastKey = key;
      lastHead = heading;
      scale = zoom;
      px = state.position.x;
      pz = state.position.z;
      fx = hx;
      fz = hz;
      draw(state.trackS || 0);
    },
  };
}
