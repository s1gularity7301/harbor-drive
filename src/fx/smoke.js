import * as THREE from 'three';
import { preparePuffs, PUFF_AGES, PUFF_VARIANTS } from './puffs.js';
import { atmosphereGLSL } from './atmosphere.js';
import { glslVec3, landLike, now, skyLike } from '../core/daytime.js';
import { LAMP_GLSL, lampUniforms } from './lamps.js';
import { lightUniforms } from './lite.js';
import { sunSpriteGLSL } from './shadows.js';
import { clamp, rng, saturate } from '../core/math.js';

const CAPACITY = 1024;
const STRIDE = 16;
// Coarse density grid around the plume, for its shadow on itself.
const GX = 36, GY = 12, GZ = 36, CELL = 0.8;
const WHITE = new THREE.Color(1, 1, 1);
const FREE = 0xffffffff;
// The plume's shadow on the ground, in cells of the same size.
const SHADE = 48;

// Tyre smoke, dust and spray of loose ground. The motion runs on the CPU, where
// it can see the ground and be sorted; the picture is one instanced draw.
export function createSmoke(ctx) {
  const { renderer, sun, scene, quality, camera } = ctx;
  // Weak machines: a few puffs, one lookup each, lit at their corners.
  const weak = quality.detail < 2, cheapest = quality.detail === 0;
  const cap = cheapest ? 22 : weak ? 90 : Math.min(CAPACITY - 1, Math.round(720 * quality.smoke));
  const { atlas, paint } = preparePuffs(renderer, cheapest ? { tile: 96, volume: 32, steps: 18, light: 4 } : weak ? { tile: 128, volume: 40, steps: 28, light: 5 } : {});
  const sky = ctx.modules?.sky, shaded = sky && sunSpriteGLSL(quality);
  const random = rng(4242);

  const px = new Float32Array(CAPACITY), py = new Float32Array(CAPACITY), pz = new Float32Array(CAPACITY);
  const vx = new Float32Array(CAPACITY), vy = new Float32Array(CAPACITY), vz = new Float32Array(CAPACITY);
  const age = new Float32Array(CAPACITY), life = new Float32Array(CAPACITY);
  const size0 = new Float32Array(CAPACITY), size1 = new Float32Array(CAPACITY);
  const rot = new Float32Array(CAPACITY), spin = new Float32Array(CAPACITY);
  const alpha = new Float32Array(CAPACITY), floor = new Float32Array(CAPACITY);
  const heavy = new Float32Array(CAPACITY), variant = new Uint8Array(CAPACITY), kind = new Uint8Array(CAPACITY);
  const sunShade = new Float32Array(CAPACITY), skyShade = new Float32Array(CAPACITY);
  const grid = new Float32Array(GX * GY * GZ);
  const keys = new Uint32Array(CAPACITY).fill(FREE);
  const shadeData = new Uint8Array(SHADE * SHADE).fill(255);
  const shadeTexture = new THREE.DataTexture(shadeData, SHADE, SHADE, THREE.RedFormat, THREE.UnsignedByteType);
  shadeTexture.minFilter = shadeTexture.magFilter = THREE.LinearFilter;
  shadeTexture.name = 'smokeShade';
  // x, z of the corner, 1 / span, height of the ground it lies on.
  const shadeBox = new THREE.Vector4(0, 0, 1 / (SHADE * CELL), 0);
  let cursor = 0, live = 0, time = 0, painted = false;
  let alive = 0; // puffs there are; `live`: those this camera may see

  const data = new Float32Array(CAPACITY * STRIDE);
  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE);
  buffer.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('iPos', new THREE.InterleavedBufferAttribute(buffer, 4, 0));
  geometry.setAttribute('iLook', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
  geometry.setAttribute('iTint', new THREE.InterleavedBufferAttribute(buffer, 4, 8));
  geometry.setAttribute('iShade', new THREE.InterleavedBufferAttribute(buffer, 4, 12));
  geometry.instanceCount = 0;

  const material = weak ? plainPuffs(atlas.textures[0], sun, cheapest) : new THREE.ShaderMaterial({
    name: 'smoke',
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    toneMapped: true,
    defines: shaded ? { SUN_SHADOW: 1 } : {},
    uniforms: {
      tA: { value: atlas.textures[0] }, tB: { value: atlas.textures[1] },
      tDepth: { value: null },
      uNearFar: { value: new THREE.Vector2() },
      uSun: { value: new THREE.Color() },
      uHaze: { value: scene.fog?.density ?? now.haze },
      uAmbient: { value: 1 },
      ...(now.lamps ? lampUniforms : {}),
      ...(shaded ? sky.shared.shadow : {}),
    },
    vertexShader: /* glsl */`
      attribute vec4 iPos, iLook, iTint, iShade;
      varying vec2 vShade;
      varying vec2 vLocal;
      varying vec4 vTiles;
      varying float vBlend, vAlpha, vViewZ, vSize;
      #ifndef SOFT
      varying float vAbove;
      #endif
      varying vec3 vLight, vTint, vRay;
      varying vec3 vSunny;
      ${now.lamps ? `varying vec3 vLamps;\n${LAMP_GLSL}` : ''}
      ${atmosphereGLSL(sun.direction)}
      #ifdef SUN_SHADOW
      ${shaded?.vertex ?? ''}
      #endif
      void main() {
        vec3 center = iPos.xyz;
        float size = iPos.w;
        vec4 mv = viewMatrix * vec4(center, 1.0);
        float dist = -mv.z;
        float c = cos(iLook.x), s = sin(iLook.x);
        vec2 q = mat2(c, s, -s, c) * position.xy;
        mv.xy += q * size;
        gl_Position = projectionMatrix * mv;
        #ifndef SOFT
          // Without the scene depth, at least melt into the ground under the puff.
          vAbove = (center.y + (viewMatrix[1][0] * q.x + viewMatrix[1][1] * q.y) * size - iTint.w) / size;
        #endif
        vViewZ = mv.z;
        vSize = size;
        vLocal = position.xy;
        // Clear of the lens, and never a sheet across the whole screen.
        vAlpha = iLook.y * smoothstep(1.0, 4.2, dist) * (1.0 - 0.9 * smoothstep(0.45, 1.3, size / max(dist, 0.1)));
        if (vAlpha < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        float row = clamp(iLook.z, 0.0, 0.999) * ${(PUFF_AGES - 1).toFixed(1)};
        vec2 tile = vec2(1.0 / ${PUFF_VARIANTS.toFixed(1)}, 1.0 / ${PUFF_AGES.toFixed(1)});
        vTiles = vec4(vec2(iLook.w, floor(row)) * tile, vec2(iLook.w, floor(row) + 1.0) * tile);
        vBlend = fract(row);
        // Sun direction in the sprite's own turned frame.
        vec3 l = (viewMatrix * vec4(ATM_SUN, 0.0)).xyz;
        vLight = vec3(mat2(c, -s, s, c) * l.xy, l.z);
        vTint = iTint.rgb;
        vShade = iShade.xy;
        vRay = center - cameraPosition;
        ${now.lamps ? 'vec3 lampShine, lampEye = -normalize(vRay);\nvLamps = 0.8 * lampLight(center, normalize(lampEye + vec3(0.0, 0.6, 0.0)), lampEye, 1.0, lampShine);' : ''}
        #ifdef SUN_SHADOW
          vec3 corner = center + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * q.x
            + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * q.y) * size * 0.55;
          corner.y = max(corner.y, iTint.w + 0.15);
          vSunny = sunCoord(center, corner, size);
        #else
          vSunny = vec3(0.0);
        #endif
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vLocal;
      varying vec4 vTiles;
      varying float vBlend, vAlpha, vViewZ, vSize;
      #ifndef SOFT
      varying float vAbove;
      #endif
      varying vec3 vLight, vTint, vRay;
      varying vec3 vSunny;
      ${now.lamps ? 'varying vec3 vLamps;' : ''}
      varying vec2 vShade;
      #ifdef SUN_SHADOW
      ${shaded?.fragment ?? ''}
      #endif
      uniform sampler2D tA, tB, tDepth;
      uniform vec2 uNearFar;
      uniform vec3 uSun;
      uniform float uHaze, uAmbient;
      ${atmosphereGLSL(sun.direction)}
      void main() {
        vec2 uv = (vLocal * 0.49 + 0.5) * vec2(${(1 / PUFF_VARIANTS).toFixed(6)}, ${(1 / PUFF_AGES).toFixed(6)});
        vec4 a = mix(texture2D(tA, vTiles.xy + uv), texture2D(tA, vTiles.zw + uv), vBlend);
        float alpha = a.a * vAlpha;
        if (alpha < 0.004) discard;
        vec4 b = mix(texture2D(tB, vTiles.xy + uv), texture2D(tB, vTiles.zw + uv), vBlend);
        #ifdef SOFT
          float z = texelFetch(tDepth, ivec2(gl_FragCoord.xy * SOFT), 0).r * 2.0 - 1.0;
          float sceneZ = 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x));
          // The puff's own bulge decides where it meets a surface, not a flat card.
          float mine = -vViewZ - (b.a - 0.5) * vSize * 0.9;
          alpha *= smoothstep(0.0, 1.0, (sceneZ - mine) / (vSize * 0.55));
        #else
          alpha *= smoothstep(0.02, 0.50, vAbove);
        #endif
        if (alpha < 0.004) discard;
        vec3 l2 = vLight * vLight;
        float sun = (vLight.x > 0.0 ? a.r : a.g) * l2.x + (vLight.y > 0.0 ? a.b : b.r) * l2.y
          + (vLight.z > 0.0 ? b.g : b.b) * l2.z;
        // Smoke scatters forward: brighter looking into the sun, thin edges most of all.
        float back = max(-vLight.z, 0.0);
        sun = sun * sun * (1.35 - 0.35 * sun);
        sun *= 1.0 + back * back * (0.10 + 0.95 * (1.0 - a.a));
        float mean = (a.r + a.g + a.b + b.r + b.g) * 0.2;
        vec3 sky = ${glslVec3(skyLike([0.25, 0.30, 0.38]))} * a.b + ${glslVec3(landLike([0.08, 0.075, 0.068]))} * b.r + ${glslVec3(skyLike([0.13, 0.15, 0.18]))} * mean;
        #ifdef SUN_SHADOW
          sun *= sunVisibility(vSunny);
        #endif
        vec3 col = vTint * (uSun * sun * vShade.x * 0.68 + sky * uAmbient * vShade.y${now.lamps ? ' + vLamps * (0.45 + 0.55 * mean)' : ''});
        float dist = length(vRay);
        vec3 T = atmAir(vRay, uHaze);
        col = col * T + atmHaze(vRay / dist) * (1.0 - T);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha);
      }`,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'smoke';
  mesh.frustumCulled = false;
  mesh.layers.set(1);
  mesh.renderOrder = 50;

  // Tint and the ambient-to-weight behaviour per kind: tyre smoke, dust, gravel dust.
  const TINTS = [[0.93, 0.94, 0.97], [0.84, 0.70, 0.52], [0.86, 0.80, 0.70]];

  // Splats every live puff into the grid, then looks from each one towards the sun
  // and the sky through what is in the way. Smoothed in time, so cells never show.
  function selfShadow(dt) {
    grid.fill(0);
    let cx = 0, cz = 0, low = 1e9;
    for (let n = 0; n < live; n++) {
      const i = keys[n] & 1023;
      cx += px[i]; cz += pz[i];
      if (floor[i] < low) low = floor[i];
    }
    const ox = Math.round(cx / live / CELL) * CELL - (GX * CELL) / 2;
    const oz = Math.round(cz / live / CELL) * CELL - (GZ * CELL) / 2;
    const oy = low - CELL * 0.5;
    for (let n = 0; n < live; n++) {
      const i = keys[n] & 1023;
      const t = age[i] / life[i];
      const size = size0[i] + size1[i] * (1 - Math.exp(-age[i] * 1.25));
      const mass = (alpha[i] * (1 - t) ** 1.35 * size * size) / (CELL * CELL);
      const gx = (px[i] - ox) / CELL - 0.5, gy = (py[i] - oy) / CELL - 0.5, gz = (pz[i] - oz) / CELL - 0.5;
      const ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz);
      if (ix < 0 || iy < 0 || iz < 0 || ix >= GX - 1 || iy >= GY - 1 || iz >= GZ - 1) continue;
      const u = gx - ix, v = gy - iy, w = gz - iz;
      const k = ix + iy * GX + iz * GX * GY;
      for (let c = 0; c < 8; c++) {
        const a = c & 1, b = (c >> 1) & 1, d = c >> 2;
        grid[k + a + b * GX + d * GX * GY] += mass * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
      }
    }
    groundShadow(ox, oy, oz);
    const { x: sx, y: sy, z: sz } = sun.direction;
    const follow = 1 - Math.exp(-dt * 7);
    for (let n = 0; n < live; n++) {
      const i = keys[n] & 1023;
      let toSun = 0, toSky = 0;
      for (let q = 1; q <= 6; q++) {
        const r = q * CELL;
        const jy = Math.floor((py[i] + sy * r - oy) / CELL);
        const jx = Math.floor((px[i] + sx * r - ox) / CELL), jz = Math.floor((pz[i] + sz * r - oz) / CELL);
        if (jx >= 0 && jy >= 0 && jz >= 0 && jx < GX && jy < GY && jz < GZ) toSun += grid[jx + jy * GX + jz * GX * GY];
        if (q > 3) continue;
        const ky = Math.floor((py[i] + r - oy) / CELL);
        const kx = Math.floor((px[i] - ox) / CELL), kz = Math.floor((pz[i] - oz) / CELL);
        if (kx >= 0 && ky >= 0 && kz >= 0 && kx < GX && ky < GY && kz < GZ) toSky += grid[kx + ky * GX + kz * GX * GY];
      }
      const a = 0.16 + 0.84 * Math.exp(-toSun * 0.16), b = 0.35 + 0.65 * Math.exp(-toSky * 0.16);
      const first = age[i] < dt * 1.5 ? 1 : follow;
      sunShade[i] += (a - sunShade[i]) * first;
      skyShade[i] += (b - skyShade[i]) * first;
    }
  }

  // Looks up from the ground towards the low sun through the grid just filled.
  function groundShadow(ox, oy, oz) {
    const { x: sx, y: sy, z: sz } = sun.direction;
    const kx = sx / sy, kz = sz / sy, rise = CELL / 3, slab = rise / sy / CELL;
    // The shadow lies on the side away from the sun.
    const x0 = Math.round((ox + (GX * CELL - SHADE * CELL) / 2 - kx * 2) / CELL) * CELL;
    const z0 = Math.round((oz + (GZ * CELL - SHADE * CELL) / 2 - kz * 2) / CELL) * CELL;
    for (let j = 0, o = 0; j < SHADE; j++) {
      for (let i = 0; i < SHADE; i++, o++) {
        // The outermost cells stay clear, so nothing smears past the edge.
        if (!i || !j || i === SHADE - 1 || j === SHADE - 1) { shadeData[o] = 255; continue; }
        const x = x0 + (i + 0.5) * CELL - ox, z = z0 + (j + 0.5) * CELL - oz;
        let sum = 0;
        for (let q = 0; q < 24; q++) {
          const h = (q + 0.5) * rise;
          const jx = Math.floor((x + kx * h) / CELL), jz = Math.floor((z + kz * h) / CELL);
          if (jx < 0 || jz < 0 || jx >= GX || jz >= GZ) continue;
          sum += grid[jx + Math.floor((h + CELL * 0.5) / CELL) * GX + jz * GX * GY];
        }
        shadeData[o] = 255 * Math.exp(-sum * slab * 0.20);
      }
    }
    shadeBox.x = x0; shadeBox.y = z0; shadeBox.w = oy + CELL * 0.5;
    shadeTexture.needsUpdate = true;
  }

  const smoke = {
    mesh, material, atlas, cap,
    shade: { texture: shadeTexture, box: shadeBox },
    get live() { return live; },

    // One puff. y0 is the ground under it.
    emit(x, y, z, ux, uy, uz, { size = 0.35, grow = 2.6, seconds = 2.6, opacity = 0.6, type = 0, weight = 0 }) {
      const i = cursor;
      cursor = (cursor + 1) % cap;
      px[i] = x; py[i] = y; pz[i] = z;
      vx[i] = ux; vy[i] = uy; vz[i] = uz;
      age[i] = 0; life[i] = seconds * (0.75 + 0.5 * random());
      size0[i] = size * (0.8 + 0.4 * random());
      size1[i] = grow * (0.7 + 0.6 * random());
      rot[i] = random() * 6.2832; spin[i] = (random() - 0.5) * 0.9;
      alpha[i] = opacity; floor[i] = y; heavy[i] = weight;
      variant[i] = Math.floor(random() * PUFF_VARIANTS); kind[i] = type;
      // selfShadow() only sees puffs in front of the camera. One born behind it stays as it is
      // here, and another player, or a look back, may see it.
      sunShade[i] = weak ? 0.62 + 0.2 * random() : 0.9; skyShade[i] = weak ? 0.8 : 0.9;
    },

    update(dt) {
      // In the first frame, behind the loading picture.
      if (!painted) { painted = true; paint(); }
      time += dt;
      const e = camera.matrixWorldInverse.elements;
      const calm = 1 - Math.exp(-dt * 0.9);
      const drag = Math.exp(-dt * 1.9);
      live = alive = 0;
      for (let i = 0; i < CAPACITY; i++) {
        if (age[i] >= life[i]) { keys[i] = FREE; continue; }
        age[i] += dt;
        const t = age[i] / life[i];
        if (t >= 1) { age[i] = life[i]; keys[i] = FREE; continue; }
        // Fast at first, then carried by a light sea breeze with slow eddies in it.
        const swirl = 0.75 * (1 - Math.exp(-age[i] * 1.5));
        const wx = 1.5 + swirl * Math.sin(pz[i] * 0.55 + time * 0.7 + i) , wz = -0.8 + swirl * Math.cos(px[i] * 0.6 - time * 0.6 + i * 1.7);
        vx[i] = wx + (vx[i] - wx) * drag;
        vz[i] = wz + (vz[i] - wz) * drag;
        const rise = heavy[i] > 0 ? -0.35 * heavy[i] : 0.38 + 0.26 * Math.sin(i * 2.3);
        vy[i] += (rise - vy[i]) * (calm * 2.2);
        px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
        rot[i] += spin[i] * dt * (1.3 - t);
        const size = size0[i] + size1[i] * (1 - Math.exp(-age[i] * 1.25));
        const low = floor[i] + size * 0.30;
        if (py[i] < low) { py[i] = low; if (vy[i] < 0) vy[i] = 0; }
        const depth = -(e[2] * px[i] + e[6] * py[i] + e[10] * pz[i] + e[14]);
        keys[i] = depth < -4 ? FREE : ((clamp((1200 - depth) * 3400, 0, 4194302) << 10) >>> 0) | i;
        if (keys[i] !== FREE) live++;
        alive++;
      }
      // Far to near. Fixed length, so nothing is allocated.
      keys.sort();
      if (live && !weak && dt > 0) selfShadow(dt);
      for (let n = 0, o = 0; n < live; n++, o += STRIDE) {
        const i = keys[n] & 1023;
        const t = age[i] / life[i];
        const tint = TINTS[kind[i]];
        data[o] = px[i]; data[o + 1] = py[i]; data[o + 2] = pz[i];
        data[o + 3] = size0[i] + size1[i] * (1 - Math.exp(-age[i] * 1.25));
        data[o + 4] = rot[i];
        // Quick in, long tail out.
        data[o + 5] = alpha[i] * saturate(age[i] * 14) * (1 - t) ** 1.35;
        // Dust is thin from the start; only tyre smoke leaves as solid billows.
        data[o + 6] = kind[i] ? 0.5 + 0.5 * t : t ** 0.75;
        data[o + 7] = variant[i];
        data[o + 8] = tint[0]; data[o + 9] = tint[1]; data[o + 10] = tint[2];
        data[o + 11] = floor[i];
        data[o + 12] = sunShade[i]; data[o + 13] = skyShade[i];
      }
      geometry.instanceCount = live;
      mesh.visible = live > 0;
      buffer.needsUpdate = live > 0;
      if (weak) return;
      // Scattered over and over inside the plume, the light ends up paler than the sun.
      material.uniforms.uSun.value.copy(sun.color).lerp(WHITE, 0.42).multiplyScalar((sun.intensity * 0.86) / Math.PI);
      material.uniforms.uNearFar.value.set(camera.near, camera.far);
      material.uniforms.uAmbient.value = scene.environmentIntensity;
    },

    // Sorted and picked again for a camera that has moved while time stood still.
    look() { if (alive) smoke.update(0); },

    clear() { age.fill(1); life.fill(0); live = alive = 0; },

    // Called by the post chain: draws into a smaller target against the scene depth.
    useDepth(texture, factor) {
      if (weak) return;
      material.uniforms.tDepth.value = texture;
      const define = texture ? factor.toFixed(1) : undefined;
      if (material.defines.SOFT !== define) {
        if (define) material.defines.SOFT = define; else delete material.defines.SOFT;
        material.depthTest = !texture;
        material.needsUpdate = true;
      }
    },

    dispose() { geometry.dispose(); material.dispose(); atlas.dispose(); shadeTexture.dispose(); },
  };
  life.fill(0);
  age.fill(1);
  return smoke;
}

// Smoke for low and lite: the same puffs, read once and lit at the corners.
function plainPuffs(map, sun, cheapest) {
  return new THREE.ShaderMaterial({
    name: 'smoke-plain',
    transparent: true, depthWrite: false, toneMapped: !cheapest,
    uniforms: { ...lightUniforms, ...(now.lamps ? lampUniforms : {}), tA: { value: map } },
    vertexShader: /* glsl */`
      attribute vec4 iPos, iLook, iTint, iShade;
      uniform vec3 uSunLight;
      uniform mat4 uSkyLight;
      uniform vec4 uHere;
      uniform float uExposure;
      varying vec2 vUv;
      varying vec4 vFacing;   // how much of the light from the right, left and above; the rest
      varying vec3 vSun, vSky;
      varying vec2 vFade;     // opacity, height above the ground in puff sizes
      ${now.lamps ? LAMP_GLSL : ''}
      ${atmosphereGLSL(sun.direction)}
      void main() {
        float size = iPos.w;
        vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0);
        float dist = -mv.z, c = cos(iLook.x), s = sin(iLook.x);
        vec2 q = mat2(c, s, -s, c) * position.xy;
        mv.xy += q * size;
        gl_Position = projectionMatrix * mv;
        // Clear of the lens, and never a sheet across the picture.
        float alpha = iLook.y * smoothstep(1.0, 4.2, dist) * (1.0 - 0.95 * smoothstep(${cheapest ? '0.22, 0.5' : '0.4, 1.0'}, size / max(dist, 0.1)));
        if (alpha < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        vFade = vec2(alpha, (iPos.y + (viewMatrix[1][0] * q.x + viewMatrix[1][1] * q.y) * size - iTint.w) / size * 2.2);
        vec2 tile = vec2(iLook.w, floor(clamp(iLook.z, 0.0, 0.999) * ${PUFF_AGES.toFixed(1)}));
        vUv = (tile + position.xy * 0.49 + 0.5) / vec2(${PUFF_VARIANTS.toFixed(1)}, ${PUFF_AGES.toFixed(1)});
        vec3 l = (viewMatrix * vec4(ATM_SUN, 0.0)).xyz;
        l = vec3(mat2(c, -s, s, c) * l.xy, l.z);
        vec3 l2 = l * l;
        vFacing = vec4(l.x > 0.0 ? l2.x : 0.0, l.x > 0.0 ? 0.0 : l2.x, l.y > 0.0 ? l2.y : 0.0, 0.55 * l2.z + (l.y > 0.0 ? 0.0 : 0.25 * l2.y));
        vSun = mix(uSunLight, vec3(dot(uSunLight, vec3(0.33))), 0.4) * iTint.rgb * (iShade.x * uHere.x * 0.75);
        vSky = (uSkyLight * vec4(0.0, 0.6, 0.0, 1.0)).rgb * iTint.rgb * (iShade.y * uHere.y);
        ${now.lamps ? 'vec3 lampShine, lampEye = normalize(cameraPosition - iPos.xyz);\nvSky += 0.8 * iTint.rgb * lampLight(iPos.xyz, normalize(lampEye + vec3(0.0, 0.6, 0.0)), lampEye, 1.0, lampShine);' : ''}
        ${cheapest ? 'vSun *= uExposure; vSky *= uExposure;' : ''}
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tA;
      varying vec2 vUv, vFade;
      varying vec4 vFacing;
      varying vec3 vSun, vSky;
      void main() {
        vec4 a = texture2D(tA, vUv);
        float alpha = a.a * vFade.x * clamp(vFade.y, 0.0, 1.0);
        if (alpha < 0.01) discard;
        vec3 col = vSun * (dot(a.rgb, vFacing.xyz) + vFacing.w) + vSky * (0.45 + 0.55 * a.b);
        gl_FragColor = vec4(${cheapest ? 'sqrt(min(col, 1.0))' : 'col'}, alpha);
        ${cheapest ? '' : '#include <tonemapping_fragment>\n#include <colorspace_fragment>'}
      }`,
  });
}
