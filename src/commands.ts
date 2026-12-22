import type { App } from './app';
import { newId } from './model/board';
import { anchorPoint, contains, labelOnOf, objBounds, resolveEnds, union, validLabelOn } from './model/geom';
import type { Endpoint, Line, NewObj, Note, Obj, Pen, Rect } from './model/types';

export const NOTE_SIZE = 128;
export const NOTE_GAP = 32;

let frameCount = 0;

/** Standardwerte neuer Objekte. */
export function defaults(app: App, type: Obj['type'], x: number, y: number, author = ''): NewObj {
  const s = app.state;
  switch (type) {
    case 'note':
      return { type, x, y, w: NOTE_SIZE, h: NOTE_SIZE, color: s.noteColor, text: '', fontSize: 0, align: 'left', author };
    case 'text':
      return { type, x, y, w: 260, h: 30, text: '', fontSize: 22, bold: false, color: 'dark', align: 'left' };
    case 'shape': {
      const ellipse = s.shapeKind === 'ellipse' || s.shapeKind === 'star' || s.shapeKind === 'hexagon';
      return { type, x, y, w: ellipse ? 160 : 200, h: ellipse ? 140 : 120, kind: s.shapeKind, fill: 'green', stroke: 'dark', strokeWidth: 0, text: '', fontSize: 16 };
    }
    case 'frame':
      frameCount = Math.max(frameCount, app.board.all().filter(o => o.type === 'frame').length);
      return { type, x, y, w: 960, h: 600, title: `Frame ${++frameCount}`, fill: 'white' };
    case 'stamp':
      return { type, x, y, w: 64, h: 64, emoji: s.stamp };
    case 'comment':
      return { type, x, y, w: 0, h: 0, entries: [], resolved: false };
    default:
      throw new Error(`Keine Standardwerte für ${type}`);
  }
}

export type CreateType = 'note' | 'text' | 'shape' | 'frame' | 'stamp' | 'comment';

/** Legt ein Objekt wie ein Antippen bei `w` an; mit `shift` weicht ein besetzter Platz um 24 aus. */
export function createAt(app: App, type: CreateType, w: { x: number; y: number }, shift = false): string {
  let o = defaults(app, type, w.x, w.y, app.me.name) as NewObj & Rect;
  if (type === 'note') o = { ...o, x: w.x - NOTE_SIZE / 2, y: w.y - NOTE_SIZE / 2 };
  else if (type === 'stamp') o = { ...o, x: w.x - 32, y: w.y - 32 };
  else if (type === 'text') o = { ...o, y: w.y - 15 };
  else if (type === 'shape' || type === 'frame') o = { ...o, x: w.x - o.w / 2, y: w.y - o.h / 2 };
  while (shift && app.board.all().some(x => x.x === o.x && x.y === o.y)) o = { ...o, x: o.x + 24, y: o.y + 24 };
  return app.board.action(() => {
    const id = app.board.create(o);
    if (type === 'frame') {
      const frames = app.board.all().filter(f => f.type === 'frame' && f.id !== id);
      const i = frames.findLastIndex(f => contains(f, o));
      const below = frames[i]?.z, above = frames[i + 1]?.z ?? below + 1;
      app.board.update(id, { z: i < 0 ? app.board.minZ() - 1 : (below + above) / 2 });
    }
    return id;
  });
}

/** An diese Typen kann eine Linie andocken (wie beim Ziehen mit der Verbindungslinie). */
export function isConnectable(o: Obj): boolean {
  return o.type !== 'line' && o.type !== 'pen' && o.type !== 'comment' && o.type !== 'frame';
}

/** Verbindet zwei Objekte mit der aktuellen Linienart und Mittenankern; die Linie ist danach gewählt. */
export function connectObjects(app: App, fromId: string, toId: string): string {
  const a = app.board.get(fromId), b = app.board.get(toId);
  if (!a || !b || a.id === b.id) return '';
  const end = (o: Obj): Endpoint => ({ id: o.id, x: o.x + o.w / 2, y: o.y + o.h / 2, ax: 0.5, ay: 0.5 });
  const id = app.board.action(() => app.board.connect({
    type: 'line', x: 0, y: 0, w: 0, h: 0, from: end(a), to: end(b),
    style: app.state.lineStyle, startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
  }));
  app.state.select([id]);
  return id;
}

