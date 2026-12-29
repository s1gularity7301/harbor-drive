// Start of the lap: the gantry with the race lights, and the countdown they show.
// Contract: docs/ARCHITECTURE.md, "Start sequence".
import * as THREE from 'three';
import { liteMaterial } from '../fx/lite.js';
import { indexWithShade, leeward } from '../world/roadShade.js';
import { Kit } from './kit.js';
import { createPrints } from './prints.js';
import { buildGantry } from './gantry.js';

const BEAM_AT = 2.4; // m past the line: clear of the power pole, and the line stays in view
const GRID = 16; // m before the line, used only while physics has no toGrid()
const CALM = 0.8, BEAT = 1; // s
const TOTAL = 3;
const GO = CALM + TOTAL * BEAT;
const GREEN_FOR = 4.5, DARK_FOR = 2.5;
const FADE = 0.03; // s, how fast a lamp dies

// Brightness of each lamp for the steps 3, 2, 1 and 0 = green.
const SHOW = { 3: [1, 0, 0, 0], 2: [1, 1, 0, 0], 1: [1, 1, 1, 0], 0: [0, 0, 0, 1] };

const PARS = /* glsl */`
  attribute vec3 surf;
  attribute vec4 lamp;
  uniform vec4 uLamps;
  uniform vec2 uWind;
  float blown( vec3 p ) {
    float gust = sin( uWind.x + p.x * 2.3 - p.y * 1.9 ) + 0.5 * sin( uWind.y + p.x * 5.1 + p.y );
    return surf.z * ( 0.05 + 0.06 * gust );
  }`;

// The colours are strong in one channel and weak in the others: that glows without
// going pale.
function createMaterial(map, uniforms) {
  const material = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 1, metalness: 1 });
  material.name = 'start-gantry';
  material.customProgramCacheKey = () => 'start-gantry';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        ${PARS}
        varying vec2 vSurf;
        varying vec4 vBurning;`)
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
        vSurf = surf.xy;
        vBurning = lamp * uLamps;
        transformed.z += blown( position );`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        varying vec2 vSurf;
        varying vec4 vBurning;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * vSurf.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * vSurf.y;')
      .replace('#include <emissivemap_fragment>', /* glsl */`
        totalEmissiveRadiance += sampledDiffuseColor.r * sampledDiffuseColor.r * ( ( vBurning.x + vBurning.y ) * vec3( 60.0, 0.42, 0.16 )
          + vBurning.z * vec3( 34.0, 2.1, 0.02 ) + vBurning.w * vec3( 0.05, 19.0, 1.05 ) );`);
  };
  return material;
}

// For the tiers with little or no graphics hardware: the shared cheap material. A lamp
// that burns trades the light that falls on it for light of its own, at the vertices.
function createCheapMaterial(ctx, map, uniforms) {
  return liteMaterial(ctx, {
    name: 'start-gantry-lite', map, vertexColors: true, uniforms, pars: PARS,
    vertex: /* glsl */`
      at.z += blown( position );
      vec4 burning = lamp * uLamps;
      float on = burning.x + burning.y + burning.z + burning.w;
      if ( on > 0.0 ) {
        vec3 hue = ( ( burning.x + burning.y ) * vec3( 1.0, 0.007, 0.003 ) + burning.z * vec3( 1.0, 0.062, 0.001 )
          + burning.w * vec3( 0.003, 0.7, 0.04 ) ) / on;
        float own = min( on * 12.0, 1.0 );
        tint = mix( tint, hue, own );
        lit = mix( lit, vec4( 0.0, 0.0, 0.0, on * 1.8 ), own );
      }`,
  });
}

