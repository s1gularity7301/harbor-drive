// The harbour's materials for weak computers: one small texture array, one small board
// atlas, and the shared material of src/fx/lite.js, which works the light out at the
// corners. Same names as in materials.js, so nothing else has to know the difference.
import * as THREE from 'three';
import { rng } from '../../core/math.js';
import { liteMaterial, liteMap } from '../../fx/lite.js';
import { fbmField, valueField } from '../roadPixels.js';
import { LAYER } from './kit.js';
import { signAtlas } from './signs.js';

// Drawn on a grid of N; `size` is what the card gets, every second point of it in lite.
const N = 128, BLOB = LAYER.SIGN, DRIP = LAYER.SIGN + 1, LAYERS = LAYER.SIGN + 2;

// Mean stored colour of each surface in textures.js, so that both sets agree in tone.
const MEAN = [
  [243, 242, 240], [235, 233, 230], [225, 224, 222], [170, 172, 173], [128, 71, 41], [136, 122, 102], [173, 170, 162], [146, 146, 146], [212, 209, 204], [227, 227, 227],
  [195, 195, 195], [231, 231, 227], [209, 209, 209], [45, 44, 42], [217, 216, 212], [44, 57, 65], [219, 219, 217], [150, 149, 155], [205, 205, 205],
];

