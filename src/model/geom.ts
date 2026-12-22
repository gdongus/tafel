import { equalSpacing } from './equal-spacing';
import type { Endpoint, Line, LineStyle, Obj, Rect, ShapeKind } from './types';

export interface Cam {
  x: number;
  y: number;
  z: number;
}

export const MIN_ZOOM = 0.01;
export const MAX_ZOOM = 4;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function screenToWorld(cam: Cam, sx: number, sy: number) {
  return { x: (sx - cam.x) / cam.z, y: (sy - cam.y) / cam.z };
}

export function worldToScreen(cam: Cam, wx: number, wy: number) {
  return { x: wx * cam.z + cam.x, y: wy * cam.z + cam.y };
}

/** Zoomt um einen Bildschirmpunkt, der dabei an derselben Weltstelle bleibt. */
export function zoomAt(cam: Cam, sx: number, sy: number, factor: number): Cam {
  const z = clamp(cam.z * factor, MIN_ZOOM, MAX_ZOOM);
  const k = z / cam.z;
  return { x: sx - (sx - cam.x) * k, y: sy - (sy - cam.y) * k, z };
}

export function fitRect(r: Rect, viewW: number, viewH: number, pad = 80, maxZ = 1): Cam {
  const w = Math.max(r.w, 1);
  const h = Math.max(r.h, 1);
  const z = clamp(Math.min((viewW - pad * 2) / w, (viewH - pad * 2) / h, maxZ), MIN_ZOOM, MAX_ZOOM);
  return { z, x: (viewW - w * z) / 2 - r.x * z, y: (viewH - h * z) / 2 - r.y * z };
}

