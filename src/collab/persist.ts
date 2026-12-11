import { clearDocument, IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import type { Session } from './session';

/** Speicherzustand des Boards: Stand wird geladen, ist im Browser gespeichert oder nur für diese Sitzung vorhanden. */
export type PersistState = 'loading' | 'saved' | 'session';

export interface BoardStore {
  /** Löste auf, sobald der Stand geladen ist, nach 2,5 s oder wenn IndexedDB nicht verfügbar ist. */
  ready: Promise<void>;
  destroy: () => Promise<void>;
  /** Schließt die Persistenz und löscht die Board-Datenbank aus diesem Browser. */
  clear: () => Promise<void>;
  state: () => PersistState;
  onChange: (listener: () => void) => () => void;
}

// y-indexeddb meldet Fehler nicht über Rückgabewerte: Das Öffnen scheitert über die
// interne `_db`-Promise, Schreibfehler landen als unhandledrejection. Gezählt werden nur
// echte Speicherfehler (voll bzw. Safaris UnknownError), damit fremde Fehler (WebRTC,
// abgebrochene Vorgänge) nicht fälschlich „Nicht gespeichert“ melden.
function isIndexedDbError(reason: unknown): boolean {
  const name = (reason as { name?: unknown } | null)?.name;
  return name === 'QuotaExceededError' || name === 'UnknownError';
}

/** Löscht die IndexedDB eines Boards, auch wenn gerade keine Persistenz läuft (z. B. bei `?local`). */
export async function deleteBoardDatabase(boardId: string): Promise<void> {
  try {
    if (typeof indexedDB === 'undefined') return;
    await clearDocument(`tafel-${boardId}`);
  } catch {
    /* schon weg oder nicht verfügbar */
  }
}

/** Speichert das Board im Browser (IndexedDB). Ist der Stand geladen, löst `ready` auf. */
export function persist(doc: Y.Doc, s: Session): BoardStore {
  let state: PersistState = 'loading';
  const listeners = new Set<() => void>();
  const setState = (next: PersistState) => {
    // `session` bleibt: Nach einem Schreibfehler gilt das Board als nicht gespeichert,
    // auch wenn ein späteres `synced` doch noch kommt.
    if (state === next || state === 'session') return;
    state = next;
    listeners.forEach(l => l());
  };
  const onChange = (listener: () => void) => () => void listeners.delete(listener);
  const onRejection = (e: PromiseRejectionEvent) => {
    if (isIndexedDbError(e.reason)) {
      e.preventDefault();
      setState('session');
    }
  };
  addEventListener('unhandledrejection', onRejection);
  const detach = () => removeEventListener('unhandledrejection', onRejection);
  try {
    if (typeof indexedDB === 'undefined') throw new Error('IndexedDB nicht verfügbar');
    const p = new IndexeddbPersistence(`tafel-${s.boardId}`, doc);
    p._db.catch(() => setState('session'));
    p.whenSynced.then(() => setState('saved'), () => setState('session'));
    // Beim Öffnen abgelehnt löst `ready` sofort auf (Start ohne Speicher); beim bloßen
    // Öffnen darf es nicht auflösen, weil `whenSynced` erst nach dem Laden gilt.
    const ready = Promise.race([
      p.whenSynced.then(() => undefined),
      p._db.then(() => new Promise<never>(() => {}), () => undefined),
      new Promise<void>(r => setTimeout(r, 2500)),
    ]);
    return {
      ready,
      destroy: async () => {
        detach();
        try {
          await p.destroy();
        } catch {
          /* schon abgebaut */
        }
      },
      clear: async () => {
        detach();
        try {
          await p.destroy();
        } catch {
          /* Datenbank war nie offen */
        }
        await deleteBoardDatabase(s.boardId);
      },
      state: () => state,
      onChange: l => {
        listeners.add(l);
        return onChange(l);
      },
    };
  } catch {
    // Ohne IndexedDB (z. B. manche privaten Fenster) läuft tafel trotzdem, nur ohne Speicherung.
    setState('session');
    return {
      ready: Promise.resolve(),
      destroy: async () => detach(),
      clear: async () => {
        detach();
        await deleteBoardDatabase(s.boardId);
      },
      state: () => state,
      onChange: l => {
        listeners.add(l);
        return onChange(l);
      },
    };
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