function surfaces(size) {
  const pixels = new Uint8ClampedArray(size * size * 4 * LAYERS).fill(255), step = N / size;
  const broad = fbmField(N, 4, 4, 301, 0.55), fine = valueField(N, 32, 303), streak = valueField(N, 40, 307, 3);
  const row = new Float32Array(size * size);
  // How much brighter or darker than the mean each pixel is, as a factor.
  const paint = (layer, shade, alpha = null) => {
    const mean = MEAN[layer] ?? [255, 255, 255], base = layer * size * size * 4;
    let sum = 0, i = 0;
    for (let y = 0; y < N; y += step) for (let x = 0; x < N; x += step, i++) { row[i] = shade(x, y, y * N + x); sum += row[i]; }
    const level = MEAN[layer] ? i / sum : 1;
    const red = mean[0] * level, green = mean[1] * level, blue = mean[2] * level;
    for (let q = 0, o = base; q < i; q++, o += 4) { const v = row[q]; pixels[o] = red * v; pixels[o + 1] = green * v; pixels[o + 2] = blue * v; }
    if (alpha) for (let q = 0; q < i; q++) { const x = (q % size) * step, y = ((q / size) | 0) * step; pixels[base + q * 4 + 3] = 255 * alpha(x, y, y * N + x); }
  };
  const edge = (v, n) => Math.min(v % n, n - 1 - (v % n));
  paint(LAYER.PLAIN, (x, y, i) => 1 - 0.09 * Math.max(0, streak[i] - 0.45));
  paint(LAYER.PAINT, (x, y, i) => 1 - 0.18 * Math.max(0, streak[i] - 0.4) - 0.22 * Math.max(0, broad[i] - 0.6));
  paint(LAYER.CORR, (x, y, i) => 0.86 + 0.22 * Math.cos((x / N) * 16 * Math.PI * 2) - 0.25 * Math.max(0, streak[i] - 0.45) - (y < 2 ? 0.3 : 0));
  paint(LAYER.GALV, (x, y, i) => 0.9 + 0.2 * fine[i]);
  paint(LAYER.RUST, (x, y, i) => 0.6 + 0.8 * broad[i]);
  paint(LAYER.WOOD, (x, y, i) => (edge(x, 16) < 1 ? 0.35 : 0.78 + 0.3 * streak[i] + 0.12 * (((x >> 4) * 5) % 3)));
  paint(LAYER.CONCRETE, (x, y, i) => (x < 1 || y < 1 ? 0.72 : 0.72 + 0.44 * broad[i] + 0.12 * fine[i]));
  paint(LAYER.NET, (x, y, i) => { const a = Math.abs(((x * 5 + y * 3 + 60 * broad[i]) % 32) - 16) / 16, b = Math.abs(((x * 3 - y * 5 + 640 + 50 * broad[i]) % 32) - 16) / 16; return 0.35 + 1.3 * Math.max(a, b) ** 3; });
  paint(LAYER.ROPE, (x, y) => 0.6 + 0.5 * Math.abs(Math.sin(Math.PI * ((3 * x) / N + (2 * y) / N))));
  paint(LAYER.TARP, (x, y, i) => 0.85 + 0.3 * Math.abs(broad[i] - 0.5) * 2);
  paint(LAYER.CRATE, (x, y) => { const u = x / N, v = y / N; return v > 0.84 || v < 0.07 || edge(x, 32) < 3 ? 1.25 : Math.floor(v * 9) & 1 ? 1.08 : 0.5; });
  paint(LAYER.FOAM, (x, y, i) => (Math.abs(y - 97) < 1.5 ? 0.6 : 0.96 + 0.08 * fine[i] - (y < 26 ? 0.1 * (1 - y / 26) : 0)));
  paint(LAYER.TILES, (x, y) => (edge(Math.floor(x * 1.5), 16) < 1 || edge(Math.floor(y * 1.5), 16) < 1 ? 0.62 : 1.05));
  paint(LAYER.RUBBER, (x, y, i) => 0.85 + 0.3 * broad[i]);
  paint(LAYER.DECK, (x, y, i) => 0.92 + 0.25 * (0.6 - broad[i]));
  // Dark where one sees in, light where the pane shows the sky.
  paint(LAYER.GLASS, (x, y, i) => 0.5 + 2.1 * Math.max(0, y / N - 0.3) + 0.3 * broad[i]);
  paint(LAYER.SHUTTER, (x, y, i) => ((y * 13) % N < 14 ? 0.5 : 1.02) - 0.16 * Math.max(0, streak[i] - 0.4));
  const random = rng(77), scales = new Float32Array(N * N).fill(1.05);
  for (let k = 0; k < 150; k++) {
    const cx = random() * N, cy = random() * N, s = random.range(-0.4, 0.4), light = random.range(0.75, 1.5);
    for (let j = -12; j <= 12; j++) for (let q = -3; q <= 3; q++) { const w = 3 * Math.sqrt(Math.max(0, 1 - (j / 12) ** 2)); if (Math.abs(q) <= w) scales[((Math.round(cy + q + j * s) + N) % N) * N + ((Math.round(cx + j) + N) % N)] = q > 0 ? light * 0.5 : light; }
  }
  paint(LAYER.FISH, (x, y, i) => scales[i]);
  paint(LAYER.MESH, () => 1);
  // Stains: a patch that breaks up before its border, and runs down a wall.
  paint(BLOB, () => 1, (x, y, i) => { const a = (x / N) * 2 - 1, b = (y / N) * 2 - 1; return 0.62 * Math.min(1, Math.max(0, (1 - a * a - b * b + (broad[i] - 0.5) * 1.5 - 0.22) * 3.2)); });
  paint(DRIP, () => 1, (x, y, i) => Math.max(0, streak[i] - 0.42) * 2.2 * (y / N) * Math.min(1, edge(x, N) / 18));
  const texture = new THREE.DataArrayTexture(new Uint8Array(pixels.buffer), size, size, LAYERS);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const PARS = /* glsl */`
attribute vec4 ink;
#include <batching_pars_vertex>
#ifdef FLEET
uniform sampler2D fleetPalette;
#endif
`;
const VERTEX = /* glsl */`
layer = ink.a;
{ vec3 dye = ink.rgb / 255.0; tint *= dye * dye; }
#ifdef USE_BATCHING
{
  float which = getIndirectIndex( gl_DrawID );
  #ifdef FLEET
    int slot = int( lit.z * 15.0 + 0.5 );
    lit.z = 0.0;
    if ( slot > 0 ) { vec3 c = texelFetch( fleetPalette, ivec2( min( slot, 14 ), int( which ) ), 0 ).rgb; tint *= c * c; }
    lit.x *= texelFetch( fleetPalette, ivec2( 0, int( which ) ), 0 ).r;
  #endif
  #ifdef USE_BATCHING_COLOR
    vec4 c = getBatchingColor( which ); // the fourth number is the sun that reaches it
    tint *= c.rgb; lit.x *= c.a;
  #endif
  mat4 M = getBatchingMatrix( which );
  at = ( M * vec4( at, 1.0 ) ).xyz;
  facing = mat3( M ) * facing;
}
#endif
`;

export function createCheapMaterials(ctx) {
  const { quality } = ctx, size = quality.detail ? N : N / 2, map = surfaces(size), signs = signAtlas(quality.detail ? 2 : 1, { scale: quality.detail ? 0.5 : 0.25, cheap: true });
  const fleetUniforms = { fleetPalette: { value: null } };
  const make = (name, options = {}) => liteMaterial(ctx, { name: `harbour-${name}`, map, side: THREE.DoubleSide, baked: true, pars: PARS, vertex: VERTEX, ...options });
  const kit = make('kit'), loose = make('loose'), fleet = make('fleet', { uniforms: fleetUniforms });
  fleet.defines.FLEET = 1;
  // These move, and share one shape among many: their shade is kept per thing instead.
  fleet.userData.lite.baked = loose.userData.lite.baked = false;
  const boards = liteMaterial(ctx, { name: 'harbour-boards', map: liteMap(signs.texture, quality), side: THREE.DoubleSide, baked: true });
  // Stains are blended, which lite does without.
  const marks = quality.detail ? make('marks', { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -12 }) : null;
  return {
    cheap: true, kit, loose, fleet, boards, marks, signs, fleetUniforms, uniforms: { thinLine: { value: 0 } },
    memory: (size * size * LAYERS * 4 + signs.texture.image.width * signs.texture.image.height * 4) * 4 / 3,
    // What a mark of materials.js becomes: [layer, colour or null for its own].
    stain: { 0: [BLOB, '#65767f'], 1: [BLOB, '#24262a'], 2: [BLOB, '#101112'], 3: [DRIP, null], 7: [LAYER.PLAIN, null], 9: [BLOB, '#1c1d1e'] },
    dispose() { map.dispose(); signs.texture.dispose(); for (const m of [kit, loose, fleet, boards, marks]) m?.dispose(); },
  };
}
