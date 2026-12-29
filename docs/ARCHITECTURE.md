# Harbor Drive: architecture contract

Browser driving game, public on GitHub and Cloudflare. three.js pinned at 0.187.0 (WebGLRenderer), `postprocessing`
6.39.6 and `n8ao` 2.1.2, Vite, plain ES modules, no TypeScript, no other runtime
dependency without the director's approval. Do not upgrade three: `postprocessing`
does not support 0.188.

Every department codes against this file. If the contract blocks you, say so in
your report; do not change another department's files.

## Product

- Player car: an ORIGINAL mid-engine V8 hybrid AWD supercar, working name
  "Kaze GT-H". Same class and drama as a modern Italian flagship, own body design.
  No Ferrari name, badge, horse, script or copied body panels, anywhere.
- Setting: fictional Japanese fishing-port town, clear late afternoon.
- Cameras: chase, hood, cockpit (fully modelled interior), orbit for photo mode.
- Player's stated priorities (their words, 29 Dec): cornering that feels as close as
  possible to Forza Horizon 6, a coloured driving line on the road, and the scenery and
  light around the track.
- UI text: Traditional Chinese (Taiwan usage) and English, see "Two languages". World signage:
  Japanese in both, invented names only.
- Target: 1920x1080, 60 fps, GTX 1660 Ti laptop, Chrome.

## Conventions

- SI units. 1 unit = 1 metre. Radians. Y up, right-handed.
- Car local axes: +Z forward, +Y up, +X = car's LEFT.
- Car local origin: on the ground plane, midway between the axles, on the centreline.
- Wheel order everywhere: 0 FL, 1 FR, 2 RL, 3 RR.
- Physics runs at a fixed 120 Hz; rendering interpolates.
- No per-frame allocations in update paths: reuse module-level temporaries.
- All assets are generated in code (geometry, canvas textures, audio). No fetches.
- Deterministic randomness: use `rng(seed)` from `src/core/math.js`.

## Two languages

- Both texts stand side by side where they are used: `t('設定', 'Settings')` from
  `src/core/lang.js`. There are no text files and no keys. A new text needs both.
- `index.html` settles the language before any module runs: `?lang=zh|en`, then the choice made
  in the game (`chosenLanguage` in the settings), else English, whatever the browser speaks. It
  writes it to `<html lang>`, where `lang.js` and the style sheets (`.hd:lang(en)`) read it. It
  holds until the page loads again; `settings.applyLook()` does that.
- Text that is in a page itself (`index.html`, `wheel/phone.html`) carries its English in `data-en`.
- The phone speaks the language of the game: `?en` or `?zh` in the address of the QR code.
- English words are longer. `ui.css` sets them in the narrow cut of the wordmark's typeface; look
  at every page in both languages at 1280x720 after changing a text.

## Rendering rules

- `src/world/sky.js` owns the sun light, environment map and cascaded shadows. Lit
  materials need no patching. Set `castShadow`/`receiveShadow` on your meshes; add no
  other shadow-casting lights.
- Shadow passes are where most of the draw calls and triangles go. Let only things
  with a readable shadow cast one: buildings, boats, trees, poles, vehicles, people.
  Wires, trim, small props, distant and ground-hugging pieces do not. Use a simple
  proxy mesh as the caster where the visible mesh is dense.
- If your material uses `onBeforeCompile`, also set `customProgramCacheKey`.
- Additive materials need `fog: false`, or the haze brightens them.
- Shaders must never output NaN (normalise only non-zero vectors, clamp `pow` and
  `sqrt` inputs): bloom spreads one bad pixel into a large block.
- An extra scene render must set `renderer.shadowMap.autoUpdate = false` around itself.
- `src/fx/post.js` owns tone mapping and output. Emissive above 1 blooms.
- No `transmission` on any material: it redraws the scene. Use tinted alpha glass.
- Colour textures use `SRGBColorSpace`; normal, roughness, metalness and AO do not.
- Layer 1 is for objects excluded from reflection probes (particles, small props).
- Layer 2 is for objects that only the car's reflection probe sees: plain stand-ins (one box
  per building, a flat sea) for something detailed that sits on layer 1. The probe draws
  the scene six times over, so its triangles count six times. A camera of your own that shows
  the surroundings, such as a mirror, has to enable the layers it needs.

## Cars

`src/car/garage.js` lists the cars. Each has a folder in `src/car/models/`; only the body
of the chosen one is loaded. `src/car/index.js` (director) puts an exterior and the
interior into one group in car local axes and places it from the vehicle state. Both return
`{ object3d, update(dt, state), setView(mode) }` where mode is 'chase' | 'hood' | 'cockpit'
| 'orbit'. The exterior owns body, glass, lamps, wheels and underbody; the interior owns
everything inside the glass and is the same in every car.

`car.choose(id)` changes the car while the game runs: `CAR` (`src/core/carSpec.js`) takes
over the new numbers, the exterior `wear()`s the new body on the same materials, and the bus
says `car`. So read `CAR` when you need it; what was worked out from it has to be worked
out again on that event.

