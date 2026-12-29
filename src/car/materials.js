// Materials of the full car (medium and high). One per kind of shading, not one per
// surface: colour, roughness, metal, lacquer and glow come with the vertices (`tint`,
// `surf`), and the vertex shader moves the parts (exterior/rig.js).
import * as THREE from 'three';
import { MIRROR_GLSL, MIRROR_ID } from './exterior/mirrorView.js';
import { RIG_VERTEX } from './exterior/rig.js';
import { t } from '../core/lang.js';

// `color` is the UI swatch; base is what the metallic layer uses, edge its tint at
// grazing angles (metallic paint darkens and shifts away from the light).
export const PAINTS = [
  { name: t('朱潮紅', 'Vermilion Tide'), color: '#a80f1a', base: '#ad0711', edge: '#2c0108', metal: 0.88, rough: 0.28 },
  { name: t('霜灘白', 'Frosted Shore'), color: '#e9ebe8', base: '#dfe2e2', edge: '#aeb6bd', metal: 0.25, rough: 0.42 },
  { name: t('墨礁黑', 'Ink Reef'), color: '#1a1d22', base: '#1b1f26', edge: '#07080b', metal: 0.85, rough: 0.34 },
  { name: t('瀨戶藍', 'Seto Blue'), color: '#12439a', base: '#0f44a8', edge: '#04123c', metal: 0.85, rough: 0.35 },
  { name: t('山吹黃', 'Yamabuki Yellow'), color: '#e0a008', base: '#efae06', edge: '#9a6204', metal: 0.45, rough: 0.38 },
  { name: t('霧峰銀', 'Misty Peak Silver'), color: '#b9c0c4', base: '#b4bcc2', edge: '#4d565e', metal: 0.92, rough: 0.34 },
  { name: t('夕燒橙', 'Sunset Orange'), color: '#d9500f', base: '#e4540a', edge: '#7c1f02', metal: 0.55, rough: 0.34 },
  { name: t('松林綠', 'Pinewood Green'), color: '#0f4a35', base: '#0b4b35', edge: '#021a12', metal: 0.82, rough: 0.34 },
];

// ---------------------------------------------------------------- textures
const canvas = (w, h, draw) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d', { willReadFrequently: false }), w, h);
  return c;
};
const texture = (c, { srgb = false, repeat, aniso = 8 } = {}) => {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  return t;
};

// 2x2 twill, four tows across the tile. Returns albedo and a normal map in which
// each tow is a shallow cylinder lying along or across the cloth.
function twill() {
  const n = 128, tow = n / 4;
  const color = new ImageData(n, n), normal = new ImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = Math.floor(x / tow), j = Math.floor(y / tow), warp = ((i + j) % 4 + 4) % 4 < 2;
      const across = ((warp ? x : y) % tow) / tow * 2 - 1;
      const fibre = 0.9 + 0.1 * Math.sin((warp ? x : y) * 2.7);
      const c = (warp ? 44 : 27) * fibre * (1 - 0.35 * across ** 4), k = (y * n + x) * 4;
      color.data.set([c, c * 1.01, c * 1.04, 255], k);
      const t = across * 0.42;
      normal.data.set([128 + (warp ? t : 0.10) * 127, 128 + (warp ? 0.10 : t) * 127, 240, 255], k);
    }
  }
  const put = (d) => canvas(n, n, (g) => g.putImageData(d, 0, 0));
  return { map: put(color), normal: put(normal) };
}

const honeycomb = () => canvas(128, 222, (g, w, h) => { // white = metal, black = hole
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#000';
  const r = w / Math.sqrt(3) * 0.80;
  for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, h / 2]]) {
    g.beginPath();
    for (let k = 0; k < 6; k++) g.lineTo(cx + Math.cos(Math.PI / 6 + k * Math.PI / 3) * r, cy + Math.sin(Math.PI / 6 + k * Math.PI / 3) * r);
    g.fill();
  }
});

// ---------------------------------------------------------------- shading
// The numbers behind `surf`: roughness, metal, and lacquer (0 to 3) with the glow id.
export const surface = (table) => (name) => {
  const [color, rough = 0.6, metal = 0, coat = 0, glow = 0] = table[name] ?? (() => { throw new Error(`no look for ${name}`); })();
  _c.set(color);
  return [_c.r, _c.g, _c.b, rough, metal, (coat * 16 + glow) / 255];
};
const _c = new THREE.Color();