export function viewRect(cam: Cam, viewW: number, viewH: number): Rect {
  return { x: -cam.x / cam.z, y: -cam.y / cam.z, w: viewW / cam.z, h: viewH / cam.z };
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function contains(outer: Rect, inner: Rect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

export function union(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rects) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function normRect(x0: number, y0: number, x1: number, y1: number): Rect {
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
}

export const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

// ---------- Linien ----------

export type Lookup = (id: string) => Obj | undefined;

/** Punkt am Rand eines Rechtecks in Richtung eines Zielpunkts. */
export function edgePoint(r: Rect, tx: number, ty: number, ellipse = false): { x: number; y: number } {
  const c = center(r);
  const dx = tx - c.x, dy = ty - c.y;
  if (dx === 0 && dy === 0) return c;
  if (ellipse) {
    const a = r.w / 2, b = r.h / 2;
    const t = 1 / Math.sqrt((dx * dx) / (a * a) + (dy * dy) / (b * b));
    return { x: c.x + dx * t, y: c.y + dy * t };
  }
  const sx = r.w / 2 / Math.abs(dx || 1e-9);
  const sy = r.h / 2 / Math.abs(dy || 1e-9);
  const s = Math.min(sx, sy);
  return { x: c.x + dx * s, y: c.y + dy * s };
}

const GAP = 6;

export interface Anchor {
  ax: number;
  ay: number;
}

const round4 = (v: number) => Math.round(v * 10000) / 10000;

function toAnchor(o: Rect, p: { x: number; y: number }): Anchor {
  return { ax: round4(o.w ? clamp((p.x - o.x) / o.w, 0, 1) : 0.5), ay: round4(o.h ? clamp((p.y - o.y) / o.h, 0, 1) : 0.5) };
}

const isEllipse = (o: Obj) => o.type === 'shape' && o.kind === 'ellipse';

/** Visible text rectangles filled by layout (like labelSizes); docking only, never selection/hit. */
export const textRects = new WeakMap<Obj, Rect>();

/** Rectangle that anchors dock on: the visible text rect for text, else the box. */
export function dockRect(o: Obj): Rect {
  if (o.type === 'text' && o.text?.trim()) {
    const r = textRects.get(o);
    if (r && r.w > 0 && r.h > 0 && Number.isFinite(r.x + r.y + r.w + r.h)) return r;
  }
  return o;
}

type Point = { x: number; y: number };

export const roundRadius = (o: Rect) => Math.min(16, o.w / 4, o.h / 4);

function roundedEdge(o: Rect, p: Point): Point {
  const r = roundRadius(o);
  const x = clamp(p.x, o.x + r, o.x + o.w - r);
  const y = clamp(p.y, o.y + r, o.y + o.h - r);
  const d = Math.hypot(p.x - x, p.y - y);
  return d ? { x: x + (p.x - x) * r / d, y: y + (p.y - y) * r / d } : p;
}

/** Closest point and outward normal on the clockwise outline used by the renderer. */
function nearestPolygonEdge(o: Rect, p: Point, poly: number[]) {
  let nearest = Infinity;
  let hit = { x: o.x, y: o.y, nx: 0, ny: 0 };
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const x = o.x + poly[j], y = o.y + poly[j + 1];
    const dx = poly[i] - poly[j], dy = poly[i + 1] - poly[j + 1];
    const t = clamp(((p.x - x) * dx + (p.y - y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const qx = x + t * dx, qy = y + t * dy;
    const d = Math.hypot(qx - p.x, qy - p.y);
    if (d < nearest) {
      nearest = d;
      hit = { x: qx, y: qy, nx: dy, ny: -dx };
    }
  }
  return hit;
}

// Project historical box anchors onto the visible contour at read time.
export function anchorPoint(o: Obj, e: Anchor): Point {
  const r = dockRect(o);
  const c = center(r);
  const p = { x: r.x + e.ax * r.w, y: r.y + e.ay * r.h };
  if (o.type !== 'shape' || (e.ax === .5 && e.ay === .5)) return p;
  if (isEllipse(o)) return edgePoint(o, p.x, p.y, true);
  if (o.kind === 'round') {
    // Historical anchors lie on the box, new hits may already lie on the arc.
    const onBox = e.ax === 0 || e.ax === 1 || e.ay === 0 || e.ay === 1;
    return onBox ? roundedEdge(o, p) : p;
  }
  const poly = shapePolygon(o.kind, o.w, o.h);
  if (!poly) return p;
  // A hit on a concave polygon can lie behind an earlier ray intersection.
  if (e.ax > 0 && e.ax < 1 && e.ay > 0 && e.ay < 1) return nearestPolygonEdge(o, p, poly);
  const dx = p.x - c.x, dy = p.y - c.y;
  let scale = Infinity;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const vx = poly[i] - poly[j], vy = poly[i + 1] - poly[j + 1];
    const ox = poly[j] - o.w / 2, oy = poly[j + 1] - o.h / 2;
    const det = dx * vy - dy * vx;
    if (!det) continue;
    const t = (ox * vy - oy * vx) / det, u = (ox * dy - oy * dx) / det;
    if (u >= -1e-9 && u <= 1 + 1e-9 && t >= 0 && Math.abs(1 - t) < Math.abs(1 - scale)) scale = t;
  }
  return Number.isFinite(scale) ? { x: c.x + scale * dx, y: c.y + scale * dy } : p;
}

/** Seitenmitte des Objekts, die zum Punkt `toward` zeigt. */
export function sideAnchor(o: Rect, toward: { x: number; y: number }): Anchor {
  const c = center(o);
  const dx = (toward.x - c.x) / (o.w || 1), dy = (toward.y - c.y) / (o.h || 1);
  if (Math.abs(dx) >= Math.abs(dy)) return { ax: dx >= 0 ? 1 : 0, ay: 0.5 };
  return { ax: 0.5, ay: dy >= 0 ? 1 : 0 };
}

/** Punkt am Rand, wenn `p` höchstens `tol` vom Rand entfernt ist; nahe einer Seitenmitte rastet er dort ein. */
export function edgeAnchor(o: Obj, p: { x: number; y: number }, tol: number): Anchor | null {
  const r = dockRect(o);
  let q: { x: number; y: number };
  const poly = o.type === 'shape' && shapePolygon(o.kind, o.w, o.h);
  if (poly) q = nearestPolygonEdge(o, p, poly);
  else if (isEllipse(o)) {
    const c = center(o);
    if (p.x === c.x && p.y === c.y) return null;
    q = edgePoint(o, p.x, p.y, true);
  } else {
    const x1 = r.x + r.w, y1 = r.y + r.h;
    if (p.x > r.x && p.x < x1 && p.y > r.y && p.y < y1) {
      const d = [p.x - r.x, x1 - p.x, p.y - r.y, y1 - p.y];
      const m = Math.min(...d);
      q = m === d[0] ? { x: r.x, y: p.y } : m === d[1] ? { x: x1, y: p.y } : m === d[2] ? { x: p.x, y: r.y } : { x: p.x, y: y1 };
    } else q = { x: clamp(p.x, r.x, x1), y: clamp(p.y, r.y, y1) };
  }
  if (o.type === 'shape' && o.kind === 'round') {
    const r = roundRadius(o);
    if ((p.x < o.x + r || p.x > o.x + o.w - r) && (p.y < o.y + r || p.y > o.y + o.h - r)) q = roundedEdge(o, p);
  }
  if (Math.hypot(p.x - q.x, p.y - q.y) > tol) return null;
  for (const anchor of [{ ax: .5, ay: 0 }, { ax: 1, ay: .5 }, { ax: .5, ay: 1 }, { ax: 0, ay: .5 }]) {
    const m = anchorPoint(o, anchor);
    if (Math.hypot(q.x - m.x, q.y - m.y) <= Math.min(tol, r.w / 8, r.h / 8)) return anchor;
  }
  return toAnchor(r, q);
}

/** Anker für einen Endpunkt: genau am Rand, wenn dort losgelassen, sonst automatisch die Mitte (.5,.5). */
export function anchorFor(o: Obj, p: { x: number; y: number }, tol: number): Anchor {
  return edgeAnchor(o, p, tol) ?? { ax: .5, ay: .5 };
}

function legacyAnchor(o: Obj, toward: Point): Anchor {
  const base = dockRect(o);
  const r = { x: base.x - GAP, y: base.y - GAP, w: base.w + GAP * 2, h: base.h + GAP * 2 };
  const p = edgePoint(r, toward.x, toward.y, isEllipse(o));
  const c = center(r);
  const onEdge = Math.abs(p.x - c.x) / r.w > Math.abs(p.y - c.y) / r.h
    ? { x: p.x > c.x ? base.x + base.w : base.x, y: p.y }
    : { x: p.x, y: p.y > c.y ? base.y + base.h : base.y };
  return toAnchor(base, onEdge);
}

function endpointTarget(e: Endpoint, get: Lookup): Point {
  const o = e.id ? get(e.id) : undefined;
  if (!o) return e;
  return e.ax !== undefined && e.ay !== undefined ? anchorPoint(o, e as Anchor) : center(o);
}

/** Point outside the contour for both the screen-space grip and the line end. */
export function offsetAnchor(o: Obj, anchor: Anchor, gap: number) {
  const p = anchorPoint(o, anchor);
  const poly = o.type === 'shape' ? shapePolygon(o.kind, o.w, o.h) : null;
  let nx = anchor.ax - .5, ny = anchor.ay - .5;
  // Side handles keep their cardinal exit. An arbitrary contour hit uses
  // its local edge (especially the horizontal shaft of the arrow polygon).
  if (o.type === 'shape' && !(nx === 0 && Math.abs(ny) === .5) && !(ny === 0 && Math.abs(nx) === .5)) {
    if (poly) ({ nx, ny } = nearestPolygonEdge(o, p, poly));
    else if (isEllipse(o)) { nx /= o.w || 1; ny /= o.h || 1; }
    else if (o.kind === 'round') {
      const r = roundRadius(o);
      nx = p.x - clamp(p.x, o.x + r, o.x + o.w - r);
      ny = p.y - clamp(p.y, o.y + r, o.y + o.h - r);
    }
  }
  let horizontal = Math.abs(nx) >= Math.abs(ny);
  // A ray leaving a concave edge can enter another lobe even beyond the arrow tip.
  if (poly && cutsPolygon(poly, p.x - o.x, p.y - o.y, horizontal, Math.sign(horizontal ? nx : ny) * Infinity)) horizontal = !horizontal;
  const sign = Math.sign(horizontal ? nx : ny);
  return { x: p.x + (horizontal ? sign * gap : 0), y: p.y + (horizontal ? 0 : sign * gap),
    side: horizontal ? 'h' as const : 'v' as const, sign, box: dockRect(o) };
}

/** Löst die Endpunkte einer Linie auf. Gebundene Endpunkte mit Anker bleiben an ihrem Punkt des Objekts;
 *  ältere ohne Anker zeigen zum Gegenüber. */
export function resolveEnds(line: Pick<Line, 'from' | 'to'>, get: Lookup) {
  const a = endpointTarget(line.from, get), b = endpointTarget(line.to, get);
  const attach = (e: Endpoint, toward: { x: number; y: number }) => {
    const o = e.id ? get(e.id) : undefined;
    if (!o) return { x: e.x, y: e.y, side: null as null | 'h' | 'v' };
    const saved = e.ax !== undefined && e.ay !== undefined ? e as Anchor : legacyAnchor(o, toward);
    const anchor = saved.ax === .5 && saved.ay === .5 ? sideAnchor(dockRect(o), toward) : saved;
    return offsetAnchor(o, anchor, GAP);
  };
  const aEnd = attach(line.from, b), bEnd = attach(line.to, a);
  const oa = line.from.id ? get(line.from.id) : undefined, ob = line.to.id ? get(line.to.id) : undefined;
  if (!oa || !ob || oa === ob) return { a: aEnd, b: bEnd };
  // A pin offset into the other bound contour (touching/overlapping notes)
  // can never leave that interior. Dock such an end on an exposed side for
  // rendering only; the stored pins stay untouched and return once separated.
  // Include boundary contact: a pin on the facing edge would enter the
  // other object immediately. Probe just inside its bounds for shaped edges.
  const inside = (o: Obj, p: Point) => {
    const r = dockRect(o);
    return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h &&
      (o.type !== 'shape' || contour(o)({ x: clamp(p.x, r.x + 1e-6, r.x + r.w - 1e-6), y: clamp(p.y, r.y + 1e-6, r.y + r.h - 1e-6) }));
  };
  const blockedA = inside(ob, aEnd), blockedB = inside(oa, bEnd);
  // Ends closer than both gaps coincide or cross unless they truly face.
  type End = typeof aEnd;
  const degenerate = (p: End, q: End) => {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < 1 || d >= 2 * GAP || p.side !== q.side) return d < 1;
    const sign = 'sign' in p ? p.sign : 0;
    return 'sign' in q && q.sign === sign || (p.side === 'h' ? q.x - p.x : q.y - p.y) * sign < 1;
  };
  if (!blockedA && !blockedB && !degenerate(aEnd, bEnd)) return { a: aEnd, b: bEnd };
  const sides: Anchor[] = [{ ax: .5, ay: 1 }, { ax: .5, ay: 0 }, { ax: 1, ay: .5 }, { ax: 0, ay: .5 }];
  const exposed = (o: Obj, other: Obj, end: End) => {
    const found = sides.map(s => offsetAnchor(o, s, GAP)).filter(p => !inside(other, p) && !inside(o, p));
    return found.length ? found : [end];
  };
  const shortest = (as: End[], bs: End[]) => as.flatMap(a => bs.map(b => ({ a, b, len: Math.hypot(b.x - a.x, b.y - a.y) })))
    .filter(({ a, b }) => !degenerate(a, b)).sort((p, q) => p.len - q.len)[0];
  const freeA = exposed(oa, ob, aEnd), freeB = exposed(ob, oa, bEnd);
  const candA = blockedA ? freeA : [aEnd], candB = blockedB ? freeB : [bEnd];
  // Keep unblocked pins if possible, then move one end, then both.
  const one = [shortest(candA, freeB), shortest(freeA, candB)].filter(p => p).sort((p, q) => p.len - q.len)[0];
  return shortest(candA, candB) ?? one ?? shortest(freeA, freeB) ?? { a: aEnd, b: bEnd };
}

/** Feste Anker für gebundene Endpunkte ohne Anker, genau dort, wo die Linie gerade andockt (Aussehen bleibt). */
export function pinEnds(line: Pick<Line, 'from' | 'to'>, get: Lookup): Pick<Line, 'from' | 'to'> | null {
  const missing = (e: Endpoint) => !!e.id && e.ax === undefined && !!get(e.id);
  if (!missing(line.from) && !missing(line.to)) return null;
  const a = endpointTarget(line.from, get), b = endpointTarget(line.to, get);
  const pin = (e: Endpoint, toward: { x: number; y: number }): Endpoint => {
    if (!missing(e)) return e;
    const o = get(e.id!)!;
    return { ...e, ...legacyAnchor(o, toward) };
  };
  return { from: pin(line.from, b), to: pin(line.to, a) };
}

function effectiveDock(e: Endpoint, o: Obj, toward: Point): Anchor {
  const saved = e.ax !== undefined && e.ay !== undefined ? e as Anchor : legacyAnchor(o, toward);
  return saved.ax === .5 && saved.ay === .5 ? sideAnchor(dockRect(o), toward) : saved;
}

/** Anchor shifted `off` world units along the docked side, or null if that leaves the straight side. */
function shiftedAnchor(o: Obj, anchor: Anchor, off: number): Anchor | null {
  const r = dockRect(o);
  const onV = anchor.ax === 0 || anchor.ax === 1;
  const onH = anchor.ay === 0 || anchor.ay === 1;
  const inset = o.type === 'shape' && o.kind === 'round' ? roundRadius(o) + 12 : 12;
  if (onV && !onH && r.h > 0) {
    const y = (anchor.ay * r.h) + off;
    return y >= inset && y <= r.h - inset ? { ax: anchor.ax, ay: round4(y / r.h) } : null;
  }
  if (onH && !onV && r.w > 0) {
    const x = (anchor.ax * r.w) + off;
    return x >= inset && x <= r.w - inset ? { ax: round4(x / r.w), ay: anchor.ay } : null;
  }
  if (onV || onH || o.type !== 'shape') return null;
  // Interior contour pin: slide along the polygon edge or ellipse tangent.
  const p = anchorPoint(o, anchor);
  let tangent: Point | null = null;
  let ends: [Point, Point] | null = null;
  const poly = shapePolygon(o.kind, o.w, o.h);
  if (poly) {
    let best = Infinity;
    for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
      const a = { x: o.x + poly[j], y: o.y + poly[j + 1] };
      const b2 = { x: o.x + poly[i], y: o.y + poly[i + 1] };
      const dx = b2.x - a.x, dy = b2.y - a.y;
      const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const d = Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
      if (d < best) {
        best = d;
        const len = Math.hypot(dx, dy) || 1;
        tangent = { x: dx / len, y: dy / len };
        ends = [a, b2];
      }
    }
  } else if (isEllipse(o)) {
    const c = center(o);
    const gx = (p.x - c.x) / ((o.w / 2) ** 2 || 1), gy = (p.y - c.y) / ((o.h / 2) ** 2 || 1);
    const len = Math.hypot(gx, gy) || 1;
    tangent = { x: -gy / len, y: gx / len };
  }
  if (!tangent) return null;
  const q = { x: p.x + tangent.x * off, y: p.y + tangent.y * off };
  if (ends && (Math.hypot(q.x - ends[0].x, q.y - ends[0].y) < 12 || Math.hypot(q.x - ends[1].x, q.y - ends[1].y) < 12)) return null;
  if (q.x < o.x || q.x > o.x + o.w || q.y < o.y || q.y > o.y + o.h) return null;
  return toAnchor(o, q);
}

/**
 * New connector joining the same pair as an existing one at the same points:
 * shifted ends (smallest free multiple of 16, alternating), else null (leave it).
 */
export function shiftedParallelEnds(line: Pick<Line, 'from' | 'to'>, others: readonly Line[], get: Lookup): Pick<Line, 'from' | 'to'> | null {
  if (!line.from.id || !line.to.id || line.from.id === line.to.id) return null;
  const oa = get(line.from.id), ob = get(line.to.id);
  if (!oa || !ob) return null;
  const selfId = (line as Partial<Line>).id;
  const dockOf = (e: Endpoint, o: Obj, other: Endpoint) => {
    const anchor = effectiveDock(e, o, endpointTarget(other, get));
    return { anchor, point: anchorPoint(o, anchor) };
  };
  const fromDock = dockOf(line.from, oa, line.to);
  const toDock = dockOf(line.to, ob, line.from);
  let parallel = false;
  for (const other of others) {
    if (selfId && other.id === selfId) continue;
    const oA = [other.from, other.to].find(e => e.id === line.from.id);
    const oB = [other.from, other.to].find(e => e.id === line.to.id);
    if (!oA || !oB || oA === oB) continue;
    const dA = dockOf(oA, oa, oB).point;
    const dB = dockOf(oB, ob, oA).point;
    if (Math.hypot(dA.x - fromDock.point.x, dA.y - fromDock.point.y) < 10 &&
        Math.hypot(dB.x - toDock.point.x, dB.y - toDock.point.y) < 10) {
      parallel = true;
      break;
    }
  }
  if (!parallel) return null;
  const occupied = (o: Obj, pt: Point) => {
    for (const other of others) {
      if (selfId && other.id === selfId) continue;
      for (const e of [other.from, other.to]) {
        if (e.id !== o.id) continue;
        const d = dockOf(e, o, e === other.from ? other.to : other.from).point;
        if (Math.hypot(d.x - pt.x, d.y - pt.y) < 10) return true;
      }
    }
    return false;
  };
  const maxOff = Math.max(dockRect(oa).w, dockRect(oa).h, dockRect(ob).w, dockRect(ob).h);
  for (let k = 1; k * 16 <= maxOff; k++) {
    for (const off of [16 * k, -16 * k]) {
      const fa = shiftedAnchor(oa, fromDock.anchor, off);
      const ta = fa && shiftedAnchor(ob, toDock.anchor, off);
      if (!fa || !ta) continue;
      if (occupied(oa, anchorPoint(oa, fa)) || occupied(ob, anchorPoint(ob, ta))) continue;
      return { from: { ...line.from, ...fa }, to: { ...line.to, ...ta } };
    }
  }
  return null;
}

const finitePairs = (pts: number[] | undefined): number[] | null =>
  Array.isArray(pts) && pts.length >= 2 && pts.length % 2 === 0 && pts.every(Number.isFinite) ? pts : null;

/** Hat die Linie eine manuelle Führung (Ecken oder Kurven-Steuerpunkte)? */
export function hasManualRouting(line: Pick<Line, 'waypoints' | 'autoDock' | 'ctrl'>): boolean {
  return !!finitePairs(line.waypoints) || !!finitePairs(line.ctrl);
}

type Route = Pick<Line, 'from' | 'to' | 'style' | 'waypoints' | 'autoDock' | 'ctrl'> & Partial<Pick<Line, 'width'>>;

/** Keep the original pins for Reset. Materialize the visible pins for further manual edits. */
export function dockedEnds(line: Route, get: Lookup) {
  if (!line.autoDock || line.waypoints?.length !== 4 || !line.from.id || !line.to.id) return;
  const left = get(line.from.id), right = get(line.to.id);
  if (!left || !right) return;
  const y = line.waypoints[1];
  const L = dockRect(left), R = dockRect(right);
  const below = y > Math.max(L.y + L.h, R.y + R.h) + GAP * 2;
  if (!below && y >= Math.min(L.y, R.y) - GAP * 2) return;
  const pin = { ax: 0.5, ay: below ? 1 : 0 };
  return { from: { ...line.from, ...pin }, to: { ...line.to, ...pin } };
}

/** Polylinie bzw. Kurven-Stützpunkte einer Linie. Kurven: [p0, c1, c2, p1].
 *  Manuelle Führungen (waypoints/ctrl) stehen in Weltkoordinaten und bleiben
 *  stehen, wenn gebundene Objekte sich bewegen; ältere Linien ohne sie werden automatisch geroutet. */
export function linePoints(line: Route, get: Lookup): number[] {
  const { a, b } = resolveEnds(dockedEnds(line, get) ?? line, get);
  if (line.style === 'curve') {
    const ctrl = finitePairs(line.ctrl);
    if (ctrl && ctrl.length % 6 === 4) return [a.x, a.y, ...ctrl, b.x, b.y];
    return routePoints(a, b, line.style);
  }
  const wps = finitePairs(line.waypoints);
  if (wps && line.autoDock && wps.length === 4) return [a.x, a.y, a.x, wps[1], b.x, wps[1], b.x, b.y];
  if (wps) return [a.x, a.y, ...wps, b.x, b.y];
  return routePoints(a, b, line.style, line.width);
}

/** Punkt bei halber Polylinien-Länge (Beschriftungs- und Kurvenmitte). */
export function polyMidpoint(pts: number[]): { x: number; y: number } {
  if (pts.length < 2) return { x: 0, y: 0 };
  let total = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) total += Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
  let left = total / 2;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const len = Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
    if (left <= len && len > 0) return { x: pts[i] + ((pts[i + 2] - pts[i]) * left) / len, y: pts[i + 1] + ((pts[i + 3] - pts[i + 1]) * left) / len };
    left -= len;
  }
  return { x: pts[pts.length - 2], y: pts[pts.length - 1] };
}

