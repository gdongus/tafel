import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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

/**
 * Lizenzhinweise aller mitgelieferten Bibliotheken (MIT, BSD, ISC verlangen sie in jeder Kopie).
 * Sie stehen als Kommentar am Anfang der index.html und reisen so auch in exportierte Boards mit;
 * das Menü „Lizenzen“ zeigt sie an.
 */
function licenseNotice(): Plugin {
  return {
    name: 'tafel-licenses',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: html => {
        const list = JSON.parse(execSync('pnpm licenses list --prod --json', { encoding: 'utf8' })) as Record<string, Array<{ name: string; versions: string[]; paths: string[]; license: string }>>;
        const pkgs = Object.values(list).flat().filter(p => !p.name.startsWith('@types/')).sort((a, b) => a.name.localeCompare(b.name));
        const parts = pkgs.map(p => {
          const dir = p.paths[0];
          const file = existsSync(dir) ? readdirSync(dir).find(f => /^(licen[cs]e|copying)(\.|$)/i.test(f)) : undefined;
          const text = file ? readFileSync(join(dir, file), 'utf8').trim() : `Lizenz: ${p.license} (siehe Paketangaben)`;
          return `${p.name} ${p.versions.join(', ')} (${p.license})\n\n${text}`;
        });
        // "--" darf in einem HTML-Kommentar nicht vorkommen.
        const body = ['tafel – Drittanbieter-Lizenzen', ...parts].join('\n\n' + '='.repeat(60) + '\n\n').replace(/--/g, '- -');
        return html.replace(/^<!DOCTYPE html>/i, m => `${m}\n<!--LICENSES\n${body}\n-->`);
      },
    },
  };
}

// Vite dient nur als Packer: alles landet in einer einzigen dist/index.html.
export default defineConfig({
  base: './',
  plugins: [themeBlock(), viteSingleFile({ removeViteModuleLoader: true }), licenseNotice()],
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