const PARS = `
varying float vAo;
varying vec3 vObj;
varying vec3 vTint;
varying vec3 vGlow;
varying vec4 vLook; // roughness, metal, lacquer, opacity
varying vec2 vPlace;
`;

// Adds the parts, their surfaces and the shading of hollows to one of three's materials.
// Each option is GLSL put in at the step of that name.
function rigged(material, key, own, uniforms, { vertex = '', pars = '', color = '', rough = '', normal = '', glow = '', coat = '', mirrored = '', output } = {}) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${RIG_VERTEX}\nuniform vec3 uGlow[ 16 ];\nuniform float uPixel;\n${PARS}`)
      .replace('#include <beginnormal_vertex>', 'mat4 bone = uBones[ int( surf.w + 0.5 ) ];\nvec3 objectNormal = mat3( bone ) * normal;')
      .replace('#include <begin_vertex>', `vec3 transformed = ( bone * vec4( position, 1.0 ) ).xyz;
        int packed_ = int( surf.z + 0.5 ), id = packed_ & 15;
        vObj = position;
        vAo = tint.a;
        vTint = tint.rgb * tint.rgb;
        vGlow = uGlow[ id ];
        vLook = vec4( surf.xy / 255.0, float( packed_ >> 4 ) / 3.0, surf.z / 255.0 );
        vPlace = uv;
        ${vertex}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}\n${pars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat hollow = vAo;\n${color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`)
      .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>\n${normal}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${glow}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n${coat}\n#endif`)
      .replace('#include <lights_fragment_end>', `${mirrored}\n#include <lights_fragment_end>`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= hollow;
        reflectedLight.indirectSpecular *= hollow;
        // Shut lines are narrower than the shadow bias, so the sun is kept out here
        float open = smoothstep( 0.08, 0.5, hollow );
        reflectedLight.directDiffuse *= open * mix( hollow, 1.0, 0.35 );
        reflectedLight.directSpecular *= open * mix( hollow, 1.0, 0.2 );
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect *= hollow;
          clearcoatSpecularDirect *= open * mix( hollow, 1.0, 0.2 );
        #endif`)
      // The sun mirrored in glass or lacquer can pass what a half float holds
      .replace('#include <opaque_fragment>', `${output ?? '#include <opaque_fragment>'}\ngl_FragColor.rgb = clamp( gl_FragColor.rgb, 0.0, 400.0 );`);
    if (output) shader.fragmentShader = shader.fragmentShader.replace('#include <premultiplied_alpha_fragment>', '');
    // The live reflections are dark in the shade of trees and houses. Part of the open sky
    // is always mixed in, so that lacquer and glass keep a horizon line.
    if (uniforms?.uOpenSky) {
      const reflections = THREE.ShaderChunk.envmap_physical_pars_fragment.replace('vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );',
        `vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );
        envMapColor.rgb = mix( envMapColor.rgb, textureLod( uOpenSky, reflectVec, roughnessToMip( roughness ) ).rgb * uOpen, uOpen * 0.30 );`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>', `uniform samplerCube uOpenSky;\nuniform float uOpen;\n${reflections}`);
    }
  };
  material.customProgramCacheKey = () => `car-${key}`;
  return material;
}

// rich: with lacquer on small parts too (high)
export function createMaterials(rig, { rich, tyre, discs, sunward }) {
  const own = { uBones: rig.uniform, uGlow: { value: Array.from({ length: 16 }, () => new THREE.Color(0)) }, uPixel: { value: 0.001 } };
  const edge = { value: new THREE.Color() }, sky = { uOpenSky: { value: null }, uOpen: { value: 1 } }, inside = { value: 0 }, seams = { value: null };
  const std = (o) => new THREE.MeshStandardMaterial(o), phys = (o) => new THREE.MeshPhysicalMaterial(o);
  const LOOK = 'diffuseColor.rgb *= vTint;', ROUGH = 'roughnessFactor = vLook.x;';
  const METAL = 'metalnessFactor = vLook.y;';

  const paint = rigged(phys({ name: 'car-paint', clearcoat: 1, clearcoatRoughness: 0.025 }), 'paint', own, { uEdge: edge, uSeams: seams, ...sky }, {
    pars: `
      uniform vec3 uEdge;
      uniform mat3 normalMatrix;
      uniform sampler2D uSeams;
      vec3 flakeHash( vec3 p ) {
        p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
        p += dot( p, p.yxz + 33.33 );
        return fract( ( p.xxy + p.yxx ) * p.zyx ) * 2.0 - 1.0;
      }`,
    // Shut lines, painted a little wider than the real gaps: these keep a soft shadow at
    // their edges, and from afar the line stays whole where the gap falls between pixels
    color: 'float seam = texture2D( uSeams, vPlace ).r; hollow *= seam; diffuseColor.rgb *= seam;',
    normal: `{
        float px = length( fwidth( vObj ) );
        vec3 tilt = flakeHash( floor( vObj * 1700.0 ) ) * 0.17 * ( 1.0 - smoothstep( 0.0002, 0.0008, px ) );
        tilt += flakeHash( floor( vObj * 420.0 ) + 7.0 ) * 0.03 * ( 1.0 - smoothstep( 0.0008, 0.0030, px ) );
        normal = normalize( normal + normalMatrix * tilt );
        float facing = saturate( dot( nonPerturbedNormal, normalize( vViewPosition ) ) );
        diffuseColor.rgb = mix( uEdge, diffuseColor.rgb, 0.7 + 0.3 * smoothstep( 0.0, 0.7, facing ) );
      }`,
    // The chosen colour stays the strongest one at every angle. Real lacquer turns into a
    // mirror at a flat one, and from the seat the bonnet is nothing but flat: it showed the
    // sky and the houses instead of the paint.
    coat: 'material.clearcoatF90 = 0.42; material.specularF90 = 0.1;',
    // The flakes gather light from all around, so a blue sky must not take the red out of
    // them; and the bright haze at the horizon is held back. Lamps and sun are not affected.
    mirrored: `{
        const vec3 LUMA = vec3( 0.2126, 0.7152, 0.0722 );
        radiance = mix( radiance, vec3( dot( radiance, LUMA ) ), 0.6 ) * 1.35;
        clearcoatRadiance /= 1.0 + 0.35 * dot( clearcoatRadiance, LUMA );
      }`,
  });

  // Everything smooth that is not paint: plastics, metals, cloth, lamps.
  const trim = rigged((rich ? phys : std)({ name: 'car-trim', ...(rich && { clearcoat: 1, clearcoatRoughness: 0.03 }) }), `trim${rich}`, own, { uOpen: sky.uOpen, uSunward: { value: sunward } }, {
    // Lamps never get thinner than a pixel and a half on the screen: they grow along
    // their normals, and dim by as much as they grow
    vertex: `
      float thin = 0.0;
      if ( id > 0 && id < 8 || id > 9 && id < 12 ) {
        thin = clamp( 0.75 * uPixel * length( ( modelViewMatrix * vec4( transformed, 1.0 ) ).xyz ) - 0.0035, 0.0, 0.010 );
        transformed += objectNormal * thin;
        vGlow *= 0.0045 / ( 0.0045 + 0.6 * thin );
      }
      vLook.w = id == ${3} || id == ${10} || id == ${11} ? 1.0 : id == ${MIRROR_ID} ? 2.0 : 0.0;`,
    pars: `uniform vec3 uSunward;\nuniform float uOpen;\n${MIRROR_GLSL}`,
    color: LOOK, rough: ROUGH, coat: 'material.clearcoat = vLook.z;',
    glow: `{
        // The tail bar: brighter towards its ends, with a soft ripple that shows close up
        float fine = 1.0 - smoothstep( 0.15, 0.45, fwidth( vPlace.x ) * 40.0 );
        float bar = ( 1.0 + 0.7 * smoothstep( 0.70, 0.80, vPlace.x ) ) * ( 1.0 - 0.30 * fine * ( 0.5 + 0.5 * cos( vPlace.x * 251.3 ) ) ) * ( 0.72 + 0.28 * sin( 3.1416 * clamp( vPlace.y, 0.0, 1.0 ) ) );
        totalEmissiveRadiance += vGlow * mix( 1.0, bar, min( vLook.w, 1.0 ) );
        if ( vLook.w > 1.5 ) totalEmissiveRadiance += 0.72 * mirrorView( inverseTransformDirection( reflect( - normalize( vViewPosition ), normal ), viewMatrix ), uSunward, uOpen );
      }`,
  });

  const cloth = twill(), size = 1 / 0.0125; // a tile is 12.5 mm, so about 3 mm tows
  const weave = { map: texture(cloth.map, { srgb: true, repeat: size, aniso: 16 }), normalMap: texture(cloth.normal, { repeat: size, aniso: 16 }), normalScale: new THREE.Vector2(0.5, 0.5) };
  const carbon = rigged((rich ? phys : std)({ name: 'car-carbon', ...weave, ...(rich && { clearcoat: 1 }) }), `carbon${rich}`, own, null, {
    rough: ROUGH, coat: 'material.clearcoat = vLook.z; material.clearcoatRoughness = mix( 0.40, 0.045, vLook.z );',
  });

  const rubber = rigged(std({ name: 'car-rubber', map: tyre.color, normalMap: tyre.normal, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.78 }), 'rubber', own, null, {});
  const disc = rigged(std({ name: 'car-disc', map: discs.color, alphaTest: 0.5, metalness: 0.55, roughness: 0.38, emissiveMap: discs.glow, emissive: 0xffffff }), 'disc', own, null, { glow: 'totalEmissiveRadiance *= vGlow;' });

  const holes = texture(honeycomb(), { aniso: 8 });
  holes.repeat.set(1 / 0.016, 1 / 0.0277);
  const mesh = rigged(std({ name: 'car-mesh', color: 0x303338, roughness: 0.48, metalness: 0.75, alphaMap: holes, alphaTest: 0.5, side: THREE.DoubleSide }), 'mesh', own, null, {});

  const decal = rigged(std({ name: 'car-decal', map: new THREE.Texture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'decal', own, null, { color: LOOK, rough: ROUGH });

  // Glass mirrors as strongly as its angle asks for, however clear it is.
  const glass = rigged(std({ name: 'car-glass', roughness: 0.03, transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false }), 'glass', own, { ...sky, uInside: inside }, {
    pars: 'uniform float uInside;', color: LOOK,
    output: `
      float body_ = vLook.w * mix( 1.0, 0.16, uInside );
      // From the seats the screen should all but vanish; what it shows is the dash top
      vec3 mirrored = totalSpecular * mix( 1.0, 0.22, uInside );
      // The dash top shows faintly in the foot of the windscreen
      mirrored += uInside * vec3( 0.024, 0.026, 0.029 ) * uOpen * smoothstep( 1.03, 0.80, vObj.y ) * step( 0.1, vObj.z );
      float seen = max( mirrored.r, max( mirrored.g, mirrored.b ) );
      gl_FragColor = vec4( totalDiffuse * body_ + mirrored, clamp( body_ + 0.5 * seen / ( 1.0 + seen ), 0.0, 1.0 ) );`,
  });
  for (const m of [trim, carbon, decal]) {
    const before = m.onBeforeCompile;
    m.onBeforeCompile = (shader, renderer) => { before(shader, renderer); shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${METAL}`); };
  }

  const all = { paint, trim, carbon, rubber, disc, mesh, decal, glass };
  const lookup = new Map(PAINTS.map((p) => [p.color.toLowerCase(), p]));
  return {
    all, glow: own.uGlow.value, sky, inside, pixel: own.uPixel,
    setPaint(color) {
      const p = lookup.get(String(color).toLowerCase());
      if (!p) return false;
      paint.color.set(p.base);
      edge.value.set(p.edge);
      paint.metalness = p.metal;
      paint.roughness = p.rough;
      return true;
    },
    // The picture of the shut lines, and badges and small print
    wear(lines, print) {
      seams.value?.dispose();
      seams.value = lines;
      decal.map.dispose();
      decal.map = print;
    },
    dispose() {
      for (const m of Object.values(all)) { for (const t of ['map', 'normalMap', 'alphaMap', 'emissiveMap']) m[t]?.dispose(); m.dispose(); }
      seams.value?.dispose();
    },
  };
}

export { canvas, texture };
