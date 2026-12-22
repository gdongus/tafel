import * as Y from 'yjs';
import { readObj } from '../model/board';

/** Harte Grenzen für importierte Board-Dateien (Datei öffnen, nicht für den Programmstart). */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
export const MAX_OBJECTS = 100_000;

/** Pflicht-Textfelder je Objekttyp. */
const REQ_STR: Record<string, string[]> = {
  note: ['text'], text: ['text'], shape: ['text'], frame: ['title'], image: ['src'], stamp: ['emoji'],
};
const TYPES = [...Object.keys(REQ_STR), 'line', 'pen', 'comment'];
/** Optionale Textfelder: falls vorhanden, müssen sie Text sein. */
const OPT_STR = ['color', 'align', 'author', 'kind', 'fill', 'stroke', 'style', 'startCap', 'endCap', 'label'];
function fail(msg: string): never {
  throw new Error(msg);
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(o: Record<string, unknown>, field: string): void {
  const v = o[field];
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`Keine Zahl: ${field}`);
}

function str(o: Record<string, unknown>, field: string, required: boolean): void {
  const v = o[field];
  if (v === undefined && !required) return;
  if (typeof v !== 'string') fail(`Kein Text: ${field}`);
}

function validateObject(o: unknown): void {
  if (!isObj(o)) fail('Objekt falsch');
  const type = o.type;
  if (typeof type !== 'string' || !TYPES.includes(type)) fail(`Objekttyp falsch: ${String(type)}`);
  for (const f of ['x', 'y', 'w', 'h']) num(o, f);
  for (const f of REQ_STR[type] ?? []) str(o, f, true);
  for (const f of OPT_STR) str(o, f, false);
  if (type === 'image' && !(o.src as string).startsWith('data:image/') && !(o.src as string).startsWith('blob:')) fail('Bildquelle falsch');
  if (type === 'note' && o.votes !== undefined && (!Array.isArray(o.votes) || o.votes.some(v => typeof v !== 'string'))) fail('Kein Text: votes');
  if (type === 'pen') {
    if (!Array.isArray(o.points) || o.points.some(p => typeof p !== 'number' || !Number.isFinite(p))) fail('Punkte falsch');
  }
  if (type === 'line') {
    for (const f of ['waypoints', 'ctrl', 'labelAt']) {
      const v = o[f];
      if (v !== undefined && (!Array.isArray(v) || v.length % 2 !== 0 || v.some(n => typeof n !== 'number' || !Number.isFinite(n)))) fail(`Punkte falsch: ${f}`);
    }
    if (o.ctrl !== undefined && (o.ctrl as unknown[]).length % 6 !== 4) fail('Punkte falsch: ctrl');
    if (o.labelAt !== undefined && (o.labelAt as unknown[]).length !== 2) fail('Punkte falsch: labelAt');
    if (o.labelOn !== undefined && (!Array.isArray(o.labelOn) || o.labelOn.length !== 3 ||
      o.labelOn.some(n => typeof n !== 'number' || !Number.isFinite(n)) ||
      (o.labelOn[0] as number) < 0 || (o.labelOn[0] as number) > 1)) fail('Punkte falsch: labelOn');
    for (const end of ['from', 'to']) {
      const e = o[end];
      if (!isObj(e)) fail('Objekt falsch');
      for (const f of ['x', 'y']) num(e, f);
      if (e.ax !== undefined) num(e, 'ax');
      if (e.ay !== undefined) num(e, 'ay');
      if (e.id !== undefined) str(e, 'id', false);
    }
  }
  if (type === 'comment') {
    if (!Array.isArray(o.entries)) fail('Kein Text: entries');
    for (const e of o.entries) {
      if (!isObj(e)) fail('Objekt falsch');
      for (const f of ['author', 'color', 'text']) str(e, f, true);
      num(e, 'time');
    }
  }
}

function checkSize(size?: number): void {
  if (size !== undefined && size > MAX_FILE_BYTES) fail('Datei zu groß');
}

/** Prüft eine Objektliste (JSON-`objects`), bevor sie ins Board gelangt. `size` = Dateigröße in Byte. */
export function validateObjects(list: unknown, size?: number): void {
  checkSize(size);
  if (!Array.isArray(list)) fail('Liste falsch');
  if (list.length > MAX_OBJECTS) fail('Zu viele Objekte');
  for (const o of list) validateObject(o);
}

/** Prüft einen Board-Stand (HTML/JSON-`state`) in einem wegwerfbaren Dokument. */
export function validateUpdate(bytes: Uint8Array, size?: number): void {
  checkSize(size);
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, bytes);
  } catch (e) {
    doc.destroy();
    fail(`Board-Stand falsch: ${(e as Error).message}`);
  }
  try {
    const map = doc.getMap('objects');
    if (map.size > MAX_OBJECTS) fail('Zu viele Objekte');
    // readObj führt die neuen Strukturen (`t`, `v:*`, `e:*`) in die Alt-Form über;
    // ein Kommentar muss trotzdem sein `entries`-Array haben und wird wie bisher geprüft.
    map.forEach((m, id) => validateObject(m instanceof Y.Map ? readObj(id, m) : null));
  } finally {
    doc.destroy();
  }
}
