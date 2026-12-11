import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import type { Session } from './session';

/** Speichert das Board im Browser (IndexedDB). Ist der Stand geladen, löst `ready` auf. */
export function persist(doc: Y.Doc, s: Session): { ready: Promise<void>; destroy: () => void } {
  try {
    const p = new IndexeddbPersistence(`tafel-${s.boardId}`, doc);
    const ready = Promise.race([p.whenSynced.then(() => undefined), new Promise<void>(r => setTimeout(r, 2500))]);
    return { ready, destroy: () => void p.destroy() };
  } catch {
    // Ohne IndexedDB (z. B. manche privaten Fenster) läuft tafel trotzdem, nur ohne Speicherung.
    return { ready: Promise.resolve(), destroy: () => {} };
  }
}

/** In einer exportierten HTML-Datei eingebetteter Board-Stand. Der Schlüssel fehlt in Kopien ohne Live-Zugang. */
export interface Embedded {
  v: 1;
  session?: { boardId: string; key?: string };
  name?: string;
  update: string;
}

export const EMBED_ID = 'tafel-state';

export function readEmbedded(): Embedded | null {
  const el = document.getElementById(EMBED_ID);
  if (!el?.textContent?.trim()) return null;
  try {
    return JSON.parse(el.textContent) as Embedded;
  } catch {
    return null;
  }
}

/** Liest den eingebetteten Stand aus HTML-Text. Sucht vom Ende, weil der Tag auch im Programmcode als Text vorkommt. */
export function extractEmbedded(html: string): Embedded | null {
  const open = `<script type="application/json" id="${EMBED_ID}">`;
  let at = html.lastIndexOf(open);
  while (at >= 0) {
    const start = at + open.length;
    const close = html.indexOf('</script>', start);
    if (close > start && html.startsWith('{"v":', start)) {
      try {
        return JSON.parse(html.slice(start, close)) as Embedded;
      } catch {
        return null;
      }
    }
    at = html.lastIndexOf(open, at - 1);
  }
  return null;
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function applyEmbedded(doc: Y.Doc, e: Embedded): void {
  Y.applyUpdate(doc, fromBase64(e.update), 'import');
}
