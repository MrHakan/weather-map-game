import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Fills the service worker template with the list of built files, so the game works offline. */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && !/vietnamese|cyrillic|greek/.test(f) && f !== 'sw.js');
      const list = ['./', 'manifest.webmanifest', 'favicon.svg', ...files.filter((f) => f !== 'index.html')].sort();
      const version = createHash('sha256').update(list.join('\n')).update(readFileSync('index.html')).digest('hex').slice(0, 12);
      const source = readFileSync('scripts/sw.template.js', 'utf8').replace('__FILES__', JSON.stringify(list)).replace('__VERSION__', version);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

// Served by GitHub Pages from a sub path: https://mrhakan.github.io/weather-map-game/
export default defineConfig({
  base: '/weather-map-game/',
  plugins: [react(), offline()],
  build: { target: 'es2022' },
});