/** Kubische Bézierkurve (Stützpunkte [p0, c1, c2, p1]) an der Stelle t. */
export function curveMidpoint(p: number[]): Point {
  if (p.length !== 8) return polyMidpoint(flattenCurve(p));
  const t = 0.5;
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return { x: a * p[0] + b * p[2] + c * p[4] + d * p[6], y: a * p[1] + b * p[3] + c * p[5] + d * p[7] };
}

export function validLabelOn(v: unknown): boolean {
  return Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && Number.isFinite(n));
}

/** Point at fraction t of the total length of an already flattened path. */
function pathPointAt(pts: number[], t: number): Point {
  if (pts.length < 2) return { x: pts[0] ?? 0, y: pts[1] ?? 0 };
  let total = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) total += Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
  let left = clamp(t, 0, 1) * total;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const len = Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
    if (left <= len && len > 0) return { x: pts[i] + (pts[i + 2] - pts[i]) * left / len, y: pts[i + 1] + (pts[i + 3] - pts[i + 1]) * left / len };
    left -= len;
  }
  return { x: pts[pts.length - 2], y: pts[pts.length - 1] };
}

/**
 * A label sitting on a short line would hide its arrowhead or nearly all of it. Move it beside the path,
 * preferably clear of the connected objects. Rendering only: the stored place returns once the line is longer.
 */
