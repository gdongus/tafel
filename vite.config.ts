import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { compress } from 'lzma1';
import { defineConfig, minifySync, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { decode, encode } from './src/boot/base122.ts';
import { lzma } from './src/boot/lzma.ts';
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
    // These Pixi initializers also register Canvas-only pipes, even in a WebGL-only build.
    // Keep the shared pipes and the separate canvas text rasterizer used by WebGL.
    transform(code, id) {
      // Only plain text is used. Pixi tagStyles would enable a separate rich text parser.
      if (id.endsWith('/pixi.js/lib/scene/text/canvas/CanvasTextMetrics.mjs')) {
        return code.replace('hasTagStyles(style)', 'false');
      }
      if (!/pixi\.js\/lib\/scene\/(graphics|sprite-nine-slice|sprite-tiling)\/init\.mjs$/.test(id.replace(/\\/g, '/'))) return null;
      return code.replace(/^extensions\.add\(Canvas\w+\);$/gm, '');
    },
    async resolveId(source, importer, options) {
      // Board shapes use Graphics primitives. SVG icons are rendered by the browser.
      if (source === './svg/SVGParser.mjs' && importer?.endsWith('/graphics/shared/GraphicsContext.mjs')) return '\0tafel-unused-svg-parser';
      // No sprite sheets are loaded by tafel. Skip Pixi's side-effect registration.
      if (source === './spritesheet/init.mjs' && importer?.replaceAll('\\', '/').endsWith('/pixi.js/lib/index.mjs')) return '\0tafel-pixi-unused';
      // Nur die dynamischen Importe ersetzen; die Klassen bleiben als Exporte von pixi.js erhalten.
      if (!importer || !/pixi\.js\/lib\/.*\/(autoDetectRenderer|browserExt|webworkerExt)\.mjs$/.test(importer.replace(/\\/g, '/'))) return null;
      const r = await this.resolve(source, importer, { ...options, skipSelf: true });
      return r && PIXI_UNUSED.test(r.id.replace(/\\/g, '/')) ? '\0tafel-pixi-unused' : null;
    },
    load(id) {
      if (id === '\0tafel-unused-svg-parser') return 'export function SVGParser() { throw Error("Pixi SVG parsing is not bundled"); }';
      if (id === '\0tafel-pixi-unused') return 'export {};';
      // WebGPU shader source of the mask filter; its only reader is the GpuProgram stub below.
      if (id.endsWith('/pixi.js/lib/filters/mask/mask.wgsl.mjs')) return 'export default "";';
      // Shader accepts an optional WebGPU program. WebGL uses its own GlProgram.
      if (id.endsWith('/pixi.js/lib/rendering/renderers/gpu/shader/GpuProgram.mjs')) {
        return 'export const GpuProgram = { from: () => undefined };';
      }
    },
  };
}

/**
 * Collect the notices of the MIT, BSD and ISC libraries in a comment after the charset declaration.
 * compressApp moves its text into the payload, where the Licenses dialog reads it.
 */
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
        // Group identical license terms and keep every copyright notice.
        const groups = new Map<string, { names: string[]; copyrights: Set<string>; text: string }>();
        const all = new Set<string>();
        const extras: Array<{ name: string; license: string; notice: string }> = [];
        // Start with the project MIT license, then collect the libraries.
        all.add(realpathSync('.'));
        for (const dir of dirs) {
          all.add(realpathSync(dir));
        }
        for (const dir of all) {
          const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name: string; version: string; license?: string; author?: string | { name: string } };
          const file = readdirSync(dir).find(f => /^(licen[cs]e|copying)(\.|$)/i.test(f));
          // Fail if a package has neither a license file nor complete license and author metadata.
          const problem = licenseProblem(pkg, !!file);
          if (problem) throw new Error(`tafel-licenses: ${problem} (directory: ${dir})`);
          if (!file) {
            // Use the author from package.json and the matching license text from another package.
            const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
            extras.push({ name: `${pkg.name} ${pkg.version}`, license: pkg.license ?? '?', notice: `Copyright (c) ${author ?? pkg.name}` });
            continue;
          }
          const raw = file ? readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n') : '';
          // The copyright notice precedes "Permission" (MIT, ISC) or "Redistribution" (BSD).
          const start = raw.search(/^(Permission is hereby|Permission to use|Redistribution and use)/m);
          const text = start < 0 ? `License: ${pkg.license ?? '?'}` : raw.slice(start).trim();
          const notice = (start < 0 ? raw : raw.slice(0, start)).split('\n').map(l => l.trim())
            .filter(l => l && !/^\(?(the )?(mit|isc|bsd)\b[^a-z]*licen[cs]e\)?(\s*\(\w+\))?$/i.test(l)).join(' ');
          // MIT copies use different quotation marks around the same two terms.
          // Compare only the grant, keeping every package and copyright notice.
          const grant = pkg.license === 'MIT' ? text.replace(/'(Software|AS IS)'/g, '"$1"') : text;
          const key = (pkg.license ?? '?') + '|' + grant.replace(/\s+/g, ' ');
          const g = groups.get(key) ?? { names: [], copyrights: new Set<string>(), text };
          g.names.push(`${pkg.name} ${pkg.version}`);
          if (notice) g.copyrights.add(notice);
          groups.set(key, g);
        }
        for (const e of extras) {
          const g = [...groups.entries()].filter(([k]) => k.startsWith(e.license + '|')).sort((a, b) => b[1].names.length - a[1].names.length)[0]?.[1];
          if (!g) throw new Error(`Missing ${e.license} license text for ${e.name}`);
          g.names.push(e.name);
          g.copyrights.add(e.notice);
        }
        const parts = [...groups.entries()].map(([key, g]) =>
          [`${key.split('|')[0]}: ${g.names.sort().join(', ')}`, ...[...g.copyrights].sort(), '', g.text].join('\n'));
        // HTML comments cannot contain "--".
        const body = ['tafel is licensed under the MIT License.', ...parts].join('\n\n===\n\n').replace(/--/g, '- -');
        if (!html.includes('<meta charset="utf-8">')) throw new Error('tafel-licenses: <meta charset="utf-8"> missing from index.html');
        return html.replace('<meta charset="utf-8">', () => `<meta charset="utf-8"><!--LICENSES\n${body}\n-->`);
      },
    },
  };
}

