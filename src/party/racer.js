// One player of several: a car with physics, body, line, effects, camera and sound of its
// own. Each department gets a context in which only that player exists; what belongs to the
// place (sky, scenery, sea) is shared.
import * as THREE from 'three';
import { createAudio } from '../audio/index.js';
import { createCameras } from '../camera/index.js';
import { createExterior } from '../car/exterior/index.js';
import { CARS } from '../car/garage.js';
import { createBus } from '../core/bus.js';
import { CAR } from '../core/carSpec.js';
import { createRumble } from '../core/rumble.js';
import { createFx } from '../fx/index.js';
import { createGuide } from '../guide/index.js';
import { dress } from '../physics/dress.js';
import { createVehicle } from '../physics/vehicle.js';

const WIDE = 16 / 9;

const bodyOf = async (id) => (await CARS[id].load()).default;

// `seat`: { car, paint, name, color, index }. `hands`: where throttle, brake and steer are read.
export async function createRacer(ctx, seat, hands) {
  const { modules } = ctx, main = modules.vehicle;
  let model = await bodyOf(seat.car);
  dress(seat.car);

  const bus = createBus(), own = Object.create(modules);
  const mine = Object.assign(Object.create(ctx), {
    bus, input: hands, dynamics: [], guest: true, modules: own, party: null,
    camera: new THREE.PerspectiveCamera(60, 1, 0.05, 6000),
    // A narrow view sees more up and down, a flat one less, so that both show enough of the road.
    fov: (fov) => (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (WIDE / mine.camera.aspect) ** 0.45) * 180) / Math.PI,
  });

  const vehicle = own.vehicle = createVehicle(mine);
  vehicle.setAssist(main.assist);
  vehicle.setKeyFeel(main.keyFeel);
  vehicle.setGearbox(main.gearbox);

  const object3d = new THREE.Group(), exterior = createExterior(mine);
  object3d.name = `racer-${seat.index + 1}`;
  exterior.wear(model);
  exterior.setPaint(seat.paint);
  object3d.add(exterior.object3d);
  own.car = { object3d, exterior };

  const guide = own.guide = createGuide(mine);
  guide.setMode(modules.guide?.mode ?? 'full');
  const fx = own.fx = createFx(mine, modules.fx);
  const cameras = own.cameras = createCameras(Object.assign(Object.create(mine), { renderer: null }));
  const rumble = createRumble(bus);
  let audio = null;

  // Everything of this car that stands in the scene.
  const things = new THREE.Group();
  things.name = `party-${seat.index + 1}`;
  things.add(object3d, guide.object3d, fx.object3d);
  let view = 'chase';
  bus.on('camera', ({ mode }) => { view = mode; exterior.setView(mode); });

  const racer = {
    seat, bus, hands, vehicle, exterior, guide, fx, cameras, rumble, things, object3d,
    car: seat.car, redline: CAR.engine.redline, dynamics: mine.dynamics, camera: mine.camera, stand: own.car, state: vehicle.state,
    get view() { return view; },
    // Another car for the next race.
    async wear(id) {
      if (id === racer.car) return;
      const next = await bodyOf(id);
      model = next;
      racer.car = id;
      dress(id);
      vehicle.wear();
      racer.redline = CAR.engine.redline;
      exterior.wear(model);
      bus.emit('car', { id });
    },
    paint: (color) => exterior.setPaint(color),
    nextView() { cameras.setMode(view === 'chase' ? 'hood' : 'chase'); },
    // Sound needs the context that the first key press or click has opened.
    voice(share, pan) {
      const { audio: whole } = modules, context = whole?.context;
      if (!context) return;
      mine.pan = pan;
      if (!audio) {
        dress(racer.car);
        audio = createAudio(Object.assign(Object.create(mine), { audioContext: context }));
        audio.setVolume('ambience', 0); // one sea is enough
      }
      for (const name of ['engine', 'tyres', 'effects']) audio.setVolume(name, whole.getVolume(name));
      audio.setVolume('master', whole.getVolume('master') * share);
    },
    mute(on) { audio?.setMuted(on); },
    get audio() { return audio; }, // for tests
    hear(dt) { audio?.update(dt, vehicle.state); },
    dispose() {
      things.removeFromParent();
      for (const part of [vehicle, exterior, guide, fx, cameras, rumble]) part.dispose?.();
      if (audio) {
        audio.dispose();
        audio.nodes?.out?.disconnect();
      }
    },
  };
  return racer;
}