function besideShortLine(line: Line, pts: number[], p: Point, get: Lookup): Point {
  const size = labelSizes.get(line);
  if (!size || pts.length < 4) return p;
  const { w, h } = size, tip = 7 + line.width * 2.6;
  let total = 0, covered = 0, first = Infinity, last = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const [ax, ay, bx, by] = pts.slice(i, i + 4), len = Math.hypot(bx - ax, by - ay);
    // Part of this segment under the label box (Liang-Barsky).
    let t0 = 0, t1 = 1;
    for (const [d, lo, hi] of [[bx - ax, p.x - w / 2 - ax, p.x + w / 2 - ax], [by - ay, p.y - h / 2 - ay, p.y + h / 2 - ay]]) {
      if (d) {
        t0 = Math.max(t0, Math.min(lo / d, hi / d));
        t1 = Math.min(t1, Math.max(lo / d, hi / d));
      } else if (lo > 0 || hi < 0) t1 = -1;
    }
    if (t1 > t0) {
      covered += (t1 - t0) * len;
      first = Math.min(first, total + t0 * len);
      last = total + t1 * len;
    }
    total += len;
  }
  if (!covered || covered <= total * .7 && (line.startCap === 'none' || first >= tip) && (line.endCap === 'none' || total - last >= tip)) return p;
  const path = polyBounds(pts, line.width / 2 + tip / 2 + 2);
  const ends = [line.from.id, line.to.id].flatMap(id => { const o = id && get(id); return o ? [dockRect(o)] : []; });
  const hull = union([path, ...ends])!;
  const all = { x: hull.x - 4, y: hull.y - 4, w: hull.w + 8, h: hull.h + 8 };
  const c = center(path);
  const sides = (r: Rect) => [{ x: c.x, y: r.y - h / 2 }, { x: r.x + r.w + w / 2, y: c.y }, { x: c.x, y: r.y + r.h + h / 2 }, { x: r.x - w / 2, y: c.y }];
  const cost = (q: Point) => ends.reduce((sum, r) => sum +
    Math.max(0, Math.min(q.x + w / 2, r.x + r.w) - Math.max(q.x - w / 2, r.x)) * Math.max(0, Math.min(q.y + h / 2, r.y + r.h) - Math.max(q.y - h / 2, r.y)), 0) * 1000 +
    Math.hypot(q.x - p.x, q.y - p.y);
  return [...sides(path), ...sides(all)].reduce((best, q) => cost(q) < cost(best) - 1e-6 ? q : best);
}

