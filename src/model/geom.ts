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

/** Seitenmitte des Objekts, die zum Punkt `toward` zeigt. */
export function sideAnchor(o: Rect, toward: { x: number; y: number }): Anchor {
  const c = center(o);
  const dx = (toward.x - c.x) / (o.w || 1), dy = (toward.y - c.y) / (o.h || 1);
  if (Math.abs(dx) >= Math.abs(dy)) return { ax: dx >= 0 ? 1 : 0, ay: 0.5 };
  return { ax: 0.5, ay: dy >= 0 ? 1 : 0 };
}

/** Punkt am Rand, wenn `p` höchstens `tol` vom Rand entfernt ist; nahe einer Seitenmitte rastet er dort ein. */
export function edgeAnchor(o: Obj, p: { x: number; y: number }, tol: number): Anchor | null {
  let q: { x: number; y: number };
  if (isEllipse(o)) q = edgePoint(o, p.x, p.y, true);
  else {
    const x1 = o.x + o.w, y1 = o.y + o.h;
    if (p.x > o.x && p.x < x1 && p.y > o.y && p.y < y1) {
      const d = [p.x - o.x, x1 - p.x, p.y - o.y, y1 - p.y];
      const m = Math.min(...d);
      q = m === d[0] ? { x: o.x, y: p.y } : m === d[1] ? { x: x1, y: p.y } : m === d[2] ? { x: p.x, y: o.y } : { x: p.x, y: y1 };
    } else q = { x: clamp(p.x, o.x, x1), y: clamp(p.y, o.y, y1) };
  }
  if (Math.hypot(p.x - q.x, p.y - q.y) > tol) return null;
  const c = center(o);
  for (const m of [{ x: c.x, y: o.y }, { x: o.x + o.w, y: c.y }, { x: c.x, y: o.y + o.h }, { x: o.x, y: c.y }]) {
    if (Math.hypot(q.x - m.x, q.y - m.y) <= Math.min(tol, o.w / 8, o.h / 8)) return toAnchor(o, m);
  }
  return toAnchor(o, q);
}

/** Anker für einen Endpunkt: genau am Rand, wenn dort losgelassen, sonst die Seitenmitte zum Gegenüber. */
export function anchorFor(o: Obj, p: { x: number; y: number }, toward: { x: number; y: number }, tol: number): Anchor {
  return edgeAnchor(o, p, tol) ?? sideAnchor(o, toward);
}

const anchorPoint = (o: Rect, e: Anchor) => ({ x: o.x + e.ax * o.w, y: o.y + e.ay * o.h });

/** Löst die Endpunkte einer Linie auf. Gebundene Endpunkte mit Anker bleiben an ihrem Punkt des Objekts;
 *  ältere ohne Anker zeigen zum Gegenüber. */
export function resolveEnds(line: Pick<Line, 'from' | 'to'>, get: Lookup) {
  const target = (e: Endpoint) => {
    const o = e.id ? get(e.id) : undefined;
    if (!o) return { x: e.x, y: e.y };
    return e.ax !== undefined && e.ay !== undefined ? anchorPoint(o, e as Anchor) : center(o);
  };
  const a = target(line.from), b = target(line.to);
  const attach = (e: Endpoint, toward: { x: number; y: number }) => {
    const o = e.id ? get(e.id) : undefined;
    if (!o) return { x: e.x, y: e.y, side: null as null | 'h' | 'v' };
    if (e.ax !== undefined && e.ay !== undefined) {
      // A center connection follows the facing side without crossing the object.
      const anchor = e.ax === 0.5 && e.ay === 0.5 ? sideAnchor(o, toward) : e as Anchor;
      const p = anchorPoint(o, anchor);
      const nx = anchor.ax - 0.5, ny = anchor.ay - 0.5;
      if (Math.abs(nx) >= Math.abs(ny)) return { x: p.x + Math.sign(nx) * GAP, y: p.y, side: 'h' as const };
      return { x: p.x, y: p.y + Math.sign(ny) * GAP, side: 'v' as const };
    }
    const r = { x: o.x - GAP, y: o.y - GAP, w: o.w + GAP * 2, h: o.h + GAP * 2 };
    const p = edgePoint(r, toward.x, toward.y, isEllipse(o));
    const c = center(r);
    const side: 'h' | 'v' = Math.abs(p.x - c.x) / r.w > Math.abs(p.y - c.y) / r.h ? 'h' : 'v';
    return { ...p, side };
  };
  return { a: attach(line.from, b), b: attach(line.to, a) };
}

