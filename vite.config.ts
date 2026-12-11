import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { gzipAsync } from '@gfx/zopfli';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { decode, encode } from './src/boot/base122.ts';
import { licenseProblem } from './vite.license.ts';

/**
 * Content-Security-Policy nur im Build (der Dev-Server braucht 'self' und HMR): Bilder nur aus der Datei selbst
 * (data:/blob:), Netz nur zum Vermittlungsdienst (ws:/wss:). 'unsafe-eval' braucht PixiJS (Shader-Synchronisierung);
 * der Polyfill pixi.js/unsafe-eval kostet rund 4 kB.
 */
function csp(): Plugin {
  const policy = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; connect-src ws: wss:; base-uri 'none'; form-action 'none'";
  return {
    name: 'tafel-csp',
    apply: 'build',
    transformIndexHtml: html => html.replace('<meta name="color-scheme" content="light dark">', m => `${m}\n<meta http-equiv="Content-Security-Policy" content="${policy}">`),
  };
}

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
 * Pixi lädt Ausweich-Renderer (WebGPU, Canvas) und seine Browser-Erweiterungen (Ereignisse, Filter,
 * Barrierefreiheit, DOM) per dynamischem Import; das Single-File-Bundle nähme sie trotzdem ganz mit.
 * tafel nutzt nur WebGL (preference: ['webgl']) und lädt keine Erweiterungen (skipExtensionImports),
 * deshalb werden diese Module durch leere ersetzt – rund 130 kB weniger.
 */
const PIXI_UNUSED = /pixi\.js\/lib\/(rendering\/renderers\/(gpu\/WebGPURenderer|canvas\/CanvasRenderer)|environment-(browser\/browserAll|webworker\/webworkerAll))\.mjs$/;
function pixiWebglOnly(): Plugin {
  return {
    name: 'tafel-pixi-webgl-only',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      // Nur die dynamischen Importe ersetzen; die Klassen bleiben als Exporte von pixi.js erhalten.
      if (!importer || !/pixi\.js\/lib\/.*\/(autoDetectRenderer|browserExt|webworkerExt)\.mjs$/.test(importer.replace(/\\/g, '/'))) return null;
      const r = await this.resolve(source, importer, { ...options, skipSelf: true });
      return r && PIXI_UNUSED.test(r.id.replace(/\\/g, '/')) ? '\0tafel-pixi-unused' : null;
    },
    load: id => (id === '\0tafel-pixi-unused' ? 'export {};' : null),
  };
}

/**
 * Lizenzhinweise aller mitgelieferten Bibliotheken (MIT, BSD, ISC verlangen sie in jeder Kopie).
 * Sie stehen als Kommentar direkt nach <meta charset="utf-8"> im <head> – so erkennt der Browser
 * die Kodierung auch bei der Base122-Nutzlast –, reisen in exportierte Boards mit, und das
 * Menü „Lizenzen“ zeigt sie an.
 */
/**
 * Pakete, die als fertig gebündelte Datei eingebunden werden: ihre Abhängigkeiten stecken darin,
 * tauchen aber nicht als eigene Module auf. simple-peer bringt zusätzlich die Browserify-Ersatzmodule
 * für events und process mit, die nicht installiert sind.
 */
const PREBUILT: Record<string, Array<{ name: string; license: string; notice: string }>> = {
  'simple-peer': [
    { name: 'events (Browserify)', license: 'MIT', notice: 'Copyright Joyent, Inc. and other Node contributors.' },
    { name: 'process (Browserify)', license: 'MIT', notice: 'Copyright (c) 2013 Roman Shtylman <shtylman@gmail.com>' },
  ],
};

/** Paketordner samt aller Laufzeit-Abhängigkeiten (pnpm legt sie neben das Paket). */
function withDependencies(dir: string, seen: Set<string>): void {
  const real = realpathSync(dir);
  if (seen.has(real)) return;
  seen.add(real);
  const pkg = JSON.parse(readFileSync(join(real, 'package.json'), 'utf8')) as { name: string; dependencies?: Record<string, string> };
  const base = join(real, ...pkg.name.split('/').map(() => '..'));
  for (const dep of Object.keys(pkg.dependencies ?? {})) withDependencies(join(base, dep), seen);
}