export function deleteSelection(app: App): void {
  const ids = app.selected().filter(o => !o.locked).map(o => o.id);
  if (!ids.length) return;
  app.board.transact(() => {
    // Linien, die an gelöschten Objekten hängen, behalten ihren letzten Punkt.
    for (const o of app.board.all()) {
      if (o.type !== 'line' || ids.includes(o.id)) continue;
      const from = o.from.id && ids.includes(o.from.id) ? freeEnd(app, o, 'from') : undefined;
      const to = o.to.id && ids.includes(o.to.id) ? freeEnd(app, o, 'to') : undefined;
      if (from || to) app.board.update(o.id, { ...(from ? { from } : {}), ...(to ? { to } : {}) });
    }
    app.board.remove(ids);
  });
  app.state.clearSelection();
}

/** Wendet eine Abbildung auf alle freien Punkte einer Linie an (Ecken, Steuerpunkte, Beschriftung). */
export function mapLinePoints(o: Line, fn: (x: number, y: number) => [number, number]): Partial<Line> {
  const map = (pts: number[]) => {
    const result: number[] = [];
    for (let i = 0; i < pts.length; i += 2) result.push(...fn(pts[i], pts[i + 1]));
    return result;
  };
  const p: Partial<Line> = {};
  if (o.waypoints) p.waypoints = map(o.waypoints);
  if (o.ctrl) p.ctrl = map(o.ctrl);
  if (o.labelAt) p.labelAt = map(o.labelAt);
  if (validLabelOn(o.labelOn)) {
    // Affine probe: a translation keeps the offset, a scaling scales it; t never changes.
    const base = fn(0, 0), ux = fn(1, 0), uy = fn(0, 1);
    const [t, dx, dy] = o.labelOn as number[];
    p.labelOn = [t,
      (ux[0] - base[0]) * dx + (uy[0] - base[0]) * dy,
      (ux[1] - base[1]) * dx + (uy[1] - base[1]) * dy];
  }
  return p;
}

/** Manuelle Linienführung der Auswahl verwerfen: Die Linie wird wieder automatisch geroutet. */
export function resetRouting(app: App): void {
  const lines = app.selected().filter(o => o.type === 'line' && !o.locked);
  if (!lines.length) return;
  app.board.action(() => app.board.transact(() => {
    for (const o of lines) if (o.type === 'line') {
      const auto = { waypoints: undefined, autoDock: undefined, ctrl: undefined, labelAt: undefined, labelOn: undefined };
      // Im selben Schritt neu verankern: Ein späteres Nachtragen käme dem Rückgängigmachen in die Quere.
      const on = o.label?.trim() ? labelOnOf({ ...o, ...auto }, id => app.board.get(id)) : undefined;
      app.board.update(o.id, { ...auto, labelOn: on } as Partial<Line>);
    }
  }));
}

function freeEnd(app: App, l: Line, end: 'from' | 'to') {
  const e = l[end];
  const o = app.board.get(e.id!);
  if (!o) return { x: e.x, y: e.y };
  return e.ax !== undefined && e.ay !== undefined ? anchorPoint(o, { ax: e.ax, ay: e.ay }) : anchorPoint(o, { ax: 0.5, ay: 0.5 });
}

/** Kopiert Objekte als neue Objekte (versetzt); Linien zwischen kopierten Objekten bleiben verbunden. */
export function cloneObjects(app: App, objs: Obj[], dx: number, dy: number): string[] {
  const idMap = new Map<string, string>();
  const groupMap = new Map<string, string>();
  const created: string[] = [];
  const top = app.board.maxZ();
  const sorted = [...objs].sort((a, b) => a.z - b.z);
  app.board.transact(() => {
    sorted.forEach((o, i) => {
      const { id, z: _z, ...rest } = o;
      const copy = { ...rest, x: o.x + dx, y: o.y + dy, z: top + 1 + i } as NewObj & { group?: string; locked?: boolean };
      if (copy.group) {
        if (!groupMap.has(copy.group)) groupMap.set(copy.group, newId());
        copy.group = groupMap.get(copy.group);
      }
      delete copy.locked;
      if (copy.type === 'note') delete (copy as Partial<Note>).votes;
      const nid = app.board.create(copy);
      idMap.set(id, nid);
      created.push(nid);
    });
    for (const o of sorted) {
      if (o.type !== 'line') continue;
      const nid = idMap.get(o.id)!;
      // A line copied without either end would lie exactly on the original: keep its place, drop the bindings.
      const bound = idMap.has(o.from.id!) || idMap.has(o.to.id!);
      const { a, b } = resolveEnds(o, id => app.board.get(id));
      const remap = (e: Line['from']) => (e.id && idMap.has(e.id) ? { ...e, id: idMap.get(e.id), x: e.x + dx, y: e.y + dy } : { x: e.x + dx, y: e.y + dy, ...(e.id && app.board.has(e.id) ? { id: e.id } : {}) });
      app.board.update(nid, { from: remap(bound ? o.from : { x: a.x, y: a.y }), to: remap(bound ? o.to : { x: b.x, y: b.y }), ...mapLinePoints(o, (x, y) => [x + dx, y + dy]) } as Partial<Line>);
    }
  });
  return created;
}

