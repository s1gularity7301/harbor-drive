import * as THREE from 'three';
import { atmosphereGLSL, installHaze } from '../fx/atmosphere.js';
import { CLOUD_LOOKUP, prepareClouds } from '../fx/clouds.js';
import { createProbe } from '../fx/probe.js';
import { precompile } from '../fx/fullscreen.js';
import { createPanorama, prepareLight } from '../fx/panorama.js';
import { bakeShade, lightUniforms } from '../fx/lite.js';
import { createSun } from '../fx/shadows.js';
import { bakeLamps, createGlow, createStreaks, installLamps, lampLightAt, lampUniforms } from '../fx/lamps.js';
import { installNeutral } from '../fx/tonemap.js';
import { damp, rng, smoothstep } from '../core/math.js';
import { glslFloat, glslVec3 } from '../core/daytime.js';

// Cloud pictures: width, and how finely they are traced.
const CLOUDS = {
  high: { size: 4096 },
  low: { size: 2048, steps: 48, lightSteps: 4, fine: 3 },
  lite: { size: 1024, steps: 32, lightSteps: 3, fine: 2 },
};

// Sun, sky dome, haze, environment map, shadows and the car's probe. Weak machines get
// a painted sky, haze per vertex and shadows drawn once; see fx/panorama.js, fx/lite.js
// and fx/shadows.js.
export function createSky(ctx) {
  const { renderer, scene, sun, camera, quality, daytime } = ctx;
  sun.color.setRGB(...daytime.light.color);
  sun.intensity = daytime.light.intensity;
  sun.direction.normalize();

  installNeutral();
  const weak = quality.detail < 2, cheapest = quality.detail === 0;
  installHaze(sun.direction, weak);
  installLamps();
  scene.fog = new THREE.FogExp2(0xc3cfd6, daytime.haze);
  lightUniforms.uAir.value = daytime.haze;
  scene.background = null;
  renderer.setClearColor(0x000000, 1);
  // Particles and small props live on layer 1, which the probe does not see.
  camera.layers.enable(1);
  // Totals for the whole frame, reset below at the start of each one.
  renderer.info.autoReset = false;

  const object3d = new THREE.Group();
  object3d.name = 'sky';
  const rig = createSun(ctx);
  object3d.add(rig.light);

  const atmosphere = atmosphereGLSL(sun.direction);
  // The pictures below are only ordered here. The driver compiles their shaders while the
  // rest of the game is built, and paint() fills them in at the end.
  const cover = prepareClouds(renderer, sun.direction, cheapest ? CLOUDS.lite : weak ? CLOUDS.low : CLOUDS.high), clouds = cover.texture;
  const shared = {
    // Sky, haze and cloud functions, for other shaders that need to match the dome.
    glsl: atmosphere + CLOUD_LOOKUP,
    clouds,
    haze: daytime.haze,
    shadow: rig.uniforms,
  };

  const painted = weak ? createPanorama(renderer, shared, cheapest ? { size: 2048, rings: 9, around: 32 } : { size: 4096, rings: 14, around: 48 }) : null;
  const dome = painted?.dome ?? openSky(shared, daytime.sky);
  dome.name = 'dome';
  dome.frustumCulled = false;
  // After everything opaque, so covered sky costs nothing.
  dome.renderOrder = 1000;
  object3d.add(dome);
  // In the painted sky the stars are part of the picture.
  const stars = daytime.stars && !weak ? createStars(shared) : null;
  if (stars) object3d.add(stars);

  // Everything drawn in lite brings its own light; elsewhere the car mirrors this.
  const environment = cheapest ? null : prepareEnvironment(renderer, surroundings(shared.glsl, daytime), clouds, 256);
  scene.environment = environment?.texture ?? null;
  scene.environmentIntensity = 1;
  lightUniforms.uSunLight.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
  const light = prepareLight(renderer, surroundings(shared.glsl, daytime), clouds, { stored: cheapest });
  if (weak) shared.clouds = null;

  let ready = false;
  function paint() {
    if (ready) return;
    ready = true;
    cover.paint();
    painted?.paint();
    light.paint();
    environment?.paint();
    if (environment) scene.environment = environment.texture;
    if (weak) clouds.dispose();
  }

  const mouths = weak ? brightMouths(ctx) : null;
  if (mouths) object3d.add(mouths.mesh);

  // Without it the car keeps the static environment.
  const probe = quality.probe === false ? null : createProbe(renderer, scene);
  if (probe) probe.interval = quality.detail >= 3 ? 1 : 2;

  let car = null;
  let frame = 0;
  let hintS;
  let shadeAt = null, sunny = null;
  // What one pair of eyes remembers from frame to frame. A split screen has several.
  //   every, turn: which frames draw a face of the probe
  const createLook = (more) => ({ indoor: 0, shade: 0, here: null, seen: 0, probe, shadow: rig.shadow, every: probe?.interval ?? 1, turn: 0, ...more });
  let look = createLook();
  const waiting = [];
  const sample = {};

  // Where the car's lamps are and how bright: headlights, tail and brake, reversing.
  let glow = null, streaks = null;
  const _car = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);
  function aimLamps(state) {
    const lamp = ctx.modules.car?.exterior?.lamp, { uCar, uCarLamps } = lampUniforms;
    if (state?.position) _car.compose(state.position, state.quaternion, ONE); else if (car) _car.copy(car.matrixWorld);
    uCar.value.copy(_car).invert();
    if (lamp) uCarLamps.value.set(lamp.low * daytime.beams, (0.16 * lamp.tail + 0.6 * lamp.brake) * daytime.lamps, 1.3 * lamp.reverse * daytime.lamps, 0);
  }

  function insideTunnel(state) {
    const { track, world } = ctx;
    if (!track || !world?.tunnel) return 0;
    let s = state?.trackS;
    if (s === undefined) {
      const at = track.project(camera.position, hintS, sample) ?? sample;
      if (!(at.distance < 14)) { hintS = undefined; return 0; }
      s = hintS = at.s;
    }
    const { s0, s1 } = world.tunnel;
    return smoothstep(s0 - 4, s0 + 26, s) * (1 - smoothstep(s1 - 26, s1 + 4, s));
  }

  const own = look;
  const sky = {
    object3d,
    light: rig.light,
    get shadow() { return rig.shadow; },
    shared,
    probe,
    // A further view: its own cascades, and reflections for the car it belongs to.
    lend(car, every, turn) {
      const shadow = rig.lend(), casters = [];
      if ('frame' in shadow) shadow.frame = turn; // the views do not all draw the far tiles at once
      car.traverse((o) => { if (o.castShadow) casters.push(o); });
      for (const o of casters) shadow.carParts.add(o);
      const mine = probe ? createProbe(renderer, scene) : null;
      mine?.exclude(car);
      mine?.attach(car);
      return createLook({
        shadow, near: car, probe: mine, every: every * (probe?.interval ?? 1), turn,
        dispose() {
          for (const o of casters) shadow.carParts.delete(o);
          if (shadow !== own.shadow) shadow.dispose();
          mine?.dispose();
        },
      });
    },
    // The view that is updated and drawn next; without one, the only one there normally is.
    use(next = own) {
      look = next;
      rig.use(look.shadow);
      rig.shadow.nearOnly = look === own ? car : look.near;
    },
    get environment() { return environment?.texture ?? null; },
    // 0 outdoors, 1 deep in the tunnel. The grade opens the exposure with it.
    get indoor() { return look.indoor; },

    // 0 on open road, 1 in full shade; only known in low and lite.
    get shade() { return look.shade; },

    // lite: how much of the sun reaches a point, 0 to 1, once everything is built.
    // `onShade(fn)` calls fn(shadeAt) then, for what bakes its own light.
    shadeAt: (x, y, z) => shadeAt?.(x, y, z) ?? 1,
    onShade(fn) { waiting.push(fn); },

    // Shadows and haze live in the shared shader chunks, so nothing on the material
    // has to change and any onBeforeCompile it has keeps working.
    setupMaterial(material) { return material; },

    finalize(root) {
      paint();
      if (daytime.lamps) {
        bakeLamps();
        glow = createGlow(ctx);
        streaks = createStreaks(ctx);
        for (const mesh of [glow, streaks]) if (mesh) object3d.add(mesh);
      }
      car = ctx.modules.car?.object3d ?? null;
      if (car) {
        rig.shadow.nearOnly = car;
        car.traverse((o) => { if (o.castShadow) rig.shadow.carParts.add(o); });
        probe?.exclude(car);
        probe?.attach(car);
      }
      root.traverse((o) => {
        if (o.isLight && o.castShadow && o !== rig.light) {
          o.castShadow = false;
          console.warn(`[sky] ${o.name || o.type} may not cast shadows; the sun is the only caster`);
        }
      });
      root.updateMatrixWorld(true);
      if (!rig.plan.still || !ctx.track) return;
      // The sun map: every shadow of the scenery, drawn once.
      const { modules } = ctx, state = modules.vehicle?.state, moving = ['world', 'town', 'harbor', 'nature'].filter((name) => modules[name]?.update);
      const visit = () => { for (const name of moving) modules[name].update(0, state); };
      rig.drawSunMap(root, camera, ctx.track, visit);
      if (rig.plan.baked) shadeAt = rig.readSunMap();
      sunny = rig.sunAlong(ctx.track, shadeAt);
      if (!shadeAt) return;
      bakeShade(root, shadeAt);
      for (const fn of waiting) fn(sky.shadeAt);
    },

    // `since`: seconds since this view was last updated, if it is one of several.
    update(dt, state, since = dt) {
      if (look === own || look.turn === 0) renderer.info.reset();
      if (!ready && frame > 1) paint();
      rig.update(dt);
      if (daytime.lamps) aimLamps(state);
      const target = insideTunnel(state);
      const indoor = look.indoor = look.seen === 0 ? target : damp(look.indoor, target, 3, since);
      // Skylight does not reach into the tunnel, but the environment map cannot know.
      scene.environmentIntensity = 1 - 0.9 * indoor;
      if (weak) lightUniforms.uExposure.value = renderer.toneMappingExposure;

      mouths?.update(indoor, frame);

      const at = state?.position ?? car?.position;
      rig.shadow.carFocus = false;
      if (at) {
        rig.shadow.focus.copy(at);
        rig.shadow.focus.y += 0.45;
        rig.shadow.carFocus = camera.position.distanceToSquared(at) < 45 * 45;
        const lit = shadeAt ? sky.shadeAt(at.x, at.y + 0.8, at.z) : 1;
        look.here = look.here === null ? lit : damp(look.here, lit, 9, since);
        lightUniforms.uHere.value.set(look.here, 1 - 0.88 * indoor, 0.03 * indoor + (daytime.lamps && cheapest ? lampLightAt(at.x, at.y + 0.7, at.z, 0, 0.8, 0) / 4 : 0), 0);
      }
      if (sunny && state?.trackS !== undefined) look.shade = (1 - sunny[Math.floor(state.trackS / 10) % sunny.length]) * (1 - indoor);
      const { probe } = look;
      if (probe) {
        probe.position.copy(at ?? camera.position);
        if (at) probe.position.y += 0.9;
        // Lead the car by the age of an average face.
        if (at && state?.velocity) probe.position.addScaledVector(state.velocity, 0.04);
      }
      if (probe?.enabled && (car || sky.forceProbe)) {
        if (!probe.ready && frame > 0) probe.step(6);
        else if ((look.seen + look.turn) % look.every === 0) probe.step(1);
      }
      look.seen++;
      frame++;
    },

    dispose() {
      environment?.dispose();
      clouds.dispose();
      painted?.dispose();
      light.dispose();
      mouths?.dispose();
      for (const mesh of [glow, streaks]) { mesh?.geometry.dispose(); mesh?.material.dispose(); }
      probe?.dispose();
      rig.light.dispose();
    },
  };
  return sky;
}