function licenseNotice(): Plugin {
  const dirs = new Set<string>();
  return {
    name: 'tafel-licenses',
    apply: 'build',
    // Nur Pakete, deren Code tatsächlich im Bundle landet.
    renderChunk(_code, chunk) {
      for (const [id, m] of Object.entries(chunk.modules)) {
        const hit = m.renderedLength > 0 && /^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(id.replace(/\\/g, '/'));
        if (hit) dirs.add(hit[1]);
      }
      return null;
    },
    transformIndexHtml: {
      order: 'post',
      handler: html => {
        // Gleiche Lizenztexte nur einmal: Copyright-Zeilen sammeln, Lizenztext je Gruppe einmal ausgeben.
        const groups = new Map<string, { names: string[]; copyrights: Set<string>; text: string }>();
        const all = new Set<string>();
        const extras: Array<{ name: string; license: string; notice: string }> = [];
        // tafel selbst zuerst (MIT, LICENSE im Projektordner), danach die Bibliotheken.
        all.add(realpathSync('.'));
        for (const dir of dirs) {
          const name = (JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name: string }).name;
          if (PREBUILT[name]) {
            withDependencies(dir, all);
            extras.push(...PREBUILT[name]);
          } else all.add(realpathSync(dir));
        }
        for (const dir of all) {
          const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name: string; version: string; license?: string; author?: string | { name: string } };
          const file = readdirSync(dir).find(f => /^(licen[cs]e|copying)(\.|$)/i.test(f));
          // Streng: Ohne Lizenzdatei braucht das Paket Lizenz-Eintrag samt Autor, sonst bricht der Build ab.
          const problem = licenseProblem(pkg, !!file);
          if (problem) throw new Error(`tafel-licenses: ${problem} (Ordner: ${dir})`);
          if (!file) {
            // Ohne Lizenzdatei: Hinweis aus der package.json, Lizenztext wie bei den anderen Paketen derselben Lizenz.
            const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
            extras.push({ name: `${pkg.name} ${pkg.version}`, license: pkg.license ?? '?', notice: `Copyright (c) ${author ?? pkg.name}` });
            continue;
          }
          const raw = file ? readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n') : '';
          // Lizenztext ab "Permission …" (MIT, ISC) bzw. "Redistribution …" (BSD); davor steht der Copyright-Hinweis.
          const start = raw.search(/^(Permission is hereby|Permission to use|Redistribution and use)/m);
          const text = start < 0 ? `License: ${pkg.license ?? '?'}` : raw.slice(start).trim();
          const notice = (start < 0 ? raw : raw.slice(0, start)).split('\n').map(l => l.trim())
            .filter(l => l && !/^\(?(the )?(mit|isc|bsd)\b[^a-z]*licen[cs]e\)?(\s*\(\w+\))?$/i.test(l)).join(' ');
          const key = (pkg.license ?? '?') + '|' + text.replace(/\s+/g, ' ');
          const g = groups.get(key) ?? { names: [], copyrights: new Set<string>(), text };
          g.names.push(`${pkg.name} ${pkg.version}`);
          if (notice) g.copyrights.add(notice);
          groups.set(key, g);
        }
        for (const e of extras) {
          const g = [...groups.entries()].filter(([k]) => k.startsWith(e.license + '|')).sort((a, b) => b[1].names.length - a[1].names.length)[0]?.[1];
          if (!g) throw new Error(`Kein ${e.license}-Lizenztext für ${e.name}`);
          g.names.push(e.name);
          g.copyrights.add(e.notice);
        }
        const parts = [...groups.entries()].map(([key, g]) =>
          [`${key.split('|')[0]}: ${g.names.sort().join(', ')}`, ...[...g.copyrights].sort(), '', g.text].join('\n'));
        // "--" darf in einem HTML-Kommentar nicht vorkommen.
        const body = ['tafel is licensed under the MIT License (Copyright (c) 2026 tafel authors; full text below under MIT).\nThe licenses of the bundled libraries follow.', ...parts].join('\n\n' + '='.repeat(40) + '\n\n').replace(/--/g, '- -');
        if (!html.includes('<meta charset="utf-8">')) throw new Error('tafel-licenses: <meta charset="utf-8"> in index.html nicht gefunden');
        return html.replace('<meta charset="utf-8">', () => `<meta charset="utf-8"><!--LICENSES\n${body}\n-->`);
      },
    },
  };
}