export function duplicateSelection(app: App): void {
  const objs = app.selected();
  if (!objs.length) return;
  app.state.select(cloneObjects(app, objs, 24, 24));
}

// ---------- Zwischenablage ----------

const CLIP_PREFIX = 'tafel-clip:';
let memoryClip: string | null = null;

export function serializeSelection(app: App): string | null {
  const objs = app.selected();
  if (!objs.length) return null;
  const b = union(objs.map(o => objBounds(o, id => app.board.get(id))))!;
  // Ursprung = Mitte der Auswahl: Eingefügtes erscheint mittig am Zeiger (wie Miro).
  return CLIP_PREFIX + JSON.stringify({ v: 1, origin: { x: b.x + b.w / 2, y: b.y + b.h / 2 }, objects: objs.map(o => {
    if (o.type !== 'line') return o;
    // Bound ends keep outdated coordinates. Another board without their objects needs the real ones.
    const { a, b } = resolveEnds(o, id => app.board.get(id));
    return { ...o, from: { ...o.from, x: a.x, y: a.y }, to: { ...o.to, x: b.x, y: b.y } };
  }) });
}

export async function copySelection(app: App, cut = false): Promise<void> {
  const data = serializeSelection(app);
  if (!data) return;
  memoryClip = data;
  // Beim Ausschneiden sofort löschen, vor dem Warten auf die System-Zwischenablage:
  // Die Auswahl kann sich in der Zwischenzeit ändern; gelöscht wird die Auswahl von jetzt.
  if (cut) deleteSelection(app);
  try {
    await navigator.clipboard.writeText(data);
  } catch {
    /* Ohne Berechtigung bleibt die interne Zwischenablage. */
  }
}

/** Fügt tafel-Objekte ein; gibt false zurück, wenn der Text nicht von tafel stammt. */
export function pasteText(app: App, text: string | null, at: { x: number; y: number }): boolean {
  const data = text && text.startsWith(CLIP_PREFIX) ? text : !text ? memoryClip : null;
  if (!data) return false;
  try {
    const parsed = JSON.parse(data.slice(CLIP_PREFIX.length)) as { origin: { x: number; y: number }; objects: Obj[] };
    // Find a free position along the diagonal. Moving or undoing a copy frees its slot.
    const dx = at.x - parsed.origin.x, dy = at.y - parsed.origin.y;
    const first = parsed.objects[0];
    const center = app.viewCenter(), step = 24 / app.cam.z;
    const sx = at.x > center.x + app.viewW / (4 * app.cam.z) ? -step : step;
    const sy = at.y > center.y + app.viewH / (4 * app.cam.z) ? -step : step;
    const occupied = new Set<number>();
    for (const o of app.board.all()) {
      if (o.type !== first.type || o.w !== first.w || o.h !== first.h) continue;
      const i = Math.round((o.x - first.x - dx) / sx);
      if (Math.hypot(o.x - first.x - dx - i * sx, o.y - first.y - dy - i * sy) < step / 6) occupied.add(i);
    }
    let i = 0;
    while (occupied.has(i)) i++;
    const ids = cloneObjects(app, parsed.objects, dx + i * sx, dy + i * sy);
    app.state.select(ids);
    return true;
  } catch {
    return false;
  }
}

export function getMemoryClip(): string | null {
  return memoryClip;
}

/** Merkt sich kopierte Daten (wenn das native copy-Ereignis die Zwischenablage füllt). */
export function rememberClip(data: string): void {
  memoryClip = data;
}

// ---------- Anordnen ----------

export function bringToFront(app: App): void {
  const objs = app.selected().filter(o => !o.locked).sort((a, b) => a.z - b.z);
  if (!objs.length) return;
  let z = app.board.maxZ();
  app.board.transact(() => objs.forEach(o => app.board.update(o.id, { z: ++z })));
}

export function sendToBack(app: App): void {
  const objs = app.selected().filter(o => !o.locked).sort((a, b) => b.z - a.z);
  if (!objs.length) return;
  let z = app.board.minZ();
  app.board.transact(() => objs.forEach(o => app.board.update(o.id, { z: --z })));
}

export function toggleLock(app: App): void {
  const objs = app.selected();
  const lock = objs.some(o => !o.locked);
  app.board.transact(() => objs.forEach(o => app.board.update(o.id, { locked: lock || undefined })));
  app.state.emit('selection');
}

