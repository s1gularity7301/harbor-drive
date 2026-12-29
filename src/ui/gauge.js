// Rev sweep around the speed. The dial is drawn once per size; each redraw
// copies it and lays the live band on top. Near the shift point the whole band
// turns red and thickens, which reads from the corner of the eye.
const START = (140 * Math.PI) / 180;
const SWEEP = (200 * Math.PI) / 180;
const SALT = '#f7f4ee';
const RED = '#ff4a35';
export const DIAL = { width: 620, height: 500, x: 330, y: 290, r: 232 };

export function createGauge({ redline, limiter }) {
  const max = Math.ceil((limiter + 500) / 1000) * 1000;
  const shift = redline - 450;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  const face = document.createElement('canvas');
  let k = 0, shown = -1, rpmNow = 0;
  const angle = (rpm) => START + SWEEP * Math.min(Math.max(rpm / max, 0), 1);

  function arc(c, r, from, to, width, colour) {
    c.beginPath();
    c.arc(DIAL.x, DIAL.y, r, from, to);
    c.lineWidth = width;
    c.strokeStyle = colour;
    c.stroke();
  }

  function drawFace() {
    face.width = canvas.width;
    face.height = canvas.height;
    const f = face.getContext('2d');
    f.scale(k, k);
    arc(f, DIAL.r, START, START + SWEEP, 26, 'rgba(7,11,15,0.55)');
    arc(f, DIAL.r, START, START + SWEEP, 18, 'rgba(247,244,238,0.24)');
    arc(f, DIAL.r, angle(redline), START + SWEEP, 18, 'rgba(255,74,53,0.85)');
    arc(f, DIAL.r + 17, START, START + SWEEP, 2, 'rgba(247,244,238,0.7)');
    // Dark cuts split the band into 500 r/min segments.
    f.strokeStyle = 'rgba(7,11,15,0.75)';
    f.lineWidth = 3;
    for (let rpm = 500; rpm < max; rpm += 500) {
      const a = angle(rpm), c = Math.cos(a), s = Math.sin(a);
      f.beginPath();
      f.moveTo(DIAL.x + c * (DIAL.r - 10), DIAL.y + s * (DIAL.r - 10));
      f.lineTo(DIAL.x + c * (DIAL.r + 10), DIAL.y + s * (DIAL.r + 10));
      f.stroke();
    }
    f.textAlign = 'center';
    f.textBaseline = 'middle';
    f.font = 'italic 700 27px "Bahnschrift", "Segoe UI", sans-serif';
    f.fontStretch = 'condensed';
    f.shadowColor = 'rgba(6,10,14,0.9)';
    f.shadowBlur = 5 * k;
    for (let rpm = 0; rpm <= max; rpm += 1000) {
      const a = angle(rpm);
      f.fillStyle = rpm >= redline ? '#ff9a8c' : SALT;
      f.fillText(String(rpm / 1000), DIAL.x + Math.cos(a) * (DIAL.r - 31), DIAL.y + Math.sin(a) * (DIAL.r - 31));
    }
  }

  function draw() {
    if (!k) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(face, 0, 0);
    g.setTransform(k, 0, 0, k, 0, 0);
    const hot = rpmNow >= shift;
    const a = angle(rpmNow);
    if (rpmNow > 0) arc(g, DIAL.r + (hot ? 7 : 0), START, a, hot ? 32 : 18, hot ? RED : SALT);
    g.beginPath();
    g.moveTo(DIAL.x + Math.cos(a) * (DIAL.r - 18), DIAL.y + Math.sin(a) * (DIAL.r - 18));
    g.lineTo(DIAL.x + Math.cos(a) * (DIAL.r + 30), DIAL.y + Math.sin(a) * (DIAL.r + 30));
    g.lineWidth = 7;
    g.strokeStyle = hot ? RED : '#ff7a3c';
    g.stroke();
  }

  return {
    canvas,
    resize(u, dpr) {
      const next = u * dpr;
      if (next === k) return;
      k = next;
      canvas.width = Math.round(DIAL.width * k);
      canvas.height = Math.round(DIAL.height * k);
      drawFace();
      draw();
    },
    update(rpm) {
      const step = Math.round(rpm / 50);
      if (step === shown) return;
      shown = step;
      rpmNow = step * 50;
      draw();
    },
  };
}