/**
 * Nutzlast gzip-komprimiert (Base122, src/boot/base122.ts) statt als Klartext in der Datei:
 * Das schrumpft die Datei und jeden exportierten Board-Stand um mehr als die Hälfte. Die
 * Nutzlast beginnt mit den <style>-Elementen der Seite (je mit data-boot markiert), dann
 * ein NUL-Trenner, dann der App-Code. Ein kleiner Bootstrap entpackt die Nutzlast beim Start
 * (DecompressionStream), setzt die Styles ans Ende des <head> und führt den Code danach als
 * Modul #tafel-run aus (wie zuvor das verzögerte Modulskript). Der HTML-Export lässt
 * #tafel-run und [data-boot] weg (src/io/files.ts), damit Code und CSS nicht doppelt in
 * exportierte Boards gelangen. decode wird per decode.toString() eingebettet, damit genau
 * die getestete Funktion in der Datei läuft. Komprimiert wird mit Zopfli (@gfx/zopfli,
 * Apache-2.0, nur Build-Zeit, nicht in der Datei) statt zlib Stufe 9: 15 Iterationen
 * sparen rund 11 kB und kosten rund 3,5 s Build-Zeit (gemessen).
 * Ohne DecompressionStream zeigt der Bootstrap stattdessen eine Meldung in #app.
 * Der Hook muss nach viteSingleFile laufen: Es setzt den Code erst in generateBundle (post)
 * in die Datei, in transformIndexHtml stünde nur der leere Platzhalter mit src.
 */
function compressApp(): Plugin {
  const bootstrap = `<script>!function(){${decode.toString()}if(typeof DecompressionStream=='undefined'){var m=document.createElement('div');m.style.cssText='padding:24px;font-family:system-ui,sans-serif';m.textContent='tafel braucht einen neueren Browser (Chrome oder Edge 80, Firefox 113, Safari 16.4 oder neuer).';var w=function(){document.getElementById('app').append(m)};document.getElementById('app')?w():addEventListener('DOMContentLoaded',w);return}var a=decode(document.getElementById('tafel-app').textContent);new Response(new Blob([a]).stream().pipeThrough(new DecompressionStream('gzip'))).text().then(function(c){var at=c.indexOf('\\u0000');if(at>=0){document.head.insertAdjacentHTML('beforeend',c.slice(0,at));c=c.slice(at+1)}var r=function(){var s=document.createElement('script');s.type='module';s.id='tafel-run';s.textContent=c;document.head.append(s)};document.readyState=='loading'?addEventListener('DOMContentLoaded',r):r()})}();</script>`;
  return {
    name: 'tafel-compress-app',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'asset' || !chunk.fileName.endsWith('.html')) continue;
          const html = String(chunk.source);
          // Styles aus der Seite in die Nutzlast vor den Code legen (s. Kommentar oben).
          const styles: string[] = [];
          const page = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, s => {
            styles.push(s.replace('<style', '<style data-boot'));
            return '';
          });
          const matches = [...page.matchAll(/<script type="module"[^>]*>([\s\S]*?)<\/script>/g)];
          if (matches.length !== 1) throw new Error(`tafel-compress-app: genau ein Inline-Modulskript erwartet, ${matches.length} gefunden`);
          if (!matches[0][1].trim()) throw new Error('tafel-compress-app: Inline-Modulskript ist leer – hat viteSingleFile den Code noch nicht eingesetzt?');
          const m = matches[0];
          const coded = encode(await gzipAsync(Buffer.from(styles.join('') + '\u0000' + m[1], 'utf8'), { numiterations: 15 }));
          const replacement = `<script type="application/octet-stream" id="tafel-app">${coded}</script>\n${bootstrap}`;
          const at = m.index ?? 0;
          chunk.source = page.slice(0, at) + replacement + page.slice(at + m[0].length);
        }
      },
    },
  };
}

// Vite dient nur als Packer: alles landet in einer einzigen dist/index.html.
export default defineConfig({
  base: './',
  plugins: [pixiWebglOnly(), csp(), themeBlock(), viteSingleFile({ removeViteModuleLoader: true }), licenseNotice(), compressApp()],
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