export function group(app: App): void {
  const objs = app.selected().filter(o => !o.locked);
  if (objs.length < 2) return;
  const g = newId();
  app.board.transact(() => objs.forEach(o => app.board.update(o.id, { group: g })));
  app.state.emit('selection');
}

export function ungroup(app: App): void {
  app.board.transact(() => app.selected().filter(o => !o.locked).forEach(o => app.board.update(o.id, { group: undefined })));
  app.state.emit('selection');
}

export type AlignKind = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

export function align(app: App, kind: AlignKind): void {
  const objs = app.selected().filter(o => o.type !== 'line' && !o.locked);
  if (objs.length < 2) return;
  const b = union(objs as Rect[])!;
  app.board.transact(() => {
    for (const o of objs) {
      const p: Partial<Obj> = {};
      if (kind === 'left') p.x = b.x;
      if (kind === 'right') p.x = b.x + b.w - o.w;
      if (kind === 'hcenter') p.x = b.x + b.w / 2 - o.w / 2;
      if (kind === 'top') p.y = b.y;
      if (kind === 'bottom') p.y = b.y + b.h - o.h;
      if (kind === 'vcenter') p.y = b.y + b.h / 2 - o.h / 2;
      app.board.update(o.id, p);
    }
  });
}

export function distribute(app: App, axis: 'h' | 'v'): void {
  const objs = app.selected().filter(o => o.type !== 'line' && !o.locked);
  if (objs.length < 3) return;
  const key = axis === 'h' ? 'x' : 'y';
  const size = axis === 'h' ? 'w' : 'h';
  objs.sort((a, b) => a[key] - b[key]);
  const first = objs[0], last = objs[objs.length - 1];
  const total = objs.reduce((s, o) => s + o[size], 0);
  const gap = (last[key] + last[size] - first[key] - total) / (objs.length - 1);
  let pos = first[key];
  app.board.transact(() => {
    for (const o of objs) {
      app.board.update(o.id, { [key]: pos } as Partial<Obj>);
      pos += o[size] + gap;
    }
  });
}

export function nudge(app: App, dx: number, dy: number): void {
  const objs = app.selected().filter(o => !o.locked);
  app.board.transact(() => {
    for (const o of objs) {
      if (o.type === 'line') {
        const from = o.from.id && app.state.selection.has(o.from.id) ? o.from : { ...o.from, x: o.from.x + dx, y: o.from.y + dy, id: o.from.id };
        const to = o.to.id && app.state.selection.has(o.to.id) ? o.to : { ...o.to, x: o.to.x + dx, y: o.to.y + dy, id: o.to.id };
        // Wandern beide Enden mit (frei oder an mitbewegten Objekten), wandern die freien Punkte mit.
        const moves = (e: Line['from']) => !e.id || app.state.selection.has(e.id);
        const points = moves(o.from) && moves(o.to) ? mapLinePoints(o, (x, y) => [x + dx, y + dy]) : {};
        if (!o.from.id || !o.to.id || Object.keys(points).length) {
          app.board.update(o.id, { ...points, ...(!o.from.id || !o.to.id ? { from: stripId(from, o.from.id), to: stripId(to, o.to.id) } : {}) } as Partial<Line>);
        }
      } else app.board.update(o.id, { x: o.x + dx, y: o.y + dy });
    }
  });
}

/** Breite/Höhe der Auswahl per Tastatur ändern; Linien/Kommentare lassen sich nicht über w/h skalieren. */
export function resizeSelection(app: App, dw: number, dh: number): void {
  const objs = app.selected().filter(o => !o.locked && o.type !== 'line' && o.type !== 'comment');
  if (!objs.length) return;
  app.board.transact(() => {
    for (const o of objs) {
      const w = Math.max(8, o.w + dw), h = Math.max(8, o.h + dh);
      if (o.type === 'pen') {
        const sx = o.w ? w / o.w : 1, sy = o.h ? h / o.h : 1;
        app.board.update(o.id, { w, h, points: o.points.map((v, i) => (i % 2 ? v * sy : v * sx)) } as Partial<Pen>);
      } else app.board.update(o.id, { w, h });
    }
  });
}

function stripId<T extends { id?: string }>(e: T, id?: string): T {
  if (!id) {
    const { id: _i, ...rest } = e;
    return rest as T;
  }
  return e;
}

export function toggleVote(app: App, voter: string): void {
  const notes = app.selected().filter((o): o is Note => o.type === 'note' && !o.locked);
  app.board.transact(() => {
    for (const n of notes) app.board.toggleVote(n.id, voter);
  });
}

export function selectAll(app: App): void {
  app.state.select(app.board.all().map(o => o.id));
}
