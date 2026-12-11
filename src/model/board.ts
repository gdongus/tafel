import * as Y from 'yjs';
import { pinEnds } from './geom';
import type { Line, NewObj, Obj } from './types';

/** Herkunft lokaler Änderungen: nur sie landen im eigenen Rückgängig-Verlauf. */
export const LOCAL = Symbol('local');

/** Herkunft automatischer Nachträge (feste Anker für ältere Linien): nicht rückgängig zu machen. */
const PIN = Symbol('pin');

export type ChangeListener = (changed: Set<string>, removed: Set<string>) => void;

let idCounter = 0;
export function newId(): string {
  idCounter = (idCounter + 1) % 1679616;
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + idCounter.toString(36);
}

/**
 * Board-Modell über einem Yjs-Dokument.
 * Das Yjs-Dokument ist die einzige Quelle der Wahrheit; `cache` hält eine schlichte
 * Kopie jedes Objekts, die bei jeder Änderung (lokal oder entfernt) aktualisiert wird.
 */
export class Board {
  readonly doc: Y.Doc;
  readonly objects: Y.Map<Y.Map<unknown>>;
  readonly meta: Y.Map<unknown>;
  readonly undo: Y.UndoManager;
  private readonly cache = new Map<string, Obj>();
  private sorted: Obj[] | null = null;
  private readonly listeners = new Set<ChangeListener>();
  private readonly metaListeners = new Set<() => void>();
  private readonly unpinned = new Set<string>();
  private pinScheduled = false;

  constructor(doc: Y.Doc = new Y.Doc()) {
    this.doc = doc;
    this.objects = doc.getMap('objects');
    this.meta = doc.getMap('meta');
    this.objects.forEach((m, id) => this.cache.set(id, readObj(id, m)));
    this.undo = new Y.UndoManager(this.objects, { trackedOrigins: new Set([LOCAL]), captureTimeout: 500 });
    this.objects.observeDeep(events => this.onDeep(events));
    this.meta.observe(() => this.metaListeners.forEach(l => l()));
    for (const id of this.cache.keys()) this.checkPin(id);
  }

  /** Ältere Linien (ohne feste Anker) bekommen Anker dort, wo sie gerade andocken; so sehen sie gleich aus. */
  private checkPin(id: string): void {
    const o = this.cache.get(id);
    if (o?.type !== 'line') return;
    if ((!o.from.id || o.from.ax !== undefined) && (!o.to.id || o.to.ax !== undefined)) return;
    this.unpinned.add(id);
    if (this.pinScheduled) return;
    this.pinScheduled = true;
    queueMicrotask(() => {
      this.pinScheduled = false;
      const ids = [...this.unpinned];
      this.unpinned.clear();
      this.transact(() => {
        for (const lid of ids) {
          const line = this.cache.get(lid);
          if (line?.type !== 'line') continue;
          const pinned = pinEnds(line, i => this.cache.get(i));
          if (pinned) this.update(lid, pinned as Partial<Line>, PIN);
        }
      }, PIN);
    });
  }

  private onDeep(events: Array<Y.YEvent<Y.AbstractType<unknown>>>): void {
    const changed = new Set<string>();
    const removed = new Set<string>();
    for (const ev of events) {
      if (ev.target === this.objects) {
        ev.changes.keys.forEach((change, id) => {
          if (change.action === 'delete') removed.add(id);
          else changed.add(id);
        });
      } else {
        const id = ev.path[0];
        if (typeof id === 'string') changed.add(id);
      }
    }
    for (const id of removed) {
      if (this.objects.has(id)) {
        removed.delete(id);
        changed.add(id);
      } else this.cache.delete(id);
    }
    for (const id of changed) {
      const m = this.objects.get(id);
      if (m) this.cache.set(id, readObj(id, m));
      else {
        changed.delete(id);
        removed.add(id);
        this.cache.delete(id);
      }
    }
    this.sorted = null;
    for (const id of changed) this.checkPin(id);
    if (changed.size || removed.size) this.listeners.forEach(l => l(changed, removed));
  }

  onChange(l: ChangeListener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  onMeta(l: () => void): () => void {
    this.metaListeners.add(l);
    return () => this.metaListeners.delete(l);
  }

  get(id: string): Obj | undefined {
    return this.cache.get(id);
  }

  has(id: string): boolean {
    return this.cache.has(id);
  }

  get size(): number {
    return this.cache.size;
  }

  /** Alle Objekte, aufsteigend nach Stapelreihenfolge (Frames immer unten). */
  all(): Obj[] {
    if (!this.sorted) {
      this.sorted = [...this.cache.values()].sort((a, b) => layer(a) - layer(b) || a.z - b.z || (a.id < b.id ? -1 : 1));
    }
    return this.sorted;
  }

  maxZ(): number {
    let m = 0;
    for (const o of this.cache.values()) if (o.z > m) m = o.z;
    return m;
  }

  minZ(): number {
    let m = 0;
    for (const o of this.cache.values()) if (o.z < m) m = o.z;
    return m;
  }

  /** Führt Änderungen als eine Einheit aus (ein Schritt im Rückgängig-Verlauf). */
  transact(fn: () => void, origin: unknown = LOCAL): void {
    this.doc.transact(fn, origin);
  }

  create(o: NewObj, origin: unknown = LOCAL): string {
    // Neue Linien bekommen feste Anker dort, wo sie gerade andocken.
    if (o.type === 'line') o = { ...o, ...pinEnds(o as Line, id => this.get(id)) };
    const id = newId();
    const z = o.z ?? this.maxZ() + 1;
    this.transact(() => {
      const m = new Y.Map<unknown>();
      for (const [k, v] of Object.entries({ ...o, z })) if (v !== undefined) m.set(k, v);
      this.objects.set(id, m);
    }, origin);
    return id;
  }

  update(id: string, patch: Partial<Obj>, origin: unknown = LOCAL): void {
    const m = this.objects.get(id);
    if (!m) return;
    this.transact(() => {
      for (const [k, v] of Object.entries(patch)) {
        if (k === 'id' || k === 'type') continue;
        if (v === undefined) m.delete(k);
        else if (!sameValue(m.get(k), v)) m.set(k, v);
      }
    }, origin);
  }

  remove(ids: Iterable<string>, origin: unknown = LOCAL): void {
    this.transact(() => {
      for (const id of ids) this.objects.delete(id);
    }, origin);
  }

  getMeta<T>(key: string): T | undefined {
    return this.meta.get(key) as T | undefined;
  }

  setMeta(key: string, value: unknown): void {
    // Metadaten (Name, Timer) sind nicht Teil des Rückgängig-Verlaufs.
    this.doc.transact(() => this.meta.set(key, value), 'meta');
  }
}

function layer(o: Obj): number {
  return o.type === 'frame' ? 0 : 1;
}

function readObj(id: string, m: Y.Map<unknown>): Obj {
  const o = m.toJSON() as Obj;
  o.id = id;
  return o;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}
