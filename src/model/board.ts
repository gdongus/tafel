import * as Y from 'yjs';
import { pinEnds, pinLabel, shiftedParallelEnds, validLabelOn } from './geom';
import type { CommentEntry, Line, NewObj, Obj } from './types';

/** Objekttypen mit Textfeld (`text` zusätzlich als `Y.Text` unter `t`). */
const TEXT_TYPES = new Set(['note', 'text', 'shape']);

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
  private readonly textTypes = new Map<string, Y.Text>();
  /** Laufende Benutzeraktion (zählt Verschachtelung); 0 = keine Aktion. */
  private actionDepth = 0;
  /** Ursprüngliche Zusammenfassungszeit des Undo-Managers (500 ms), wird bei Aktionen aufgehoben. */
  private actionTimeout = 500;

  constructor(doc: Y.Doc = new Y.Doc(), private readonly layout: (o: Obj) => Obj = o => o) {
    this.doc = doc;
    this.objects = doc.getMap('objects');
    this.meta = doc.getMap('meta');
    this.objects.forEach((m, id) => {
      this.cache.set(id, this.layout(readObj(id, m)));
      const t = m.get('t');
      if (t instanceof Y.Text) this.textTypes.set(id, t);
    });
    this.undo = new Y.UndoManager(this.objects, { trackedOrigins: new Set([LOCAL]), captureTimeout: 500 });
    this.objects.observeDeep(events => this.onDeep(events));
    this.meta.observe(() => this.metaListeners.forEach(l => l()));
    for (const id of this.cache.keys()) this.checkPin(id);
  }

  /** Ältere Linien (ohne feste Anker) bekommen Anker dort, wo sie gerade andocken; so sehen sie gleich aus. */
  private checkPin(id: string): void {
    const o = this.cache.get(id);
    if (o?.type !== 'line') return;
    const needsPin = !((!o.from.id || o.from.ax !== undefined) && (!o.to.id || o.to.ax !== undefined));
    const hasAt = Array.isArray(o.labelAt) && o.labelAt.length === 2 && o.labelAt.every(n => typeof n === 'number' && Number.isFinite(n));
    const needsLabel = (!!o.label?.trim() || hasAt) && !validLabelOn(o.labelOn);
    if (!needsPin && !needsLabel) return;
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
          const patch: Partial<Line> = {};
          let cand: Line = line;
          const pinned = pinEnds(line, i => this.cache.get(i));
          if (pinned) {
            Object.assign(patch, pinned);
            cand = { ...line, ...pinned };
          }
          const on = pinLabel(cand, i => this.cache.get(i));
          if (on) patch.labelOn = on;
          if (Object.keys(patch).length) this.update(lid, patch, PIN);
        }
      }, PIN);
    });
  }

  /** Zwei Seiten haben ein Altobjekt gleichzeitig erstmals mit `Y.Text` versehen und die Map
   * nur einen behalten: die eigenen Eingaben aus dem verlorenen Text (Stand vorher aus dem
   * Cache gesichert, weil der ersetzte Text geleert wird) gegen `t0` zurückschreiben. */
  private scheduleTextRepair(id: string, lostText: string): void {
    queueMicrotask(() => {
      const m = this.objects.get(id);
      const cur = m?.get('t');
      const base = m?.get('t0');
      if (!m || !(cur instanceof Y.Text) || typeof base !== 'string') return;
      const merged = mergeText(base, lostText, cur.toString());
      this.transact(() => {
        m.delete('t0');
        if (merged !== cur.toString()) writeText(m, merged);
      });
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
      if (m) {
        const t = m.get('t');
        const prev = this.textTypes.get(id);
        if (t instanceof Y.Text && prev && prev !== t) {
          const before = this.cache.get(id);
          if (before && 'text' in before) this.scheduleTextRepair(id, before.text);
        }
        this.cache.set(id, this.layout(readObj(id, m)));
        if (t instanceof Y.Text) this.textTypes.set(id, t);
        else this.textTypes.delete(id);
      } else {
        changed.delete(id);
        removed.add(id);
        this.cache.delete(id);
        this.textTypes.delete(id);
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

  /**
   * Beginnt eine Benutzeraktion: alles bis zum passenden `endAction()` ist ein
   * Undo-Schritt, unabhängig von Pausen. Verschachtelung ist erlaubt (Zähler);
   * jedes `beginAction()` trennt zugleich die vorherigen Änderungen ab, sodass
   * eine beginnende Sitzung (z. B. Textbearbeitung) nicht mit dem Vorherigen
   * verschmilzt. Am Ende wird die ursprüngliche Zusammenfassungszeit wiederhergestellt.
   */
  beginAction(): void {
    if (this.actionDepth === 0) {
      this.actionTimeout = this.undo.captureTimeout;
      this.undo.captureTimeout = Infinity;
    }
    this.actionDepth++;
    this.undo.stopCapturing();
  }

  /** Beendet eine mit `beginAction()` begonnene Benutzeraktion (ohne Gegenstück wirkungslos). */
  endAction(): void {
    if (this.actionDepth === 0) return;
    this.actionDepth--;
    if (this.actionDepth === 0) {
      this.undo.captureTimeout = this.actionTimeout;
      this.undo.stopCapturing();
    }
  }

  /** Führt `fn` als eine Benutzeraktion aus; bei einem Promise erst bis zu dessen Ende. */
  action<T>(fn: () => T): T {
    this.beginAction();
    try {
      const result = fn();
      if (result instanceof Promise) return result.finally(() => this.endAction()) as T;
      this.endAction();
      return result;
    } catch (e) {
      this.endAction();
      throw e;
    }
  }

  /** Führt Änderungen als eine Einheit aus (ein Schritt im Rückgängig-Verlauf). */
  transact(fn: () => void, origin: unknown = LOCAL): void {
    this.doc.transact(fn, origin);
  }

  /** Legt eine neu gezogene Verbindung an; liegt dort schon eine, weicht sie zur Seite aus. */
  connect(o: NewObj): string {
    const get = (id: string) => this.get(id);
    const line = { ...o, ...pinEnds(o as Line, get) } as Line;
    const shifted = shiftedParallelEnds(line, this.all().filter(x => x.type === 'line') as Line[], get);
    return this.create({ ...line, ...shifted } as NewObj);
  }

  create(o: NewObj, origin: unknown = LOCAL): string {
    // Neue Linien bekommen feste Anker dort, wo sie gerade andocken.
    if (o.type === 'line') {
      o = { ...o, ...pinEnds(o as Line, id => this.get(id)) };
      const on = pinLabel(o as Line, id => this.get(id));
      if (on) o = { ...o, labelOn: on };
    }
    const id = newId();
    const z = o.z ?? this.maxZ() + 1;
    this.transact(() => {
      const m = new Y.Map<unknown>();
      for (const [k, v] of Object.entries({ ...o, z })) {
        if (v === undefined || k === 't' || k === 't0') continue;
        m.set(k, v);
      }
      // Textfelder zusätzlich als Y.Text; das String-Feld bleibt als Spiegel für ältere Clients.
      const text = (o as { text?: unknown }).text;
      if (TEXT_TYPES.has(o.type) && typeof text === 'string') {
        const t = new Y.Text();
        if (text) t.insert(0, text);
        m.set('t', t);
      }
      const votes = (o as { votes?: unknown }).votes;
      if (Array.isArray(votes)) {
        m.delete('votes');
        for (const voter of new Set(votes as string[])) m.set(`v:${voter}`, 1);
      }
      if (o.type === 'comment') {
        m.set('entries', []);
        for (const e of o.entries ?? []) m.set(`e:${newId()}`, { ...e });
      }
      this.objects.set(id, m);
    }, origin);
    return id;
  }

  update(id: string, patch: Partial<Obj>, origin: unknown = LOCAL): void {
    const m = this.objects.get(id);
    if (!m) return;
    this.transact(() => {
      for (const [k, v] of Object.entries(patch)) {
        if (k === 'id' || k === 'type' || k === 't' || k === 't0') continue;
        // Text nie als ganzen Wert ersetzen: sonst überschreiben gleichzeitige Änderungen
        // einander. Stattdessen nur den eigenen Unterschied in den Y.Text schreiben.
        if (k === 'text' && TEXT_TYPES.has(m.get('type') as string)) {
          writeText(m, typeof v === 'string' ? v : '');
          continue;
        }
        if (v === undefined) m.delete(k);
        else if (!sameValue(m.get(k), v)) m.set(k, v);
      }
    }, origin);
  }

  /** Stimme einer Person umschalten: schreibt nur ihren Schlüssel `v:<id>`, nie das ganze Array. */
  toggleVote(id: string, voter: string): void {
    const m = this.objects.get(id);
    if (!m) return;
    this.transact(() => {
      const legacy = m.get('votes');
      const legacyArr = Array.isArray(legacy) ? (legacy as string[]) : [];
      const inLegacy = legacyArr.includes(voter);
      if (m.has(`v:${voter}`) || inLegacy) {
        m.delete(`v:${voter}`);
        if (inLegacy) {
          const rest = legacyArr.filter(v => v !== voter);
          if (rest.length) m.set('votes', rest);
          else m.delete('votes');
        }
      } else m.set(`v:${voter}`, 1);
    });
  }

  /** Neuen Kommentar-Eintrag unter eigenem Schlüssel `e:<id>` ablegen. */
  addEntry(id: string, entry: CommentEntry): void {
    const m = this.objects.get(id);
    if (!m) return;
    this.transact(() => m.set(`e:${newId()}`, { ...entry }));
  }

  /** Einzelnen Eintrag löschen: seinen Schlüssel oder seinen Platz im Alt-Array. */
  removeEntry(id: string, entry: CommentEntry): void {
    const m = this.objects.get(id);
    if (!m) return;
    this.transact(() => {
      const keyOf = (e: unknown) => JSON.stringify(e);
      let key: string | undefined;
      m.forEach((v, k) => {
        if (!key && k.startsWith('e:') && keyOf(v) === keyOf(entry)) key = k;
      });
      if (key) m.delete(key);
      else {
        const legacy = m.get('entries');
        if (Array.isArray(legacy)) {
          const at = (legacy as CommentEntry[]).findIndex(e => keyOf(e) === keyOf(entry));
          if (at >= 0) m.set('entries', (legacy as CommentEntry[]).filter((_, i) => i !== at));
        }
      }
    });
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

export function readObj(id: string, m: Y.Map<unknown>): Obj {
  const o = m.toJSON() as Obj & Record<string, unknown>;
  o.id = id;
  // Hilfsschlüssel (`t`, `v:*`, `e:*`) in die Alt-Form überführen. Ohne sie ist nichts zu tun:
  // kein Sortieren, kein Kopieren – die meisten Objekte sind weiterhin Altform.
  let votes: string[] | undefined;
  let entries: CommentEntry[] | undefined;
  for (const k of Object.keys(o)) {
    if (k === 't') {
      // Die JSON-Form eines Y.Text ist sein Text; er ersetzt den gespiegelten String.
      if (TEXT_TYPES.has(o.type as string) && typeof o.t === 'string') (o as { text?: unknown }).text = o.t;
      delete o.t;
    } else if (k === 't0') delete o[k];
    else if (k.startsWith('v:')) {
      votes ??= Array.isArray(o.votes) ? [...(o.votes as string[])] : [];
      if (!votes.includes(k.slice(2))) votes.push(k.slice(2));
      delete o[k];
    } else if (k.startsWith('e:')) {
      entries ??= Array.isArray(o.entries) ? [...(o.entries as CommentEntry[])] : [];
      entries.push(o[k] as CommentEntry);
      delete o[k];
    }
  }
  if (votes) o.votes = votes;
  if (entries) {
    // Sortieren nur, wenn es neue Einträge gibt; gleiche Zeiten behalten ihre Reihenfolge.
    entries.sort((x, y) => x.time - y.time);
    o.entries = entries;
  }
  return o;
}

/** Änderungsbereich zwischen zwei Texten: gemeinsamer Anfang/Ende, ersetzt wird nur die Mitte. */
export function diffRange(a: string, b: string): { p: number; del: number; ins: string } {
  let p = 0;
  while (p < Math.min(a.length, b.length) && a.charCodeAt(p) === b.charCodeAt(p)) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a.charCodeAt(a.length - 1 - s) === b.charCodeAt(b.length - 1 - s)) s++;
  return { p, del: a.length - p - s, ins: b.slice(p, b.length - s) };
}

/**
 * Drei-Wege-Abgleich: eigene Eingaben (gegen `base`) auf den fremden Stand anwenden.
 * Änderungen an verschiedenen Stellen bleiben beide erhalten; bei Überlappung gewinnt die
 * eigene Ersetzung an dieser Stelle.
 */
export function mergeText(base: string, local: string, remote: string): string {
  if (local === base) return remote;
  if (remote === base || local === remote) return local;
  const l = diffRange(base, local);
  const r = diffRange(base, remote);
  if (l.p + l.del <= r.p) return remote.slice(0, l.p) + l.ins + remote.slice(l.p + l.del);
  if (r.p + r.del <= l.p) {
    const pos = l.p + (r.ins.length - r.del);
    return remote.slice(0, pos) + l.ins + remote.slice(pos + l.del);
  }
  // Beide haben den ganzen Text ersetzt: keine Reste des fremden Wortlauts anhängen.
  if (l.del === base.length && r.del === l.del) return local || remote;
  const pos = Math.max(0, l.p + (r.p < l.p ? r.ins.length - r.del : 0));
  return remote.slice(0, pos) + l.ins + remote.slice(pos + l.del);
}

/** Schreibt Text in den `Y.Text` (legt ihn bei Altobjekten an) und spiegelt ihn ins String-Feld. */
function writeText(m: Y.Map<unknown>, newText: string): void {
  const existing = m.get('t');
  let t: Y.Text;
  if (existing instanceof Y.Text) t = existing;
  else {
    const raw = m.get('text');
    const cur = typeof raw === 'string' ? raw : '';
    if (cur === newText && m.has('text')) return;
    t = new Y.Text();
    m.set('t', t);
    m.set('t0', cur);
    if (cur) t.insert(0, cur);
  }
  const cur = t.toString();
  if (cur !== newText) {
    const d = diffRange(cur, newText);
    if (d.del) t.delete(d.p, d.del);
    if (d.ins) t.insert(d.p, d.ins);
  }
  if (m.get('text') !== newText) m.set('text', newText);
}


function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}
