// Development aids: a stand-in environment and floor for viewing the car without the
// sky department, and a zebra-stripe material for judging surface fairness.
import * as THREE from 'three';

export function studioEnvironment(renderer, sun) {
  const scene = new THREE.Scene();
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { sun: { value: sun.direction } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 d; uniform vec3 sun;
      float h1(float n){ return fract(sin(n * 91.7) * 4375.5); }
      float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        float a = h1(i.x + i.y*57.0), b = h1(i.x+1.0 + i.y*57.0), c = h1(i.x + (i.y+1.0)*57.0), e = h1(i.x+1.0 + (i.y+1.0)*57.0);
        return mix(mix(a,b,f.x), mix(c,e,f.x), f.y); }
      void main(){
        vec3 r = normalize(d);
        float s = max(dot(r, sun), 0.0);
        vec3 sky = mix(vec3(0.95,0.86,0.74), vec3(0.20,0.38,0.70), pow(max(r.y,0.0), 0.45));
        sky = mix(sky, vec3(1.5,1.1,0.75), pow(s, 6.0) * 0.6) + vec3(14.0,10.0,6.5) * smoothstep(0.996, 0.999, s);
        vec2 q = r.xz / (r.y + 0.12) * 1.6;
        float c = ns(q) * 0.55 + ns(q*2.1) * 0.3 + ns(q*4.3) * 0.15;
        sky = mix(sky, vec3(1.35,1.25,1.15), smoothstep(0.52, 0.8, c) * smoothstep(0.02, 0.25, r.y) * 0.75);
        float a = atan(r.z, r.x);
        float block = h1(floor(a * 9.0)), top = 0.06;
        vec3 wall = mix(vec3(0.16,0.15,0.14), vec3(0.42,0.38,0.33), h1(floor(a*9.0)+7.0)) * (0.7 + 0.6 * max(dot(normalize(vec3(r.x,0.0,r.z)), -sun), 0.0));
        vec3 col = r.y < top ? wall : sky;
        vec3 ground = vec3(0.105,0.10,0.095) * (1.0 + 0.4 * smoothstep(-0.3, 0.0, r.y));
        col = mix(ground, col, smoothstep(-0.006, 0.006, r.y));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), material));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0, 0.1, 100);
  pmrem.dispose();
  return target.texture;
}