A body that cannot be loaded or built never stops the game: `choose` puts the previous car
back, and at the start the first car of the list is used. This only says so with
`console.error`, so a test has to compare `__game.modules.car.id` with the car it asked for.

The paints on the car page are `PAINTS` in `src/car/materials.js`; `setPaint` accepts no
others. Each car's first colour is `about.paint` in `garage.js`. After changing axles, tyres,
mass or engine of a car, run `node src/physics/measure.js <id> 2>/dev/null`, paste the table
into `src/physics/limits.js`, and check `about` with `node src/physics/test/cars.js <id>`.

Shared tools in `src/car/exterior/`: `shape.js` (the skin as three B-spline surfaces made
from rows of numbers), `mesher.js` (`Sheet.panel` cuts panels out of a surface by signed
fields; `loft`, `lathe`, `tube`, `box`, `skin`), `under.js`, `pieces.js`, `engine.js`,
`cabin.js` (what shows through the glass), `picture.js` (the painted picture), `full.js`
and `simple.js` (materials and packing for medium/high and for low/lite).

A car's `index.js` exports by default:

| Name | What it is |
|---|---|
| `spec` | measures and performance, from its `spec.js` (never `CAR` in these files) |
| `shape` | result of `createShape`; at least `canopyAt`, `topY` and the belt functions |
| `full(q)` | parts for medium (q 0.7) and high (q 1), see below |
| `simple(rich)` | parts for low (true) and lite (false) |
| `shadow(fine)` | `{ opaque, windows, wing }`: light shell for the shadow pass, 20 mm inside the skin |
| `picture(kind)` | `createPicture(...)`: shut lines, and in low/lite also vents, grilles, wheel face |
| `wheels` | spokes, see the head of `src/car/wheels.js` |
| `move(bones, lift, tilt)` | places what moves: `BONE.wing`, `BONE.flap`, `BONE.extra`, `BONE.extra2`; lift and tilt go from 0 to 1 with speed and braking |
| `badge`, `exhausts`, `hot` | name on the tail; `[{ position, direction }]` of the pipes; z of the pipe ends for the heat tint |
| `look`, `plainLook` | own colours for surfaces, over `LOOK` in `full.js` and in `simple.js` |
| `glass` | optional: how dark the glass is seen from outside, 0 to 1 (0.46 without it); the view from the seat stays the same |

`full` and `simple` return `{ half, one, moving, cabin, driver, steering }`, `full` also
`outer` and `engine`. Each is a `bag()`: parts by the name of their surface. `half` is the
left side and gets mirrored, `one` is not mirrored, `outer` is mirrored and hidden from the
seats, `engine` is left out from afar, `moving` is `[[bone, bag], ...]`.

- **The roof of a new car goes into `outer`.** The cabin is lined for the GT-H, so from the
  seat its pillars and its screens are seen, never the car's own. The canopy has to enclose
  that lining (4 mm or more), and between dash and bonnet and beside the doors no hole may
  show: close it with `inside` parts.
- Budgets of an exterior: high 310 k triangles, medium 180 k, low 24 k, lite 5.5 k.
- `node src/physics/test/cars.js <id>` drives a new car down a straight, over the steering
  keys and round the course; the figures in `garage.js` (`about`) come from there.
- Names, badges and lamp graphics are our own. A real car may give the idea (proportions,
  era, layout), never its lines, its lamps or its name.

## Module shape

```js
export function createThing(ctx) {
  return { object3d, update(dt, state) {}, dispose() {} };
}
```

`ctx` = `{ scene, renderer, camera, bus, input, quality, sun, track, world }`

- `bus`: `on(name, fn)`, `emit(name, payload)`.
  Events: `impact {point, normal, impulse, kind, speed, first}` (`first`: a new contact;
  lasting contact is `state.scrape {level 0..1, kind, speed, point}`), `shift {from, to}`,
  `backfire`, `blowoff`, `camera {mode}`, `reset {reason?: 'grid'}`, `ui {kind}`, `lap {time, best, rewound}`, `horn {on}`,
  and those of "Skills, challenges and the rewind".
- `quality`: see "Quality tiers and budgets" and `src/core/quality.js`.
- `sun`: `{ direction: Vector3 (towards the sun), color: Color, intensity }`.

## Time of day (`src/core/daytime.js`)

