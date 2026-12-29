import * as THREE from 'three';
import { clamp, TAU } from '../../core/math.js';
import { CAR } from '../../core/carSpec.js';
import { CARS } from '../garage.js';
import { CLUSTER, PASSENGER } from './dash.js';
import { t } from '../../core/lang.js';

// Instrument canvas. The dial face is painted once; each refresh copies it and
// draws the live values on top. A refresh happens at most 30 times a second and
// only when a displayed value has changed.
const W = 1280, H = Math.round((W * CLUSTER.h) / CLUSTER.w);
const PW = 1024, PH = Math.round((PW * PASSENGER.h) / PASSENGER.w);
let MAX = 9000; // end of the dial, see fit()
const A0 = Math.PI * 0.77, SWEEP = Math.PI * 1.46;
const FONT = '"Bahnschrift","DIN Alternate","Segoe UI","Noto Sans TC","Microsoft JhengHei",sans-serif';
const HAN = '"Noto Sans TC","Microsoft JhengHei",sans-serif';
const C = { ink: '#f3f5f7', dim: '#a3aeb8', faint: '#2a3138', red: '#ff3826', amber: '#ffb13b', green: '#45e08a', blue: '#57b8ff' };
const angleOf = (rpm) => A0 + (clamp(rpm, 0, MAX) / MAX) * SWEEP;
const CX = W / 2, CY = H * 0.545, R = H * 0.485;

function make(w, h, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  const g = canvas.getContext('2d', { alpha: false });
  g.scale(canvas.width / w, canvas.height / h);
  g.textBaseline = 'alphabetic';
  return { canvas, g };
}