/** Label centre on an already flattened path: labelOn wins, then labelAt, then the middle. */
export function labelPosOn(line: Pick<Line, 'labelAt' | 'labelOn'>, pts: number[], get?: Lookup): { x: number; y: number } {
  if (validLabelOn(line.labelOn)) {
    const [t, dx, dy] = line.labelOn!;
    const p = pathPointAt(pts, t), q = { x: p.x + dx, y: p.y + dy };
    // Only labels on the line move aside, never one that somebody placed next to it.
    return get && Math.hypot(dx, dy) < 1 ? besideShortLine(line as Line, pts, q, get) : q;
  }
  const at = finitePairs(line.labelAt);
  if (at) return { x: at[0], y: at[1] };
  const mid = polyMidpoint(pts);
  return get ? besideShortLine(line as Line, pts, mid, get) : mid;
}

/** Mögliche Mitte der Beschriftung: Lage auf der Linie, explizite Position oder Linienmitte. */
export function labelPosOf(line: Route & Pick<Line, 'labelAt' | 'labelOn'>, get: Lookup): { x: number; y: number } {
  return labelPosOn(line, polyOf(line, get), get);
}

/** [t, dx, dy] for a label centre on the current (flattened) route; default: labelAt or path middle. */
export function labelOnOf(line: Route & Pick<Line, 'labelAt' | 'labelOn'>, get: Lookup, at?: { x: number; y: number }): number[] {
  const pts = polyOf(line, get);
  const known = finitePairs(line.labelAt);
  const centre = at ?? (known ? { x: known[0], y: known[1] } : polyMidpoint(pts));
  const seg = segmentAt(pts, centre.x, centre.y);
  const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
  if (!seg || pts.length < 4) return [0.5, r6(centre.x - (pts[0] ?? 0)), r6(centre.y - (pts[1] ?? 0))];
  let total = 0, before = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const len = Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
    if (i / 2 < seg.seg) before += len;
    total += len;
  }
  const i = seg.seg * 2;
  const segLen = Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
  const t = total ? (before + seg.t * segLen) / total : 0;
  return [r6(clamp(t, 0, 1)), r6(centre.x - (pts[i] + (pts[i + 2] - pts[i]) * seg.t)), r6(centre.y - (pts[i + 1] + (pts[i + 3] - pts[i + 1]) * seg.t))];
}

/** Pin labelOn for a labelled line that has none (older boards); null when not needed. */
export function pinLabel(line: Route & Pick<Line, 'label' | 'labelAt' | 'labelOn'>, get: Lookup): number[] | null {
  if (validLabelOn(line.labelOn)) return null;
  if (!line.label?.trim() && !finitePairs(line.labelAt)) return null;
  if ((line.from.id && !get(line.from.id)) || (line.to.id && !get(line.to.id))) return null;
  return labelOnOf(line, get);
}

/** Nächstes Segment einer offenen Polylinie zu einem Punkt (Index, Lage und Abstand). */
export function segmentAt(pts: number[], x: number, y: number): { seg: number; t: number; dist: number } | null {
  if (pts.length < 4) return null;
  let best: { seg: number; t: number; dist: number } | null = null;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const dx = pts[i + 2] - pts[i], dy = pts[i + 3] - pts[i + 1];
    const l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((x - pts[i]) * dx + (y - pts[i + 1]) * dy) / l2, 0, 1) : 0;
    const dist = Math.hypot(x - (pts[i] + dx * t), y - (pts[i + 1] + dy * t));
    if (!best || dist < best.dist) best = { seg: i / 2, t, dist };
  }
  return best;
}

interface RouteEnd extends Point {
  side?: 'h' | 'v' | null;
  sign?: number;
  box?: Rect;
}

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const coordinates = (p: Point) => [p.x, p.y];
const offset = (p: Point, n: Point, k: number) => ({ x: p.x + n.x * k, y: p.y + n.y * k });
const LANE = 16;

/** Leave the endpoint's box before turning. Share a narrow gap with the other endpoint. */
function leadPoint(end: RouteEnd, n: Point, facing: number, lane: number, other?: Rect, min = 0): Point {
  let length = facing > 0 ? Math.max(min, Math.min(lane, facing / 3)) : lane;
  const r = end.box;
  let toEdge = 0;
  if (r) {
    const edge = n.x ? (n.x > 0 ? r.x + r.w : r.x) : (n.y > 0 ? r.y + r.h : r.y);
    toEdge = (edge - (n.x ? end.x : end.y)) * (n.x || n.y);
    length = Math.max(length, toEdge + GAP);
  }
  if (other) {
    const aligned = n.x ? end.y >= other.y && end.y <= other.y + other.h
      : end.x >= other.x && end.x <= other.x + other.w;
    const clearance = n.x ? (n.x > 0 ? other.x - end.x : end.x - other.x - other.w)
      : (n.y > 0 ? other.y - end.y : end.y - other.y - other.h);
    if (aligned && clearance > 0) length = Math.min(length, (clearance + Math.max(0, Math.min(toEdge, clearance - GAP))) / 2);
  }
  return offset(end, n, length);
}

/** Join broad quadratic arcs at the midpoints of the clear routing corridor.
 * Shorten only turns that would cut into a bound object. */
function curvedRoute(path: Point[], boxes: Rect[]): number[] {
  const curve = [path[0]];
  const connect = (p: Point) => {
    const last = curve.at(-1)!;
    if (distance(last, p) > 1e-8) curve.push(last, p, p);
  };
  for (let i = 1; i < path.length - 1; i++) {
    const prev = path[i - 1], corner = path[i], next = path[i + 1];
    const toward = (p: Point, t: number) => offset(corner, { x: p.x - corner.x, y: p.y - corner.y }, t);
    for (let scale = 1; ; scale /= 2) {
      const enter = toward(prev, scale * (i === 1 ? 1 : .5));
      const leave = toward(next, scale * (i === path.length - 2 ? 1 : .5));
      // Express a quadratic with control point at the corner as a cubic.
      const c1 = toward(enter, 1 / 3), c2 = toward(leave, 1 / 3);
      if (scale > 1 / 64) {
        const arc = flattenCurve([enter, c1, c2, leave].flatMap(coordinates));
        if (boxes.some(box => crossesBox(arc, box))) continue;
      }
      connect(enter);
      curve.push(c1, c2, leave);
      break;
    }
  }
  connect(path.at(-1)!);
  return curve.flatMap(coordinates);
}

// Intersection of an axis-aligned segment (or exit ray) with the polygon boundary.
function cutsPolygon(poly: number[], x: number, y: number, horizontal: boolean, delta: number): boolean {
  const k = horizontal ? 0 : 1, axis = horizontal ? x : y, cross = horizontal ? y : x;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const t = (cross - poly[j + 1 - k]) / (poly[i + 1 - k] - poly[j + 1 - k]);
    if (t >= 0 && t <= 1) {
      const d = (poly[j + k] + t * (poly[i + k] - poly[j + k]) - axis) * Math.sign(delta);
      if (d > 1e-6 && d < Math.abs(delta)) return true;
    }
  }
  return false;
}