`ctx.daytime` = `{ id: 'afternoon'|'sunset'|'night'|'dawn', label, sun, lamps }`, fixed for a page
load (`?time=night`, or the player's setting). `ctx.sun` follows it, so nobody may assume where
the sun stands, its colour or its strength: read `ctx.sun` and `ctx.daytime`. `lamps` 0..1 says how
much street lamps, windows and lit signs glow. Everything that bakes light does so while loading.

A preset holds every number that makes one time differ from another: `light` (colour, strength),
`sky`, `band`, `haze`, `mist`, `stars`, `clouds`, `ground`, `sea`, `fill`, `shafts`, `cloudShade`,
`beams` (headlights), `exposure`, `meter`, `shade`, `bright`. The head of the file explains each.
The same object is exported as `now`, set before any other module loads, for files that write
shaders at import: `import { now, glslVec3, skyLike, landLike } from '../core/daytime.js'`.

- **No sky colour in a shader by hand.** A value matched to the afternoon goes through
  `glslVec3(skyLike([r, g, b], 'middle'|'away'|'toward'))` for sky, `landLike` for ground and
  what it bounces back. In the afternoon both return the number unchanged.
- **A lamp is a call, never a THREE light**: `addLamp({ x, y, z, color, power, reach, hood, glow,
  glare, sea })` in `src/fx/lamps.js` while building; in the town `lampAt(m, x, y, z, {...})` from
  `src/world/town/evening.js`. By day it does nothing. All levels of detail may call it: the same
  place counts once. `power: 0` is a light too far off to light anything, `sea: true` leaves a
  streak on the water. At most four lamps (the strongest) light one 8 m cell.
- `sky.finalize` sorts them into a grid (`bakeLamps`). Every standard, physical and Lambert
  material and `liteMaterial` then gets lamps and headlights by itself, through three's chunks
  `transmission_fragment` and `envmap_fragment`: do not replace these two. In `lite` street lamps
  are baked into the third number of `light`; only the headlights are worked out per vertex.
  An own `ShaderMaterial` takes `LAMP_GLSL` and `lampUniforms` and calls `lampLight(...)`.
- In a patched material, under `#ifdef LAMP_LIGHT`: `lampRetro = 0..1` for what throws headlights
  back (paint, signs, reflectors), `lampOpen = 0..1` for what a roof keeps lamps off.
- Signs and windows in the town: `shine(day, night)` and `roomLight(light, seed)` in `evening.js`.
- By day none of this exists: no uniform, no shader line, no draw call. Keep it that way.

### How each car drives and sounds

`src/physics/cars.js` holds the machinery of each car (`DRIVE[id]`: springs, brakes, tyre share,
wings, engine, gears, motors); measures and weight come from its `spec.js`. `retune()` in
`config.js` fills the shared objects (`AXLES`, `ENGINE`, ...) in place, `vehicle.wear()` does the rest
on a swap: the car keeps its place, stands still and forgets tape and lap. Steering, assists and
tyre curves are one set for all cars, because the player approved them; the GT-H's numbers stay.
After a change to a car run `node src/physics/measure.js <id>` and paste into `limits.js`
(`LIMITS[id][preset]`): the driving line and the assists brake by them. Best laps are kept per car
(`recordKey` in `lap.js`; the GT-H has the old key).

`src/audio/voices.js` is the same for the engine: banks and firing order, pipes, drive, body.

### The shared cabin

Same mesh and materials in every car (`src/car/interior/`), only the instruments follow the car's
equipment (`state.turbo`, `state.electric`). Soft surfaces have two textures: their own grain, and
the wear map (`wearMap` in `textures.js`: wrinkles, tone, polish), which is what the eye sees from
the seat, where a grain of 2 mm is smaller than a pixel. The three numbers behind each material in
`materials.js` say how much of it shows. `low` has the wear map alone, `lite` only colour and gloss.
Seams are made with `sewn()` in `parts.js`: thread, and the dark line where two pieces meet.

## Vehicle state (physics writes, everyone else reads)

```js
{
  position, quaternion,          // interpolated, car local origin in world
  velocity, angularVelocity,     // world space
  speed,                         // signed forward m/s
  rpm, gear, shifting,           // gear -1 R, 0 N, 1..8
  throttle, brake, handbrake, steer, // 0..1, 0..1, 0..1, mean front road-wheel angle, + = left
  engineLoad, boost, battery,    // all 0..1
  motorPower,                    // kW, negative while regenerating
  turbo, electric,               // whether this car has turbos, a motor
  limiter,                       // true while the rev limiter cuts
  accelLocal,                    // m/s^2 in car axes, for head motion and g-meter
  lapTime, lastLap, bestLap, lap, trackS, wrongWay, // lap: laps finished since the start
  rewinding,                     // 0 while driving, else how fast time runs backwards
  wheels: [{
    contact, point, normal, surface,   // 'asphalt'|'concrete'|'paint'|'grass'|'gravel'|'metal'
    spin, spinVel, steer, compression, // compression in m, + = bump
    slipRatio, slipAngle, slipSpeed, load
  } x4]
}
```

Units inside `wheels`: `slipAngle` radians, `slipRatio` a fraction, `slipSpeed` m/s,
`load` N, `spin` radians, `spinVel` rad/s.

### Module controls used by the UI

```js
modules.vehicle.setAssist('arcade'|'sport'|'sim'); modules.vehicle.assist    // default 'arcade'
modules.vehicle.setGearbox('auto'|'manual');       modules.vehicle.gearbox   // default 'auto'
modules.car.exterior.paints      // [{ name: '鸟居红', color: '#b3121b' }, ...]
modules.car.exterior.setPaint(color)   // one of those hex strings
modules.car.exterior.exhausts    // [{position: Vector3, direction: Vector3}] in car axes
```

```js
modules.vehicle.limits(v)        // {lateral, brake, accel, relaxed} in m/s^2 that the current
                                 // preset really reaches at v m/s on dry, level asphalt
modules.guide.mode               // 'full' | 'brake' | 'off', default 'full'
modules.guide.setMode(mode)
modules.guide.speedAt(s)         // suggested speed in m/s at arc length s
modules.guide.lateralAt(s)       // driving line offset, + = left
modules.guide.advice             // {level: 0 go | 1 lift | 2 brake, speed, distance}
```

```js
modules.post.setBlur('off'|'short'|'long'); modules.post.blur   // default 'short'; no effect while post.plain
modules.sky.shade                // 0 open road, 1 full shade; known in low and lite only
modules.sky.indoor               // 0 outdoors, 1 deep in the tunnel
modules.sea.setBasin({x0, x1, z0, z1, fade, walls})   // the harbour basin: calm water
modules.sea.addBasin({x0, x1, z0, z1, fade, walls})   // up to three more
modules.sea.heightAt(x, z)       // knows the basins and the smaller waves near land
```

`walls: {x0, x1, z0, z1}` are the heights in metres of what stands on those sides of a basin.
`low` and `lite` darken the water below them in place of a reflection; the others mirror the
real things. Open water within 190 m of land has smaller waves.

The pictures of the sky are ordered when `sky` is created and painted in `sky.finalize`, so
that the driver compiles their shaders meanwhile. Until then `scene.environment` is black
(`null` in `lite`, always): read it every frame, never keep it from `create`. Large bakes of
your own can do the same with `prepare()` and `paint()` in `src/fx/fullscreen.js`.

The first frame, behind the loading screen, draws one triangle of everything in the scene,
hidden or not (`src/fx/warm.js`), so that shaders, shadows, vertices and textures are ready
before they are needed. That covers what hangs in `ctx.scene` by then. For anything that
arrives later put a stand-in there with the same material, the same attributes **and the same
attribute types** (a float in place of a normalised byte makes the driver build the shader
again), and render passes of your own must run once by themselves.

What the car throws up (`src/fx`): a bus event `impact` with `first: true` gives one burst;
`state.scrape {level, kind, speed, point}` keeps sparks (steel) or dust (concrete) coming for
as long as it lasts. Fallen leaves rise behind the car on the stretches listed in
`PLACES` in `src/fx/leaves.js`; change that list when trees move.

Full screen (`src/core/fullscreen.js`): `ctx.fullscreen.supported`, `.active` and
`.toggle()`, which must be called directly inside a click or key handler. F and F11
already toggle it. Every change arrives as bus event `fullscreen {on, refused?}`.

Extra events: `assist {name, label}` when the preset changes (label in Chinese), `car {id}` after
another car was put on.
Bus 'action' names: camera, rewind, reset, shiftUp, shiftDown, transmission, lights, pause,
photo, mute. In a paused game `update` runs with dt = 0 and `step` does not run.

### Skills, challenges and the rewind

**Rewind** (`src/physics/rewind.js`, `tape.js`). R, pad Y or the phone's button. The car's whole
state goes on a tape 30 times a second, 30 s long. A press goes 3 s back, or to 2.5 s before a
crash of the last 5 s; holding goes on. While it runs `state.rewinding` is the pace (0 again when
the player drives) and `step` moves the car along the tape without any physics, so nothing may
integrate over it: read `state.rewinding`, or take the bus event `rewind {on, seconds}`. A lap with
a rewind in it counts, but sets no record (`lap` event: `rewound`). `modules.vehicle`:
`rewind(held?)`, `rewindLeft` (s). A module with its own memory of the car's last frame (skid marks,
smoke, knocked props) must forget it on both ends of the event.
New state in `driver`, `powertrain`, `lap` or the step itself has to go on the tape
(`save/load`, `keep/recall`); `rewind.js` lists the parts.