export function studioFloor() {
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshStandardMaterial({ color: 0x4a4a4b, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  return floor;
}

export const zebraMaterial = () => new THREE.ShaderMaterial({
  vertexShader: `varying vec3 n; varying vec3 w;
    void main(){ n = mat3(modelMatrix) * normal; vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
  fragmentShader: `varying vec3 n; varying vec3 w;
    void main(){ vec3 r = reflect(normalize(w - cameraPosition), normalize(n));
      float s = r.y * 9.0, f = abs(fract(s) - 0.5) * 2.0, e = fwidth(s) * 2.0;
      gl_FragColor = vec4(vec3(mix(0.04, 0.95, smoothstep(0.5 - e, 0.5 + e, f))), 1.0); }`,
});

// ?studio=1 puts contact sheets on window.__sheet: renders several views in one go
// onto an overlay canvas, supersampled, whatever the frame loop is doing.
const VIEWS = {
  f34: [[3.9, 1.25, 4.9], [0.05, 0.52, 0.25], 14.5],
  side: [[9, 0.95, 0.05], [0, 0.56, 0.05], 12.5],
  r34: [[3.7, 1.6, -5.0], [0.05, 0.55, -0.1], 15],
  front: [[0, 0.85, 8], [0, 0.55, 0], 11.5],
  rear: [[0, 1.0, -8], [0, 0.55, 0], 11.5],
  top: [[0.001, 11, 0], [0, 0, 0], 12],
};
export function installSheet(ctx) {
  const eye = new THREE.Vector3(), target = new THREE.Vector3();
  window.__sheet = (names = Object.keys(VIEWS), { cols = 2, W = 1600, H = 900, ss = 2, interior = true, state, before } = {}) => {
    document.getElementById('boot').style.display = 'none';
    let out = document.getElementById('sheet');
    if (!out) {
      out = document.createElement('canvas');
      out.id = 'sheet';
      out.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:99';
      document.body.append(out);
    }
    out.width = W;
    out.height = H;
    const g = out.getContext('2d'), rows = Math.ceil(names.length / cols), w = Math.floor(W / cols), h = Math.floor(H / rows);
    const { renderer, scene } = ctx, camera = new THREE.PerspectiveCamera(32, w / h, 0.02, 3000);
    const inside = window.__game?.modules.car?.interior?.object3d;
    const shown = inside?.visible;
    if (inside) inside.visible = interior;
    const ratio = renderer.getPixelRatio(), size = renderer.getSize(new THREE.Vector2());
    renderer.setPixelRatio(1);
    renderer.setSize(w * ss, h * ss, false);
    const car = window.__game?.modules.car;
    for (let k = 0; k < 90; k++) car?.update(1 / 60, state);
    before?.();
    const info = [];
    names.forEach((name, k) => {
      const [e, t, fov] = typeof name === 'string' ? VIEWS[name] : name;
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.position.copy(eye.fromArray(e));
      if (Math.abs(e[0]) < 0.01 && e[1] > 5) camera.up.set(1, 0, 0); else camera.up.set(0, 1, 0);
      camera.lookAt(target.fromArray(t));
      renderer.render(scene, camera);
      info.push([renderer.info.render.calls, renderer.info.render.triangles]);
      g.drawImage(renderer.domElement, (k % cols) * w, Math.floor(k / cols) * h, w, h);
    });
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.x, size.y, false);
    if (inside) inside.visible = shown;
    return JSON.stringify(info);
  };
  // The same through the game's own sky, shadows and post chain, parked at track s.
  // View points are in car axes.
  window.__scene = (views, { s = 300, lateral = 0, cols = 2, W = 1600, H = 900, mode = 'orbit', frames = 14, pose = {} } = {}) => {
    const { modules } = window.__game, { camera, renderer } = ctx;
    window.__game.loop.stop();
    document.getElementById('boot').style.display = 'none';
    const state = poseState(pose);
    if (ctx.track) {
      const at = { pos: new THREE.Vector3(), tangent: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3() };
      const p = ctx.track.sample(s, at) ?? at, side = new THREE.Vector3().crossVectors(p.up, p.tangent).normalize();
      state.position = p.pos.clone().addScaledVector(side, lateral);
      state.quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, new THREE.Vector3().crossVectors(p.tangent, side), p.tangent));
      state.trackS = s;
    }
    let out = document.getElementById('sheet');
    if (!out) {
      out = document.createElement('canvas');
      out.id = 'sheet';
      out.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:99';
      document.body.append(out);
    }
    out.width = W;
    out.height = H;
    const g = out.getContext('2d'), w = Math.floor(W / cols), h = Math.floor(H / Math.ceil(views.length / cols));
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    modules.post?.resize?.(w, h);
    modules.car.setView(mode);
    for (let k = 0; k < 90; k++) modules.car.update(1 / 60, state);
    const car = modules.car.object3d;
    car.updateMatrixWorld(true);
    const info = [];
    views.forEach((view, k) => {
      const [e, t, fov] = typeof view === 'string' ? VIEWS[view] : view;
      camera.fov = fov;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      camera.position.copy(car.localToWorld(eye.fromArray(e)));
      camera.up.set(0, 1, 0).applyQuaternion(car.quaternion);
      camera.lookAt(car.localToWorld(target.fromArray(t)));
      camera.updateMatrixWorld(true);
      for (let f = 0; f < frames; f++) {
        modules.sky?.update(1 / 60, state);
        if (modules.post) modules.post.render(1 / 60); else renderer.render(ctx.scene, camera);
      }
      info.push(renderer.info.render.calls);
      g.drawImage(renderer.domElement, (k % cols) * w, Math.floor(k / cols) * h, w, h);
    });
    return JSON.stringify(info);
  };
  // Looks for NaN and Inf: every car mesh alone, from all sides, in half float.
  window.__nan = (size = 320) => {
    const { renderer, scene } = ctx, car = window.__game.modules.car.object3d;
    window.__game.loop.stop();
    const target = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType });
    const px = new Uint16Array(size * size * 4), meshes = [], shown = new Map(), bad = [];
    let top = 0;
    scene.traverse((o) => {
      let own = false;
      for (let a = o; a; a = a.parent) own ||= a === car;
      if (!o.isMesh && !o.isPoints && !o.isSprite) return;
      shown.set(o, o.visible);
      o.visible = false;
      if (own) meshes.push(o);
    });
    const cam = new THREE.PerspectiveCamera(36, 1, 0.001, 50), ball = new THREE.Sphere(), was = renderer.shadowMap.autoUpdate;
    // The haze shader clamps what reaches it, which would hide the fault
    const { fog } = scene;
    scene.fog = null;
    cam.layers.enableAll();
    renderer.shadowMap.autoUpdate = false;
    try {
      for (const mesh of meshes) {
        const { position, normal } = mesh.geometry.attributes;
        let flat = 0;
        for (let k = 0; normal && k < position.count; k++) if (!(Math.hypot(normal.getX(k), normal.getY(k), normal.getZ(k)) > 0.5)) flat++;
        mesh.visible = true;
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        ball.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld);
        // In full sun, whatever the pose: highlights are where values run away
        const shaded = mesh.receiveShadow;
        mesh.receiveShadow = false;
        let nan = 0, inf = 0, peak = 0;
        for (let k = 0; k < 40; k++) {
          const h = 1 - ((k + 0.5) / 40) * 2, a = k * 2.399963, r = Math.sqrt(1 - h * h), near = k % 3 ? 3.3 : 1.2;
          cam.position.set(Math.cos(a) * r, h, Math.sin(a) * r).multiplyScalar(ball.radius * near).add(ball.center);
          cam.lookAt(ball.center);
          renderer.setRenderTarget(target);
          renderer.clear();
          renderer.render(scene, cam);
          renderer.readRenderTargetPixels(target, 0, 0, size, size, px);
          for (let i = 0; i < px.length; i++) if ((px[i] & 0x7c00) === 0x7c00) (px[i] & 0x3ff ? nan++ : inf++); else if (px[i] < 0x8000) peak = Math.max(peak, px[i]);
        }
        mesh.visible = false;
        mesh.receiveShadow = shaded;
        top = Math.max(top, THREE.DataUtils.fromHalfFloat(peak));
        if (nan || inf || flat) bad.push(`${mesh.name || mesh.parent?.name}/${mesh.material.name || mesh.material.type}: nan ${nan} inf ${inf} zero normals ${flat}`);
      }
    } finally {
      for (const [o, v] of shown) o.visible = v;
      renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = was;
      scene.fog = fog;
      target.dispose();
    }
    return `${meshes.length} meshes; brightest ${top.toFixed(0)}; ${bad.join(' | ') || 'clean'}`;
  };
  window.__state = poseState;
  window.__count = () => {
    const rows = [];
    let total = 0, calls = 0;
    window.__game.modules.car.exterior.object3d.traverse((o) => {
      if (!o.isMesh) return;
      const n = o.geometry.index.count / 3;
      total += n;
      calls++;
      rows.push(`${o.name || o.parent.parent?.name || '-'}:${n}`);
    });
    return `${total} tris, ${calls} meshes; ${rows.join(' ')}`;
  };
}

// A plausible vehicle state for posing the car: __state({ speed, brake, steer, c: [compressions] })
export const poseState = ({ c = [0, 0, 0, 0], spin = 0.4, steer = 0, ...rest } = {}) => ({
  position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 },
  velocity: new THREE.Vector3(), angularVelocity: new THREE.Vector3(), accelLocal: new THREE.Vector3(),
  speed: 0, rpm: 1000, gear: 1, throttle: 0, brake: 0, handbrake: 0, steer, engineLoad: 0, boost: 0, motorPower: 0, battery: 0.8,
  lapTime: 0, lastLap: 0, bestLap: 0, trackS: 0,
  wheels: [0, 1, 2, 3].map((i) => ({
    contact: true, point: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), surface: 'asphalt', spin, spinVel: 0,
    steer: i < 2 ? steer : 0, compression: c[i], slipRatio: 0, slipAngle: 0, slipSpeed: 0, load: 4300,
  })),
  ...rest,
});