// Only overlapping bounds need contour checks to find free space between shapes.
function contour(r: Rect & { kind?: ShapeKind }) {
  const poly = r.kind && shapePolygon(r.kind, r.w, r.h);
  return (p: Point, q = p) => {
    const x = clamp(r.x + r.w / 2, Math.min(p.x, q.x), Math.max(p.x, q.x)) - r.x;
    const y = clamp(r.y + r.h / 2, Math.min(p.y, q.y), Math.max(p.y, q.y)) - r.y;
    if (x <= 0 || y <= 0 || x >= r.w || y >= r.h) return false;
    if (poly) return pointInPolygon(x, y, poly) || cutsPolygon(poly, p.x - r.x, p.y - r.y, p.y === q.y, q.x - p.x || q.y - p.y);
    if (r.kind === 'ellipse') return (2 * x / r.w - 1) ** 2 + (2 * y / r.h - 1) ** 2 < 1;
    if (r.kind !== 'round') return true;
    const d = roundRadius(r);
    return Math.hypot(x - clamp(x, d, r.w - d), y - clamp(y, d, r.h - d)) < d;
  };
}

// A pin in a narrow pocket may need several turns to escape. Search a bounded
// grid only after the simple detours fail, expanding full rows/columns per turn.
function gapRoute(a: Point, b: Point, box: Rect, blocked: (p: Point, q: Point) => boolean): Point[] {
  const axis = (start: number, size: number, u: number, v: number) =>
    [...new Set([
      u, v, ...[.25, 1, 2, 4, 8, 16].flatMap(d => [u - d, u + d, v - d, v + d]),
      ...Array.from({ length: 33 }, (_, i) => start - GAP + (size + GAP * 2) * i / 32),
    ])].sort((x, y) => x - y);
  const xs = axis(box.x, box.w, a.x, b.x), ys = axis(box.y, box.h, a.y, b.y);
  const points = ys.flatMap(y => xs.map(x => ({ x, y })));
  const index = (p: Point) => ys.indexOf(p.y) * xs.length + xs.indexOf(p.x);
  const first = index(a), last = index(b);
  const queue = [first], prev = new Map([[first, -1]]);
  // Each unobstructed row/column interval only needs to be scanned once.
  const scanned = new Uint8Array(points.length);
  for (const i of queue) {
    for (const d of [1, -1, xs.length, -xs.length]) {
      const bit = Math.abs(d) === 1 ? 1 : 2;
      if (scanned[i] & bit) continue;
      for (let j = i + d; points[j]; j += d) {
        if (Math.abs(d) === 1 && points[j].y !== points[i].y) break;
        if (blocked(points[j - d], points[j])) break;
        scanned[j] |= bit;
        if (prev.has(j)) continue;
        prev.set(j, i);
        if (j === last) {
          const path = [];
          for (let k = last; k >= 0; k = prev.get(k)!) path.push(points[k]);
          return path.reverse();
        }
        queue.push(j);
      }
    }
  }
  return [];
}

export function routePoints(a: RouteEnd, b: RouteEnd, style: LineStyle, width = 2): number[] {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (style === 'straight' || (!dx && !dy)) return [...coordinates(a), ...coordinates(b)];
  const horizontal = a.side ? a.side === 'h' : Math.abs(dx) >= Math.abs(dy);
  const endHorizontal = b.side ? b.side === 'h' : horizontal;
  const direction = (end: RouteEnd, h: boolean, sign: number) => {
    const n = end.sign || Math.sign(sign * (h ? dx : dy)) || sign;
    return { x: h ? n : 0, y: h ? 0 : n };
  };
  const u = direction(a, horizontal, 1), v = direction(b, endHorizontal, -1);
  const facingA = u.x * dx + u.y * dy, facingB = -v.x * dx - v.y * dy;
  const boxes = [a.box, b.box].filter((r): r is Rect => !!r);
  if (style === 'curve' && facingA > 0 && facingB > 0) {
    let direct: number[];
    if (horizontal !== endHorizontal) {
      // A stretched cubic turns inside the arrowhead. Join straight leads
      // with a tangent quarter circle, reserving room at both pins.
      const span = Math.min(facingA, facingB);
      const radius = span - Math.min(LANE, span / 2);
      const p = offset(a, u, facingA - radius), q = offset(b, v, facingB - radius);
      const handle = radius * 4 / 3 * Math.tan(Math.PI / 8);
      direct = [a, a, p, p, offset(p, u, handle), offset(q, v, handle), q, q, b, b].flatMap(coordinates);
    } else {
      direct = [a, offset(a, u, facingA / 2), offset(b, v, facingB / 2), b].flatMap(coordinates);
    }
    const path = flattenCurve(direct);
    if (!boxes.some(box => crossesBox(path, box))) return direct;
  }
  const lane = style === 'curve' ? clamp(distance(a, b) * .32, LANE, 96) : LANE;
  // Reserve the wing length plus a stroke at both pins so swapping tips
  // leaves the route unchanged. Opposing pins must share a narrow gap.
  const lead = (pin: RouteEnd, normal: Point, facing: number, other?: Rect) => {
    if (style !== 'elbow' || !pin.box) return leadPoint(pin, normal, facing, lane, other);
    const room = 7 + width * 3.6;
    const min = horizontal === endHorizontal && facing > 0 ? Math.min(facing / 2, room) : room;
    return leadPoint(pin, normal, facing, Math.max(lane, room), other, min);
  };
  let start = lead(a, u, facingA, b.box), end = lead(b, v, facingB, a.box);
  let best: Point[] = [], bestFaults = Infinity, bestLength = Infinity;
  const contours = boxes.length === 2 && intersects(boxes[0], boxes[1]) ? boxes.map(contour) : [];
  const blocked = (p: Point, q = p) => contours.some(inside => inside(p, q));
  let overlap = contours.length > 0 && !blocked(a) && !blocked(b);
  const consider = (...corners: Point[]) => {
    const path: Point[] = [];
    let faults = 0, length = 0;
    for (const p of [a, start, ...corners, end, b]) {
      const q = path.at(-1);
      if (q && q.x === p.x && q.y === p.y) continue;
      if (q) {
        length += distance(p, q);
        if (overlap) {
          if (blocked(p, q)) return;
        } else for (const r of boxes) {
          if (Math.max(q.x, p.x) > r.x && Math.min(q.x, p.x) < r.x + r.w &&
              Math.max(q.y, p.y) > r.y && Math.min(q.y, p.y) < r.y + r.h) faults++;
        }
        const prev = path.at(-2);
        if (prev && ((prev.x === q.x && q.x === p.x) || (prev.y === q.y && q.y === p.y))) {
          if ((q.x - prev.x) * (p.x - q.x) + (q.y - prev.y) * (p.y - q.y) < 0) faults++;
          else path.pop();
        }
      }
      path.push(p);
    }
    length += path.length; // Prefer fewer corners on otherwise equal routes.
    // Keep the first equal-length lane despite roundoff at fractional zoom.
    if (faults < bestFaults || (faults === bestFaults && length < bestLength - 1e-8)) {
      bestFaults = faults;
      bestLength = length;
      best = path;
    }
  };
  const search = () => {
    // Try both direct corners, a middle lane, and lanes outside the two boxes.
    consider({ x: start.x, y: end.y });
    consider({ x: end.x, y: start.y });
    const left = Math.min(start.x, end.x, ...boxes.map(r => r.x)) - lane;
    const right = Math.max(start.x, end.x, ...boxes.map(r => r.x + r.w)) + lane;
    for (const x of [(start.x + end.x) / 2, left, right]) consider({ x, y: start.y }, { x, y: end.y });
    const top = Math.min(start.y, end.y, ...boxes.map(r => r.y)) - lane;
    const bottom = Math.max(start.y, end.y, ...boxes.map(r => r.y + r.h)) + lane;
    for (const y of [(start.y + end.y) / 2, top, bottom]) consider({ x: start.x, y }, { x: end.x, y });
    // Opposite exits can need a turn around two outside edges.
    if (bestFaults) for (const x of [left, right]) for (const y of [top, bottom]) {
      consider({ x, y: start.y }, { x, y }, { x: end.x, y });
      consider({ x: start.x, y }, { x, y }, { x, y: end.y });
    }
  };
  search();
  if (overlap && !best.length) {
    // When the normal lead would enter the other shape, turn right at the pin.
    start = a;
    end = b;
    search();
  }
  if (!best.length) best = gapRoute(a, b, union(boxes)!, blocked);
  if (!best.length) {
    overlap = false;
    search();
  }
  return style === 'elbow' ? best.flatMap(coordinates) : curvedRoute(best, boxes);
}

