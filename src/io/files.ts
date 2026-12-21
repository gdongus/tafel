import * as Y from 'yjs';
import { frameTitles } from '../board/hit';
import type { App } from '../app';
import { EMBED_ID, fromBase64, toBase64, type Embedded } from '../collab/persist';
import type { Session } from '../collab/session';
import { contains, objBounds, union } from '../model/geom';
import { newId, type Board } from '../model/board';
import type { Endpoint, Frame, Line, Obj, Rect } from '../model/types';
import { buildPdf } from './pdf';
import { adaptSlide, buildPptx, collectPrims, presentationScale, slideSizeEmu, type PptxRatio, type PptxScope, type PptxSlideIn } from './pptx';
import { validateObjects, validateUpdate } from './validate';
import { toast } from '../ui/dom';

/** Ursprüngliches HTML der App, beim Start festgehalten (für „Als HTML-Datei speichern“). */
let originalHtml = '';

export function captureOriginalHtml(): void {
  originalHtml = serializeDocument();
}

/** Keep the full document including the license comment after the charset declaration. */
function serializeDocument(): string {
  let out = '<!DOCTYPE html>\n';
  for (const n of document.childNodes) {
    if (n.nodeType === Node.COMMENT_NODE) out += `<!--${n.nodeValue ?? ''}-->\n`;
    else if (n === document.documentElement) {
      // Entpacktes Programm (#tafel-run) und eingesetzte Styles ([data-boot], vite.config.ts)
      // nicht mitnehmen: Die Datei trägt beides schon komprimiert in der Nutzlast.
      const copy = document.documentElement.cloneNode(true) as HTMLElement;
      copy.querySelector('#tafel-run')?.remove();
      copy.querySelectorAll('[data-boot]').forEach(el => el.remove());
      out += copy.outerHTML;
    }
  }
  return out;
}

export function download(data: Blob, filename: string): void {
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function safeName(name: string): string {
  return (name || 'tafel').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 80) || 'tafel';
}

function boardName(app: App): string {
  return (app.board.getMeta<string>('name') || 'Board').trim();
}

// ---------- JSON ----------

export function exportJson(app: App, boardId?: string): void {
  const data = {
    format: 'tafel',
    version: 1,
    ...(boardId ? { boardId } : {}),
    name: boardName(app),
    exported: new Date().toISOString(),
    objects: app.board.all(),
    state: toBase64(Y.encodeStateAsUpdate(app.board.doc)),
  };
  download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `${safeName(boardName(app))}.tafel.json`);
}

/** Gelesene Board-Daten einer Datei (Stand als Base64-Update und/oder Objektliste). */
export interface ImportData {
  boardId?: string;
  name?: string;
  state?: string;
  objects?: Obj[];
}

/** Liest den Kopf einer tafel-JSON-Datei. Die Inhalte prüft `validateImport` danach getrennt. */
export function parseJsonFile(text: string): ImportData {
  const data = JSON.parse(text) as ImportData & { format?: string };
  if (data.format !== 'tafel') throw new Error('Keine tafel-Datei');
  return data;
}

/** Prüft Board-Daten einer Datei, bevor ein Board verändert wird. */
export function validateImport(data: ImportData, size?: number): void {
  if (data.state) validateUpdate(fromBase64(data.state), size);
  else if (data.objects) validateObjects(data.objects, size);
  else throw new Error('Keine Board-Daten');
}

/**
 * Wendet geprüfte Board-Daten auf ein Board an (aktives Board beim Zusammenführen,
 * wegwerfbares Board beim „Als eigenes Board öffnen“).
 */
