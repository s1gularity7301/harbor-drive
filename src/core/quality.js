// How much the game draws. A tier is chosen once per page load: by the address, by the
// player's setting, or from the graphics chip.
//   detail    0 to 3, for departments that build different geometry or shaders
//   reach     share of the full viewing distance for buildings, plants and props
//   pixels    the most pixels drawn per frame; the canvas is stretched to the window
//   floor     how far the resolution may drop below that, per side, to keep the pace
//   probe     live reflections on the car
//   budget    triangles and draw calls per frame, all passes together
export const TIERS = {
  lite: {
    tier: 'lite', detail: 0, reach: 0.4, post: false, probe: false, shadowSize: 0, density: 0.25, smoke: 0.2,
    pixelRatio: 1, pixels: 960 * 540, floor: 0.5, budget: { triangles: 90e3, calls: 80 },
  },
  low: {
    tier: 'low', detail: 1, reach: 0.65, post: false, probe: false, shadowSize: 1024, density: 0.45, smoke: 0.4,
    pixelRatio: 1, pixels: 1600 * 900, floor: 0.55, budget: { triangles: 350e3, calls: 200 },
  },
  medium: {
    tier: 'medium', detail: 2, reach: 0.85, post: true, probe: true, shadowSize: 2048, density: 0.75, smoke: 0.7,
    pixelRatio: 1, pixels: 1920 * 1080, floor: 0.6, budget: { triangles: 1.2e6, calls: 450 },
  },
  high: {
    tier: 'high', detail: 3, reach: 1, post: true, probe: true, shadowSize: 2048, density: 1, smoke: 1,
    pixelRatio: 1.25, pixels: 2560 * 1440, floor: 0.6, budget: { triangles: 3.5e6, calls: 750 },
  },
};
// Drawing without a graphics card falls to the processor. With few cores the number of
// things to draw is what counts, not the pixels, so the distance is cut instead.
const FEW_CORES = { reach: 0.24, density: 0.12, pixels: 800 * 450 };
const tierOf = (tier) => ({ ...TIERS[tier], ...(tier === 'lite' && (navigator.hardwareConcurrency || 4) <= 4 ? FEW_CORES : null) });
const ORDER = ['lite', 'low', 'medium', 'high'];
const SETTINGS = 'harbor-drive.settings';
const LEARNED = 'harbor-drive.tier'; // what this machine turned out to manage

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};

export function chipName() {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

// Only a first guess; `createPacer` corrects it on the title screen.
export function tierFor(chip) {
  if (/swiftshader|basic render|llvmpipe|softpipe|software|warp/i.test(chip)) return 'lite';
  if (/\b(rtx|arc|radeon (rx|pro|vii)|apple m\d+ (pro|max|ultra))/i.test(chip)) return 'high';
  if (/gtx (1660|1070|1080|980|titan)/i.test(chip)) return 'high';
  if (/gtx (9[67]0|1[06][356]0|7[89]0)|apple/i.test(chip)) return 'medium';
  return 'low'; // built-in graphics, old cards, phones, unknown
}

export function chooseQuality(params) {
  const asked = params.get('quality') ?? read(SETTINGS)?.quality;
  if (TIERS[asked]) return { ...tierOf(asked), auto: false };
  const chip = chipName();
  const known = read(LEARNED);
  const tier = known?.chip === chip && TIERS[known.tier] ? known.tier : tierFor(chip ?? '');
  return { ...tierOf(tier), auto: true, chip };
}

// Pixels per CSS pixel for a window, before the pacer takes some away.
export function pixelRatioFor(quality, width, height) {
  return Math.min(devicePixelRatio, quality.pixelRatio, Math.sqrt(quality.pixels / (width * height)));
}

// Keeps the pace where there is no post-processing to do it: draws fewer pixels when
// frames come late, more again when there is room. `apply` is called with the new scale.
// While the title is on screen it also learns whether the tier suits this machine.
export function createPacer(quality, apply) {
  const goal = quality.tier === 'lite' ? 1000 / 30 : 1000 / 60;
  let scale = 1, frame = goal, late = 0, early = 0, settle = 1.5, patience = 3, sinceUp = 99, hopeless = 0, stalls = 0;
  return {
    get scale() { return scale; },
    get frame() { return frame; },
    update(dt) {
      if (quality.post || dt <= 0) return;
      // One long frame is a stall and says nothing; several in a row are the pace.
      stalls = dt >= 0.1 ? stalls + 1 : 0;
      if (stalls > 0 && stalls < 4) return;
      frame += (dt * 1000 - frame) * Math.min(1, dt * 4);
      sinceUp += dt;
      if (settle > 0) { settle -= dt; return; }
      late = frame > goal * 1.18 ? late + dt : 0;
      early = scale < 1 && frame < goal * 1.05 ? early + dt : 0;
      if (late > 0.6 && scale > quality.floor) {
        if (sinceUp < 6) patience = Math.min(patience * 2, 60);
        // Halfway to where the frame time would fit, if all of it came from pixels.
        const aim = scale * Math.sqrt(goal / frame);
        scale = Math.max(quality.floor, Math.min(scale - 0.06, (scale + aim) / 2));
        late = early = 0; settle = 0.6; apply(scale);
      } else if (early > patience) {
        scale = Math.min(1, scale + 0.08);
        late = early = 0; settle = 0.6; sinceUp = 0; apply(scale);
      }
    },
    // On the title screen: true once the machine clearly can not carry this tier.
    tooMuch(dt) {
      if (!quality.auto || quality.tier === 'lite' || !(dt > 0)) return false;
      const bottom = quality.post ? quality.scale?.() <= quality.floor + 0.01 : scale <= quality.floor + 0.01;
      const slow = quality.post ? 1000 / 30 : 1000 / 32;
      const now = quality.post ? (frame += (dt * 1000 - frame) * Math.min(1, dt * 4)) : frame;
      hopeless = bottom && now > slow ? hopeless + dt : 0;
      return hopeless > 1.5;
    },
    stepDown() {
      const tier = ORDER[ORDER.indexOf(quality.tier) - 1];
      try {
        localStorage.setItem(LEARNED, JSON.stringify({ chip: quality.chip, tier }));
      } catch {
        return false; // without storage the next load would choose the same again
      }
      return true;
    },
  };
}
