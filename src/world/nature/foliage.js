// One lighting model and one wind for every plant: Lambert with the scene's own sun,
// shadow and sky light, light that wraps round a crown, and sun shining through leaves.
import * as THREE from 'three';

export function createFoliage({ leaves, impostors, sun, tiles, glow }) {
  const uniforms = {
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector4(0.86, -0.51, 1, 0) }, // blowing towards xz, strength
    uSun: { value: sun.direction.clone().normalize() },
    // Tree detail gone at x..y, simple trees dissolve into cards at z..w (metres).
    uRange: { value: new THREE.Vector4(12, 30, 80, 98) },
    uFar: { value: new THREE.Vector2(430, 520) },
    uSmall: { value: new THREE.Vector2(55, 95) },
    // Air pushed aside by the car: xyz and strength, newest first.
    uWake: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, -1e4, 0, 0)) },
  };

  const WIND = /* glsl */`
    uniform float uTime;
    uniform vec4 uWind;
    uniform vec3 uSun;
    // Slow fronts of wind crossing the hills, 0..1.
    float gust(vec2 p) {
      float along = dot(p, uWind.xy), across = dot(p, vec2(-uWind.y, uWind.x));
      float g = sin(along * 0.052 - uTime * 0.95 + 1.6 * sin(across * 0.031 + uTime * 0.17));
      return clamp(0.5 + 0.34 * g + 0.2 * sin(along * 0.17 - uTime * 2.1 + across * 0.05), 0.0, 1.0);
    }
    // Lean of a tree at relative height h, for a crown top moving by metres.
    vec2 lean(vec2 root, float h, float top) {
      float g = gust(root), k = h * h * top * uWind.z;
      float own = sin(uTime * 1.35 + root.x * 0.7 + root.y * 1.1);
      return (uWind.xy * (0.15 + 0.85 * g) + vec2(-uWind.y, uWind.x) * own * 0.22) * k;
    }`;

  const LIGHT_PARS = /* glsl */`
    varying vec3 vViewPosition;
    varying vec4 vPlant;   // ambient light left, sun left, light through the leaf, gloss
    varying vec3 vTint;
    float leafMask, leafGlow;
    struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
    void RE_Direct_Leaf(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal,
        const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight) {
      vec3 light = directLight.color * vPlant.y;
      float ndl = dot(geometryNormal, directLight.direction), soft = 0.3 * leafMask;
      float lit = saturate((ndl + soft) / (1.0 + soft));
      // Leaves between the eye and the sun light up yellow-green.
      float towards = saturate(-dot(geometryViewDir, directLight.direction));
      float glow = towards * towards; glow = 0.25 * glow + 0.9 * glow * glow * towards;
      // Where the crown curves away from the eye it is thin, and more of that light comes
      // through: against the sun every bough has a bright rim round a darker middle.
      float rim = 1.0 - abs(dot(geometryNormal, geometryViewDir));
      float through = leafGlow * leafMask * (0.12 + 0.42 * saturate(0.3 - ndl) + glow * (0.4 + 2.1 * rim * rim));
      reflectedLight.directDiffuse += light * RECIPROCAL_PI * (material.diffuseColor * lit + material.diffuseColor * (leafGlow > 1.0 ? vec3(1.05, 1.0, 0.86) : vec3(1.3, 1.22, 0.55)) * through);
      vec3 half3 = directLight.direction + geometryViewDir;
      float s = saturate(dot(geometryNormal, half3 / max(length(half3), 1e-3)));
      s *= s; s *= s; s *= s;
      // ... and along that rim the leaves glint, as wet or waxy things do against the light.
      reflectedLight.directDiffuse += light * (leafMask * (vPlant.w * s * s * lit + 0.045 * leafGlow * glow * rim * rim * rim));
    }
    void RE_IndirectDiffuse_Leaf(const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal,
        const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight) {
      reflectedLight.indirectDiffuse += irradiance * RECIPROCAL_PI * material.diffuseColor * vPlant.x;
    }
    #define RE_Direct RE_Direct_Leaf
    #define RE_IndirectDiffuse RE_IndirectDiffuse_Leaf
`;

  const TINT = /* glsl */`
    // 0..1 from cool deep green to warm and dry.
    vec3 tintOf(float t) { return mix(vec3(0.82, 0.92, 0.92), vec3(1.16, 1.06, 0.84), t) * (0.88 + 0.24 * fract(t * 7.31)); }`;

  // Trees and small plants are placed in world space by their own attributes, so the
  // meshes stay at the origin.
  function lit(key, map, { pre = false, vertexPars, vertexMain, normalMain = '', fragmentPars = '', fragmentMap = '', normal = '', alphaTest = 0.5, extra = {} }) {
    const material = new THREE.MeshLambertMaterial({ map, alphaTest, side: THREE.DoubleSide, alphaToCoverage: true });
    material.name = key;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, extra);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${WIND}\n${TINT}\nvarying vec4 vPlant;\nvarying vec3 vTint;\ninvariant gl_Position;\n${vertexPars}`)
        .replace('#include <uv_vertex>', vertexMain)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = plantNormal;')
        .replace('#include <begin_vertex>', 'vec3 transformed = plantAt;')
        // Read the shadow a little towards the sun, so a crown does not speckle itself.
        .replace('#include <shadowmap_vertex>', `#include <shadowmap_vertex>
          #if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
            vSunShadowWorldPosition.xyz += uSun * plantLift;
          #endif`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <lights_lambert_pars_fragment>', LIGHT_PARS + fragmentPars)
        .replace('#include <map_fragment>', fragmentMap || 'diffuseColor = texture2D(map, vMapUv);')
        .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n' + (pre ? 'gl_FragColor = vec4(1.0, 1.0, 1.0, diffuseColor.a); return;\n' : '') + 'diffuseColor.rgb *= vTint; leafMask = 1.0; leafGlow = vPlant.z;')
        // No flipping on back faces: these normals describe the crown, not the card.
        .replace('#include <normal_fragment_begin>', `float faceDirection = 1.0;
          vec3 normal = vNormal / max(length(vNormal), 1e-4);
          vec3 nonPerturbedNormal = normal;`)
        .replace('#include <normal_fragment_maps>', normal);
    };
    material.customProgramCacheKey = () => `nature-${key}-${pre}`;
    if (pre) material.colorWrite = false;
    return material;
  }

  const TREE_PARS = /* glsl */`
    attribute vec3 offset;
    attribute vec4 misc;    // how it changes with distance, flutter, openness, light through
    attribute vec4 rootAt;  // xyz, size
    attribute vec4 trait;   // yaw, stretch, tint + 2 * crowding, variant
    uniform vec4 uRange;
    varying float vNear;`;
  const treeParts = {
    extra: { leafNormals: { value: leaves.normalMap } },
    vertexPars: TREE_PARS,
    vertexMain: /* glsl */`
      vMapUv = uv;
      // Inside a wood the trees hide each other, so they are simplified sooner.
      float away = distance(cameraPosition, rootAt.xyz) * (trait.z > 13.5 ? 1.5 : 1.0);
      float simpler = smoothstep(uRange.x, uRange.y, away);
      float fade = smoothstep(uRange.z, uRange.w, away);
      vNear = 1.0 - simpler;
      float grow = misc.x * 2.0 - 1.0;
      // Handing over to the picture: it already stands inside the crown while the sprays
      // vanish one after another, each in its own time. Nothing is dotted out.
      float turnOf = fract(dot(position, vec3(12.99, 7.82, 3.77))) * 0.75;
      float left = misc.w > 0.02 ? 1.0 - smoothstep(turnOf, turnOf + 0.25, fade) : 1.0 - step(0.98, fade);
      vec3 plantAt = position + offset * (max(0.0, 1.0 + grow * simpler) * left);
      float size = rootAt.w, tall = plantAt.y * trait.y * size;
      float yc = cos(trait.x), ys = sin(trait.x);
      mat2 turn = mat2(yc, -ys, ys, yc);
      plantAt.xz = turn * plantAt.xz;
      vec3 plantNormal = vec3(normal.x, normal.y, normal.z);
      plantNormal.xz = turn * plantNormal.xz;
      plantAt *= vec3(size, size * trait.y, size);
      // Leaves tremble on their own; the whole tree leans with the gusts.
      float phase = dot(position, vec3(1.7, 2.3, 1.1)) + trait.x * 5.0;
      float leafy = step(0.02, misc.w), flutter = misc.y * leafy * vNear * uWind.z * (0.25 + 0.75 * gust(rootAt.xz + plantAt.xz));
      plantAt += vec3(sin(uTime * 3.1 + phase), 0.7 * sin(uTime * 3.7 + phase * 1.3), cos(uTime * 2.7 + phase)) * (0.045 * flutter);
      plantAt.xz += lean(rootAt.xz, clamp(tall / 14.0, 0.0, 1.3), 0.34);
      plantAt += rootAt.xyz;
      float crowd = floor(trait.z * 0.5) / 7.0, tone = trait.z - 2.0 * floor(trait.z * 0.5);
      float depth = mix(1.0, smoothstep(-1.0, 9.0, tall), crowd);
      vPlant = vec4(sqrt(misc.z) * (0.56 + 0.44 * depth), 0.2 + 0.8 * depth, misc.w * misc.z, misc.w > 0.02 ? 0.02 : 0.0);
      // Direct sun also dims in the folds of the crown.
      vPlant.y *= 0.35 + 0.65 * misc.z;
      vTint = leafy > 0.5 ? tintOf(tone) : mix(vec3(0.9, 0.95, 1.0), vec3(1.75, 1.05, 0.72), misc.y) * (0.85 + 0.3 * tone);
      float plantLift = 1.2;`,
    fragmentPars: /* glsl */`
      uniform sampler2D leafNormals;
      varying float vNear;`,
    fragmentMap: /* glsl */`
      diffuseColor = texture2D(map, vMapUv, -0.7);
      if (vPlant.z > 0.0) {
        // A card seen edge-on would be a hard sliver: let it go.
        vec3 flat3 = cross(dFdx(vViewPosition), dFdy(vViewPosition));
        diffuseColor.a *= smoothstep(0.06, 0.34, abs(dot(flat3, vViewPosition)) / max(length(flat3) * length(vViewPosition), 1e-9));
      } else diffuseColor.a = 1.0;`,
    normal: /* glsl */`
      if (vNear > 0.02) {
        // The painted leaves tilt the light a little when seen close to.
        vec4 tilt = texture2D(leafNormals, vMapUv);
        leafMask = tilt.a;
        vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition);
        vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv);
        vec3 T = px * uy.y - py * ux.y, B = py * ux.x - px * uy.x;
        float flip = ux.x * uy.y - ux.y * uy.x < 0.0 ? -1.0 : 1.0;
        T *= flip / max(length(T), 1e-6); B *= flip / max(length(B), 1e-6);
        vec2 slope = tilt.xy * 2.0 - 1.0;
        normal += (T * slope.x + B * slope.y) * (-0.75 * vNear);
        normal /= max(length(normal), 1e-4);
      } else leafMask = vPlant.z > 0.0 ? 1.0 : 0.0;`,
  };
  // Leaves cover each other many times over: their depth goes in first, so that only
  // the front one is lit.
  const treeDepth = lit('tree-depth', leaves.map, { ...treeParts, pre: true });
  const tree = lit('tree', leaves.map, treeParts);
  const low = tree.clone(); // the same without a depth pass before it
  low.onBeforeCompile = tree.onBeforeCompile; low.customProgramCacheKey = tree.customProgramCacheKey;
  tree.depthFunc = THREE.EqualDepth;
  tree.depthWrite = false;

  // Far trees: one card each, turned to the eye, showing the picture taken from the
  // nearest of eight sides and two heights.
  const CARD_PARS = /* glsl */`
    attribute vec4 rootAt;
    attribute vec4 trait;
    uniform vec4 uRange;
    uniform vec2 uFar;
    uniform vec4 uCell[${impostors.variants}];   // atlas corner of the first picture, picture size
    uniform vec4 uBox[${impostors.variants}];    // half width, half height, middle height
    varying vec4 vPick;     // two atlas places
    varying vec3 vBlend;    // share of the second picture, dissolve, row
    varying vec2 vTurn;
    void lookUp(vec3 view, vec2 corner, out vec3 at, out vec3 side, out vec3 up, vec3 root, vec4 box, vec4 cell, float yaw) {
      float flatLen = max(length(view.xz), 1e-4);
      side = vec3(view.z, 0.0, -view.x) / flatLen;
      float high = smoothstep(0.30, 0.42, view.y);
      vec3 steep = vec3(-view.x * view.y / flatLen, flatLen, -view.z * view.y / flatLen);
      up = mix(vec3(0.0, 1.0, 0.0), steep, high);
      float az = (atan(view.x, view.z) - yaw) * ${(8 / (Math.PI * 2)).toFixed(6)};
      float i = floor(az), f = smoothstep(0.32, 0.68, az - i);
      vec2 q = (corner * 0.5 + 0.5) * cell.zw * vec2(0.98, 0.98) + cell.zw * 0.01;
      float row = high > 0.5 ? 1.0 : 0.0;
      vPick.xy = cell.xy + q + vec2(mod(i, 8.0), row) * cell.zw;
      vPick.zw = cell.xy + q + vec2(mod(i + 1.0, 8.0), row) * cell.zw;
      vBlend.x = f;
      at = root;
    }`;
  const cardUniforms = { uCell: { value: impostors.cells }, uBox: { value: impostors.boxes } };
  const PICK = /* glsl */`
    diffuseColor = texture2D(map, vPick.xy);
    if (vBlend.x > 0.02) {
      vec4 other = texture2D(map, vPick.zw);
      float w = vBlend.x * other.a, v = (1.0 - vBlend.x) * diffuseColor.a;
      diffuseColor = vec4((diffuseColor.rgb * v + other.rgb * w) / max(v + w, 1e-3), v + w);
    }`;
  const card = lit('far-tree', impostors.map, {
    extra: { ...cardUniforms, cardNormals: { value: impostors.normalMap } },
    vertexPars: CARD_PARS,
    vertexMain: /* glsl */`
      vMapUv = uv;
      int kind = int(trait.w + 0.5);
      vec4 box = uBox[kind], cell = uCell[kind];
      float size = rootAt.w, tallness = trait.y * size;
      vec3 mid = rootAt.xyz + vec3(0.0, box.z * tallness, 0.0), view = cameraPosition - mid;
      float away = max(length(view), 1e-3);
      view /= away;
      // The far edge of the planted woods sinks into the canopy instead of ending.
      float sink = 1.0 - smoothstep(uFar.x, uFar.y, away);
      vec3 plantAt, side, up;
      lookUp(view, position.xy, plantAt, side, up, rootAt.xyz, box, cell, trait.x);
      vec3 across = side * (position.x * box.x * size * sink);
      plantAt = mid - vec3(0.0, box.z * tallness * (1.0 - sink), 0.0) + across + up * (position.y * box.y * tallness * sink);
      float h = clamp((plantAt.y - rootAt.y) / 14.0, 0.0, 1.3);
      plantAt.xz += lean(rootAt.xz, h, 0.34);
      // It appears inside the crown of the modelled tree and comes to the front of it
      // as that one goes.
      float come = smoothstep(uRange.z - 1.0, uRange.w, distance(cameraPosition, rootAt.xyz) * (trait.z > 13.5 ? 1.5 : 1.0));
      plantAt += view * (min(box.x * size * 0.55, away * 0.3) * smoothstep(0.7, 1.0, come));
      plantAt = mix(mid, plantAt, 0.8 + 0.2 * smoothstep(0.0, 0.4, come));
      vBlend.y = 0.0;
      vTurn = vec2(cos(trait.x), sin(trait.x));
      vec3 plantNormal = view;
      float crowd = floor(trait.z * 0.5) / 7.0, tone = trait.z - 2.0 * floor(trait.z * 0.5);
      float depth = mix(1.0, smoothstep(-1.0, 9.0, plantAt.y - rootAt.y), crowd);
      vPlant = vec4(1.1 * (0.56 + 0.44 * depth), 0.2 + 0.8 * depth, 0.5, 0.012);
      vTint = tintOf(tone);
      // A flat card would cut through the shadow of its own tree: ask for the shadow at the
      // stem instead, wherever along the light the card has moved to.
      vec2 off = plantAt.xz - rootAt.xz;
      float plantLift = 1.2 - dot(off, uSun.xz) / max(dot(uSun.xz, uSun.xz), 0.25);`,
    fragmentPars: 'uniform sampler2D cardNormals; varying vec4 vPick; varying vec3 vBlend; varying vec2 vTurn;',
    fragmentMap: PICK,
    normal: /* glsl */`
      vec4 seen = texture2D(cardNormals, vBlend.x > 0.5 ? vPick.zw : vPick.xy);
      vec3 n0 = seen.xyz * 2.0 - 1.0;
      n0 = vec3(vTurn.x * n0.x + vTurn.y * n0.z, n0.y, -vTurn.y * n0.x + vTurn.x * n0.z);
      normal = (viewMatrix * vec4(n0, 0.0)).xyz;
      normal /= max(length(normal), 1e-4);
      leafMask = smoothstep(0.1, 0.45, seen.a);
      leafGlow = max(0.0, seen.a * 2.0 - 1.0);`,
  });

  // Shadows: the same picture, taken from the sun's side.
  const shade = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  shade.name = 'tree-shadow';
  shade.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, cardUniforms, { cardMap: { value: impostors.map } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND}\n${CARD_PARS}\nvarying vec4 vSpot;`)
      .replace('#include <begin_vertex>', /* glsl */`
        int kind = int(trait.w + 0.5);
        vec4 box = uBox[kind], cell = uCell[kind];
        float size = rootAt.w, tallness = trait.y * size;
        vec3 transformed, side, up;
        lookUp(uSun, position.xy, transformed, side, up, rootAt.xyz, box, cell, trait.x);
        up = vec3(0.0, 1.0, 0.0);
        float y = max(0.0, box.z + position.y * box.y) * tallness;
        transformed += side * (position.x * box.x * size) + up * y;
        transformed.xz += lean(rootAt.xz, clamp(y / 14.0, 0.0, 1.3), 0.34);
        // Pushed back along the light: the shadow falls in the same place, but the
        // crown that casts it stays in the sun.
        transformed -= uSun * (box.x * size * 1.1 * smoothstep(0.0, 3.0, y));
        vSpot = vec4(position.x * box.x * size + trait.x * 9.0, y, smoothstep(1.5, 4.0, y), -1.0);
        // Where across the light it stands, for trees inside a wood.
        if (floor(trait.z * 0.5) > 2.5) vSpot.w = 1000.0 + dot(transformed.xz, vec2(-uSun.z, uSun.x)) / (max(length(uSun.xz), 0.05) * 10.0);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D cardMap; varying vec4 vPick; varying vec3 vBlend; varying vec4 vSpot;')
      .replace('#include <map_fragment>', /* glsl */`
        if (texture2D(cardMap, vBlend.x > 0.5 ? vPick.zw : vPick.xy).a < 0.45) discard;
        // Gaps between the boughs, finer than the picture holds: flecks of sun on the road.
        vec2 q = vSpot.xy + 0.5 * sin(vSpot.yx * 2.3 + 1.0);
        if (sin(q.x * 4.1) * sin(q.y * 4.7) * vSpot.z > 0.5) discard;
        // A closed wood would let nothing through at all. Every ten metres or so all its trees
        // leave a narrow lane to the light, so that trunks, ferns and the road get their bars.
        float lane = floor(vSpot.w);
        if (vSpot.w > 0.0 && abs(vSpot.w - lane - 0.5 - 0.3 * sin(lane * 2.4)) < 0.13 + 0.06 * sin(lane * 5.3)) discard;`);
  };
  shade.customProgramCacheKey = () => 'nature-shade';

  // Grass, ferns, flowers, reeds: crossed cards that curl over; ivy: one card hanging down.
  const small = lit('undergrowth', leaves.map, {
    extra: { uTile: { value: tiles }, uGlow: { value: glow } },
    vertexPars: /* glsl */`
      attribute vec2 blade;     // outward direction of this card
      attribute vec4 rootAt;    // xyz, yaw
      attribute vec4 trait;     // width, height, lean (below 0: hangs, -1 - rise of the wall top), tile + tint
      uniform vec4 uTile[${tiles.length}];
      uniform float uGlow[${tiles.length}];
      uniform vec2 uSmall;
      uniform vec4 uWake[4];`,
    vertexMain: /* glsl */`
      float away = distance(cameraPosition, rootAt.xyz), tone = fract(trait.w);
      vec4 tile = uTile[int(trait.w)];
      vMapUv = tile.xy + uv * tile.zw;
      // Short plants go first, each at its own distance.
      float reach = mix(uSmall.x, uSmall.y, clamp(trait.y * 0.6, 0.0, 1.0)) * (0.7 + 0.3 * fract(rootAt.x * 7.13 + rootAt.z * 3.7));
      float seen = 1.0 - smoothstep(reach * 0.72, reach, away), h = position.y;
      float yc = cos(rootAt.w), ys = sin(rootAt.w), g = gust(rootAt.xz);
      vec2 out2 = mat2(yc, ys, -ys, yc) * blade, across = vec2(-out2.y, out2.x);
      vec3 plantAt = vec3(0.0), plantNormal;
      if (trait.z < 0.0) {
        // The top strip lies back over the wall top, the rest hangs.
        float back = smoothstep(0.82, 1.0, h), down = max(0.0, 0.82 - h) / 0.82 * trait.y;
        float swing = 0.03 * sin(uTime * 2.3 + rootAt.x + position.x) * g * (1.0 - h);
        plantAt = vec3(across.x, 0.0, across.y) * (position.x * trait.x * 0.5) + vec3(out2.x, 0.0, out2.y) * (0.05 + 0.09 * sin(h * 3.1416) + swing - 0.5 * back);
        plantAt.y = 0.05 + 0.03 * sin(back * 3.1416) - down;
        plantAt.y -= position.x * trait.x * 0.5 * (trait.z + 1.0);
        plantAt *= vec3(1.0, seen, 1.0);
        plantNormal = normalize(vec3(out2.x * (1.0 - 0.8 * back), 0.45 * h + back, out2.y * (1.0 - 0.8 * back)));
        vPlant = vec4(0.55 + 0.45 * h, 0.6 + 0.4 * h, 0.25, 0.0);
      } else {
        plantAt.xz = across * (position.x * trait.x * 0.5) + out2 * (trait.z * trait.y * h * (0.3 + 0.55 * h));
        plantAt.y = trait.y * h * (1.0 - 0.3 * trait.z * h);
        float bendy = h * h * min(trait.y, 2.0);
        vec2 push = uWind.xy * uWind.z * (0.05 + 0.2 * g + 0.05 * sin(uTime * 4.3 + rootAt.x * 3.0 + rootAt.z * 2.0));
        // Air thrown aside by the car. The strongest spot counts, not the sum, so
        // nothing jumps when the trail moves on by one.
        vec3 blown = vec3(0.0);
        float most = 0.0;
        for (int i = 0; i < 4; i++) {
          vec3 d = rootAt.xyz - uWake[i].xyz;
          float r2 = dot(d, d), k = uWake[i].w * exp(-r2 * 0.028);
          blown += vec3(d.xz / sqrt(r2 + 0.5), 1.0) * k;
          most = max(most, k);
        }
        push += (blown.xy / (blown.z + 1e-4) * 0.6 + vec2(sin(uTime * 17.0 + rootAt.x * 5.0), cos(uTime * 19.0 + rootAt.z * 5.0)) * 0.4) * most;
        plantAt.xz += push * bendy;
        plantAt.y -= dot(push, push) * 0.35 * bendy;
        plantAt *= seen;
        plantNormal = normalize(vec3(out2.x * 0.45, 1.0, out2.y * 0.45));
        float shine = uGlow[int(trait.w)];
        vPlant = vec4(0.42 + 0.58 * h, 0.35 + 0.65 * h, mix(0.6, shine, smoothstep(0.45, 0.75, h)), 0.0);
      }
      plantAt += rootAt.xyz;
      vTint = tintOf(tone);
      float plantLift = 0.12;`,
    alphaTest: 0.38,
  });

  const litter = new THREE.MeshLambertMaterial({ map: leaves.map, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  litter.name = 'fallen-leaves';

  return {
    uniforms, tree, treeDepth, low, card, shade, small, litter,
    dispose() { for (const m of [tree, treeDepth, low, card, shade, small, litter]) m.dispose(); },
  };
}
