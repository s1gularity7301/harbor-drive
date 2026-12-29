import * as THREE from 'three';
import { createBus } from './core/bus.js';
import { chooseDaytime } from './core/daytime.js';
import { createFullscreen } from './core/fullscreen.js';
import { createInput } from './core/input.js';
import { createLoop } from './core/loop.js';
import { createPlacement } from './core/placement.js';
import { chooseQuality, createPacer, pixelRatioFor } from './core/quality.js';
import { createDevView } from './core/devView.js';
import { t } from './core/lang.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// Globbed rather than imported by name, so a department that has not delivered
// yet is reported as missing instead of failing the whole page.
// Only what MODULES names: whatever is matched here ends up in the build, tests as well.
const FILES = import.meta.glob(['./*/index.js', './world/{sky,sea}.js', './world/{town,harbor,nature}/index.js', './physics/vehicle.js', './fx/post.js', '!./{life,party}/index.js']);

// Built in this order: later modules may rely on what earlier ones put on ctx.
const MODULES = [
  ['world', t('鋪設賽道與地形', 'Laying the road and hills'), './world/index.js', 'createWorld'],
  ['sky', t('點亮天空', 'Lighting the sky'), './world/sky.js', 'createSky'],
  ['sea', t('注入海水', 'Filling the sea'), './world/sea.js', 'createSea'],
  ['town', t('建造小鎮', 'Building the town'), './world/town/index.js', 'createTown'],
  ['harbor', t('停泊漁船', 'Mooring the boats'), './world/harbor/index.js', 'createHarbor'],
  ['nature', t('種下山林', 'Planting the woods'), './world/nature/index.js', 'createNature'],
  ['car', t('組裝跑車', 'Assembling the car'), './car/index.js', 'createCar'],
  ['vehicle', t('調校底盤', 'Tuning the chassis'), './physics/vehicle.js', 'createVehicle'],
  ['guide', t('畫出行車線', 'Painting the driving line'), './guide/index.js', 'createGuide'],
  ['race', t('架設起跑燈', 'Rigging the start lights'), './race/index.js', 'createRace'],
  ['stunts', t('豎立挑戰標示', 'Setting up the challenges'), './stunts/index.js', 'createStunts'],
  ['skills', t('計算技巧得分', 'Counting skill points'), './skills/index.js', 'createSkills'],
  ['fx', t('準備煙霧特效', 'Preparing smoke and sparks'), './fx/index.js', 'createFx'],
  ['cameras', t('架設鏡頭', 'Placing the cameras'), './camera/index.js', 'createCameras'],
  ['audio', t('啟動引擎聲', 'Starting the engine'), './audio/index.js', 'createAudio'],
  ['hud', t('點亮儀表', 'Waking the instruments'), './ui/index.js', 'createUi'],
  ['post', t('調整畫面', 'Tuning the picture'), './fx/post.js', 'createPost'],
];

const faults = new Set();
function report(name, error) {
  const line = `${name}: ${error?.message ?? error}`;
  if (faults.has(line)) return;
  faults.add(line);
  console.error(`[${name}]`, error);
  $('faults').textContent = [...faults].slice(-6).join('\n');
}

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

// Asks the driver to build the programs a new part of the scene needs. It works on its
// own threads while the next module is being made. Programs depend on where they draw
// to: with post-processing the scene goes to a linear buffer, without it to the canvas.
const buffer = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
let compiling = 0;
function compile({ renderer, scene, camera, quality, params }, part) {
  const started = performance.now();
  // Thousands of objects share a few dozen materials; one of each kind is enough.
  const kinds = new Map();
  part.traverse((o) => {
    if (!o.material || !o.geometry) return;
    for (const m of [o.material].flat()) {
      const traits = [m.uuid, !!o.isInstancedMesh, !!o.instanceColor, !!o.isBatchedMesh, !!o.isSkinnedMesh,
        o.receiveShadow, !!o.morphTargetInfluences, Object.keys(o.geometry.attributes)].join();
      if (!kinds.has(traits)) kinds.set(traits, o);
    }
  });
  const each = (visit) => new Set(kinds.values()).forEach(visit);
  const direct = !quality.post || params.get('post') === '0';
  const toneMapping = renderer.toneMapping;
  if (!direct) renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(direct ? null : buffer);
  try {
    renderer.compile({ traverse: each, traverseVisible: () => {} }, camera, scene);
  } finally {
    renderer.setRenderTarget(null);
    renderer.toneMapping = toneMapping;
    compiling += performance.now() - started;
  }
}

// Waits for those programs, then draws the first frames behind the loading screen. Left
// to the first frame, the shaders would build one after another and freeze the page for
// many seconds on a fresh browser.
async function warmUp({ renderer }, loop) {
  const started = performance.now();
  $('stage').textContent = t('編譯材質', 'Preparing materials');
  $('bar').value = 0.78;
  await nextFrame();
  try {
    const programs = [...renderer.info.programs], total = programs.length || 1;
    for (let left = programs; left.length && performance.now() - started < 60000;) {
      left = left.filter((program) => !program.isReady());
      $('bar').value = 0.78 + 0.15 * (1 - left.length / total);
      if (left.length) await new Promise((resolve) => setTimeout(resolve, 15));
    }
    const compiled = performance.now();
    $('stage').textContent = t('調整光線', 'Adjusting the light');
    $('bar').value = 0.93;
    await nextFrame();
    for (let i = 0; i < 3; i++) {
      loop.draw(1 / 60);
      await nextFrame();
    }
    console.info(`[boot] requests ${compiling.toFixed(0)} ms, shaders ${(compiled - started).toFixed(0)} ms, first frames ${(performance.now() - compiled).toFixed(0)} ms`);
  } catch (error) {
    report('warm-up', error);
  }
}