/**
 * Die Nutzlast steht LZMA-komprimiert (src/boot/lzma.ts) und als Text kodiert (Base122, src/boot/base122.ts)
 * in der Datei. Das schrumpft die Datei und jeden exportierten Board-Stand auf weniger als ein Drittel.
 * Die Nutzlast besteht aus fünf Teilen, deren Längen in Byte in data-parts stehen: <style>-Elemente der Seite
 * (je mit data-boot markiert), Lizenztexte, App-Code, Roboto 350 und Roboto 700. Ein kleiner Bootstrap entpackt
 * sie beim Start, setzt die Styles ans Ende des <head>, legt Lizenzen und Schriften in window.tafelBoot ab und
 * führt den Code als Modul #tafel-run aus (wie zuvor das verzögerte Modulskript). Der HTML-Export lässt
 * #tafel-run und [data-boot] weg (src/io/files.ts), damit Code und CSS nicht doppelt in exportierte Boards
 * gelangen. decode und lzma werden per toString() eingebettet, damit genau die getesteten Funktionen in der
 * Datei laufen. Der Packer lzma1 (MIT oder Apache-2.0) läuft nur beim Build.
 * Browser ohne DecompressionStream sind zu alt für den Rest der App und bekommen eine Meldung in #app.
 * Der Hook muss nach viteSingleFile laufen: Es setzt den Code erst in generateBundle (post)
 * in die Datei, in transformIndexHtml stünde nur der leere Platzhalter mit src.
 */
const LZMA = { lc: 3, lp: 0, pb: 0 };
/** An .lzma file starts with 13 bytes of parameters and length, which the bootstrap already knows. */
const LZMA_HEADER = 13;
function compressApp(): Plugin {
  const source = `!function(){${decode.toString()};${lzma.toString()};if(typeof DecompressionStream=='undefined'){addEventListener('DOMContentLoaded',()=>{var m=document.getElementById('app');m.style.padding='24px';m.textContent='Bitte öffne tafel in einem aktuellen Browser.'});return}var e=document.getElementById('tafel-app'),n=e.dataset.parts.split(',').map(Number),u=lzma(decode(e.textContent),n.reduce((a,b)=>a+b),${LZMA.lc},${LZMA.lp},${LZMA.pb}),at=0,p=n.map(k=>u.slice(at,at+=k)),t=b=>new TextDecoder().decode(b);document.head.insertAdjacentHTML('beforeend',t(p[0]));window.tafelBoot={licenses:t(p[1]),fonts:p.slice(3)};var r=()=>{var s=document.createElement('script');s.type='module';s.id='tafel-run';s.textContent=t(p[2]);document.head.append(s)};document.readyState=='loading'?addEventListener('DOMContentLoaded',r):r()}();`;
  const bootstrap = `<script>${minifySync('boot.js', source).code}</script>`;
  return {
    name: 'tafel-compress-app',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'asset' || !chunk.fileName.endsWith('.html')) continue;
          // Styles und Lizenztexte aus der Seite in die Nutzlast legen (s. Kommentar oben).
          const styles: string[] = [];
          let licenses = '';
          const page = String(chunk.source).replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, s => {
            styles.push(s.replace('<style', '<style data-boot'));
            return '';
          }).replace(/<!--LICENSES\n([\s\S]*?)\n-->/, (_, text: string) => {
            licenses = text;
            return '<!--LICENSES: tafel and its libraries are under the MIT, BSD-3-Clause and ISC licenses, Roboto under the OFL. All notices are in this file: open it and choose Licenses in the board menu.-->';
          });
          if (!licenses) throw new Error('tafel-compress-app: license notices missing');
          const matches = [...page.matchAll(/<script type="module"[^>]*>([\s\S]*?)<\/script>/g)];
          if (matches.length !== 1) throw new Error(`tafel-compress-app: genau ein Inline-Modulskript erwartet, ${matches.length} gefunden`);
          if (!matches[0][1].trim()) throw new Error('tafel-compress-app: Inline-Modulskript ist leer – hat viteSingleFile den Code noch nicht eingesetzt?');
          const m = matches[0];
          const parts = [
            ...[styles.join(''), licenses, m[1]].map(s => Buffer.from(s, 'utf8')),
            ...[350, 700].map(w => gunzipSync(readFileSync(`src/fonts/roboto-${w}.ttf.gz`))),
          ];
          const packed = compress(Buffer.concat(parts), { level: 9, niceLen: 273, depth: 1000, ...LZMA }).subarray(LZMA_HEADER);
          const replacement = `<script type="application/octet-stream" id="tafel-app" data-parts="${parts.map(p => p.length)}">${encode(packed)}</script>\n${bootstrap}`;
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
  // y-webrtc imports simple-peer; tafel ships its own small replacement.
  resolve: { alias: { 'simple-peer/simplepeer.min.js': fileURLToPath(new URL('./src/collab/rtc-peer.ts', import.meta.url)) } },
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