const text = (g, s, x, y, size, color, align = 'center', weight = 600, font = FONT) => {
  g.font = `${weight} ${size}px ${font}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.fillText(s, x, y);
};

const time = (t) => {
  if (!(t > 0)) return '-:--.--';
  const c = Math.floor(t * 100), m = Math.floor(c / 6000), s = Math.floor(c / 100) % 60;
  return `${m}:${String(s).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`;
};

// The three small gauges on the left, by what the car has: [caption, unit, value, bar 0..1, colour]
const GAUGES = {
  boost: [t('增壓', 'Boost'), 'bar', (v) => v.boost.toFixed(1), (v) => v.boost / 1.8, (v) => (v.boost > 1.5 ? C.amber : C.blue)],
  air: [t('進氣', 'Intake'), '%', (v) => String(v.air), (v) => v.air / 100, () => C.blue],
  soc: [t('電量', 'Charge'), '%', (v) => String(v.soc), (v) => v.soc / 100, (v) => (v.soc < 15 ? C.amber : C.green)],
  gas: [t('油門', 'Throttle'), '%', (v) => String(v.gas), (v) => v.gas / 100, () => C.green],
  stop: [t('煞車', 'Brake'), '%', (v) => String(v.stop), (v) => v.stop / 100, () => C.red],
  motor: [t('馬達', 'Motor'), 'kW'], // drawn by hand: its bar has a middle
};

function face(scale, rows) {
  const { canvas, g } = make(W, H, scale);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#07090c'); bg.addColorStop(1, '#0c1014');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // Faint wave rising behind the dial, the car's own motif.
  g.lineWidth = 2;
  for (let k = 0; k < 7; k++) {
    g.beginPath();
    for (let x = 0; x <= W; x += 12) {
      const y = H * (0.70 + k * 0.055) - 30 * Math.sin((x / W) * TAU * 1.25 + k * 0.42) * (1 - k * 0.08);
      g[x ? 'lineTo' : 'moveTo'](x, y);
    }
    g.strokeStyle = `rgba(150,170,190,${0.075 - k * 0.008})`;
    g.stroke();
  }
  // Dial well.
  const well = g.createRadialGradient(CX, CY, R * 0.3, CX, CY, R * 1.12);
  well.addColorStop(0, '#0a0d10'); well.addColorStop(0.82, '#0d1216'); well.addColorStop(0.985, '#1b2229'); well.addColorStop(1, 'rgba(12,16,20,0)');
  g.fillStyle = well;
  g.beginPath(); g.arc(CX, CY, R * 1.12, 0, TAU); g.fill();
  // Track and redline.
  g.lineWidth = 22;
  g.strokeStyle = '#1a2026';
  g.beginPath(); g.arc(CX, CY, R * 0.93, A0, A0 + SWEEP); g.stroke();
  g.strokeStyle = '#7d160d';
  g.beginPath(); g.arc(CX, CY, R * 0.93, angleOf(CAR.engine.redline), angleOf(MAX)); g.stroke();
  for (let r = 0; r <= MAX; r += 250) {
    const a = angleOf(r), major = r % 1000 === 0, half = r % 500 === 0, c = Math.cos(a), s = Math.sin(a), hot = r >= CAR.engine.redline;
    g.strokeStyle = hot ? C.red : major ? C.ink : '#7b858f';
    g.lineWidth = major ? 6 : 3;
    const r1 = R * 0.985, r0 = r1 - (major ? 34 : half ? 22 : 14);
    g.beginPath(); g.moveTo(CX + c * r0, CY + s * r0); g.lineTo(CX + c * r1, CY + s * r1); g.stroke();
    if (major) text(g, String(r / 1000), CX + c * R * 0.715, CY + s * R * 0.715 + 14, 40, hot ? C.red : C.ink, 'center', 700);
  }
  // Panel captions.
  const L = 46, Rr = W - 46;
  rows.forEach(([caption, unit], i) => {
    text(g, caption, L, 64 + 110 * i, 40, C.dim, 'left', 700, HAN);
    text(g, unit, L + 308, 64 + 110 * i, 30, C.dim, 'right', 600);
  });
  g.fillStyle = C.faint;
  for (const y of [78, 188, 298]) { g.beginPath(); g.roundRect(L, y, 300, 12, 6); g.fill(); }
  g.fillStyle = '#5a646e';
  if (rows[2] === GAUGES.motor) g.fillRect(L + 90 - 1.5, 293, 3, 22);
  text(g, t('本圈', 'Lap'), Rr - 190, 64, 38, C.dim, 'right', 700, HAN);
  text(g, t('最佳', 'Best'), Rr - 190, 118, 38, C.dim, 'right', 700, HAN);
  // G-meter rings.
  const gx = Rr - 82, gy = 270;
  g.strokeStyle = '#3a434c';
  g.lineWidth = 2.5;
  for (const r of [38, 76]) { g.beginPath(); g.arc(gx, gy, r, 0, TAU); g.stroke(); }
  g.beginPath(); g.moveTo(gx - 82, gy); g.lineTo(gx + 82, gy); g.moveTo(gx, gy - 82); g.lineTo(gx, gy + 82); g.stroke();
  return canvas;
}

// scale: size of the pictures; rate: most refreshes a second; plain: without glass over them.
export function createDisplays(ctx, { scale = 1, rate = 30, plain = false } = {}) {
  const main = make(W, H, scale), side = make(PW, PH, scale);
  let rows, base;
  function fit() {
    const { turbo = true, electric = true } = ctx.modules?.vehicle?.state ?? {};
    rows = [turbo ? GAUGES.boost : GAUGES.air, electric ? GAUGES.soc : GAUGES.gas, electric ? GAUGES.motor : GAUGES.stop];
    MAX = Math.ceil((CAR.engine.limiter + 500) / 1000) * 1000;
    base = face(scale, rows);
  }
  fit();
  const tex = (c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = plain ? 1 : 8;
    t.generateMipmaps = !plain;
    t.minFilter = plain ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
    return t;
  };
  const mainTex = tex(main.canvas), sideTex = tex(side.canvas);
  const glass = (map, k) => {
    if (plain) return new THREE.MeshBasicMaterial({ name: 'cabin-display', map, toneMapped: false });
    const m = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.12, metalness: 0, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: k });
    m.name = 'cabin-display';
    // Lean towards the finer mip level: small print matters more than shimmer.
    m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= texture2D( emissiveMap, vEmissiveMapUv, -0.75 ).rgb;'); };
    m.customProgramCacheKey = () => 'kaze-cabin-display';
    return m;
  };
  const mainMat = glass(mainTex, 1), sideMat = glass(sideTex, 0.9);

  let mode = t('街機', 'Arcade'), mapped = null, lastDraw = -1, lastSide = -1, clock = 0, key = '', sideKey = '', peakX = 0, peakY = 0, draws = 0;
  const NAMES = { arcade: t('街機', 'Arcade'), sport: t('運動', 'Sport'), sim: t('擬真', 'Sim') };
  ctx.bus.on('assist', ({ name, label }) => { mode = NAMES[name] ?? label ?? mode; mapped = name; });

  const bar = (g, x, y, w, f, color) => { if (f > 0.004) { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, Math.max(12, w * f), 12, 6); g.fill(); } };

  function draw(v) {
    const { g } = main, L = 46, Rr = W - 46;
    g.drawImage(base, 0, 0, W, H);
    // Rev band, brighter towards its tip.
    const a = angleOf(v.rpm), hot = v.rpm >= CAR.engine.redline - 300;
    const grad = g.createConicGradient(A0 - 0.3, CX, CY);
    const end = (a - A0 + 0.3) / TAU;
    grad.addColorStop(0, hot ? '#6b140c' : '#33424f');
    grad.addColorStop(Math.min(0.98, end), hot ? C.red : v.rpm > 0.75 * CAR.engine.redline ? C.amber : '#dfe9f2');
    grad.addColorStop(Math.min(0.99, end + 0.001), 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.strokeStyle = grad;
    g.lineWidth = 22;
    g.beginPath(); g.arc(CX, CY, R * 0.93, A0, a); g.stroke();
    // Needle: a tapered blade from the band to the number ring.
    g.save();
    g.translate(CX, CY); g.rotate(a);
    g.fillStyle = C.red;
    if (!plain) { g.shadowColor = 'rgba(255,50,30,.8)'; g.shadowBlur = 16; }
    g.beginPath(); g.moveTo(R * 0.56, -3.5); g.lineTo(R * 1.01, -1.8); g.lineTo(R * 1.01, 1.8); g.lineTo(R * 0.56, 3.5); g.closePath(); g.fill();
    g.restore();
    text(g, v.gear, CX, CY - 6, 126, v.shifting ? C.amber : C.ink, 'center', 700);
    text(g, String(v.kmh), CX, CY + 64, 74, C.ink, 'center', 700);
    text(g, 'km/h', CX, CY + 94, 28, C.dim, 'center', 500);

    rows.forEach((row, i) => {
      if (row === GAUGES.motor) {
        text(g, `${v.kw < 0 ? '−' : ''}${Math.abs(v.kw)}`, L + 252, 284, 56, v.kw < 0 ? C.green : C.ink, 'right', 700);
        g.fillStyle = v.kw < 0 ? C.green : C.blue;
        const z = L + 90, len = v.kw < 0 ? Math.min(90, (-v.kw / 90) * 90) : Math.min(210, (v.kw / 210) * 210);
        g.fillRect(v.kw < 0 ? z - len : z, 298, len, 12);
        return;
      }
      const [, , value, part, color] = row;
      text(g, value(v), L + 252, 64 + 110 * i, 56, row === GAUGES.soc && v.soc < 15 ? C.amber : C.ink, 'right', 700);
      bar(g, L, 78 + 110 * i, 300, part(v), color(v));
    });

    text(g, time(v.lap), Rr, 64, 50, C.ink, 'right', 700);
    text(g, time(v.best), Rr, 118, 46, C.dim, 'right', 600);
    const gx = Rr - 82, gy = 270, px = gx - v.gx * 38, py = gy + v.gz * 38;
    g.strokeStyle = 'rgba(255,56,38,.55)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(gx, gy); g.lineTo(px, py); g.stroke();
    g.fillStyle = C.red; g.beginPath(); g.arc(px, py, 9, 0, TAU); g.fill();
    text(g, Math.hypot(v.gx, v.gz).toFixed(1), gx - 116, gy - 22, 56, C.ink, 'right', 700);
    text(g, 'g', gx - 112, gy - 22, 32, C.dim, 'left', 500);
    text(g, mode, gx - 92, gy + 42, 50, C.amber, 'right', 700, HAN);
    text(g, v.auto ? t('自排', 'Auto') : t('手排', 'Manual'), gx - 92, gy + 92, 38, C.dim, 'right', 700, HAN);
    if (v.limiter) { g.strokeStyle = C.red; g.lineWidth = 10; g.beginPath(); g.arc(CX, CY, R * 1.05, A0, A0 + SWEEP); g.stroke(); }
    mainTex.needsUpdate = true;
  }

  function drawSide(v) {
    const { g } = side;
    g.fillStyle = '#080b0e';
    g.fillRect(0, 0, PW, PH);
    // Rev ribbon along the lower edge.
    const n = 48, f = v.rpm / MAX;
    for (let i = 0; i < n; i++) {
      const on = i / n < f, hot = i / n >= CAR.engine.redline / MAX;
      g.fillStyle = on ? (hot ? C.red : i / n > 0.66 ? C.amber : '#c9d6e0') : hot ? '#35100c' : '#1b2228';
      g.fillRect(28 + i * ((PW - 56) / n), PH - 30, (PW - 56) / n - 5, 14);
    }
    text(g, String(v.kmh), 210, 92, 92, C.ink, 'right', 700);
    text(g, 'km/h', 222, 92, 30, C.dim, 'left', 500);
    text(g, v.gear, 400, 92, 92, C.amber, 'center', 700);
    text(g, t('橫向', 'Lat'), 520, 46, 25, C.dim, 'left', 500, HAN);
    text(g, t('縱向', 'Long'), 520, 92, 25, C.dim, 'left', 500, HAN);
    text(g, `${Math.abs(v.gx).toFixed(1)} g`, 670, 47, 34, C.ink, 'right', 700);
    text(g, `${Math.abs(v.gz).toFixed(1)} g`, 670, 93, 34, C.ink, 'right', 700);
    text(g, 'KAZE', PW - 32, 62, 46, C.ink, 'right', 700);
    const { name, kanji } = CARS[CAR.id].about;
    text(g, `${name} ${kanji}`, PW - 32, 96, 25, C.dim, 'right', 500, HAN);
    sideTex.needsUpdate = true;
  }

  const v = { rpm: 0, gear: 'N', kmh: 0, boost: 0, air: 0, gas: 0, stop: 0, soc: 0, kw: 0, lap: 0, best: 0, gx: 0, gz: 0, auto: true, shifting: false, limiter: false };
  const read = (state) => {
    const vehicle = ctx.modules?.vehicle;
    if (vehicle?.assist && vehicle.assist !== mapped) { mapped = vehicle.assist; mode = NAMES[mapped] ?? mode; }
    v.rpm = Math.round((state?.rpm ?? 0) / 25) * 25;
    const gear = state?.gear ?? 0;
    v.gear = gear < 0 ? 'R' : gear === 0 ? 'N' : String(gear);
    v.kmh = Math.round(Math.abs(state?.speed ?? 0) * 3.6);
    v.boost = Math.round((state?.boost ?? 0) * 18) / 10;
    v.air = rows[0] === GAUGES.air ? Math.round((state?.engineLoad ?? 0) * 50) * 2 : 0;
    v.gas = rows[1] === GAUGES.gas ? Math.round((state?.throttle ?? 0) * 50) * 2 : 0;
    v.stop = rows[2] === GAUGES.stop ? Math.round((state?.brake ?? 0) * 50) * 2 : 0;
    v.soc = Math.round((state?.battery ?? 0) * 100);
    v.kw = Math.round(state?.motorPower ?? 0);
    v.lap = Math.floor((state?.lapTime ?? 0) * 20) / 20;
    v.best = state?.bestLap ?? 0;
    v.gx = Math.round(clamp((peakX) / 9.81, -2.1, 2.1) * 20) / 20;
    v.gz = Math.round(clamp((peakY) / 9.81, -2.1, 2.1) * 20) / 20;
    v.auto = (vehicle?.gearbox ?? 'auto') !== 'manual';
    v.shifting = !!state?.shifting;
    v.limiter = !!state?.limiter;
  };
  const paint = () => { read(ctx.modules?.vehicle?.state); draw(v); drawSide(v); };
  paint();
  // The dials depend on the engine, and the first car was built before the vehicle was there.
  const off = ['car', 'ready'].map((name) => ctx.bus.on(name, () => { fit(); paint(); }));

  return {
    mainMat, sideMat,
    get draws() { return draws; },
    get mode() { return mode; },
    update(dt, state, night) {
      clock += dt;
      const a = state?.accelLocal, k = 1 - Math.exp(-dt * 9);
      if (a) { peakX += (a.x - peakX) * k; peakY += (a.z - peakY) * k; }
      if (plain) { mainMat.color.setScalar(1 - night * 0.3); sideMat.color.setScalar(0.9 - night * 0.3); }
      else { mainMat.emissiveIntensity = 1 - night * 0.35; sideMat.emissiveIntensity = 0.85 - night * 0.35; }
      if (clock - lastDraw < 0.999 / rate) return;
      read(state);
      const next = `${v.rpm}|${v.gear}|${v.kmh}|${v.boost}|${v.air}|${v.gas}|${v.stop}|${v.soc}|${v.kw}|${v.lap}|${v.best}|${v.gx}|${v.gz}|${mode}|${v.auto}|${v.shifting}|${v.limiter}`;
      if (next !== key) { key = next; lastDraw = clock; draws++; draw(v); }
      if (clock - lastSide > 0.1) {
        const s = `${Math.round(v.rpm / 190)}|${v.kmh}|${v.gear}|${v.gx}|${v.gz}`;
        if (s !== sideKey) { sideKey = s; lastSide = clock; drawSide(v); }
      }
    },
    dispose() { off.forEach((stop) => stop?.()); mainTex.dispose(); sideTex.dispose(); mainMat.dispose(); sideMat.dispose(); },
  };
}
