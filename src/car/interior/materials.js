import * as THREE from 'three';
import { HULL_GLSL } from './layout.js';
import { createLegends, createTextures, WEAR } from './textures.js';

// Smooth, hard surfaces share one material and carry their number in `bake.w`. From LED on
// it is a shift light.
export const HARD = { alu: 1, matte: 2, gloss: 3, strip: 4 }, LED = 16;
const WHITE = new THREE.Color(0.92, 0.97, 1.05);

// Every lit cabin material shares one shader patch. It reads the baked vertex
// data and masks sun and sky by the window openings, because an environment map
// alone would light the footwells as brightly as the bonnet.
// parts: matrices of the rigid parts (pose.js), numbered by `bake.z`
export function createMaterials(ctx, parts) {
  const tex = createTextures(8);
  const legends = createLegends();
  const uniforms = {
    kzToCar: { value: new THREE.Matrix4() },
    kzSun: { value: new THREE.Vector3(0, 1, 0) },
    kzNight: { value: 0 },
    kzGlow: { value: new THREE.Color(1.0, 0.1, 0.055) },
    kzGlow2: { value: new THREE.Color(0.55, 0.75, 1.0) },
    kzScreen: { value: 0.05 },
    kzBounce: { value: new THREE.Color() },
    uParts: { value: parts },
    uStrip: { value: new THREE.Color() },
    uLeds: { value: Array.from({ length: 24 }, () => new THREE.Color()) },
  };

  // wear: how much of the wrinkles, the tone and the polish of the wear map shows
  const patch = (material, wear, hard = false) => {
    const own = { kzWear: { value: new THREE.Vector3(...wear) }, kzWearMap: { value: tex.wear } };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, own);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 tint;
          attribute vec4 bake;
          uniform mat4 uParts[ ${parts.length} ];
          uniform vec3 uStrip;
          uniform vec3 uLeds[ 24 ];
          varying vec4 vTint;
          varying vec4 vBake;
          varying vec3 vCarPos;
          varying vec2 vWearUv;
          varying vec3 vHard; // roughness, metal, share of the brushed texture
          varying vec3 vOwn;`)
        .replace('#include <beginnormal_vertex>', 'mat4 part = uParts[ int( bake.z * 255.0 + 0.5 ) ];\nvec3 objectNormal = normalize( mat3( part ) * normal );')
        .replace('#include <begin_vertex>', 'vec3 transformed = ( part * vec4( position, 1.0 ) ).xyz;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vTint = vec4(tint.rgb * tint.rgb, tint.a * tint.a);
          vBake = bake * bake;
          vCarPos = transformed;
          vWearUv = uv * ${(1 / WEAR).toFixed(4)};
          int look = int( bake.w * 255.0 + 0.5 );
          vOwn = vec3( 0.0 );
          vHard = look == 1 ? vec3( 0.38, 1.0, 1.0 ) : look == 3 ? vec3( 0.16, 0.0, 0.0 ) : vec3( 0.72, 0.0, 0.0 );
          if ( look == 1 ) vTint.rgb *= vec3( 0.70, 0.69, 0.68 );
          if ( look == 4 ) { vOwn = vTint.rgb * uStrip; vTint.rgb = vec3( 0.0 ); }
          if ( look >= ${LED} ) { vOwn = uLeds[ look - ${LED} ]; vTint.rgb = vec3( 0.012 ); }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform mat4 kzToCar;
          uniform vec3 kzSun, kzGlow, kzGlow2, kzBounce;
          uniform float kzNight, kzScreen;
          varying vec4 vTint;
          varying vec4 vBake;
          varying vec3 vCarPos;
          varying vec2 vWearUv;
          varying vec3 vHard;
          varying vec3 vOwn;
          uniform vec3 kzWear;
          uniform sampler2D kzWearMap;
          ${HULL_GLSL}`)
        .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
          // The car's own cascade is skipped here: the window mask supplies the shape
          // of the sunlight inside the cabin, and the outer cascades say whether a
          // building or the tunnel blocks it.
          float kzStreetShadow() {
            #if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0 && defined( SUN_CASCADE )
              vec3 position = vSunShadowWorldPosition.xyz, normal = normalize( vSunShadowWorldNormal );
              vec2 size = sunLightShadows[ 0 ].shadowMapSize;
              #define shadowMap sunShadowMap[ 0 ]
              float lit = 0.0, rest = 1.0;
              SUN_CASCADE( 1, sunPcf5 )
              SUN_CASCADE( 2, sunPcf3 )
              #undef shadowMap
              return lit + rest;
            #else
              return 1.0;
            #endif
          }`)
        .replace('#include <color_fragment>', '#include <color_fragment>\n vec4 kzWorn = texture2D( kzWearMap, vWearUv );\n diffuseColor.rgb *= vTint.rgb * ( 1.0 + kzWear.y * ( kzWorn.b - 0.5 ) );')
        .replace('#include <roughnessmap_fragment>', hard ? 'float roughnessFactor = vHard.x * mix( 1.0, texture2D( roughnessMap, vRoughnessMapUv ).g, vHard.z );\n diffuseColor.rgb *= mix( 1.0, 1.25 - 0.5 * texture2D( roughnessMap, vRoughnessMapUv ).g, vHard.z );\n roughnessFactor *= 1.0 - kzWear.z * kzWorn.a;' : '#include <roughnessmap_fragment>\n roughnessFactor *= 1.0 - kzWear.z * kzWorn.a;')
        .replace('#include <metalnessmap_fragment>', hard ? 'float metalnessFactor = vHard.y;' : '#include <metalnessmap_fragment>')
        // Wrinkles and grain are one surface: add the slopes, then turn the normal once
        .replace('#include <normal_fragment_maps>', hard ? '#include <normal_fragment_maps>' : `
          vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
          mapN.xy = mapN.xy * normalScale + ( kzWorn.rg - 0.5 ) * kzWear.x;
          normal = normalize( tbn * mapN );`)
        .replace('#include <aomap_fragment>', `
          float kzAO = vTint.a;
          float kzSunVis = kzWindow(vCarPos, kzSun, 0.012);
          float kzStreet = kzStreetShadow();
          kzSunVis *= kzStreet;
          reflectedLight.directDiffuse *= kzSunVis;
          reflectedLight.directSpecular *= kzSunVis;
          // An eye that looks at a sunny street still sees shape and grain in here, a camera
          // would not: by day more light than there is, with softer wells
          reflectedLight.indirectDiffuse *= mix(3.0 * pow(kzAO, 0.8), kzAO, kzNight);
          // Bounced sun arrives from the far side of the cabin and from below, which
          // keeps shape and grain in the shaded trim.
          vec3 kzN = (kzToCar * vec4(inverseTransformDirection(normal, viewMatrix), 0.0)).xyz;
          float kzFace = 0.82 + 0.42 * dot(kzN, normalize(vec3(-kzSun.x, -0.35, -kzSun.z)));
          reflectedLight.indirectDiffuse += material.diffuseContribution * kzBounce * kzFace * (0.6 + 0.4 * kzStreet) * (0.25 + 0.75 * sqrt(kzAO));
          vec3 kzR = (kzToCar * vec4(inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix), 0.0)).xyz;
          float kzSee = kzWindow(vCarPos, kzR, 0.04 + material.roughness * 0.38);
          // What is not window is trim: a little brighter overhead than in the wells.
          float kzRoom = 0.045 + 0.07 * smoothstep(-0.6, 0.9, kzR.y);
          float kzSpec = mix(kzRoom, 1.0, kzSee) * min(1.0, 0.25 + kzAO * 2.2);
          reflectedLight.indirectSpecular *= mix(kzSpec, kzAO, material.roughness * material.roughness * 0.7);
          // Metal shows the lit trim around it, which no environment map knows
          reflectedLight.indirectSpecular += material.specularColorBlended * material.metalness * kzBounce * (0.16 + 0.22 * smoothstep(-0.7, 0.8, kzR.y)) * (0.3 + 0.7 * sqrt(kzAO));
          #ifdef USE_CLEARCOAT
            vec3 kzC = (kzToCar * vec4(inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix), 0.0)).xyz;
            clearcoatSpecularDirect *= kzSunVis;
            clearcoatSpecularIndirect *= mix(0.05, 1.0, kzWindow(vCarPos, kzC, 0.05)) * min(1.0, 0.25 + kzAO * 2.2);
          #endif
          #ifdef USE_SHEEN
            sheenSpecularDirect *= kzSunVis;
            sheenSpecularIndirect *= kzAO;
          #endif
          #ifdef LAMP_LIGHT
            // Street lamps pass over the cabin and reach in through the glass.
            lampOpen = 0.45 * kzWindow(vCarPos, normalize(vec3(0.0, 0.75, 0.65)), 0.2) * kzAO;
          #endif
          totalEmissiveRadiance += vOwn + (diffuseColor.rgb + 0.015) * (vBake.x * kzGlow * kzNight * 2.3 + vBake.y * kzGlow2 * (kzScreen + kzNight * 0.9));`);
    };
    material.customProgramCacheKey = () => `kaze-cabin-${material.type}-${hard}`;
    return material;
  };

  const std = (wear, p) => patch(new THREE.MeshStandardMaterial(p), wear);
  const phy = (wear, p) => patch(new THREE.MeshPhysicalMaterial(p), wear);
  const n = (x) => new THREE.Vector2(x, x);
  const C = (hex) => new THREE.Color(hex);

  const m = {
    leather: std([0.8, 0.10, 0.26], { color: C('#4b4a4a'), roughness: 0.64, normalMap: tex.leatherNormal, roughnessMap: tex.leatherRough, normalScale: n(0.7) }),
    perf: std([0.5, 0.10, 0.2], { color: C('#39383a'), roughness: 0.62, map: tex.perfColor, normalMap: tex.perfNormal, normalScale: n(0.8) }),
    suede: phy([0.7, 0.20, 0], { color: C('#48484d'), roughness: 0.96, map: tex.suedeColor, normalMap: tex.suedeNormal, normalScale: n(0.35), sheen: 1, sheenRoughness: 0.55, sheenColor: C('#5c5c66') }),
    carbon: phy([0, 0.1, 0], { color: new THREE.Color(1.28, 1.22, 1.14), map: tex.carbonColor, normalMap: tex.carbonNormal, normalScale: n(0.5), roughness: 0.42, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 }),
    hard: patch(new THREE.MeshStandardMaterial({ roughnessMap: tex.brushedRough }), [0, 0.16, 0.16], true),
    cloth: phy([1.1, 0.16, 0], { color: C('#ffffff'), roughness: 0.92, map: tex.twillColor, normalMap: tex.twillNormal, normalScale: n(0.55), sheen: 1, sheenRoughness: 0.5, sheenColor: C('#3a3a40') }),
    carpet: std([0.8, 0.26, 0], { color: C('#2e2e32'), roughness: 1, map: tex.carpetColor, normalMap: tex.carpetNormal, normalScale: n(1) }),
  };
  for (const [name, material] of Object.entries(m)) material.name = `cabin-${name}`;

  // Legends are plain emitters; night mode raises them.
  const bright = { value: 0.42 };
  m.legend = new THREE.ShaderMaterial({
    name: 'cabin-legend', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uMap: { value: legends }, uBright: bright, uParts: uniforms.uParts },
    vertexShader: `attribute vec4 tint; attribute vec4 bake; uniform mat4 uParts[ ${parts.length} ]; varying vec2 vUv; varying vec3 vColor;
      void main() { vUv = uv; vColor = tint.rgb * tint.rgb; gl_Position = projectionMatrix * modelViewMatrix * uParts[ int( bake.z * 255.0 + 0.5 ) ] * vec4( position, 1.0 ); }`,
    fragmentShader: `uniform sampler2D uMap; uniform float uBright; varying vec2 vUv; varying vec3 vColor;
      void main() { gl_FragColor = vec4( vColor * ( texture2D( uMap, vUv ).r * uBright ), 1.0 ); }`,
  });

  const inv = new THREE.Quaternion();
  return {
    all: m,
    uniforms,
    legends,
    // Call when the car or the backlighting moved.
    update(object3d, night) {
      uniforms.kzToCar.value.copy(object3d.matrixWorld).invert();
      object3d.getWorldQuaternion(inv).invert();
      uniforms.kzSun.value.copy(ctx.sun.direction).applyQuaternion(inv);
      uniforms.kzNight.value = night;
      // Sunlight that has already bounced once inside the cabin.
      uniforms.kzBounce.value.copy(ctx.sun.color).lerp(WHITE, 0.55).multiplyScalar(0.56 * ctx.sun.intensity * (ctx.scene.environmentIntensity ?? 1));
      bright.value = 0.42 + night * 0.75;
      uniforms.uStrip.value.setRGB(0.22 + night * 2.6, 0.02 + night * 0.2, 0.012 + night * 0.11);
    },
    dispose() {
      tex.dispose();
      legends.dispose();
      Object.values(m).forEach((x) => x.dispose());
    },
  };
}