async function boot() {
  const quality = chooseQuality(params), daytime = chooseDaytime(params);
  const line = document.querySelector('#boot .mark p');
  if (line) line.textContent = t(`海邊漁港小鎮　${daytime.label}試駕`, `A Japanese fishing port　${daytime.label}`);
  const renderer = new THREE.WebGLRenderer({
    canvas: $('view'), antialias: !quality.post && quality.detail > 0, powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = quality.shadowSize > 0;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const bus = createBus();
  const ctx = {
    renderer,
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(60, 1, 0.05, 6000),
    bus,
    input: createInput(bus),
    fullscreen: createFullscreen(bus),
    quality,
    daytime,
    sun: {
      direction: new THREE.Vector3(...daytime.sun).normalize(),
      color: new THREE.Color(1, 0.86, 0.68),
      intensity: 4,
    },
    params,
    // Moving or movable solids; see "Dynamic objects" in docs/ARCHITECTURE.md.
    dynamics: [],
    // Which view of a split screen is being drawn, and how much sooner things may get
    // simple in it, because it is small. One view that fills the screen: 0 and 1.
    view: { turn: 0, coarse: 1 },
  };

  const modules = {};
  ctx.modules = modules;
  const only = params.get('only')?.split(',');
  const wanted = MODULES.filter(([name]) => (only ? only.includes(name) : !__HOLD__.includes(name)));
  // Fetch all files at once; background painters start as soon as their file has arrived.
  for (const [, , file] of wanted) FILES[file]?.().catch(() => {}); // reported below
  for (const [i, [name, label, file, factory]] of wanted.entries()) {
    $('stage').textContent = label;
    $('bar').value = (0.75 * i) / wanted.length;
    await nextFrame();
    const started = performance.now();
    try {
      if (!FILES[file]) throw new Error(`module not delivered yet (${file})`);
      const made = await (await FILES[file]())[factory](ctx);
      modules[name] = made;
      // Before the sky there is no sun yet, and the lights are part of every program.
      if (made?.object3d && modules.sky && name !== 'sky') compile(ctx, made.object3d);
      if (made?.object3d) ctx.scene.add(made.object3d);
      if (name === 'sky') compile(ctx, ctx.scene);
      if (name === 'world') {
        ctx.world = made;
        ctx.track = made.track;
        ctx.placement = createPlacement(made);
      }
      console.info(`[boot] ${name} ${(performance.now() - started).toFixed(0)} ms`);
    } catch (error) {
      report(name, error);
    }
  }

  const pacer = createPacer(quality, () => resize());
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(pixelRatioFor(quality, w, h) * pacer.scale);
    renderer.setSize(w, h, false);
    ctx.camera.aspect = w / h;
    ctx.camera.updateProjectionMatrix();
    if (ctx.party?.active) ctx.party.resize(w, h);
    else modules.post?.resize?.(w, h);
  };
  ctx.resize = resize;
  addEventListener('resize', resize);
  resize();

  // Cascaded shadows patch every lit material, so this runs once all of them exist.
  try {
    modules.sky?.finalize?.(ctx.scene);
  } catch (error) {
    report('shadows', error);
  }

  const devView = createDevView(ctx, modules);
  const state = modules.vehicle?.state;
  const updates = Object.entries(modules).filter(([, m]) => m?.update);
  quality.scale = () => modules.post?.governor?.scale ?? pacer.scale;
  let paused = false, running = false;
  bus.on('pause', ({ on }) => { paused = on; });

  const loop = createLoop({
    step(dt) {
      if (ctx.party?.active) ctx.party.step(dt);
      else if (!paused) modules.vehicle?.step(dt);
    },
    render(dt, alpha) {
      if (running) {
        pacer.update(dt);
        if (modules.hud?.onTitle && pacer.tooMuch(dt) && pacer.stepDown()) location.reload();
      }
      ctx.input.update(dt);
      // Several people on a split screen: src/party moves and draws everything itself.
      if (ctx.party?.active) {
        try {
          ctx.party.render(dt, alpha);
        } catch (error) {
          report('party', error);
        }
        return;
      }
      const simDt = paused ? 0 : dt;
      if (!paused) modules.vehicle?.interpolate(alpha);
      for (const [name, module] of updates) {
        try {
          module.update(simDt, state);
        } catch (error) {
          report(name, error);
        }
      }
      devView?.update(dt);
      if (modules.post) modules.post.render(dt);
      else renderer.render(ctx.scene, ctx.camera);
    },
  });

  await warmUp(ctx, loop);
  $('bar').value = 1;
  $('boot').classList.add('done');
  bus.emit('ready');
  running = true;
  loop.start();
  // Inspection handle for testing in the browser console.
  window.__game = { ctx, modules, state, loop, faults, pacer };
  if (params.has('pilot')) (await import('./core/pilot.js')).installPilot(window.__game);
}

boot().catch((error) => report('boot', error));