// low and lite: daylight as an eye used to the lamps sees it. A sheet across each mouth of
// the tunnel makes what lies behind it brighter; the lining, the road inside and the car
// stand in front of it. It fades before it could fill the picture.
function brightMouths({ track, world }) {
  const { s0, s1 } = world?.tunnel ?? {};
  if (!track || !(s1 > s0)) return null;
  const position = [], index = [], at = [];
  for (const s of [s0 - 1.5, s1 + 1.5]) {
    const { pos, right, up } = track.sample(s, {}), first = position.length / 3;
    for (const [x, y] of [[-9, -1], [9, -1], [9, 11], [-9, 11]]) position.push(pos.x + right.x * x + up.x * y, pos.y + right.y * x + up.y * y, pos.z + right.z * x + up.z * y);
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    at.push(pos.clone());
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  const material = new THREE.ShaderMaterial({
    name: 'tunnel-mouth', transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    // What is there, times one plus the colour.
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
    uniforms: { uGain: { value: 0 }, uMouths: { value: at } },
    vertexShader: /* glsl */`
      uniform float uGain;
      uniform vec3 uMouths[2];
      varying float vGain;
      void main() {
        vGain = uGain * smoothstep(6.0, 45.0, distance(cameraPosition, uMouths[gl_VertexID / 4]));
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: 'varying float vGain; void main() { gl_FragColor = vec4(vec3(1.0, 0.96, 0.88) * vGain, 0.0); }',
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'tunnel-mouths';
  mesh.layers.set(1);
  mesh.renderOrder = 30;
  mesh.frustumCulled = false;
  return {
    mesh,
    update(indoor, frame) {
      material.uniforms.uGain.value = 0.35 * indoor;
      // Drawn in the first frames as well, so that its shader is ready.
      mesh.visible = indoor > 0.02 || frame < 3;
    },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}

// Points of light behind the clouds, few of them bright. One draw call.
function createStars(shared) {
  const random = rng(4711), n = 2600, at = new Float32Array(n * 3), look = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const y = random() ** 1.15, a = random() * Math.PI * 2, r = Math.sqrt(1 - y * y), bright = 0.05 / (0.03 + random()) ** 0.72, warm = random();
    at.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3);
    look.set([bright * (0.80 + 0.25 * warm), bright * 0.92, bright * (1.15 - 0.35 * warm), 1.4 + 1.5 * Math.min(1, bright * 1.6)], i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
  geometry.setAttribute('look', new THREE.BufferAttribute(look, 4));
  const stars = new THREE.Points(geometry, new THREE.ShaderMaterial({
    name: 'stars', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { tClouds: { value: shared.clouds } },
    vertexShader: /* glsl */`
      attribute vec4 look;
      varying vec3 vLook;
      uniform sampler2D tClouds;
      ${shared.glsl}
      void main() {
        float hidden = cloudSample(tClouds, position, 0.0).a;
        // Lost in the haze over the horizon and in the light around the moon
        vLook = look.rgb * pow(1.0 - hidden, 3.0) * smoothstep(0.02, 0.22, position.y) * (1.0 - 0.9 * smoothstep(0.90, 0.995, dot(position, ATM_SUN)));
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 1000.0, 1.0);
        gl_Position.z = gl_Position.w * 0.9999999;
        gl_PointSize = look.a;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vLook;
      void main() { gl_FragColor = vec4(vLook, 1.0); }`,
  }));
  stars.name = 'stars';
  stars.frustumCulled = false;
  stars.renderOrder = 1001;
  return stars;
}

// The sky worked out in every pixel it shows in: medium and high.
function openSky(shared, { disc, discGain, discSize }) {
  return new THREE.Mesh(
    new THREE.BufferGeometry().setAttribute('position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 1, 3, -1, 1, -1, 3, 1]), 3)),
    new THREE.ShaderMaterial({
      name: 'sky',
      uniforms: { tClouds: { value: shared.clouds } },
      depthWrite: false,
      vertexShader: /* glsl */`
        varying vec3 vRay;
        void main() {
          vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
          vRay = (v.xyz / v.w) * mat3(viewMatrix);
          gl_Position = vec4(position.xy, 1.0, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vRay;
        uniform sampler2D tClouds;
        ${shared.glsl}
        void main() {
          vec3 d = normalize(vRay);
          vec3 col = atmSky(d);
          float mu = dot(d, ATM_SUN);
          vec4 c = d.y > 0.0 ? cloudSample(tClouds, d, 0.0) : vec4(0.0);
          col += atmGlow(d);
          // About half a degree across, with a slight darkening at the limb.
          float r = acos(min(mu, 1.0)) / ${glslFloat(discSize)};
          float edge = max(fwidth(r), 0.02);
          col += ${glslVec3(disc)} * ${glslFloat(discGain)} * (1.0 - smoothstep(1.0 - edge, 1.0 + edge, r)) * (1.0 - 0.35 * r * r);
          col = col * (1.0 - c.a) + c.rgb;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
}

// The world as reflections and shaded surfaces see it: the same sky, plus the ground,
// hills, town and sea that give reflections a horizon line and something to hold on to.
const surroundings = (glsl, { ground, fill }) => /* glsl */`
${glsl}
const vec3 GROUND = ${glslVec3(ground)};
float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float n1(float x) { float i = floor(x), u = fract(x); return mix(h1(i), h1(i + 1.0), u * u * (3.0 - 2.0 * u)); }
vec3 sky(vec3 d) {
  vec4 c = cloudSample(tClouds, d, 2.0);
  vec3 col = atmSky(d) * (1.0 - c.a) + c.rgb;
  // Bounced light from everything that is not modelled here takes the edge off the blue.
  return mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.05, 1.0, 0.94), col, 0.55) * ${glslFloat(fill)};
}
vec3 surroundings(vec3 d) {
  float az = atan(d.z, d.x);
  // Land lies to the north and east, open water to the south and west.
  float land = smoothstep(-0.25, 0.35, dot(normalize(d.xz + 1e-5), normalize(vec2(0.55, -0.85))));
  float ridge = land * (0.045 + 0.10 * n1(az * 2.3 + 40.0) + 0.035 * n1(az * 7.0 + 9.0) + 0.012 * n1(az * 26.0));
  vec3 col;
  if (d.y > ridge) col = sky(d);
  else if (d.y > 0.0) {
    vec3 hill = mix(vec3(0.075, 0.105, 0.050), vec3(0.13, 0.15, 0.085), n1(az * 31.0 + d.y * 60.0));
    hill = mix(hill * GROUND, atmHaze(d), 0.30);
    // A strip of sunlit house fronts and dark roofs along the foot of the hills.
    float cell = floor(az * 17.0);
    float top = land * (0.022 + 0.050 * h1(cell));
    vec3 wall = mix(vec3(0.34, 0.31, 0.27), vec3(0.78, 0.72, 0.62), h1(cell + 7.0));
    wall = mix(vec3(0.10, 0.095, 0.095), wall, step(d.y, top * 0.72)) * GROUND;
    col = mix(hill, wall, step(d.y, top));
  } else {
    vec3 r = vec3(d.x, -d.y, d.z);
    float grazing = pow(1.0 + d.y, 5.0);
    vec3 water = vec3(0.020, 0.060, 0.080) * GROUND + sky(r) * (0.03 + 0.75 * grazing);
    // Sunlit ground: this is what lights eaves, sills and tree crowns from below.
    vec3 paving = mix(vec3(0.190, 0.158, 0.120), vec3(0.300, 0.246, 0.182), n1(az * 5.0 + 3.0));
    paving = mix(vec3(0.165, 0.140, 0.110), paving, smoothstep(-0.9, -0.15, d.y));
    col = mix(water, paving * GROUND, max(land, smoothstep(-0.22, -0.40, d.y)));
  }
  return col;
}
`;

// Blurred reflections for the materials of three. Until paint() it is an empty one of the
// same size, so that every material is compiled for it from the start.
function prepareEnvironment(renderer, surroundings, clouds, size) {
  const scene = new THREE.Scene();
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { tClouds: { value: clouds } },
    vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      uniform sampler2D tClouds;
      ${surroundings}
      void main() { gl_FragColor = vec4(surroundings(normalize(vDir)), 1.0); }`,
  }));
  scene.add(sphere);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let target = pmrem.fromScene(new THREE.Scene(), 0, 0.1, 100, { size });
  precompile(renderer, sphere, target);
  return {
    get texture() { return target.texture; },
    paint() {
      const empty = target;
      target = pmrem.fromScene(scene, 0, 0.1, 100, { size });
      empty.dispose();
      pmrem.dispose();
      sphere.geometry.dispose();
      sphere.material.dispose();
    },
    dispose() { target.dispose(); },
  };
}
