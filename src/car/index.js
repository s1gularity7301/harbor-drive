import * as THREE from 'three';
import { CAR, setCar } from '../core/carSpec.js';
import { CARS } from './garage.js';

const PARTS = import.meta.glob(['./exterior/index.js', './interior/index.js']);
const body = async (id) => (await CARS[id].load()).default;

export async function createCar(ctx) {
  const object3d = new THREE.Group();
  object3d.name = 'car';
  const parts = [];
  const byName = {};
  let model = null;

  // The car chosen last; when it cannot be loaded or built, the first one of the menu, so that
  // there is always a car and a page to choose another one.
  const start = async (part) => {
    try {
      model ??= await body(CAR.id);
      part.wear?.(model);
    } catch (error) {
      const [first] = Object.keys(CARS);
      if (CAR.id === first) throw error;
      console.error(`[car] ${CAR.id} could not be put on, taking ${first}`, error);
      setCar(first);
      model = await body(first);
      for (const one of [...parts, part]) one.wear?.(model);
    }
  };
  for (const [name, file, factory] of [
    ['exterior', './exterior/index.js', 'createExterior'],
    ['interior', './interior/index.js', 'createInterior'],
  ]) {
    if (!PARTS[file]) {
      console.warn(`[car] not delivered yet: ${file}`);
      continue;
    }
    const part = (await PARTS[file]())[factory](ctx);
    await start(part);
    object3d.add(part.object3d);
    parts.push(part);
    byName[name] = part;
  }

  let view = 'chase', wanted = CAR.id;
  const setView = (mode) => { view = mode; parts.forEach((part) => part.setView?.(mode)); };
  ctx.bus.on('camera', ({ mode }) => setView(mode));
  setView('chase');

  const put = (id, next) => {
    setCar(id);
    ctx.modules?.vehicle?.wear(); // before anyone looks at it again
    for (const part of parts) part.wear?.(next);
    setView(view);
  };

  return {
    object3d,
    ...byName,
    setView,
    get id() { return CAR.id; },
    // Another car, for good: the departments follow the 'car' event. Resolves to false when
    // yet another one was asked for while this one was loading. If it cannot be loaded or
    // built, the car that was there stays and the error goes to the caller.
    async choose(id) {
      wanted = id;
      if (id === CAR.id) return true;
      const next = await body(id), before = CAR.id;
      if (wanted !== id) return false;
      try {
        put(id, next);
      } catch (error) {
        put(before, model);
        throw error;
      }
      model = next;
      ctx.bus.emit('car', { id });
      return true;
    },
    update(dt, state) {
      if (state) {
        object3d.position.copy(state.position);
        object3d.quaternion.copy(state.quaternion);
      }
      for (const part of parts) part.update?.(dt, state);
    },
  };
}
