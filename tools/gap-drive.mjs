// usage: node drive.mjs prefix "query" step [step...]
// step: s=1200[,pace]  drive to s with the pilot, chase shot | side:s,lat,h,yaw,ahead  roadside eye | js:expr | cam:mode | name:x,y,z>x,y,z
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
const here = dirname(fileURLToPath(import.meta.url));
const [prefix, query, ...steps] = process.argv.slice(2);
const [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
const profile = mkdtempSync(join(tmpdir(), 'hd-gap-'));
const port = 9900 + Math.floor(Math.random() * 90);
const chrome = spawn('C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--disable-component-update', '--disable-background-networking', '--no-default-browser-check',
  '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--mute-audio', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const wait = new Map(); const logs = [];
const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; wait.set(n, [res, rej]); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const T0 = Date.now();
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { const [a, b] = wait.get(d.id); wait.delete(d.id); d.error ? b(new Error(d.error.message)) : a(d.result); }
    else if (d.method === 'Runtime.consoleAPICalled') logs.push(`${d.params.type}: ${d.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
    else if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text)); };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `{const W=window.WebSocket;window.WebSocket=function(u,p){ if(String(u).includes('5173')) return {addEventListener(){},send(){},close(){}}; return new W(u,p);} }` });
  await send('Page.navigate', { url: `http://localhost:5173/?${query}` });
  while (!(await ev('!!window.__game && (!location.search.includes("pilot") || !!window.__pilot)').catch(() => false))) { if (Date.now() - T0 > 90000) throw new Error('boot timeout'); await sleep(200); }
  console.log('boot', ((Date.now() - T0) / 1000).toFixed(1));
  await ev(`(()=>{const g=window.__game;const {camera,track}=g.ctx;const L=Object.getPrototypeOf(Object.getPrototypeOf(camera)).lookAt;const own=camera.lookAt;const had=Object.hasOwn(camera,'lookAt');
    window.view=(e,t)=>{camera.lookAt=function(){this.position.set(...e);L.call(this,...t);};};
    window.unview=()=>{ if(had) camera.lookAt=own; else delete camera.lookAt; };
    window.at=(s,lat=0,h=1.4,yaw=0,ahead=30)=>{const o=track.sample(s,{});const p=o.pos.clone().addScaledVector(o.right,-lat);const c=Math.cos(yaw/57.29578),q=Math.sin(yaw/57.29578);const d=o.tangent.clone().multiplyScalar(c).addScaledVector(o.right,-q);view([p.x,p.y+h,p.z],[p.x+d.x*ahead,p.y+h+d.y*ahead,p.z+d.z*ahead]);};
    document.querySelectorAll('#boot').forEach(e=>e.remove());})()`);
  const snap = async (name) => {
    const info = await ev(`(()=>{const i=__game.ctx.renderer.info;return [i.render.calls,i.render.triangles].join(' ')})()`);
    const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    const file = join(here, 'shots', `${prefix}-${name}.jpg`); writeFileSync(file, Buffer.from(shot.data, 'base64'));
    console.log(file.split(/[\\/]/).pop(), info, ((Date.now() - T0) / 1000).toFixed(1));
  };
  for (const v of steps) {
    if (v.startsWith('js:')) { console.log(JSON.stringify(await ev(v.slice(3)))); continue; }
    if (v.startsWith('snap:')) { await ev('__pilot.show(20)'); await snap(v.slice(5)); continue; }
    if (v.startsWith('s=')) { const [s] = v.slice(2).split(',').map(Number); await ev('unview()'); console.log(JSON.stringify(await ev(`__pilot.to(${s})`))); await ev('__pilot.show(30)'); await snap('chase' + s); continue; }
    if (v.startsWith('side:')) { const a = v.slice(5).split(',').map(Number); await ev(`at(${a.join(',')})`); await ev('__pilot.show(20)'); await snap('side' + a.slice(0, 4).join('_')); continue; }
    const [n, r] = v.split(':'); const [e, t] = r.split('>'); await ev(`view([${e}],[${t}])`); await ev('__pilot.show(20)'); await snap(n);
  }
  const fl = await ev('[...__game.faults].join("\\n")'); console.log('FAULTS:', fl || 'none');
} catch (e) { console.log('ERROR', e.stack); }
console.log(logs.filter((l) => process.env.VERBOSE || !/^(debug|log|info)/.test(l)).slice(0, 40).join('\n'));
try { await send('Browser.close'); } catch {}
await sleep(500); chrome.kill(); await sleep(300); try { rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch {}
process.exit(0);
