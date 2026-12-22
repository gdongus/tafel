import type { Board } from '../model/board';
import { distToPoly, intersects, labelSizes, labelPosOn, objBounds, pointInPolygon, polyOf, roundRadius, clamp, shapePolygon } from '../model/geom';
import type { Obj, Rect } from '../model/types';

let slopPx = 6;
/** Treffertoleranz in Bildschirmpixeln (Finger brauchen mehr als die Maus). */
export function setHitSlop(px: number): void {
  slopPx = px;
}

/** Oberstes Objekt unter einem Weltpunkt. `z` = Zoom, für Toleranzen in Bildschirmpixeln. */
export function hitTest(board: Board, x: number, y: number, z: number, opts: { skipFrames?: boolean; frameBody?: boolean; skip?: Set<string> } = {}): Obj | undefined {
  const tol = slopPx / z;
  const all = board.all();
  let frameHit: Obj | undefined, body: Obj | undefined;
  for (let i = all.length - 1; i >= 0; i--) {
    const o = all[i];
    if (opts.skip?.has(o.id)) continue;
    if (o.type === 'frame') {
      if (opts.skipFrames || frameHit) continue;
      if (hitFrame(o, x, y, z, tol)) frameHit = o;
      else if (opts.frameBody && !body && x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h) body = o;
      continue;
    }
    if (hitObj(board, o, x, y, z, tol)) return o;
  }
  return frameHit ?? body;
}

// Match the scaled Pixi title, including wrapped lines and the note counter.
export const frameTitles = new WeakMap<Obj, { width: number; height: number; limit: number }>();

/** Höhe des skalierten Frame-Titels in Board-Einheiten. */
export function frameTitleHeight(o: Obj, z: number): number {
  const title = frameTitles.get(o);
  return Math.max(30 / z, (title?.height ?? 0) * Math.min(1 / z, title?.limit ?? Infinity));
}

/** Trifft der Punkt den Titel oder Rand eines Frames? (Die Fläche innen bleibt frei für den Auswahlrahmen.) */
export function hitFrame(o: Obj, x: number, y: number, z: number, tol: number): boolean {
  const title = frameTitles.get(o);
  const scale = Math.min(1 / z, title?.limit ?? Infinity);
  const titleH = frameTitleHeight(o, z);
  const titleW = Math.min(o.w, Math.max(260 / z, (title?.width ?? 0) * scale));
  if (x >= o.x && x <= o.x + titleW && y >= o.y - titleH && y <= o.y) return true;
  const inOuter = x >= o.x - tol && x <= o.x + o.w + tol && y >= o.y - tol && y <= o.y + o.h + tol;
  const inInner = x > o.x + tol && x < o.x + o.w - tol && y > o.y + tol && y < o.y + o.h - tol;
  return inOuter && !inInner;
}

export function insideLabel(o: Obj, dx: number, dy: number): boolean {
  const size = labelSizes.get(o);
  return !!size && Math.abs(dx) <= size.w / 2 && Math.abs(dy) <= size.h / 2;
}

export function hitObj(board: Board, o: Obj, x: number, y: number, z: number, tol: number): boolean {
  switch (o.type) {
    case 'line': {
      const b = objBounds(o, id => board.get(id));
      if (x < b.x - tol || x > b.x + b.w + tol || y < b.y - tol || y > b.y + b.h + tol) return false;
      const pts = polyOf(o, id => board.get(id));
      if (distToPoly(x, y, pts) <= Math.max(tol, o.width / 2 + 3 / z)) return true;
      if (o.label?.trim()) {
        const lp = labelPosOn(o, pts, id => board.get(id));
        return insideLabel(o, x - lp.x, y - lp.y) || Math.hypot(x - lp.x, y - lp.y) <= 20 / z;
      }
      return false;
    }
    case 'pen':
      if (x < o.x - tol || x > o.x + o.w + tol || y < o.y - tol || y > o.y + o.h + tol) return false;
      return distToPoly(x, y, o.points, o.x, o.y) <= Math.max(tol, o.width / 2 + 2 / z);
    case 'comment': {
      const s = 34 / z;
      return x >= o.x - 2 / z && x <= o.x + s && y >= o.y - s && y <= o.y + 2 / z;
    }
    case 'shape': {
      if (x < o.x - tol || x > o.x + o.w + tol || y < o.y - tol || y > o.y + o.h + tol) return false;
      if (o.kind === 'ellipse') {
        const dx = (x - o.x - o.w / 2) / (o.w / 2 + tol), dy = (y - o.y - o.h / 2) / (o.h / 2 + tol);
        return dx * dx + dy * dy <= 1;
      }
      if (o.kind === 'round') {
        const r = roundRadius(o);
        return Math.hypot(x-clamp(x,o.x+r,o.x+o.w-r), y-clamp(y,o.y+r,o.y+o.h-r)) <= r+tol;
      }
      const poly = shapePolygon(o.kind, o.w, o.h);
      if (!poly) return true;
      return pointInPolygon(x - o.x, y - o.y, poly) || distToPoly(x - o.x, y - o.y, [...poly, poly[0], poly[1]]) <= tol;
    }
    default:
      return x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h;
  }
}

/** Alle Objekte, die ein Auswahlrahmen berührt (Frames nur, wenn sie ganz darin liegen). */
export function hitRect(board: Board, r: Rect): Obj[] {
  const out: Obj[] = [];
  for (const o of board.all()) {
    const b = objBounds(o, id => board.get(id));
    if (o.type === 'frame') {
      if (b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h) out.push(o);
    } else if (intersects(b, r)) out.push(o);
  }
  return out;
}