export function applyImported(board: Board, data: ImportData): void {
  // Als eigene Änderung, damit Rückgängig das Einfügen zurücknimmt.
  if (data.state) board.transact(() => Y.applyUpdate(board.doc, fromBase64(data.state!)));
  else if (data.objects) {
    // Objektliste ohne Yjs-Stand: Datei-Kennungen und -Gruppen dürfen weder mit
    // bestehenden Objekten noch mit einem zweiten Import derselben Datei kollidieren.
    // Erst nach dem Anlegen aller Objekte stehen die neuen Ziel-IDs fest.
    // Endpunkte ohne Ziel in der Liste bleiben frei.
    const idMap = new Map<string, string>();
    const groupMap = new Map<string, string>();
    const lines: Array<{ id: string; line: Line }> = [];
    board.transact(() => {
      for (const o of data.objects!) {
        const { id, ...copy } = o;
        if (copy.group) {
          if (!groupMap.has(copy.group)) groupMap.set(copy.group, newId());
          copy.group = groupMap.get(copy.group);
        }
        const nid = board.create(copy);
        if (id) idMap.set(id, nid);
        if (o.type === 'line') lines.push({ id: nid, line: o });
      }
      const remap = (e: Endpoint): Endpoint => {
        const mapped = e.id ? idMap.get(e.id) : undefined;
        return mapped ? { ...e, id: mapped } : { x: e.x, y: e.y };
      };
      for (const l of lines) board.update(l.id, { from: remap(l.line.from), to: remap(l.line.to) } as Partial<Line>);
    });
  }
  if (!board.getMeta('name') && data.name) board.setMeta('name', data.name);
}

// ---------- HTML mit Board-Stand ----------

/**
 * Baut die HTML-Datei mit Board-Stand. Ohne `withKey` bleibt der Live-Zugang draußen:
 * eingebettet wird nur die Board-Id, damit dieselbe Datei erkannt werden kann.
 */