/** Punkte einer kubischen Bézierkurve als Polylinie (für Treffer und Grenzen). */
export function flattenCurve(p: number[], steps?: number, detail = 1): number[] {
  const out = p.slice(0, 2);
  if (p.length < 8) return p.slice();
  for (let j = 0; j + 7 < p.length; j += 6) {
    // Straight portions between rounded corners need only their endpoint.
    const straight = p[j] === p[j + 2] && p[j + 1] === p[j + 3] && p[j + 4] === p[j + 6] && p[j + 5] === p[j + 7];
    // Linear interpolation error <= max |B″| / (8 n²). Bound |B″| by
    // six times the largest second difference. Even counts retain the exact midpoint.
    const bend = (i: number) => Math.hypot(p[i] - 2 * p[i + 2] + p[i + 4], p[i + 1] - 2 * p[i + 3] + p[i + 5]);
    const n = steps ?? (straight ? 1 : clamp(2 * Math.ceil(2.5 * Math.sqrt(Math.max(bend(j), bend(j + 2)))), 24, 512) * detail);
    if (!straight) for (let i = 1; i < n; i++) {
      const t = i / n, u = 1 - t;
      const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      out.push(a * p[j] + b * p[j + 2] + c * p[j + 4] + d * p[j + 6], a * p[j + 1] + b * p[j + 3] + c * p[j + 5] + d * p[j + 7]);
    }
    out.push(p[j + 6], p[j + 7]);
  }
  return out;
}

// Clip each rendered segment against the open rectangle. Touching the edge is fine.
function crossesBox(path: number[], box: Rect): boolean {
  for (let i = 2; i < path.length; i += 2) {
    let lo = 0, hi = 1;
    for (let axis = 0; axis < 2; axis++) {
      const start = path[i - 2 + axis], delta = path[i + axis] - start;
      const min = axis ? box.y : box.x, max = min + (axis ? box.h : box.w);
      if (!delta) {
        if (start <= min || start >= max) hi = 0;
      } else {
        const a = (min - start) / delta, b = (max - start) / delta;
        lo = Math.max(lo, Math.min(a, b));
        hi = Math.min(hi, Math.max(a, b));
      }
    }
    if (lo < hi) return true;
  }
  return false;
}

// Moving a bound object changes only the first or last leg of a manual polyline.
// Check those legs against non-adjacent segments, ignoring shared endpoints.
function crossedLeg(p: number[], start: number): boolean {
  const side = (i: number, j: number) =>
    (p[i + 2] - p[i]) * (p[j + 1] - p[i + 1]) - (p[i + 3] - p[i + 1]) * (p[j] - p[i]);
  for (let i = 0; i + 3 < p.length; i += 2) {
    if (Math.abs(i - start) > 2 && side(start, i) * side(start, i + 2) < 0 &&
        side(i, start) * side(i, start + 2) < 0) return true;
  }
  return false;
}

/** Preserve the saved pins and bends. Use the same clear path for grips, hits and rendering. */
export function routedPoints(line: Route, get: Lookup, flatten = false): number[] {
  const raw = linePoints(line, get);
  const curve = line.style === 'curve';
  const check = line.style === 'straight' || hasManualRouting(line);
  const path = curve && (flatten || check) ? flattenCurve(raw) : raw;
  if (check && [line.from, line.to].some((e, i) => {
    const box = e.id && get(e.id);
    return box && (crossesBox(path, dockRect(box)) || (!curve && crossedLeg(path, i ? path.length - 4 : 0)));
  })) {
    const { a, b } = resolveEnds(dockedEnds(line, get) ?? line, get);
    const detour = routePoints(a, b, curve ? 'curve' : 'elbow', line.width);
    return curve && flatten ? flattenCurve(detour) : detour;
  }
  return flatten ? path : raw;
}

export function polyOf(line: Route, get: Lookup): number[] {
  return routedPoints(line, get, true);
}

export function polyBounds(pts: number[], pad = 0): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    x0 = Math.min(x0, pts[i]);
    x1 = Math.max(x1, pts[i]);
    y0 = Math.min(y0, pts[i + 1]);
    y1 = Math.max(y1, pts[i + 1]);
  }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}

export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  const cx = ax + t * dx, cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

export function distToPoly(px: number, py: number, pts: number[], ox = 0, oy = 0): number {
  if (pts.length < 4) return pts.length === 2 ? Math.hypot(px - pts[0] - ox, py - pts[1] - oy) : Infinity;
  let d = Infinity;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    d = Math.min(d, distToSegment(px, py, pts[i] + ox, pts[i + 1] + oy, pts[i + 2] + ox, pts[i + 3] + oy));
  }
  return d;
}

// ---------- Formen ----------

/** Umriss einer Form als geschlossenes Polygon (relativ zu 0/0, Größe w×h). Ellipse/abgerundet: null. */
export function shapePolygon(kind: ShapeKind, w: number, h: number): number[] | null {
  switch (kind) {
    case 'triangle':
      return [w / 2, 0, w, h, 0, h];
    case 'diamond':
      return [w / 2, 0, w, h / 2, w / 2, h, 0, h / 2];
    case 'hexagon': {
      const i = Math.min(w * 0.25, h * 0.5);
      return [i, 0, w - i, 0, w, h / 2, w - i, h, i, h, 0, h / 2];
    }
    case 'star': {
      const pts: number[] = [];
      for (let k = 0; k < 10; k++) {
        const r = k % 2 === 0 ? 1 : 0.45;
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        pts.push(w / 2 + (Math.cos(a) * r * w) / 2, h / 2 + (Math.sin(a) * r * h) / 2 + h * 0.04);
      }
      return pts;
    }
    case 'arrow': {
      const head = Math.min(w * 0.4, h);
      return [0, h * 0.28, w - head, h * 0.28, w - head, 0, w, h / 2, w - head, h, w - head, h * 0.72, 0, h * 0.72];
    }
    default:
      return null;
  }
}

