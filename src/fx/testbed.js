import * as THREE from 'three';

// Development only, loaded by hand from the console: a stand-in quay, sheds and
// car, a fake vehicle state, and a frame driver for tabs without animation frames.
export function createTestbed(game, { quay = !game.modules.world } = {}) {
  const { ctx, modules } = game;
  const { scene, camera, renderer } = ctx;
  const root = new THREE.Group();
  root.name = 'testbed';
  const std = (color, roughness = 0.9, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const add = (geo, mat, x, y, z, parent = root) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  if (quay) {
    add(new THREE.BoxGeometry(1400, 6, 700), std(0x77746c), 0, 0, 266);
    add(new THREE.BoxGeometry(1400, 0.02, 12), std(0x3d3d3f, 0.86), 0, 3.01, 600);
    const wall = [0xd9d7ce, 0x8c9499, 0x8a4b3a, 0xb9ab8d, 0xe9ebe6];
    for (let i = 0; i < 40; i++) {
      const h = 4 + (i * 7) % 6;
      add(new THREE.BoxGeometry(9, h, 10), std(wall[i % 5]), -300 + i * 15, 3 + h / 2, 584);
      add(new THREE.CylinderGeometry(0.12, 0.14, 9, 10), std(0x8d8d88), -300 + i * 15, 7.5, 592);
      add(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 12), std(0x39393a), -300 + i * 12, 3.25, 614.5);
    }
    for (let i = 0; i < 8; i++) {
      const boat = new THREE.Group();
      boat.position.set(-120 + i * 34, 0, 624 + (i % 3) * 9);
      add(new THREE.BoxGeometry(9, 1.6, 2.6), std(0xe9ebe6, 0.4), 0, 0.4, 0, boat);
      add(new THREE.BoxGeometry(2.4, 1.8, 1.8), std(0xe9ebe6, 0.4), -1.6, 2.1, 0, boat);
      add(new THREE.CylinderGeometry(0.05, 0.05, 5), std(0xdddddd), 1.5, 3.4, 0, boat);
      root.add(boat);
    }
    const hill = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), std(0x4c5c36));
    hill.position.set(500, -290, 0);
    hill.receiveShadow = hill.castShadow = true;
    root.add(hill);
    const cape = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), std(0x4c5c36));
    cape.position.set(-3600, -820, -700);
    root.add(cape);
    // Judging exposure: white, mid grey, black, saturated red.
    [0xf2f2f2, 0x777777, 0x0c0c0c, 0xc01818].forEach((c, i) => add(new THREE.SphereGeometry(0.6, 48, 24), std(c, 0.5), -6 + i * 1.6, 3.6, 604));
  }
  // The real car when it is there, a stand-in when it is not.
  const real = modules.car?.object3d;
  const car = real ?? new THREE.Group();
  if (!real) {
  const paint = new THREE.MeshPhysicalMaterial({ color: 0xa01010, metalness: 0.7, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03 });
  add(new THREE.SphereGeometry(1, 64, 32).scale(0.98, 0.42, 2.3), paint, 0, 0.55, 0, car);
  add(new THREE.SphereGeometry(1, 64, 32).scale(0.7, 0.42, 1.1), std(0x050607, 0.05), 0, 0.8, -0.1, car);
  for (let i = 0; i < 4; i++) {
    const w = add(new THREE.CylinderGeometry(0.345, 0.345, 0.28, 32).rotateZ(Math.PI / 2), std(0x161616), i % 2 ? -0.83 : 0.83, 0.345, i < 2 ? 1.33 : -1.33, car);
    w.castShadow = true;
  }
  root.add(car);
  }
  scene.add(root);

  const wheels = [0, 1, 2, 3].map(() => ({
    contact: true, point: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), surface: 'asphalt',
    spin: 0, spinVel: 0, steer: 0, compression: 0, slipRatio: 0, slipAngle: 0, slipSpeed: 0, load: 4300,
  }));
  const state = {
    position: new THREE.Vector3(0, 3.02, 600), quaternion: new THREE.Quaternion(),
    velocity: new THREE.Vector3(), angularVelocity: new THREE.Vector3(), accelLocal: new THREE.Vector3(),
    speed: 0, rpm: 3000, gear: 1, throttle: 0, brake: 0, handbrake: 0, steer: 0, wheels,
  };
  const heading = { yaw: Math.PI / 2 };
  const local = [[0.84, 0, 1.33], [-0.84, 0, 1.33], [0.825, 0, -1.33], [-0.825, 0, -1.33]].map((p) => new THREE.Vector3(...p));
  const up = new THREE.Vector3(0, 1, 0);
  const eye = new THREE.Vector3(), target = new THREE.Vector3();
  let script = null, view = null, time = 0;

  const scripts = {
    parked() { state.velocity.set(0, 0, 0); state.speed = 0; wheels.forEach((w) => { w.slipSpeed = 0; }); },
    burnout() {
      state.velocity.set(0, 0, 0); state.speed = 0; state.throttle = 1;
      wheels.forEach((w, i) => { w.slipSpeed = i > 1 ? 24 : 0; w.slipRatio = i > 1 ? 5 : 0; });
    },
    drift(dt) {
      const r = 17, v = 14, a = time * (v / r);
      state.position.set(Math.cos(a) * r + 20, 3.02, 520 + Math.sin(a) * r);
      state.velocity.set(-Math.sin(a) * v, 0, Math.cos(a) * v);
      heading.yaw = Math.atan2(state.velocity.x, state.velocity.z) - 0.65;
      state.speed = v; state.throttle = 0.8;
      wheels.forEach((w, i) => { w.slipSpeed = i > 1 ? 13 : 3; w.load = i % 2 ? 5400 : 3300; });
    },
    straight(dt) {
      const v = state.testSpeed ?? 60;
      state.velocity.set(v, 0, 0); state.speed = v;
      state.position.x += v * dt; if (state.position.x > 500) state.position.x = -500;
      heading.yaw = Math.PI / 2;
      wheels.forEach((w) => { w.slipSpeed = 0; });
    },
  };

  // Along the real course: arc length, speed, and how far the tail hangs out.
  const course = { s: 0, v: 0, side: 0, slide: 0, slip: 0, lateral: 0 };
  const at = {}, hit = { normal: new THREE.Vector3() };
  const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
  scripts.road = (dt) => {
    const { track, world } = ctx;
    course.s = (course.s + course.v * dt) % track.length;
    const p = track.sample(course.s, at) ?? at;
    _y.copy(p.up);
    _z.copy(p.tangent).applyAxisAngle(_y, course.slide).normalize();
    _x.crossVectors(_y, _z).normalize();
    state.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    state.position.copy(p.pos).addScaledVector(p.right, -course.lateral);
    state.velocity.copy(p.tangent).multiplyScalar(course.v);
    state.speed = course.v; state.trackS = course.s; state.throttle = 1; state.rpm = 6500;
    wheels.forEach((w, i) => {
      w.point.copy(local[i]).applyQuaternion(state.quaternion).add(state.position);
      const g = world.ground(w.point.x, w.point.z, w.point.y + 0.5, hit) ?? hit;
      w.point.y = g.height; w.normal.copy(g.normal); w.surface = g.surface;
      w.slipSpeed = i > 1 ? course.slip : course.slip * 0.2; w.slipRatio = i > 1 ? course.slip / 8 : 0;
      w.spinVel = course.v / 0.345; w.spin += w.spinVel * dt;
    });
  };

  const bed = {
    course,
    root, car, state, heading, scripts, wheels,
    run(name) { script = scripts[name]; time = 0; },
    // cam/look in world space, or a chase offset relative to the car when chase is set.
    view(cam, look, chase = false) { view = { cam, look, chase }; },
    step(dt) {
      time += dt;
      script?.(dt);
      if (script !== scripts.road) state.quaternion.setFromAxisAngle(up, heading.yaw);
      if (script !== scripts.road) wheels.forEach((w, i) => w.point.copy(local[i]).applyQuaternion(state.quaternion).add(state.position));
      car.position.copy(state.position);
      car.quaternion.copy(state.quaternion);
      if (view) {
        eye.set(...view.cam); target.set(...view.look);
        if (view.chase) {
          eye.applyQuaternion(state.quaternion).add(state.position);
          target.applyQuaternion(state.quaternion).add(state.position);
        }
        camera.position.copy(eye);
        camera.lookAt(target);
      }
    },
    // Runs whole frames synchronously and returns the last frame as a data URL.
    frames(n = 1, dt = 1 / 60, { shot = 0 } = {}) {
      for (let i = 0; i < n; i++) {
        bed.step(dt);
        for (const m of Object.values(modules)) m?.update?.(dt, state);
        if (modules.post) modules.post.render(dt);
        else renderer.render(scene, camera);
      }
      if (!shot) return null;
      const c = document.createElement('canvas');
      c.width = shot;
      c.height = Math.round((shot * renderer.domElement.height) / renderer.domElement.width);
      c.getContext('2d').drawImage(renderer.domElement, 0, 0, c.width, c.height);
      return c;
    },
  };
  // Several views on one canvas: [[cam, look, chase?, warmup frames?], ...]
  bed.sheet = (views, { cols = 2, width = 1920, frames = 6 } = {}) => {
    const c = document.createElement('canvas');
    const w = Math.floor(width / cols), h = Math.round((w * 9) / 16);
    c.width = w * cols;
    c.height = h * Math.ceil(views.length / cols);
    const g = c.getContext('2d');
    views.forEach(([cam, look, chase, warm], i) => {
      bed.view(cam, look, chase);
      g.drawImage(bed.frames(warm ?? frames, 1 / 60, { shot: w }), (i % cols) * w, Math.floor(i / cols) * h);
    });
    c.id = 'shotc';
    c.style.cssText = 'position:fixed;inset:0;margin:auto;max-width:100%;max-height:100%;z-index:99;background:#000';
    document.getElementById('shotc')?.remove();
    document.body.appendChild(c);
    return { faults: [...game.faults], info: { ...renderer.info.render } };
  };
  if (modules.post) modules.post.state = state;
  bed.reset = () => modules.fx?.clear();

  // Frames in small batches, so the GPU never has a long queue to work off.
  const gl = renderer.getContext();
  bed.run4 = async (n, dt = 1 / 60) => {
    for (let i = 0; i < n; i += 6) {
      bed.frames(Math.min(6, n - i), dt);
      gl.finish();
      await new Promise((r) => setTimeout(r, 1));
    }
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const onCar = (x, y, z) => V(x, y, z).applyQuaternion(state.quaternion).add(state.position);
  // Each scene sets the stage and runs up to the moment worth looking at.
  bed.scenes = {
    // On the real course: arc length, speed, tail angle, tyre slip, camera, target, frames.
    async road({ s = 200, v = 0, slide = 0, slip = 0, lateral = 0, cam = [0, 1.7, -6], look = [0, 0.9, 3], n = 60, fov = 60 }) {
      Object.assign(course, { s, v, slide, slip, lateral });
      camera.fov = fov; camera.updateProjectionMatrix();
      bed.run('road'); bed.view(cam, look, true);
      await bed.run4(n);
    },
    async free(cam, look) { bed.view(cam, look); await bed.run4(30); },
    async driftOver() { bed.run('drift'); bed.view([-6, 7, 496], [22, 3, 522]); await bed.run4(300); },
    async driftChase() { bed.run('drift'); bed.view([0, 1.8, -6.2], [0, 0.8, 3], true); await bed.run4(300); },
    async burnout() { bed.run('burnout'); bed.view([0, 1.9, -7], [0, 0.9, 2], true); await bed.run4(170); },
    async linger() { await bed.scenes.burnout(); bed.run('parked'); bed.view([-7, 2.2, -6], [0, 1, -1], true); await bed.run4(110); },
    async scrape() {
      bed.run('straight'); state.position.set(-20, 3.02, 611); state.testSpeed = 30;
      bed.view([3.4, 1.5, -5.5], [-1.4, 0.7, 2], true);
      for (let i = 0; i < 40; i++) {
        bed.step(0);
        ctx.bus.emit('impact', { point: onCar(-1, 0.55, 1.6), normal: V(0, 0, -1), impulse: 900 });
        bed.frames(1);
      }
    },
    async flame() {
      bed.run('straight'); state.position.set(-20, 3.02, 600); state.testSpeed = 20;
      bed.view([1.6, 1.1, -5], [0, 0.6, -1.5], true); await bed.run4(60);
      ctx.bus.emit('backfire', { strength: 1.2 }); bed.frames(3);
    },
    async gravel() {
      bed.run('straight'); state.position.set(-20, 3.02, 603); state.testSpeed = 24;
      wheels.forEach((w, i) => { w.surface = i % 2 ? 'gravel' : 'grass'; });
      bed.view([-3, 1.8, -7], [0, 0.7, 2], true); await bed.run4(120);
      wheels.forEach((w) => { w.surface = 'asphalt'; });
    },
    async fast(speed = 78) {
      bed.run('straight'); state.position.set(-150, 3.02, 600); state.testSpeed = speed;
      bed.view([0, 1.5, -5.2], [0, 1.0, 6], true); await bed.run4(60);
    },
    async harbour() { bed.run('parked'); state.position.set(0, 3.02, 600); bed.view([-20, 6, 618], [-60, 5, 640]); await bed.run4(30); },
    async away() { bed.run('parked'); state.position.set(0, 3.02, 600); bed.view([0, 9, 618], [300, 12, 720]); await bed.run4(30); },
    async low() { bed.run('parked'); state.position.set(0, 3.02, 600); bed.view([-60, 1.2, 640], [-90, 1.0, 655]); await bed.run4(30); },
  };
  // The puff atlas: opacity on the left, a lit view on the right.
  bed.atlas = async () => {
    const { Fullscreen } = await import('./fullscreen.js');
    const t = modules.fx.smoke.atlas.textures;
    const view = new Fullscreen({
      uniforms: { a: { value: t[0] }, b: { value: t[1] } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D a, b;
        void main() { vec2 u = fract(vUv * vec2(2.0, 1.0)); vec4 A = texture2D(a, u), B = texture2D(b, u);
          vec3 lit = mix(vec3(0.10, 0.16, 0.26), vec3(A.r * 0.8 + A.b * 0.25), A.a);
          gl_FragColor = vec4(vUv.x < 0.5 ? vec3(A.a) : sqrt(lit), 1.0); }`,
    });
    view.render(renderer, null);
    const c = document.createElement('canvas');
    c.width = 1920; c.height = 960;
    c.getContext('2d').drawImage(renderer.domElement, 0, 0, 1920, 960);
    view.dispose();
    return bed.show(c);
  };
  // The fixed views every lighting change is judged by.
  bed.tour = (list, options, more = {}) => bed.album(list.map((s) => ['road', { s, v: 12, n: 24, ...more }]), options);
  // What the exposure meter reads at each place.
  bed.meters = async (list) => {
    const out = {};
    for (const s of list) { await bed.scenes.road({ s, v: 12, n: 18 }); out[s] = +modules.post.meter().toFixed(2); }
    return out;
  };
  // Any texture on its own, times a gain.
  bed.peek = async (texture, gain = 1) => {
    const { Fullscreen } = await import('./fullscreen.js');
    const view = new Fullscreen({ uniforms: { t: { value: texture }, g: { value: gain } },
      fragmentShader: 'varying vec2 vUv; uniform sampler2D t; uniform float g; void main() { gl_FragColor = vec4(texture2D(t, vUv).rgb * g, 1.0); }' });
    view.render(renderer, null);
    const c = document.createElement('canvas');
    c.width = 1920; c.height = 1080;
    c.getContext('2d').drawImage(renderer.domElement, 0, 0, 1920, 1080);
    view.dispose();
    return bed.show(c);
  };
  bed.show = (c) => {
    c.id = 'shotc';
    c.style.cssText = 'position:fixed;inset:0;margin:auto;max-width:100%;max-height:100%;z-index:99;background:#000';
    document.getElementById('shotc')?.remove();
    document.body.appendChild(c);
    return { url: location.search, mods: Object.keys(modules).join(), faults: [...game.faults], err: gl.getError(), lost: gl.isContextLost() };
  };
  // Median GPU milliseconds per label over real frames, one at a time.
  bed.measure = async (frames = 90, tweak = null) => {
    const { createGpuTimer } = await import('./gpuTimer.js');
    const own = (bed.timer ??= createGpuTimer(renderer));
    const seen = {};
    const note = (label, ms) => { (seen[label] ??= []).push(ms); };
    const chain = modules.post?.timer;
    tweak?.(true);
    for (let i = 0; i < frames; i++) {
      bed.step(1 / 60);
      own.begin('updates (probe)');
      for (const m of Object.values(modules)) m?.update?.(1 / 60, state);
      own.end();
      const cpu = performance.now();
      if (modules.post && !modules.post.plain) modules.post.render(1 / 60);
      else { own.begin('plain'); renderer.render(scene, camera); own.end(); }
      note('cpu render', performance.now() - cpu);
      gl.finish();
      await new Promise((r) => setTimeout(r, 1));
      own.poll(note);
      chain?.poll?.(note);
    }
    tweak?.(false);
    const out = {};
    let sum = 0;
    for (const [k, list] of Object.entries(seen)) {
      list.splice(0, Math.min(10, list.length >> 1));
      list.sort((a, b) => a - b);
      out[k] = [list[list.length >> 1], list[Math.floor(list.length * 0.9)]].map((v) => +v.toFixed(2));
      if (k !== 'cpu render') sum += out[k][0];
    }
    out.sum = +sum.toFixed(2);
    out.calls = renderer.info.render.calls;
    out.triangles = renderer.info.render.triangles;
    return out;
  };
  bed.album = async (names, { cols = 2, width = 1920 } = {}) => {
    const c = document.createElement('canvas');
    const w = Math.floor(width / cols), h = Math.round((w * 9) / 16);
    c.width = w * cols; c.height = h * Math.ceil(names.length / cols);
    const g = c.getContext('2d');
    for (let i = 0; i < names.length; i++) {
      modules.fx?.clear();
      state.throttle = 0;
      const [name] = [].concat(names[i]);
      await bed.scenes[name](...[].concat(names[i]).slice(1));
      g.drawImage(bed.frames(1, 1 / 60, { shot: w }), (i % cols) * w, Math.floor(i / cols) * h);
    }
    return bed.show(c);
  };
  if (!real) {
    modules.sky.shadow.nearOnly = car;
    modules.sky.probe?.exclude(car);
    modules.sky.probe?.attach(car);
    modules.sky.forceProbe = true;
  }
  return bed;
}

// While a test is running, a file saved elsewhere must not reload this tab.
import.meta.hot?.on('vite:beforeFullReload', () => new Promise(() => {}));

// Waits for the game, stops its loop and hands over the bed.
export async function openTestbed(options) {
  const start = performance.now();
  while (!window.__game && performance.now() - start < 30000) await new Promise((r) => setTimeout(r, 100));
  if (!window.__game) throw new Error(document.getElementById('faults')?.textContent || 'the game did not start');
  window.__game.loop.stop();
  return (window.B ??= createTestbed(window.__game, options));
}