export function buildHtmlExport(app: App, session: Session | null, withKey = false): string {
  const embedded: Embedded = {
    v: 1, name: boardName(app), update: toBase64(Y.encodeStateAsUpdate(app.board.doc)),
    ...(session ? { session: withKey ? session : { boardId: session.boardId } } : {}),
  };
  const json = JSON.stringify(embedded).replace(/</g, '\\u003c');
  const tag = `<script type="application/json" id="${EMBED_ID}">${json}</script>`;
  let html = originalHtml || serializeDocument();
  // Vom Ende her suchen: Tag und </body> kommen als Text auch im eingebetteten Programmcode vor.
  const open = `<script type="application/json" id="${EMBED_ID}">`;
  const at = html.lastIndexOf(open);
  const close = at >= 0 ? html.indexOf('</script>', at) : -1;
  const end = html.lastIndexOf('</body>');
  // Echter Stand beginnt mit JSON; ein Treffer im Programmcode nicht.
  if (at >= 0 && close > at && html.startsWith('{"v":', at + open.length)) {
    html = html.slice(0, at) + tag + html.slice(close + '</script>'.length);
  } else html = end >= 0 ? `${html.slice(0, end)}${tag}\n${html.slice(end)}` : html + tag;
  html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${boardName(app).replace(/[<&]/g, '')} · tafel</title>`);
  return html;
}

export function exportHtml(app: App, session: Session | null, withKey = false): void {
  download(new Blob([buildHtmlExport(app, session, withKey)], { type: 'text/html' }), `${safeName(boardName(app))}.html`);
}

// ---------- Bilder und PDF ----------

const MAX_PX = 4096;

/**
 * Objekte eines Auswahl-Exports: die Auswahl selbst, dazu der Inhalt gewählter Frames
 * (dieselbe Regel wie beim Verschieben eines Frames: vollständig darin enthalten,
 * außer Linien und gesperrten Objekten) und Linien, deren beide Enden in der
 * so erweiterten Menge liegen.
 */
export function exportSelectionIds(app: App): Set<string> {
  const ids = new Set<string>();
  const sel = app.selected();
  for (const o of sel) ids.add(o.id);
  for (const f of sel) {
    if (f.type !== 'frame') continue;
    for (const o of app.board.all()) {
      if (ids.has(o.id) || o.locked || o.type === 'line') continue;
      const b = objBounds(o, id => app.board.get(id));
      if (b.x >= f.x && b.y >= f.y && b.x + b.w <= f.x + f.w && b.y + b.h <= f.y + f.h) ids.add(o.id);
    }
  }
  for (const o of app.board.all()) {
    if (o.type === 'line' && !ids.has(o.id) && o.from.id && o.to.id && ids.has(o.from.id) && ids.has(o.to.id)) ids.add(o.id);
  }
  return ids;
}

export function exportArea(app: App, scope: 'all' | 'selection'): Rect | null {
  const only = selectionFor(app, scope);
  const objs = only ? app.board.all().filter(o => only.has(o.id)) : app.board.all();
  const b = union(objs.map(o => objBounds(o, id => app.board.get(id))));
  if (!b) return null;
  const pad = 32;
  // Frame-Titel stehen über dem Frame
  let top = 0;
  for (const o of objs) if (o.type === 'frame') {
    const title = frameTitles.get(o);
    top = Math.max(top, b.y - o.y + (title ? title.height * Math.min(1, title.limit) : 28));
  }
  return { x: b.x - pad, y: b.y - pad - top, w: b.w + pad * 2, h: b.h + pad * 2 + top };
}

function renderArea(app: App, area: Rect, scale: number, background: boolean, onlyIds?: Set<string> | null, cropToArea = false): HTMLCanvasElement {
  const s = Math.min(scale, MAX_PX / area.w, MAX_PX / area.h);
  return app.renderer.exportCanvas(area, s, background ? '--canvas' : null, onlyIds, cropToArea);
}

function selectionFor(app: App, scope: 'all' | 'selection'): Set<string> | null {
  return scope === 'selection' && app.state.selection.size ? exportSelectionIds(app) : null;
}

function toBlob(c: HTMLCanvasElement, type: string, q?: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Export fehlgeschlagen'))), type, q));
}

export async function exportImage(app: App, format: 'png' | 'jpeg', scope: 'all' | 'selection', scale = 2, transparent = false): Promise<boolean> {
  const area = exportArea(app, scope);
  if (!area) return false;
  const canvas = renderArea(app, area, scale, format === 'jpeg' || !transparent, selectionFor(app, scope));
  const blob = await toBlob(canvas, `image/${format}`, 0.92);
  download(blob, `${safeName(boardName(app))}.${format === 'jpeg' ? 'jpg' : 'png'}`);
  return true;
}

/** PDF: eine Seite pro Frame (in Leserichtung); ohne Frames eine Seite mit dem ganzen Board. */
export async function exportPdf(app: App, scope: 'all' | 'selection' | 'frames'): Promise<number> {
  const frames = app.board.all().filter((o): o is Frame => o.type === 'frame');
  const areas: Rect[] = [];
  if (scope === 'frames' && frames.length) {
    frames.sort((a, b) => (Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x)).forEach(f => areas.push({ x: f.x, y: f.y, w: f.w, h: f.h }));
  } else {
    const a = exportArea(app, scope === 'selection' ? 'selection' : 'all');
    if (a) areas.push(a);
  }
  if (!areas.length) return 0;
  const onlyIds = scope === 'frames' ? null : selectionFor(app, scope === 'selection' ? 'selection' : 'all');
  const pdf = await buildPdf(app, areas, onlyIds, boardName(app));
  download(pdf, `${safeName(boardName(app))}.pdf`);
  return areas.length;
}

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}

/**
 * PowerPoint: native editable shapes/text, one slide per frame in reading
 * order (or one slide for the whole board / the selection). Vector mode instead
 * carries a full-slide SVG picture with a rendered PNG fallback.
 */
export async function exportPptx(app: App, scope: PptxScope, ratio: PptxRatio, vector = false, adapt = false): Promise<number> {
  const objects = app.board.all();
  const frames = objects.filter((o): o is Frame => o.type === 'frame');
  const specs: Array<{ area: Rect; only: Set<string> | null; frame?: Frame }> = [];
  if (scope === 'frames') {
    if (!frames.length) return 0;
    frames.sort((a, b) => (Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x)).forEach(f => {
      const title = frameTitles.get(f);
      const head = title ? title.height * Math.min(1, title.limit) : 36;
      // PowerPoint retains objects outside the slide. Filter before embedding any media or text.
      const only = new Set([f.id]);
      for (const o of objects) {
        if (o.type !== 'frame' && contains(f, objBounds(o, id => app.board.get(id)))) only.add(o.id);
      }
      specs.push({ area: { x: f.x, y: f.y - head, w: f.w, h: f.h + head }, only, frame: f });
    });
  } else {
    if (scope === 'selection' && !app.state.selection.size) return 0;
    const area = exportArea(app, scope);
    if (!area) return 0;
    specs.push({ area, only: selectionFor(app, scope) });
  }
  const size = slideSizeEmu(ratio, specs[0].area);
  // blob: images exist only in this session; embed them as data URLs instead.
  const resolved = await Promise.all(objects.map(async o => {
    if (o.type !== 'image' || !specs.some(s => !s.only || s.only.has(o.id))) return o;
    try {
      const src = o.src.startsWith('blob:') ? await blobToDataUrl(await (await fetch(o.src)).blob()) : o.src;
      if (/^data:image\/(png|jpeg|gif);base64,/i.test(src)) return { ...o, src };
      if (!src.startsWith('data:image/')) return o;
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      return { ...o, src: canvas.toDataURL() };
    } catch {
      return { ...o, src: '' };
    }
  }));
  const bg = app.theme.rgba('--canvas');
  const slides: PptxSlideIn[] = [];
  for (const spec of specs) {
    let layout;
    if (adapt && !vector && ratio !== 'orig') {
      const items = resolved.filter(o => !spec.only || spec.only.has(o.id));
      // Measure laid-out labels (including auto sizes), not connector paths or pen strokes.
      const content = items.filter(o => o.type !== 'line' && o.type !== 'pen');
      const measured = collectPrims(content, spec.area, null, id => app.board.get(id), app.theme);
      layout = adaptSlide(items, spec.area, size.cx / size.cy, spec.frame, size.cy / presentationScale(measured, size));
    }
    const area = layout?.area ?? spec.area;
    const mapped = layout && new Map(layout.items.map(o => [o.id, o]));
    const prims = collectPrims(layout?.items ?? resolved, area, spec.only, id => mapped?.get(id) ?? app.board.get(id), app.theme);
    let png: Uint8Array | undefined;
    if (vector) {
      const canvas = renderArea(app, spec.area, Math.min(2, 1920 / Math.max(spec.area.w, spec.area.h)), true, spec.only, true);
      png = new Uint8Array(await (await toBlob(canvas, 'image/png')).arrayBuffer());
    }
    slides.push({ area, prims, png, bg: { c: bg.color, a: bg.alpha } });
  }
  const bytes = buildPptx(slides, size);
  download(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }), `${safeName(boardName(app))}.pptx`);
  return slides.length;
}

// ---------- Bilder einfügen ----------

/** Verkleinert ein Bild und gibt eine Data-URL zurück (damit das Board schlank bleibt). */
export async function imageToDataUrl(file: Blob, maxSide = 1600): Promise<{ src: string; w: number; h: number }> {
  // createImageBitmap cannot decode SVG files.
  const bmp = new Image();
  bmp.src = URL.createObjectURL(file);
  try {
    await bmp.decode();
    if (!bmp.width || !bmp.height) throw new Error('empty');
  } finally {
    URL.revokeObjectURL(bmp.src);
  }
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  const png = file.type === 'image/png' || file.type === 'image/gif' || file.type === 'image/svg+xml';
  let src = c.toDataURL(png ? 'image/webp' : 'image/jpeg', png ? 0.9 : 0.85);
  if (!src.startsWith('data:image/webp') && png) src = c.toDataURL('image/png');
  return { src, w, h };
}

export async function insertImages(app: App, files: Blob[], at: { x: number; y: number }): Promise<string[]> {
  // Erst lesen, dann einfügen: Was währenddessen passiert, gehört nicht zu diesem Undo-Schritt.
  const images: Array<{ src: string; w: number; h: number }> = [];
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    const image = await imageToDataUrl(f).catch(() => toast('Bild konnte nicht gelesen werden'));
    if (image) images.push(image);
  }
  return app.board.action(() => {
    const ids: string[] = [];
    let offset = 0;
    for (const { src, w, h } of images) {
      const scale = Math.min(1, 480 / Math.max(w, h));
      const ww = w * scale, hh = h * scale;
      ids.push(app.board.create({ type: 'image', x: at.x - ww / 2 + offset, y: at.y - hh / 2 + offset, w: ww, h: hh, src }));
      offset += 24;
    }
    if (ids.length) app.state.select(ids);
    return ids;
  });
}

export function pickFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.click();
  });
}
