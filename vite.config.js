import { defineConfig } from 'vite';
import { phoneWheel } from './wheel/server.js';

// WEB: the edition for public sites, made by `npm run web`; see snapshot.mjs.
const web = !!process.env.WEB;

export default defineConfig({
  base: web ? './' : '/', // such sites put the game in a folder
  plugins: [phoneWheel()], // the phone as a steering wheel, see wheel/server.js
  // Modules left out of a build while their department is mid-change:
  // HOLD=town,life npm run candidate
  // ONLINE: where phones and game meet, for copies on other sites; see snapshot.mjs.
  define: {
    __WEB__: JSON.stringify(web), __ONLINE__: JSON.stringify(process.env.ONLINE) ?? 'undefined',
    __HOLD__: JSON.stringify((process.env.HOLD ?? '').split(',').filter(Boolean)),
  },
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  build: { target: 'esnext', chunkSizeWarningLimit: 2000 },
});