**Skills** (`src/skills/`): `modules.skills.chain {on, points, times, skills, name, gain, left}` and
`record {total, best}`. Bus: `skill {name, points}`, `chain {points, lost?, skills, times, best}`
when a chain is paid out or lost. Bends are judged against `modules.guide.speedAt`.

**Challenges** (`src/stunts/`): `list.js` holds the places and star limits, `posts.js` the roadside
boards. Kinds: `trap` (speed at a point), `zone` (average speed), `drift` (points).
`modules.stunts`: `list` (each with `best`, `won`), `live {phase '' | 'near' | 'run', stunt, value,
stars, share, distance}`, `stars`. Bus: `stunt {stunt, value, stars, record, gained, before}`.
Star limits come from pilot laps: one star at the advised pace with a margin, two at it or just
above, three needs a flying lap or about 1.2 times the advised pace.
Both keep their records in localStorage (`harbor-drive.skills`, `harbor-drive.stunts`).

### Start sequence (`src/race/`)

`createRace(ctx)` builds the start lights beside and above the grid and runs the countdown.

```js
modules.vehicle.hold(on)     // physics: true keeps the car still; the throttle still
                             // revs the engine; false lets it go in the same step
modules.vehicle.toGrid()     // physics: stand the car on the grid, lap timing cleared
modules.race.start()         // grid, hold, countdown, release; safe to call again
modules.race.counting        // true from start() until green
```

