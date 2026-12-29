// Two steps, so that the version people play is only ever replaced by a checked one.
//   npm run candidate   builds into dist-candidate, served at http://localhost:4174
//   npm run promote     makes that candidate the stable version (port 4173) and
//                       keeps the replaced one in dist-previous
//   npm start           for whoever downloaded the project: builds it the first time, then
//                       serves the stable version and opens it in the browser
//   npm run web         builds release/web, the edition for public sites, and on Windows packs
//                       it as release/harbor-drive-web.zip. It works from any folder; phones
//                       reach it by wheel/line.js instead of wheel/server.js. Its home is
//                       Cloudflare (wrangler.jsonc, online/worker.js). A copy for a site that
//                       only stores files (itch.io, GitHub Pages) has to know that home:
//                       ONLINE=https://harbor-drive.<name>.workers.dev npm run web
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const [step] = process.argv.slice(2);
const wipe = (dir) => rmSync(dir, { recursive: true, force: true });

if (step === 'candidate') {
  try {
    const { build } = await import('vite');
    await build({ logLevel: 'error', build: { outDir: 'dist-building', emptyOutDir: true } });
    wipe('dist-candidate');
    cpSync('dist-building', 'dist-candidate', { recursive: true });
    console.log('candidate ready');
  } catch (error) {
    console.error('candidate NOT built:', error.message);
    process.exitCode = 1;
  } finally {
    wipe('dist-building');
  }
} else if (step === 'promote') {
  if (!existsSync('dist-candidate/index.html')) throw new Error('no candidate to promote');
  wipe('dist-previous');
  if (existsSync('dist/index.html')) cpSync('dist', 'dist-previous', { recursive: true });
  wipe('dist/assets');
  cpSync('dist-candidate', 'dist', { recursive: true });
  console.log('stable version updated');
} else if (step === 'play') {
  const { build, preview } = await import('vite');
  if (!existsSync('dist/index.html')) await build({ logLevel: 'error' });
  const port = +(process.env.PORT ?? 4173);
  try {
    (await preview({ preview: { port, strictPort: true, open: !process.env.PORT } })).printUrls();
  } catch (error) {
    console.error(/in use/.test(error.message) ? `遊戲可能已經開著 / The game may be running already: http://localhost:${port}` : error.message);
    process.exitCode = 1;
  }
} else if (step === 'web') {
  process.env.WEB = '1'; // read by vite.config.js
  const { build } = await import('vite'), out = process.env.WEB_OUT ?? 'release/web', zip = `${out}/../harbor-drive-web.zip`;
  await build({ logLevel: 'error', build: { outDir: out, emptyOutDir: true } });
  const line = readFileSync('wheel/line.js', 'utf8').replaceAll(/^export /gm, ''), page = readFileSync('wheel/phone.html', 'utf8');
  writeFileSync(`${out}/phone.html`, page.replace('</head>', () => `<script type="module">\n${line}\nwindow.callGame = callGame;\n</script>\n</head>`));
  const licence = (name, file) => `${name}\n${'='.repeat(name.length)}\n\n${readFileSync(`node_modules/${name}/${file}`, 'utf8').trim()}\n`;
  cpSync('docs/pictures/card.jpg', `${out}/card.jpg`); // what a link to the game shows on other sites
  writeFileSync(`${out}/THIRD-PARTY.txt`, [licence('three', 'LICENSE'), licence('postprocessing', 'LICENSE.md'), licence('n8ao', 'LICENSE')].join('\n\n'));
  if (process.platform === 'win32') {
    rmSync(zip, { force: true });
    // Windows' own tar writes zip files; index.html has to lie at the top.
    execFileSync('C:/Windows/System32/tar.exe', ['-a', '-c', '-f', zip, '-C', out, ...readdirSync(out)]);
  }
  writeFileSync(`${out}/.nojekyll`, ''); // GitHub Pages: serve everything as it is
  console.log(`${out} ready`);
} else {
  console.error('use: candidate | promote | play | web');
  process.exitCode = 1;
}
