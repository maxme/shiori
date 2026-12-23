import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

/** Ajoute pwa/sw.js au build, avec un identifiant de build unique (met à jour le cache hors ligne)
 *  et une empreinte de la référence des kanji (ce cache-là ne change qu'avec elle) */
const serviceWorker = (): Plugin => ({
  name: 'shiori-sw',
  apply: 'build',
  generateBundle() {
    const kanji = createHash('sha256');
    for (const f of ['reference', 'strokes']) kanji.update(readFileSync(`public/kanji/${f}.json`));
    const source = readFileSync('pwa/sw.js', 'utf8')
      .replace('__BUILD__', Date.now().toString(36))
      .replace('__KANJI__', kanji.digest('hex').slice(0, 10));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
});

// base relative : fonctionne sur GitHub Pages (maxme.github.io/shiori/) comme en local
export default defineConfig({
  base: './',
  plugins: [preact(), serviceWorker()],
});