- `start` (bus, no payload): the UI sends it when the player begins to drive, and for
  "重新起跑" in the pause menu. race answers with `start()`.
- "回首頁" in the pause menu goes the other way: `home()` in `src/ui/index.js` calls the countdown
  off, puts the car back on the grid and shows the title, as if nobody had driven yet.
- `countdown {step, total}` (bus): step 3, 2, 1, then 0 = green. Audio beeps, the UI
  shows the number, the lights change in the same frame. `countdown {step: -1}` = called off.
- The sequence follows game time: it stands still while the game is paused.
- With `?nostart`, or if one of these parts is missing, the car simply is free to go.

The people, animals and traffic department is cancelled; `src/life` is not loaded.

## Track and world

```js
track.length
track.sample(s, out)        // {pos, tangent, up, right, width, bank, section}
track.project(pos, hintS)   // {s, lateral (+ = left), distance}
world.ground(x, z, yHint, out) // {height, normal, surface}; yHint resolves bridges and tunnels
world.colliders.query(x, z, r, out) // oriented boxes {cx, cy, cz, hx, hy, hz, yaw, kind, dynamic}
```

World axes: x east, z south, y up, sea level y = 0. Driving direction is the point
order of `docs/research/track-points.json`; the harbour straight heads +x with the
sea on the car's right. `bank` in radians, positive = left edge higher.
Centreline: closed centripetal Catmull-Rom through those points, sampled by true
arc length; length about 4588 m.

The world module also exposes, for the departments that build on it:

```js
world.track
world.terrainHeight(x, z)     // bare terrain, ignoring bridge deck and tunnel
world.isRoad(x, z, margin)    // true within road half-width + margin
world.sections                // [{name, s0, s1}]
world.quay                    // {edgeZ, deckY, x0, x1} harbour quay line facing +z
world.tunnel                  // {s0, s1}
world.bridge                  // {s0, s1}
world.colliders.add(box)      // static boxes; grid-indexed
```

`kind`: 'barrier'|'wall'|'pole'|'prop'|'vehicle'|'person'. People always dodge and
are never hit: they carry no collider and step out of the way.

## File ownership

| Department | Files |
|---|---|
| Director | `index.html`, `src/main.js`, `src/car/index.js`, `src/core/*`, `docs/ARCHITECTURE.md` |
| Physics and input | `src/physics/*`, `src/camera/*` |
| Car exterior | `src/car/exterior/*`, `src/car/materials.js`, `src/car/wheels.js` |
| Car interior | `src/car/interior/*` |
| Track and terrain | `src/world/track.js`, `src/world/terrain.js`, `src/world/road.js`, `src/world/index.js` |
| Town | `src/world/town/*`, `src/world/props/*` |
| Driving line, skills, challenges | `src/guide/*`, `src/skills/*`, `src/stunts/*` (director) |
| Harbour | `src/world/harbor/*` |
| Nature | `src/world/nature/*` |
| Life | `src/life/*` |
| Effects and post | `src/fx/*`, `src/world/sky.js`, `src/world/sea.js` |
| Audio | `src/audio/*` |
| UI | `src/ui/*` |

## Placing things: `ctx.placement` (`src/core/placement.js`)

Build order is town, harbour, nature, life. Whoever puts something on the ground
calls `claim({x, z, hx, hz, yaw, kind})`; whoever comes later checks
`isFree(x, z, radius)`. Town and harbour also fill `placement.spots` (where people
sit, sell, fish) and `placement.walkways` (where they walk) for the life department.
Solid objects a car can reach also need `world.colliders.add(box)`.

