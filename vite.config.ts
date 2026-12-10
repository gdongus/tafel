import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Setzt src/styles/theme.css lesbar und unminifiziert in den <style id="theme">-Block. */
function themeBlock(): Plugin {
  return {
    name: 'tafel-theme-block',
    transformIndexHtml: {
      order: 'pre',
      handler: html => html.replace('/*THEME*/', () => readFileSync('src/styles/theme.css', 'utf8').trim()),
    },
  };
}

// Vite dient nur als Packer: alles landet in einer einzigen dist/index.html.
export default defineConfig({
  base: './',
  plugins: [themeBlock(), viteSingleFile({ removeViteModuleLoader: true })],
  build: {
    target: 'es2022',
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 4000,
    reportCompressedSize: false,
  },
  server: { watch: { ignored: ['**/perf-results/**'] } },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
});
