// The split screen. Every view is a picture of its own, drawn straight into its part of the
// canvas; what does not depend on who is looking is moved on once a frame.
import * as THREE from 'three';
import { dress } from '../physics/dress.js';

// Parts of the screen as shares of it: left, top, width, height.
export function partsFor(count, stacked) {
  if (count <= 1) return [[0, 0, 1, 1]];
  if (count === 2) return stacked ? [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]] : [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]];
  return [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]].slice(0, count);
}

export function createViews(ctx, racers, stacked) {
  const { renderer, scene, camera, modules, view } = ctx;
  const { sky, post, fx, world, sea, town, harbor, nature, race, audio } = modules;
  const n = racers.length, parts = partsFor(n, stacked), many = n > 2;
  const alone = { vehicle: modules.vehicle, car: modules.car };
  const looks = racers.map((r, i) => sky?.lend?.(r.object3d, many ? 2 * n : n, many ? 2 * i : i)), sights = racers.map(() => post?.lend?.());
  const flat = { stunts: modules.stunts?.object3d, line: modules.guide?.object3d, car: modules.car?.object3d };
  const shown = Object.fromEntries(Object.entries(flat).map(([name, o]) => [name, o?.visible]));
  for (const o of Object.values(flat)) if (o) o.visible = false;
  for (const r of racers) scene.add(r.things);
  ctx.crowd = racers.map((r) => r.state.position);
  const { ao } = post?.passes ?? {}, dark = ao?.enabled;
  if (ao && many) ao.enabled = false; // in a quarter of the screen it costs more than it shows

  let coarse = 1; // see ctx.view in main.js
  const rects = parts.map(() => ({ x: 0, y: 0, w: 1, h: 1 }));
  function resize() {
    const w = innerWidth, h = innerHeight;
    parts.forEach(([x, y, a, b], i) => {
      // Whole pixels, so that no line of the page shows between two views.
      const left = Math.round(x * w), top = Math.round(y * h);
      Object.assign(rects[i], { x: left, w: Math.round((x + a) * w) - left, h: Math.round((y + b) * h) - top });
      rects[i].y = h - top - rects[i].h; // counted from below
      racers[i].camera.aspect = rects[i].w / rects[i].h;
      racers[i].camera.updateProjectionMatrix();
    });
    coarse = Math.max(1, h / rects[0].h);
    post?.split?.({ count: n, width: rects[0].w, height: rects[0].h });
  }

  function look(from) {
    camera.position.copy(from.position);
    camera.quaternion.copy(from.quaternion);
    camera.fov = from.fov;
    camera.near = from.near;
    camera.far = from.far;
    camera.aspect = from.aspect;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  // Another car is left out where neither it nor its shadow can be in the picture.
  const seen = new THREE.Frustum(), matrix = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 4);
  function hide(viewer) {
    seen.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const q of racers) {
      ball.center.copy(q.state.position);
      const d = ball.center.distanceTo(camera.position);
      q.object3d.visible = q === viewer || d < 18 || (d < 900 && seen.intersectsSphere(ball));
    }
  }

  return {
    parts, rects, looks, sights, resize,
    // The cars themselves, whoever looks at them.
    move(dt, alpha) {
      for (const r of racers) {
        dress(r.car);
        r.vehicle.interpolate(alpha);
        r.object3d.position.copy(r.state.position);
        r.object3d.quaternion.copy(r.state.quaternion);
        r.object3d.updateMatrixWorld();
        r.cameras.update(dt, r.state);
        r.fx.update(dt, r.state);
        r.rumble.update(r.state);
        r.hear(dt);
      }
    },
    // `everybody` stands where the start lights look for the car that they hold.
    draw(dt, everybody) {
      const share = Math.max(dt / n, 1e-6); // what picks things by camera must run in a pause too
      for (let i = 0; i < n; i++) {
        const r = racers[i], { state } = r, once = i === 0 ? dt : 0, { x, y, w, h } = rects[i];
        dress(r.car);
        modules.vehicle = r.vehicle;
        modules.car = r.stand;
        look(r.camera);
        hide(r);
        view.turn = i;
        view.coarse = coarse;
        for (const q of racers) q.guide.object3d.visible = false;
        r.guide.update(dt, state);
        post?.use?.(sights[i]);
        sky?.use?.(looks[i]);
        // With no other car near, nothing that throws a shadow around it moves: then the
        // shadows of the place are drawn every other frame, by turns.
        if (many && sky?.shadow) sky.shadow.calm = !racers.some((q) => q !== r && q.state.position.distanceToSquared(state.position) < 48 ** 2);
        sky?.update(once, state, dt);
        world?.update?.(once, state);
        if (i === 0) sea?.update(dt, state);
        town?.update(once, state);
        harbor?.update(share, state);
        nature?.update(share, state);
        if (i === 0) {
          modules.vehicle = everybody;
          race?.update(dt, state);
          modules.vehicle = r.vehicle;
        }
        for (const q of racers) {
          if (i === 0) dress(q.car);
          if (i === 0 || q.object3d.visible) q.exterior.update(once, q.state);
        }
        dress(r.car);
        if (i === 0) fx?.smoke.update(dt); else fx?.look();
        fx?.streaks?.update(state, sky?.indoor ?? 0, false);
        renderer.setViewport(x, y, w, h);
        renderer.setScissor(x, y, w, h);
        renderer.setScissorTest(true);
        if (post) {
          post.fit?.();
          post.render(dt, i === 0 ? dt : 0);
        } else renderer.render(scene, camera);
      }
      renderer.setScissorTest(false);
      Object.assign(view, { turn: 0, coarse: 1 });
      Object.assign(modules, alone);
      audio?.update(dt, null);
    },
    // Back to one picture of the car that the game is built around.
    dispose() {
      for (const r of racers) scene.remove(r.things);
      for (const [name, o] of Object.entries(flat)) if (o) o.visible = shown[name];
      ctx.crowd = null;
      if (ao) ao.enabled = dark;
      Object.assign(modules, alone);
      sky?.use?.();
      post?.split?.(null);
      looks.forEach((one) => one?.dispose?.());
      sights.forEach((one) => one?.dispose?.());
      renderer.setScissorTest(false);
      ctx.resize();
    },
  };
}