Areas: harbour owns the sea side (driver's right) of s 4330..800 out to the
breakwaters. Town owns the land side of the same stretch, both sides of the village
(s 800..1360) and scattered hill buildings. Nature owns all planting. Nothing may
stand on the road or within 0.5 m of its edge, except overhead at 5 m or more.

Share of the budget in the worst view (main pass): town 90 draw calls / 350 k
triangles, harbour 50 / 250 k, nature 60 / 400 k, life 60 / 250 k.

## Trees and undergrowth (`src/world/nature/`)

- Each tree variant has a `plan` (`trees.js`, `light.js`): the measures its place on the lap was
  chosen by. Leave it alone when a tree gets a new look, or the whole forest moves.
- The kinds from pine to cypress are variants of the same instanced meshes; low plants cost one
  draw per kind, so a new kind costs one draw everywhere.

## Parked vehicles and their models (`src/world/props/parked.js`, `tools/models/`)

All cars, vans, trucks, scooters, delivery bikes, motorcycles and bicycles that stand about are baked models of our own design. The game loads them from one file, `src/world/props/models.bin`.

- `parkedCars(ctx)` returns the one set per game: `place(type, x, y, z, yaw, { colour })`. Types: `hatch`, `wagon`, `van`, `truck`, `scooter`, `cub`, `motorcycle`, `bicycle`. `colour` is an index into the type's own colours, or a hex number. Collider, claimed ground and load belong to whoever places the vehicle.
- Three versions of each model: `near` (9 to 17 k triangles, medium and high within 42 to 55 m, two-wheelers within 24 to 32 m, at most 24 of a type), `far` (400 to 900) and `least` (180 to 400, lite and all shadows).
- Shadows come from the `least` version, merged per 48 m square (`parked shadow x,z`). Do not add box proxies for vehicles.
- Making models: `node tools/models/make.mjs [name ...]`, about a minute for four. Shapes are distance functions (`sdf.mjs`), turned into triangles and thinned out (`mesh.mjs`), then given a picture of dents, gaps and dirt (`detail.mjs`). `tools/models/out/` holds finished pieces only; it can be deleted, but then every model has to be made again.

## Small roadside objects (`src/world/props/shapes.js`)

`soft` (box with bevelled edges), `loft` (body with round corners), `drum` (round, lying along z) and `half` (front half of a bottle) are for things seen from close by. Use them in the `lod` 0 branch only, and keep the plain box for `lod` 1 and 2 and for `m.plain`.

## Dynamic objects: `ctx.dynamics`

Traffic and loose props are not in the static grid. Their owner pushes one object per
body and keeps it up to date every frame; physics reads the list each step:

```js
{ cx, cy, cz, hx, hy, hz, yaw,     // oriented box; hx half width, hz half length
  vx, vz, yawRate, mass, active,   // m/s, rad/s, kg; inactive ones are skipped
  kind: 'vehicle'|'prop',
  hit(jx, jy, jz, px, py, pz) }    // impulse on this body in N s, at a world point
```

Physics resolves the player's side with both masses and calls `hit`; the owner moves
its own body. People are never in this list.

## Testing one department

- Dev server: http://localhost:5173 (already running; do not start another).
- `?only=world,sky` loads just those modules. `?cam=x,y,z&look=x,y,z` places a fixed
  view; `?trackcam=s` puts the eye 1.4 m above the road at arc length s. Without a
  camera module the default is an overview.
- `window.__game` exposes `ctx`, `modules`, `state`, `faults`; `renderer.info` has the
  draw-call and triangle counts.
- The browser pane is shared: open your own tab with `tabs_create`, pass its `tabId`
  on every call, and close it when finished. Saving any file reloads every tab.

## Quality tiers and budgets (`src/core/quality.js`)

`ctx.quality` describes the tier for this page load; it never changes while the page is
open. Old computers matter: `low` is built-in graphics (measured on an Intel UHD 630),
`lite` is no graphics card at all (Chrome then draws on the processor).

| | lite | low | medium | high |
|---|---|---|---|---|
| Goal on the test laptop | 30 fps, CPU drawing | 60 fps, UHD 630 at 1280x720 | 60 fps, old card | 60 fps, GTX 1660 Ti at 1080p |
| `detail` | 0 | 1 | 2 | 3 |
| Triangles, all passes | 90 k | 350 k | 1.2 M | 3.5 M |
| Draw calls | 80 | 200 | 450 | 750 |
| Shadow maps / probe / post | no / no / no | 1024 / no / no | yes | yes |
| of which car | 12 k | 60 k | 200 k | 350 k |
| town | 26 k | 100 k | 350 k | 900 k |
| road and terrain | 26 k | 90 k | 300 k | 700 k |
| nature | 12 k | 45 k | 200 k | 700 k |
| harbour | 8 k | 30 k | 100 k | 250 k |
| sea, sky, rest | 4 k | 20 k | 50 k | 100 k |

- `lite` on a processor with four threads or fewer gets a shorter `reach`, `density` and fewer
  pixels (`FEW_CORES` in `src/core/quality.js`): there the number of things drawn is the cost.
- `lite` and `low` need geometry of their own, not only fewer objects: silhouettes and
  colour masses stay, everything smaller than a few pixels from the road goes into the
  texture or away. Things out of view or beyond `reach` cost nothing.
- Shaders: `lite` uses one texture lookup, light worked out per vertex or baked, and haze.
  `low` uses at most two or three lookups, no normal maps except on road and car, no
  noise functions, no loops, no image-based light beyond one lookup.
- The picture must still look deliberate: same colours, same light direction, same place.
- JS per frame under 6 ms on the test laptop, under 3 ms in lite and low.
- Texture memory under 700 MB in high, 250 MB in low, 80 MB in lite. Loading in low and
  lite should be faster than in high: do not build what is not shown.

### The shared cheap material (`src/fx/lite.js`)

```js
import { liteMaterial } from '../fx/lite.js';          // may be used before the sky exists
const wall = liteMaterial(ctx, { name: 'town-lite', map, vertexColors: true, baked: true });
```

Use it for everything in `lite` and for all but the road and the car in `low`. It holds the
sun, the sky's light, the haze, the shade and the tone curve, equal to the standard materials
to the eye, and picks its form from `ctx.quality.detail`:

| | per pixel | light and haze | shadows |
|---|---|---|---|
| `lite` | one lookup, three sums | at the vertices | baked into the vertices at load |
| `low` and up | one lookup, four for shadows, tone curve | at the vertices | real, filtered |

Options: `map` (a texture or an array texture), `color`, `vertexColors`, `baked`, `moving`
(belongs to the car), `gloss` (0.04 glass, 0.07 car paint, 0.6 chrome: one more lookup),
`uniforms`, and any material property (`side`, `alphaTest`, `transparent`, `polygonOffset`...).
`pars` and `vertex` are GLSL for your own attributes; the `vertex` code may change
`vec3 at, facing, tint; vec2 spot; float layer; vec4 lit` before they are used, so instancing,
wind and texture layers fit in. Your variable names cannot collide with the shared code. `pixelPars` and `pixel` do the same for `vec4 texel`; in
`lite` that is the stored value, not linear light, and every lookup there counts.

Shade, the same rule for everyone:

- **`light`**, an optional attribute of four normalised bytes per vertex, is the light worked
  out at build time: sun, sky (occlusion under eaves, in alleys), lamps / 4, own glow / 8.
  The road and hardscape already carry it. Say `baked: true` when your geometry has it.
- **The sun's shadows bake themselves.** The sun never moves, so `sky.finalize` draws every
  mesh with `castShadow` once, for the whole course, into the *sun map*. In `low` it is then
  one lookup per pixel at 0.27 m; in `lite` its value is multiplied into `light` at every
  vertex (the attribute is added where it is missing). Nothing to do, except:
  - keep `castShadow` on simple casters in `low` and `lite` too. They cost nothing per frame.
  - the camera visits the road every 60 m while the map is drawn, and `update(0, state)` is
    called at each stop, so casters that only exist near the camera are caught if they reach
    90 m around it.
  - in `lite` a shadow is as sharp as your vertices are close. Give the ground a row every
    4 m or so where shadows fall on it, and split long walls where a shadow would cross them.
  - instanced meshes get one value per instance. Your own instanced buffers do not: take
    `sky.onShade((shadeAt) => ...)` and `shadeAt(x, y, z)`, 0 to 1, and pass it on in `lit.x`.
- Nothing else casts per frame but the car. In `lite` it keeps only the soft contact shadow that the
  car department draws under it in every tier; do not add another.

What costs time when the processor draws (`lite`, 960x540, per screenful): a lookup 1.8 ms,
the same with sRGB decoding 3.2, with trilinear filtering 2.2, with anisotropy 10.5; a tone
curve 2.8; 100 k triangles 20 ms; 200 draw calls 2 ms. `liteMap(texture, quality)`, which
`liteMaterial` calls for you, sets the texture up for that. So: few triangles, little
overdraw, near things first, no blending over large areas.

## Definition of done for every department

Runs without console errors in the real page, meets its share of the budget, was
looked at in a screenshot from the player's cameras, and the report lists what is
still weak.

## How willingly the car turns

The player found the car stiff and hard to get round a bend, on keys and on the phone
(29 Dec 2026). Each preset in `src/physics/config.js` now says how far it goes beyond a real tyre:
`corner` (cornering force), `share` (how much braking and driving take from cornering, 1 = real),
`yield` (power held back at full steering) and `relaxed` (the share of `limits().lateral` that the
driving line counts on; the rest is the player's margin). Simulation is 1, 1, 0: a real tyre. All of
it stands down in a slide and under the handbrake (`helped` in `vehicle.js`), or the car spins.
After any change run `node src/physics/measure.js`, paste into `limits.js`, and run
`src/physics/test/lap.js`: of 18 simulated drivers on keys 15 to 18 finish without a reset (9 to 12
before). Advised speeds stayed near the old ones on purpose: the added grip is the player's margin.

## The phone as a steering wheel

`wheel/server.js` is a Vite plugin for both `vite` and `vite preview`; the game itself stays a
static page and does without it (`input.phone.status` is then `none`).

- Game: `src/core/phone.js` talks to `/wheel` on its own address by WebSocket. `input.js` mixes
  the phone in: `input.wheel` and `input.analog` are true, and `driver.js` uses `preset.wheel`.
  A steering key goes before the phone. Silence of 0.45 s means the phone is gone: the pedals
  are released and the interface pauses the game.
- Phone: https on the game's port + 300, open only while a game has the wheel switched on.
  It serves `wheel/phone.html` and nothing else, and takes input only with the pairing code.
  https is needed because Safari gives the tilt to encrypted pages alone; the certificate is
  made here (`wheel/cert.js`), trusted by nobody and kept with key and code in `.wheel/`.
  Do not share that folder.
- Phone to game, as it changes and at least every 60 ms:
  `{ s: [time, steer (+ = left), throttle, brake, bits], e: [events] }`. Game to phone, 15 times a
  second and at once after a blow: `{ k, g, r, m, u, n, h, t, w }` (km/h, gear, revs, in a menu,
  hum, number and power of the latest blow, the phone's own time back, ms it waited here).
  A phone whose Safari refuses the socket sends the same as single requests.
- `src/core/rumble.js` turns impacts, scraping and ground into blow and hum. Safari has no
  vibration call; `phone.html` explains how the pedals reach the motor all the same.
- Test it with two browsers: `DeviceOrientation.setDeviceOrientationOverride` with
  `{ alpha: 0, beta: degrees to the right, gamma: -90 }` is a phone held like a wheel.
  Steering feel: `node src/physics/test/feel.js arcade . wheel`.

A blow is made stronger by lasting longer, not by ticking faster: iOS drops feedback beyond about
32 a second. The rest comes from the low thud on the speakers, which works between 120 and 220 Hz.

## The edition for public sites

`npm run web` builds `release/web` (relative paths, any folder) with `__WEB__` set. Everything is in
it, the phones too, but there is no `wheel/server.js` to carry them:

- `src/core/meeting.js` takes the place of the socket to `/wheel` and has the same interface. The
  seats are the same code in both editions: `wheel/switchboard.js`.
- `wheel/line.js` is the way between phone page and game: a WebRTC connection straight from one to
  the other. States go over a channel that drops what is late, messages with events over one that
  does not. `snapshot.mjs` puts the file into `phone.html`, so it may not import anything.
- To find each other both call `/meet`, a post office of a few lines in `online/worker.js`
  (Cloudflare, free plan, settings in `wrangler.jsonc`). It keeps nothing in memory, because its
  object sleeps between two letters. Once linked, the phone needs it no more.
- The room's name in the QR code is the secret (100 random bits). The game also has a token, without
  which nobody can take the room over. Both are kept, so a phone finds the game after a reload.
- A copy on a site that only stores files (itch.io, GitHub Pages) has to be built with
  `ONLINE=https://play.harbor-drive.workers.dev`; phone page and office are then used from there. The address may
  not get longer than 106 characters, or `src/ui/qr.js` turns it down.
- `docs/pictures/card.jpg` is the picture other sites show for a link to the game (`og:image` in
  `index.html`, which names the public address).
- There is no relay (TURN): phone and computer in one Wi-Fi work, a phone on mobile data may not.
- The public PeerServer (0.peerjs.com) was tried first; it cut every connection at the first offer.

`src/main.js` lists the modules it may load one by one. A wider pattern puts tests into the build.

## Several people on one screen (`src/party/`)

Up to four phones, or three and whoever sits at the computer, race on a split screen. Loaded
when 多人同樂 is chosen on the title; `ctx.party` exists from then on and main.js hands it
`step`, `render` and `resize` while `ctx.party.active`.

- `index.js` order of events: `scene` is closed, lobby, loading, race or result. Owns the page's
  keys while open (`input.divert(name)` receives the actions of keyboard and gamepad).
- `seats.js` who plays: name, car, colour, points; `lobby.js`, `display.js`, `party.css` what is seen.
- `stage.js` builds and draws the racers; `racer.js` one player's car with its own bus, vehicle,
  cameras, line, sound and rumble; `field.js` grid, laps, places, points (10, 7, 5, 3), 60 s for the
  rest once somebody has finished, no contact for 2.5 s after a reset; `views.js` the split screen.
- The numbers of a car are module singletons: `dress(id)` (`src/physics/dress.js`) puts a car's own
  in place before anything of that car is stepped or drawn.
- A department that picks things by camera is updated once per view. `ctx.view.turn` is the number
  of the view (move things on only for 0), `ctx.view.coarse` how much sooner detail may go,
  `ctx.crowd` the positions of all cars. Sky, shadows, post and smoke `lend()` each view what must
  be its own and `use()` it before it is drawn.
- Guests (`ctx.guest`) neither read nor write the records of the single player.
- 1920 x 1080 on an i7-9750H with GTX 1660 Ti: two players on high 60 fps, three 52, four about 40;
  four on low 60. Four on low on the UHD 630 52; two on lite without a GPU 45. The processor is
  the limit, about 5 ms a view, so a lower resolution does not help (see `vain` in `post.js`).

**Seats of the phones.** The game says `{ type: 'seats', n, most }` to `/wheel`; from then on what a
phone sends arrives as `{ p: seat, m }` and news go out the same way. `phone.gather(n, listen)`,
`invite(count)`, `tellSeat(i, news)`, `free(i)` and `part()` wrap that. A phone keeps its seat by its
id, also after a break; only a stranger who finds no other takes the seat of one that is away.
News in a party carry `q: { w: who, c: colour, a: large line, b: small line, y: [names of the keys
confirm, back, prevTab, nextTab; empty: hidden] }`. Only one game at a time can have the phones: a
second tab takes them over.

`node src/party/test/field.js` checks the race itself without a browser.
