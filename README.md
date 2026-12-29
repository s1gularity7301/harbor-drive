# Harbor Drive

**[▶ Play it now in your browser](https://play.harbor-drive.workers.dev)** · free, no install, no account · [繁體中文說明](README.zh-TW.md)

Drive original hypercars through a Japanese fishing port, up a mountain road and across a sea bridge. Use a keyboard, a gamepad, or **turn your phone into the steering wheel**.

![Harbour straight](docs/pictures/harbour.jpg)

## What makes it special

### 📱 Your phone is the steering wheel
Scan a QR code and drive. There is no app and no pairing menu. Turn the phone to steer, use your thumbs for throttle and brake, and feel it shake when you hit something. The phone talks straight to your computer.

![Phone as a steering wheel](docs/pictures/phone.jpg)

### 👥 Four phones, one screen
Everyone brings a phone, scans the same code and picks a car. Up to four players race in split screen, with laps, places and points. Nobody needs to own a controller.

![Four players](docs/pictures/party.jpg)

### 💻 Made for old computers too
Four quality levels, and the game picks one for your computer by itself. *Low* is built for integrated graphics. *Lite* is for computers without any graphics card at all. No gaming PC, no console, no huge download: the whole game is under 6 MB.

### 🎨 Everything is made in code
No asset packs, no downloaded models, no picture or sound files. Cars, town, sea, sky, textures and engine sounds all come from the game's own code, drawn with [three.js](https://threejs.org).

### 🏁 And the driving
- A driving line on the road: green means go, yellow means lift, red means brake hard
- Five original hypercars, each with its own engine, sound and handling
- Speed traps, speed zones, drift zones and skill chains
- Rewind, when a corner goes wrong
- Afternoon, sunset, night and dawn
- English and Traditional Chinese

| | |
|---|---|
| ![Sunset](docs/pictures/sunset.jpg) | ![Night](docs/pictures/night.jpg) |

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Throttle, brake | ↑ ↓ or W S | RT, LT |
| Steer | ← → or A D | Left stick |
| Handbrake | Space | A |
| Rewind | R | Y |
| Camera | C | X |
| Full screen | F | |

The rest is under **Controls** in the game.

## Run your own copy

1. Install [Node.js](https://nodejs.org) 22.12 or newer.
2. On this page choose **Code → Download ZIP** and unpack it.
3. On Windows start `play.bat`. On other systems run `npm ci`, then `npm start` in the folder.

The first start downloads about 80 MB of libraries and builds the game, which then runs at http://localhost:4173.

Phone and computer have to be on the same Wi-Fi. Your own copy uses a certificate your computer made itself, so the phone shows a warning once: choose “Show Details” and go on. Windows may ask whether Node.js may use private networks; allow it.

## Put it online

The game, phones included, runs on Cloudflare's free plan:

1. In Cloudflare's Workers & Pages create an application from your copy of this repository. Give it the `name` that is in `wrangler.jsonc`.
2. Build command `npm run web`, deploy command `npx wrangler deploy`.

`npm run web` also makes `release/harbor-drive-web.zip` for sites such as itch.io. Those only store files, so tell the build where the phones can meet (PowerShell):

```powershell
$env:ONLINE = 'https://play.harbor-drive.workers.dev'; npm run web
```

Once paired, phone and computer are linked directly; what you steer does not pass through a server. The same Wi-Fi works best. Over mobile data the link may fail.

## Development

`npm run dev` opens the development version on port 5173. How it is built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## License

[MIT](LICENSE): use it, change it, share it or sell it, as long as the copyright notice stays with it.

Made with [three.js](https://threejs.org) (MIT), [postprocessing](https://github.com/pmndrs/postprocessing) (Zlib) and [n8ao](https://github.com/N8python/n8ao) (CC0). All cars, places and names are invented, and the game is not connected with any car maker or other game.
