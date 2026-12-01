import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { readFileSync } from 'node:fs';

/** Ajoute pwa/sw.js au build, avec un identifiant de build unique (met à jour le cache hors ligne) */
const serviceWorker = (): Plugin => ({
  name: 'shiori-sw',
  apply: 'build',
  generateBundle() {
    const source = readFileSync('pwa/sw.js', 'utf8').replace('__BUILD__', Date.now().toString(36));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
});

// base relative : fonctionne sur GitHub Pages (maxme.github.io/shiori/) comme en local
export default defineConfig({
  base: './',
  plugins: [preact(), serviceWorker()],
});