export function createRace(ctx) {
  const { bus, modules, params, quality, track, world } = ctx;
  const detail = quality.detail ?? { lite: 0, low: 1, medium: 2 }[quality.tier] ?? 3, low = detail < 2;
  const lamps = new THREE.Vector4(), wind = new THREE.Vector2();
  const object3d = new THREE.Group();
  object3d.name = 'race';
  if (track) object3d.add(build());

  function build() {
    const at = track.sample(BEAM_AT, {});
    const { x, y, z } = at.pos, rx = at.right.x / Math.hypot(at.right.x, at.right.z), rz = at.right.z / Math.hypot(at.right.x, at.right.z);
    // Local z points back along the road, so it is right turned by a quarter.
    const toX = (u, w) => x + u * rx - w * rz, toZ = (u, w) => z + u * rz + w * rx;
    const spot = { height: 0, normal: new THREE.Vector3(), surface: '' };
    const ground = (u, w) => { world.ground(toX(u, w), toZ(u, w), y, spot); return spot.height - y; };
    const yaw = Math.atan2(-rz, rx);

    const { map, cells } = createPrints(Math.min([1, 2, 8, 8][detail], ctx.renderer.capabilities.getMaxAnisotropy()), low);
    const kit = new Kit(cells), colliders = [];
    buildGantry(kit, { detail, ground, colliders });

    const uniforms = { uLamps: { value: lamps }, uWind: { value: wind } };
    const mesh = new THREE.Mesh(kit.geometry(), low ? createCheapMaterial(ctx, map, uniforms) : createMaterial(map, uniforms));
    mesh.name = 'start-gantry';
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    // The faces in the sun stay out of the shadow pass. The sun in the axes of the mesh:
    const sun = ctx.sun.direction.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw), dark = [];
    for (let i = 0; i < kit.shade.length; i += 3) {
      const [a, b, c] = [kit.shade[i], kit.shade[i + 1], kit.shade[i + 2]];
      if (leeward(kit.p, a, b, c, sun)) dark.push(a, b, c);
    }
    indexWithShade(mesh, kit.index, dark);

    for (const { x: u, z: w, hx, hz, y0, y1, kind } of colliders) {
      const cx = toX(u, w), cz = toZ(u, w);
      world.colliders.add({ cx, cy: y + (y0 + y1) / 2, cz, hx, hy: (y1 - y0) / 2, hz, yaw, kind, dynamic: false });
      ctx.placement?.claim({ x: cx, z: cz, hx, hz, yaw, kind });
    }
    return mesh;
  }

  // ---- Sequence. `clock` is game time since start(); the car waits while `step` > 0.
  const nostart = params?.has('nostart') ?? false;
  const want = [0, 0, 0, 0];
  let phase = 'idle', clock = 0, step = 0, breeze = 0;

  const show = (levels) => { for (let i = 0; i < 4; i++) want[i] = levels[i]; };
  const announce = () => bus.emit('countdown', { step, total: TOTAL });

  function toGrid() {
    const { vehicle } = modules;
    if (vehicle?.toGrid) vehicle.toGrid();
    else vehicle?.placeOnTrack?.(track.length - GRID);
  }

  const race = {
    object3d,
    counting: false,
    timing: { calm: CALM, beat: BEAT, green: GO },

    // Grid, hold, countdown, release. Called in the middle of one, it begins again.
    start() {
      race.stop();
      toGrid();
      if (nostart) return;
      modules.vehicle?.hold?.(true);
      race.counting = true;
      phase = 'count';
      clock = 0;
      step = TOTAL + 1;
      show([0, 0, 0, 0]);
    },

    // Calls a countdown off and lets the car go.
    stop() {
      if (!race.counting) return;
      race.counting = false;
      phase = 'idle';
      clock = 0;
      show([0, 0, 0, 0]);
      modules.vehicle?.hold?.(false);
      if (step <= TOTAL) bus.emit('countdown', { step: -1, total: TOTAL });
    },

    update(dt) {
      if (dt <= 0) return;
      clock += dt;
      breeze += dt;
      wind.set((breeze * 2.4) % (Math.PI * 2), (breeze * 3.9) % (Math.PI * 2));
      if (phase === 'count') {
        while (step > 0 && clock >= GO - (step - 1) * BEAT) {
          step--;
          show(SHOW[step]);
          if (step === 0) {
            race.counting = false;
            phase = 'green';
            modules.vehicle?.hold?.(false);
          }
          announce();
        }
      } else if (phase === 'green') {
        if (clock > GO + GREEN_FOR) { phase = 'idle'; clock = 0; show([0, 0, 0, 0]); }
      } else {
        // For the rest of the lap the ambers blink, slowly and not at full strength.
        want[2] = clock > DARK_FOR && (clock - DARK_FOR) % 1.9 < 0.8 ? 0.8 : 0;
      }
      const die = Math.exp(-dt / FADE);
      lamps.x = Math.max(want[0], lamps.x * die);
      lamps.y = Math.max(want[1], lamps.y * die);
      lamps.z = Math.max(want[2], lamps.z * die);
      lamps.w = Math.max(want[3], lamps.w * die);
    },

    dispose() {
      offStart();
      object3d.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
    },
  };
  const offStart = bus.on('start', () => race.start());
  return race;
}
