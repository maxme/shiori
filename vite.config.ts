import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// base relative : fonctionne sur GitHub Pages (maxme.github.io/jp-reader/) comme en local
export default defineConfig({
  base: './',
  plugins: [preact()],
});