/** Feste Anker für gebundene Endpunkte ohne Anker, genau dort, wo die Linie gerade andockt (Aussehen bleibt). */
export function pinEnds(line: Pick<Line, 'from' | 'to'>, get: Lookup): Pick<Line, 'from' | 'to'> | null {
  const missing = (e: Endpoint) => !!e.id && e.ax === undefined && !!get(e.id);
  if (!missing(line.from) && !missing(line.to)) return null;
  const target = (e: Endpoint) => {
    const o = e.id ? get(e.id) : undefined;
    if (!o) return { x: e.x, y: e.y };
    return e.ax !== undefined && e.ay !== undefined ? anchorPoint(o, e as Anchor) : center(o);
  };
  const a = target(line.from), b = target(line.to);
  const pin = (e: Endpoint, toward: { x: number; y: number }): Endpoint => {
    if (!missing(e)) return e;
    const o = get(e.id!)!;
    // Genau der bisherige Andockpunkt (auf dem um GAP erweiterten Rand), zurück auf den Rand des Objekts gesetzt.
    const r = { x: o.x - GAP, y: o.y - GAP, w: o.w + GAP * 2, h: o.h + GAP * 2 };
    const p = edgePoint(r, toward.x, toward.y, isEllipse(o));
    const c = center(r);
    const onEdge = Math.abs(p.x - c.x) / r.w > Math.abs(p.y - c.y) / r.h
      ? { x: p.x > c.x ? o.x + o.w : o.x, y: p.y }
      : { x: p.x, y: p.y > c.y ? o.y + o.h : o.y };
    return { ...e, ...toAnchor(o, onEdge) };
  };
  return { from: pin(line.from, b), to: pin(line.to, a) };
}

/** Polylinie bzw. Kurven-Stützpunkte einer Linie. Kurven: [p0, c1, c2, p1]. */
export function linePoints(line: Pick<Line, 'from' | 'to' | 'style'>, get: Lookup): number[] {
  const { a, b } = resolveEnds(line, get);
  return routePoints(a, b, line.style);
}

export function routePoints(
  a: { x: number; y: number; side?: 'h' | 'v' | null },
  b: { x: number; y: number; side?: 'h' | 'v' | null },
  style: LineStyle,
): number[] {
  if (style === 'straight') return [a.x, a.y, b.x, b.y];
  const dx = b.x - a.x, dy = b.y - a.y;
  const startH = a.side ? a.side === 'h' : Math.abs(dx) >= Math.abs(dy);
  if (style === 'elbow') {
    if (startH) {
      const mx = a.x + dx / 2;
      return [a.x, a.y, mx, a.y, mx, b.y, b.x, b.y];
    }
    const my = a.y + dy / 2;
    return [a.x, a.y, a.x, my, b.x, my, b.x, b.y];
  }
  const endH = b.side ? b.side === 'h' : startH;
  const k = 0.5;
  const c1 = startH ? { x: a.x + dx * k, y: a.y } : { x: a.x, y: a.y + dy * k };
  const c2 = endH ? { x: b.x - dx * k, y: b.y } : { x: b.x, y: b.y - dy * k };
  return [a.x, a.y, c1.x, c1.y, c2.x, c2.y, b.x, b.y];
}

/** Punkte einer kubischen Bézierkurve als Polylinie (für Treffer und Grenzen). */
export function flattenCurve(p: number[], steps = 24): number[] {
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    out.push(a * p[0] + b * p[2] + c * p[4] + d * p[6], a * p[1] + b * p[3] + c * p[5] + d * p[7]);
  }
  return out;
}

export function polyOf(line: Pick<Line, 'from' | 'to' | 'style'>, get: Lookup): number[] {
  const pts = linePoints(line, get);
  return line.style === 'curve' ? flattenCurve(pts) : pts;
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

/** Begrenzungsrechteck eines Objekts in Weltkoordinaten (Linien: aus ihren Endpunkten). */
export function objBounds(o: Obj, get: Lookup): Rect {
  if (o.type === 'line') return polyBounds(polyOf(o, get), o.width + 6);
  return { x: o.x, y: o.y, w: o.w, h: o.h };
}