export function pointInPolygon(px: number, py: number, poly: number[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Innerer Textbereich einer Form, damit Text nicht über den Rand läuft. */
export function shapeTextBox(kind: ShapeKind, w: number, h: number): Rect {
  switch (kind) {
    case 'ellipse':
      return { x: w * 0.15, y: h * 0.15, w: w * 0.7, h: h * 0.7 };
    case 'triangle':
      return { x: w * 0.25, y: h * 0.45, w: w * 0.5, h: h * 0.5 };
    case 'diamond':
      return { x: w * 0.22, y: h * 0.22, w: w * 0.56, h: h * 0.56 };
    case 'star':
      return { x: w * 0.3, y: h * 0.35, w: w * 0.4, h: h * 0.4 };
    case 'hexagon':
      return { x: w * 0.2, y: h * 0.1, w: w * 0.6, h: h * 0.8 };
    case 'arrow':
      return { x: w * 0.05, y: h * 0.3, w: w * 0.6, h: h * 0.4 };
    default:
      return { x: 10, y: 8, w: w - 20, h: h - 16 };
  }
}

// ---------- Einrasten ----------

export interface SnapResult {
  dx: number;
  dy: number;
  /** Hilfslinien in Weltkoordinaten: senkrecht (x, y0, y1) bzw. waagrecht (y, x0, x1). */
  guides: {
    v: Array<{ x: number; y0: number; y1: number; centered?: boolean; spacing?: boolean }>;
    h: Array<{ y: number; x0: number; x1: number; centered?: boolean; spacing?: boolean }>;
  };
}

/**
 * Rastet ein bewegtes Rechteck an Kanten und Mitten anderer Rechtecke ein.
 * `threshold` in Weltkoordinaten.
 */
export function snapRect(moving: Rect, others: Rect[], threshold: number): SnapResult {
  const xs = [moving.x, moving.x + moving.w / 2, moving.x + moving.w];
  const ys = [moving.y, moving.y + moving.h / 2, moving.y + moving.h];
  let bestX: { d: number; at: number; r: Rect } | null = null;
  let bestY: { d: number; at: number; r: Rect } | null = null;
  for (const r of others) {
    const oxs = [r.x, r.x + r.w / 2, r.x + r.w];
    const oys = [r.y, r.y + r.h / 2, r.y + r.h];
    for (const a of xs) for (const b of oxs) {
      const d = b - a;
      if (Math.abs(d) <= threshold && (!bestX || Math.abs(d) < Math.abs(bestX.d))) bestX = { d, at: b, r };
    }
    for (const a of ys) for (const b of oys) {
      const d = b - a;
      if (Math.abs(d) <= threshold && (!bestY || Math.abs(d) < Math.abs(bestY.d))) bestY = { d, at: b, r };
    }
  }
  const horizontal = equalSpacing(moving, others, threshold, false);
  const vertical = equalSpacing(moving, others, threshold, true);
  // Bei mehreren Möglichkeiten gewinnt die kleinste Korrektur.
  if (horizontal && bestX && Math.abs(horizontal.delta) < Math.abs(bestX.d)) bestX = null;
  if (vertical && bestY && Math.abs(vertical.delta) < Math.abs(bestY.d)) bestY = null;
  const dx = bestX?.d ?? horizontal?.delta ?? 0;
  const dy = bestY?.d ?? vertical?.delta ?? 0;
  const m = { ...moving, x: moving.x + dx, y: moving.y + dy };
  const guides: SnapResult['guides'] = { v: [], h: [] };

  // Bei gleich großen Objekten treffen Kante und Mitte gleichzeitig.
  // Die Mitte erhält für die Darstellung Vorrang vor der Kante.
  const mid = center(m);
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-8;
  if (bestX) {
    const { r, at } = bestX;
    const span = { y0: Math.min(m.y, r.y), y1: Math.max(m.y + m.h, r.y + r.h) };
    const centered = same(mid.x, center(r).x);
    if (!centered || !same(at, mid.x)) guides.v.push({ x: at, ...span });
    if (centered) guides.v.push({ x: mid.x, ...span, centered: true });
  }
  if (bestY) {
    const { r, at } = bestY;
    const span = { x0: Math.min(m.x, r.x), x1: Math.max(m.x + m.w, r.x + r.w) };
    const centered = same(mid.y, center(r).y);
    if (!centered || !same(at, mid.y)) guides.h.push({ y: at, ...span });
    if (centered) guides.h.push({ y: mid.y, ...span, centered: true });
  }
  if (horizontal && same(dx, horizontal.delta)) {
    guides.h.push({ y: guides.h.find(h => h.centered)?.y ?? horizontal.at, x0: horizontal.before, x1: horizontal.after, spacing: true });
  }
  if (vertical && same(dy, vertical.delta)) {
    guides.v.push({ x: guides.v.find(v => v.centered)?.x ?? vertical.at, y0: vertical.before, y1: vertical.after, spacing: true });
  }
  return { dx, dy, guides };
}

// ---------- Freihand ----------

/** Vereinfacht eine Punktfolge (Ramer-Douglas-Peucker). */
export function simplify(pts: number[], tolerance: number): number[] {
  if (pts.length <= 4) return pts.slice();
  const keep = new Uint8Array(pts.length / 2);
  keep[0] = 1;
  keep[keep.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, keep.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = 0, idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = distToSegment(pts[i * 2], pts[i * 2 + 1], pts[s * 2], pts[s * 2 + 1], pts[e * 2], pts[e * 2 + 1]);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tolerance && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < keep.length; i++) if (keep[i]) out.push(pts[i * 2], pts[i * 2 + 1]);
  return out;
}

/** Glättet eine Punktfolge mit Chaikin-Schritten (für weiche Stiftlinien). */
export function smooth(pts: number[], iterations = 2): number[] {
  let p = pts;
  for (let it = 0; it < iterations; it++) {
    if (p.length < 6) return p;
    const out = [p[0], p[1]];
    for (let i = 0; i + 3 < p.length; i += 2) {
      const x0 = p[i], y0 = p[i + 1], x1 = p[i + 2], y1 = p[i + 3];
      out.push(0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1, 0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1);
    }
    out.push(p[p.length - 2], p[p.length - 1]);
    p = out;
  }
  return p;
}

export const labelSizes = new WeakMap<Obj, { w: number; h: number }>();

/** Begrenzungsrechteck eines Objekts in Weltkoordinaten (Linien: aus ihren Endpunkten). */
export function objBounds(o: Obj, get: Lookup): Rect {
  if (o.type === 'line') {
    const pts = polyOf(o, get);
    const b = polyBounds(pts, o.width + 6);
    if (o.label?.trim()) {
      const lp = labelPosOn(o, pts, get);
      const { w, h } = labelSizes.get(o) ?? { w: 140, h: 32 };
      const lb = { x: lp.x - w / 2, y: lp.y - h / 2, w, h };
      return { x: Math.min(b.x, lb.x), y: Math.min(b.y, lb.y), w: Math.max(b.x + b.w, lb.x + lb.w) - Math.min(b.x, lb.x), h: Math.max(b.y + b.h, lb.y + lb.h) - Math.min(b.y, lb.y) };
    }
    return b;
  }
  return { x: o.x, y: o.y, w: o.w, h: o.h };
}
