import { clearDocument, IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import type { Session } from './session';

/** Speicherzustand des Boards: Stand wird geladen, ist im Browser gespeichert oder nur für diese Sitzung vorhanden. */
export type PersistState = 'loading' | 'saved' | 'session';

export interface BoardStore {
  /** Löste auf, sobald der Stand geladen ist, nach 2,5 s oder wenn IndexedDB nicht verfügbar ist. */
  ready: Promise<void>;
  destroy: () => Promise<void>;
  /** Löscht die Board-Datenbank. Bei einem Fehler versucht Tafel, die Speicherung wieder aufzunehmen. */
  clear: () => Promise<void>;
  state: () => PersistState;
  onChange: (listener: () => void) => () => void;
}

// y-indexeddb meldet Fehler über Promises. Nur echte Speicherfehler zählen.
function isIndexedDbError(reason: unknown): boolean {
  const name = (reason as { name?: unknown } | null)?.name;
  return name === 'QuotaExceededError' || name === 'UnknownError';
}

/** Löscht die Board-Datenbank, auch ohne laufende Persistenz. */
export async function deleteBoardDatabase(boardId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') throw new Error('IndexedDB nicht verfügbar');
  await clearDocument(`tafel-${boardId}`);
}

/** Speichert das Board im Browser (IndexedDB). Ist der Stand geladen, löst `ready` auf. */
export function persist(doc: Y.Doc, s: Session): BoardStore {
  let state: PersistState = 'loading';
  let failed = false;
  const listeners = new Set<() => void>();
  const setState = (next: PersistState) => {
    // Nach einem Fehler bleibt `session`, auch wenn später ein `synced` kommt.
    if (state === next || failed) return;
    state = next;
    listeners.forEach(l => l());
  };
  const fail = () => {
    setState('session');
    failed = true;
  };
  const onChange = (listener: () => void) => () => void listeners.delete(listener);
  const onRejection = (e: PromiseRejectionEvent) => {
    if (isIndexedDbError(e.reason)) {
      e.preventDefault();
      fail();
    }
  };
  addEventListener('unhandledrejection', onRejection);
  const detach = () => removeEventListener('unhandledrejection', onRejection);
  const connect = () => {
    if (typeof indexedDB === 'undefined') throw new Error('IndexedDB nicht verfügbar');
    const storage = new IndexeddbPersistence(`tafel-${s.boardId}`, doc);
    storage._db.then(db => {
      // Speicher voll oder Schreibfehler: y-indexeddb meldet einen abgebrochenen Schreibvorgang nicht.
      db.addEventListener('abort', () => fail());
      // Ein anderer Tab löscht das Board. Hier geht es ohne Speicher weiter.
      db.addEventListener('versionchange', () => {
        void storage.destroy();
        fail();
      });
    }, () => fail());
    // Eine blockierte Datenbank meldet weder Erfolg noch Fehler. Lädt sie nur langsam, gilt später wieder `saved`.
    setTimeout(() => state === 'loading' && setState('session'), 10_000);
    storage.whenSynced.then(() => setState('saved'), () => fail());
    return storage;
  };
  try {
    let p = connect();
    // `ready` wartet auf `whenSynced`; bei Fehler oder nach 2,5 s geht es ohne Speicher weiter.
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
        try {
          await p.destroy();
        } catch {
          /* Datenbank war nie offen */
        }
        try {
          await deleteBoardDatabase(s.boardId);
        } catch (e) {
          // Frisch öffnen: erst `loading`, nach `whenSynced` wieder `saved`.
          failed = false;
          setState('loading');
          try {
            p = connect();
          } catch {
            // Neuaufbau fehlgeschlagen; der Löschfehler geht vor.
            fail();
          }
          throw e;
        }
        detach();
      },
      state: () => state,
      onChange: l => {
        listeners.add(l);
        return onChange(l);
      },
    };
  } catch {
    // Ohne IndexedDB läuft tafel nur in der Sitzung.
    fail();
    return {
      ready: Promise.resolve(),
      destroy: async () => detach(),
      clear: async () => {
        await deleteBoardDatabase(s.boardId);
        detach();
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

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function applyEmbedded(doc: Y.Doc, e: Embedded): void {
  Y.applyUpdate(doc, fromBase64(e.update), 'import');
}
