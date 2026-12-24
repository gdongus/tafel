import { union, contains, flattenCurve, intersects, labelPosOn, labelSizes, objBounds, polyBounds, polyOf, roundRadius, routedPoints, shapePolygon, shapeTextBox, textRects } from '../model/geom';
import type { Frame, Cap, Fill, InkColor, Obj, Rect, TextAlign } from '../model/types';
import { layoutText, measurer, visibleTextRect, NOTE_PAD, noteSpacing, NOTE_WEIGHT, type Layout } from '../board/text';

/** PowerPoint export (steps 1-4 of docs/powerpoint.md): native shapes + text,
 *  one full-slide SVG picture per slide (asvg:svgBlip) with a real PNG fallback.
 *  One shared primitive list per slide feeds both the PPTX shapes and the SVG. */

export type PptxScope = 'all' | 'selection' | 'frames';
export type PptxRatio = '16:9' | '4:3' | 'orig';

export interface Col { c: number; a: number }

/** Minimal theme surface (the real Theme satisfies it; unit tests stub it). */
export interface PptxTheme {
  rgba(name: string): { color: number; alpha: number };
  color(name: string): number;
  num(name: string, fallback: number): number;
  font(name?: string): string;
  paperText(slot: string): string;
}

/** Injectable text layout; defaults to the board's own layoutText/measurer. */
export interface PptxText {
  layout(text: string, boxW: number, boxH: number, fontSize: number, family: string, weight?: number, balance?: boolean, spacing?: number): Layout;
  measure(family: string, weight?: number, spacing?: number): (t: string, size: number) => number;
}

export const realText: PptxText = {
  layout: (t, w, h, s, f, wt, b, sp) => layoutText(t, w, h, s, f, wt, b, sp),
  measure: (f, wt, sp) => measurer(f, wt, sp),
};

// ---------- primitives (shared by PPTX shapes and SVG) ----------

export type Prim = (
  | { k: 'path'; box: Rect; pts?: number[]; curve?: number[]; close: boolean; prst?: string; adj?: number; fill?: Col | null; stroke?: Col; sw?: number; dash?: boolean; head?: Cap; tail?: Cap; only?: 'svg' | 'pptx' }
  | { k: 'conn'; a: { x: number; y: number }; b: { x: number; y: number }; stroke: Col; sw: number; dash?: boolean; head?: Cap; tail?: Cap; only?: 'svg' | 'pptx' }
  | { k: 'text'; box: Rect; lines: string[]; size: number; lh: number; align: TextAlign; color: Col; bold: boolean; font: 'note' | 'ui' | 'display'; spacing?: number; only?: 'svg' | 'pptx' }
  | { k: 'img'; box: Rect; src: string; only?: 'svg' | 'pptx' }
) & { group?: Rect; card?: Rect; clip?: Rect[] };

type PathPrim = Extract<Prim, { k: 'path' }>;

// ---------- XML escaping ----------

/** Escapes user content for XML text/attributes and drops invalid XML chars. */
export function escXml(s: string, attr = false): string {
  let out = '';
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    if (code === 0xfffe || code === 0xffff || code < 0x20 && code !== 0x9 && code !== 0xa && code !== 0xd) continue;
    if (ch === '&') out += '&amp;';
    else if (ch === '<') out += '&lt;';
    else if (ch === '>') out += '&gt;';
    else if (attr && ch === '"') out += '&quot;';
    else if (attr && ch === '\'') out += '&apos;';
    else out += ch;
  }
  return out;
}
const esc = (s: string) => escXml(s);
const escA = (s: string) => escXml(s, true);

// ---------- ZIP (store, CRC32) ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** ZIP archive with stored (uncompressed) entries; fixed 1980 timestamp. */
export function zipStore(entries: ReadonlyArray<readonly [string, Uint8Array]>): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const push = (b: Uint8Array) => { chunks.push(b); offset += b.length; };
  for (const [name, data] of entries) {
    const nb = enc.encode(name);
    const crc = crc32(data);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(8, 0, true); // store
    head.setUint16(12, 0x21, true); // 1980-01-01
    head.setUint32(14, crc, true);
    head.setUint32(18, data.length, true);
    head.setUint32(22, data.length, true);
    head.setUint16(26, nb.length, true);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(14, 0x21, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, nb.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nb);
    push(new Uint8Array(head.buffer));
    push(nb);
    push(data);
  }
  const cdStart = offset;
  for (const b of central) push(b);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, offset - cdStart, true);
  end.setUint32(16, cdStart, true);
  push(new Uint8Array(end.buffer));
  const out = new Uint8Array(offset);
  let at = 0;
  for (const b of chunks) { out.set(b, at); at += b.length; }
  return out;
}

// ---------- slide size + world transform ----------

/** Slide size in EMU. 'orig' takes the first slide area's aspect ratio. */
export function slideSizeEmu(ratio: PptxRatio, first: Rect): { cx: number; cy: number } {
  if (ratio === '4:3') return { cx: 9144000, cy: 6858000 };
  if (ratio === 'orig' && first.w > 0 && first.h > 0) {
    const aspect = first.w / first.h;
    return aspect >= 1
      ? { cx: 12192000, cy: Math.max(914400, Math.round(12192000 / aspect)) }
      : { cx: Math.max(914400, Math.round(6858000 * aspect)), cy: 6858000 };
  }
  return { cx: 12192000, cy: 6858000 };
}

export interface Xf { ox: number; oy: number; s: number }

/** Fixed formats: 16 board units become at most 24 pt. Aim for 48 pt
 *  headlines, but don't shrink smaller copy below 18 pt to achieve that. */
export function presentationScale(prims: Prim[], size: { cx: number; cy: number }): number {
  let limit = 1.5 * 12700;
  let smallest = Infinity, largest = 0;
  for (const p of prims) {
    const font = p.k === 'text' && p.lines.some(line => line.trim()) ? p.size : 0;
    if (font) {
      smallest = Math.min(smallest, font);
      largest = Math.max(largest, font);
    }
    if (p.k === 'img') limit = Math.min(limit, 0.9 * Math.min(size.cx / p.box.w, size.cy / p.box.h));
    if (p.card) {
      // Allow extra room only when the card's own label needs it.
      const full = Math.min(size.cx / p.card.w, size.cy / p.card.h);
      const readable = font ? 18 * 12700 / font : 0;
      limit = Math.min(limit, Math.max(0.6 * full, Math.min(0.75 * full, readable)));
    }
  }
  return largest ? Math.min(limit, 12700 * Math.max(48 / largest, 18 / smallest)) : limit;
}

/** Uniform fit of a world area into the slide, centered (no distortion). */
export function fitXf(area: Rect, size: { cx: number; cy: number }): Xf {
  const s = Math.min(size.cx / Math.max(area.w, 1), size.cy / Math.max(area.h, 1));
  return { s, ox: (size.cx - area.w * s) / 2 - area.x * s, oy: (size.cy - area.h * s) / 2 - area.y * s };
}

/** Re-layout export copies in board units. Only frames and distances grow. */
export function adaptSlide(objects: Obj[], area: Rect, aspect: number, frame?: Frame, minHeight = 0) {
  const { x, y, w } = area;
  let h = area.h;
  if (frame && w / h < aspect) {
    // Drop unused space below the content before widening a tall frame.
    const byId = new Map(objects.map(o => [o.id, o]));
    const content = union(objects.filter(o => o.id !== frame.id).map(o => objBounds(o, id => byId.get(id))));
    if (content) h = Math.min(h, Math.max(w / aspect, content.y + content.h - y + 16));
  }
  const top = frame?.y ?? y;
  // Reserve space on both axes before moving centers and routing connectors.
  const dx = Math.max(0, Math.max(h, minHeight) * aspect - w) / w;
  const dy = Math.max(0, Math.max(w / aspect, minHeight) - h) / (h + y - top);
  const X = (v: number) => v + (v - x) * dx;
  const Y = (v: number) => v + (v - top) * dy;
  const point = <T extends { x: number; y: number }>(p: T) => ({ ...p, x: X(p.x), y: Y(p.y) });
  const points = (p?: number[]) => p?.map((v, i) => i % 2 ? Y(v) : X(v));
  const groups = new Map<string, Rect>();
  for (const o of objects) if (o.group && o.type !== 'line') {
    groups.set(o.group, union([groups.get(o.group) ?? o, o])!);
  }
  const items = objects.map((o): Obj => {
    if (o.type === 'frame') return { ...point(o), w: o.w * (1 + dx), h: (o.id === frame?.id ? h + y - top : o.h) * (1 + dy) };
    if (o.type === 'line') return { ...o, from: point(o.from), to: point(o.to),
      ctrl: points(o.ctrl), waypoints: points(o.waypoints), labelAt: points(o.labelAt),
      ...(o.labelOn ? { labelOn: [o.labelOn[0], o.labelOn[1] * (1 + dx), o.labelOn[2] * (1 + dy)] } : {}) };
    const b = o.group ? groups.get(o.group)! : o;
    return { ...o, x: o.x + (b.x + b.w / 2 - x) * dx, y: o.y + (b.y + b.h / 2 - top) * dy };
  });
  return { items, area: { x, y, w: w * (1 + dx), h: Y(y + h) - y } };
}

// ---------- embedded media ----------

const MEDIA_EXT: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp',
  'image/svg+xml': 'svg', 'image/bmp': 'bmp', 'image/avif': 'avif',
};

function sniffExt(b: Uint8Array): string {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50) return 'png';
  if (b.length > 2 && b[0] === 0xff && b[1] === 0xd8) return 'jpg';
  if (b.length > 4 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'gif';
  if (b.length > 12 && b[0] === 0x52 && b[8] === 0x57) return 'webp';
  return 'png';
}

/** Decodes a local data: URL into bytes + extension; null for anything else. */
export function decodeDataUrl(src: string): { bytes: Uint8Array; ext: string } | null {
  if (!src.startsWith('data:')) return null;
  const comma = src.indexOf(',');
  if (comma < 0) return null;
  const head = src.slice(5, comma);
  const body = src.slice(comma + 1);
  let bytes: Uint8Array;
  if (/;base64/i.test(head)) {
    try {
      const bin = atob(body.replace(/\s/g, ''));
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } catch { return null; }
  } else {
    try { bytes = new TextEncoder().encode(decodeURIComponent(body)); } catch { return null; }
  }
  const mime = head.split(';')[0].trim().toLowerCase();
  return { bytes, ext: MEDIA_EXT[mime] ?? sniffExt(bytes) };
}

// ---------- collect shared primitives ----------

const f3 = (v: number) => String(Math.round(v * 1000) / 1000);

/** Shortens a polyline at both ends (same rule as the board renderer's trimEnds). */
function trimPts(p: number[], start: number, end: number): number[] {
  const out = p.slice();
  const cut = (remaining: number, atEnd: boolean) => {
    while (remaining > 0 && out.length >= 4) {
      const i = atEnd ? out.length - 2 : 0;
      const j = atEnd ? i - 2 : 2;
      const dx = out[j] - out[i], dy = out[j + 1] - out[i + 1];
      const len = Math.hypot(dx, dy);
      if (len <= remaining) {
        out.splice(i, 2);
        remaining -= len;
      } else {
        out[i] += dx * remaining / len;
        out[i + 1] += dy * remaining / len;
        break;
      }
    }
  };
  cut(start, false);
  cut(end, true);
  return out;
}

/** Pulls cubic-chain ends toward their control points by the trim amounts. */
function trimCurve(raw: number[], trimStart: number, trimEnd: number): number[] {
  const p = raw.slice();
  const pull = (idx: number, toward: number, dist: number) => {
    const dx = p[toward] - p[idx], dy = p[toward + 1] - p[idx + 1];
    const len = Math.hypot(dx, dy);
    if (len > 0 && dist > 0) {
      const k = Math.min(dist, len) / len;
      p[idx] += dx * k;
      p[idx + 1] += dy * k;
    }
  };
  pull(0, 2, trimStart);
  pull(p.length - 2, p.length - 4, trimEnd);
  return p;
}

/**
 * Shared rendering of one slide area: walks board objects in stacking order
 * (frames first, then z — the renderer's order) and emits primitives for
 * both backends. Only objects in `only` (if set) intersecting `area` count;
 * comment texts/authors and vote authors never become primitives.
 */
export function collectPrims(
  objs: Obj[],
  area: Rect,
  only: Set<string> | null,
  get: (id: string) => Obj | undefined,
  theme: PptxTheme,
  text: PptxText = realText,
  clips?: Map<string, Rect[]> | null,
): Prim[] {
  // Dock text-bound ends at the same visible rect the board uses (adapted copies included).
  for (const o of objs) {
    if (o.type !== 'text' || !o.text?.trim()) continue;
    const fam = o.heading ? '--font-display' : '--font-ui';
    const weight = o.bold ? 700 : 400;
    const lay = text.layout(o.text, Math.max(o.w, 4), 100000, o.fontSize, theme.font(fam), weight);
    textRects.set(o, visibleTextRect(o, lay, text.measure(theme.font(fam), weight)));
  }
  const prims: Prim[] = [];
  const col = (name: string): Col => { const r = theme.rgba(name); return { c: r.color, a: r.alpha }; };
  const ink = (c: InkColor): Col => col('--ink-' + c);
  const fillOf = (f: Fill): Col | null => (f === 'none' ? null : col(f === 'white' ? '--shape-fill' : '--note-' + f));
  const solid = (c: number, a = 1): Col => ({ c, a });

  const path = (p: Partial<PathPrim> & { box: Rect }) => prims.push({ k: 'path', close: false, ...p });
  const circle = (cx: number, cy: number, r: number, fill: Col | null, stroke?: Col, sw?: number, onlySvg = false) =>
    path({ box: { x: cx - r, y: cy - r, w: r * 2, h: r * 2 }, prst: 'ellipse', fill, stroke, sw, ...(onlySvg ? { only: 'svg' as const } : {}) });
  const rounded = (x: number, y: number, w: number, h: number, r: number, fill: Col | null, stroke?: Col, sw?: number) => {
    const adj = r > 0 && Math.min(w, h) > 0 ? Math.round((r / Math.min(w, h)) * 100000) : 0;
    path({ box: { x, y, w, h }, prst: adj ? 'roundRect' : 'rect', adj: adj || undefined, fill, stroke, sw });
  };
  const poly = (pts: number[], close: boolean, fill: Col | null, stroke?: Col, sw?: number, extra?: Partial<PathPrim>) =>
    path({ box: polyBounds(pts), pts, close, fill, stroke, sw, ...extra });
  const txt = (box: Rect, lines: string[], size: number, lh: number, align: TextAlign, color: Col, bold: boolean, font: 'note' | 'ui' | 'display', spacing?: number) =>
    prims.push({ k: 'text', box, lines, size, lh, align, color, bold, font, spacing });
  const badge = (cx: number, cy: number, r: number, label: string, fill: Col, plus: Col, size: number, bold = true) => {
    circle(cx, cy, r, fill);
    const lh = Math.round(size * 1.3);
    txt({ x: cx - r, y: cy - Math.round(lh) / 2, w: r * 2, h: lh }, [label], size, lh, 'center', plus, bold, 'ui');
  };

  for (const o of objs) {
    if (only && !only.has(o.id)) continue;
    const bounds = o.type === 'comment' ? { x: o.x, y: o.y - 32, w: 32, h: 32 } : objBounds(o, get);
    if (!intersects(bounds, area)) continue;

    const start = prims.length;
    if (o.type === 'note') {
      const r = Math.min(theme.num('--radius-note', 4), o.w / 2, o.h / 2);
      const fold = Math.min(o.w, o.h) / 10;
      rounded(o.x, o.y, o.w, o.h, r, col('--note-' + o.color));
      if (fold >= 2) {
        const fx = o.x + o.w - fold, fy = o.y + o.h - fold * 0.72;
        poly([fx, o.y + o.h, fx + fold * 0.3, fy, o.x + o.w, fy], true, solid(0x28251c, 0.12));
      }
      const boxW = Math.max(o.w - NOTE_PAD * 2, 4), boxH = Math.max(o.h - NOTE_PAD * 2, 4);
      const sp = noteSpacing(o.text);
      const lay = text.layout(o.text, boxW, boxH, o.fontSize, theme.font('--font-note'), NOTE_WEIGHT, true, sp);
      const top = o.align === 'left' ? o.y + NOTE_PAD : o.y + Math.max(NOTE_PAD, (o.h - lay.height) / 2);
      txt({ x: o.x + NOTE_PAD, y: top, w: boxW, h: lay.height }, lay.lines, lay.fontSize, lay.lineHeight, o.align,
        solid(theme.color(theme.paperText(o.color))), false, 'note', sp);
      prims[prims.length - 1].card = bounds;
      if (o.votes?.length) badge(o.x + o.w - 6, o.y + 6, 13, String(o.votes.length), col('--accent'), solid(theme.color('--accent-contrast')), 13);
    } else if (o.type === 'text') {
      const fam = o.heading ? '--font-display' : '--font-ui';
      const lay = text.layout(o.text || ' ', Math.max(o.w, 4), 100000, o.fontSize, theme.font(fam), o.bold ? 700 : 400);
      txt({ x: o.x, y: o.y, w: o.w, h: lay.height }, lay.lines, lay.fontSize, lay.lineHeight, o.align, ink(o.color), o.bold, o.heading ? 'display' : 'ui');
    } else if (o.type === 'shape') {
      const fill = fillOf(o.fill);
      const stroke = o.strokeWidth > 0 ? ink(o.stroke) : undefined;
      if (o.kind === 'ellipse') path({ box: { x: o.x, y: o.y, w: o.w, h: o.h }, prst: 'ellipse', close: true, fill, stroke, sw: o.strokeWidth || undefined });
      else if (o.kind === 'round') rounded(o.x, o.y, o.w, o.h, roundRadius(o), fill, stroke, o.strokeWidth || undefined);
      else if (o.kind === 'rect') path({ box: { x: o.x, y: o.y, w: o.w, h: o.h }, prst: 'rect', close: true, fill, stroke, sw: o.strokeWidth || undefined });
      else {
        const p = shapePolygon(o.kind, o.w, o.h);
        if (p) poly(p.flatMap((v, i) => (i % 2 ? v + o.y : v + o.x)), true, fill, stroke, o.strokeWidth || undefined);
        else rounded(o.x, o.y, o.w, o.h, 0, fill, stroke, o.strokeWidth || undefined);
      }
      if (o.text) {
        const box = shapeTextBox(o.kind, o.w, o.h);
        const sp = noteSpacing(o.text);
        const lay = text.layout(o.text, Math.max(box.w, 4), Math.max(box.h, 4), o.fontSize, theme.font('--font-note'), NOTE_WEIGHT, false, sp);
        const color = solid(o.fill === 'none' || o.fill === 'white' ? theme.color('--text') : theme.color(theme.paperText(o.fill)));
        txt({ x: o.x + box.x, y: o.y + box.y + Math.max(0, (box.h - lay.height) / 2), w: box.w, h: lay.height },
          lay.lines, lay.fontSize, lay.lineHeight, 'center', color, false, 'note', sp);
      }
      prims[prims.length - 1].card = bounds;
    } else if (o.type === 'line') {
      const stroke = ink(o.color);
      const flat = polyOf(o, get);
      const trimS = o.startCap === 'arrow' ? o.width * 1.6 : 0;
      const trimE = o.endCap === 'arrow' ? o.width * 1.6 : 0;
      const caps: Pick<PathPrim, 'head' | 'tail'> = {};
      if (o.startCap === 'arrow') caps.head = 'arrow'; else if (o.startCap === 'dot') caps.head = 'dot';
      if (o.endCap === 'arrow') caps.tail = 'arrow'; else if (o.endCap === 'dot') caps.tail = 'dot';
      const capPrim = (atEnd: boolean, kind: Cap) => {
        if (kind === 'none') return;
        const n = flat.length;
        const tip = atEnd ? n - 2 : 0;
        const tx = flat[tip], ty = flat[tip + 1];
        if (kind === 'dot') { circle(tx, ty, o.width * 1.8, stroke, undefined, undefined, true); return; }
        const step = atEnd ? -2 : 2;
        let i = tip + step;
        while (i >= 0 && i < n && Math.hypot(flat[i] - tx, flat[i + 1] - ty) < 1e-8) i += step;
        if (i < 0 || i >= n) return;
        const ang = Math.atan2(ty - flat[i + 1], tx - flat[i]);
        const len = 7 + o.width * 2.6, spread = 0.46;
        poly([tx - Math.cos(ang - spread) * len, ty - Math.sin(ang - spread) * len, tx, ty, tx - Math.cos(ang + spread) * len, ty - Math.sin(ang + spread) * len],
          false, null, stroke, o.width, { only: 'svg' });
      };
      if (flat.length >= 4 && o.width > 0) {
        const raw = routedPoints(o, get);
        if (o.style === 'curve' && raw.length >= 8 && (raw.length - 2) % 6 === 0) {
          path({ box: polyBounds(flattenCurve(raw)), curve: trimCurve(raw, trimS, trimE), fill: null, stroke, sw: o.width, dash: o.dashed || undefined, ...caps });
        } else {
          const pts = trimPts(flat, trimS, trimE);
          if (pts.length < 4) pts.splice(0, pts.length, ...flat);
          if (o.style === 'straight' && pts.length === 4) {
            prims.push({ k: 'conn', a: { x: pts[0], y: pts[1] }, b: { x: pts[2], y: pts[3] }, stroke, sw: o.width, dash: o.dashed || undefined, ...caps });
          } else {
            poly(pts, false, null, stroke, o.width, { dash: o.dashed || undefined, ...caps });
          }
        }
        capPrim(false, o.startCap);
        capPrim(true, o.endCap);
      }
      if (o.label?.trim()) {
        const lay = text.layout(o.label, 180, 100000, 14, theme.font('--font-ui'), 400);
        const meas = text.measure(theme.font('--font-ui'), 400);
        const tw = lay.lines.reduce((mm, l) => Math.max(mm, meas(l, 14)), 0);
        const th = lay.height;
        // Copies for the slide layout have no measured size yet.
        labelSizes.set(o, { w: tw + 16, h: th + 8 });
        const lp = labelPosOn(o, flat, get);
        rounded(lp.x - tw / 2 - 8, lp.y - th / 2 - 4, tw + 16, th + 8, 6, solid(theme.color('--surface'), 0.94), solid(stroke.c, stroke.a * 0.35), 1);
        txt({ x: lp.x - tw / 2, y: lp.y - th / 2, w: tw, h: th }, lay.lines, 14, lay.lineHeight, 'center', solid(theme.color('--text')), false, 'ui');
      }
    } else if (o.type === 'pen') {
      if (!(o.width > 0) || o.points.length < 2) continue;
      const c = ink(o.color);
      const stroke = solid(c.c, c.a * (o.highlighter ? theme.num('--highlighter-alpha', 0.38) : 1));
      if (o.points.length === 2) circle(o.x + o.points[0], o.y + o.points[1], o.width / 2, stroke);
      else poly(o.points.flatMap((v, i) => (i % 2 ? v + o.y : v + o.x)), false, null, stroke, o.width);
    } else if (o.type === 'frame') {
      const r = Math.max(0, Math.min(theme.num('--radius-md', 10), o.w / 4, o.h / 4));
      const fill = fillOf(o.fill);
      if (fill) {
        const a = o.fill === 'white' || o.fill.startsWith('#') ? fill.a : theme.num('--frame-fill-alpha', 0.45);
        rounded(o.x, o.y, o.w, o.h, r, solid(fill.c, a));
      }
      const sc = col('--frame-stroke');
      if (sc.a > 0) {
        rounded(o.x, o.y, o.w, o.h, r, null, solid(sc.c, sc.a * 0.35), 3);
        rounded(o.x, o.y, o.w, o.h, r, null, sc, 1);
      }
      if (o.y > area.y) {
        const wrapW = Math.max(112, Math.min(o.w - 8, 312));
        const lay = text.layout(o.title || 'Frame', wrapW, 100000, 21, theme.font('--font-display'), 500);
        const measD = text.measure(theme.font('--font-display'), 500);
        const titleW = lay.lines.reduce((mm, l) => Math.max(mm, measD(l, 21)), 0);
        const tx = o.x + (o.marker ? 28 : 0);
        txt({ x: tx, y: o.y - 7 - lay.lines.length * 22, w: wrapW, h: lay.lines.length * 22 }, lay.lines, 21, 22, 'left', solid(theme.color('--text')), false, 'display');
        if (o.marker) {
          const ix = o.x, iy = o.y - 27;
          const inkM = o.marker === 'check' ? 'green' : o.marker === 'warning' ? 'red' : 'blue';
          const mc = ink(inkM);
          if (o.marker === 'check') {
            circle(ix + 9, iy + 9, 8, null, mc, 1.7);
            poly([ix + 5, iy + 9, ix + 8, iy + 12, ix + 13, iy + 6], false, null, mc, 1.7);
          } else if (o.marker === 'warning') {
            poly([1, 16, 9, 2, 17, 16].flatMap((v, i) => (i % 2 ? v + iy : v + ix)), true, null, mc, 1.7);
          } else {
            poly([ix + 3, iy + 15, ix + 15, iy + 3], false, null, mc, 1.7);
            poly([ix + 4, iy + 3, ix + 15, iy + 3, ix + 15, iy + 14], false, null, mc, 1.7);
          }
          let count = 0;
          for (const n of objs) if (n.type === 'note' && contains(o, n)) count++;
          const cx = tx + titleW * 1.15 + 29;
          rounded(cx - 15, o.y - 28, 30, 20, 5, col('--surface-pressed'));
          const lh = Math.round(12 * 1.3);
          txt({ x: cx - 15, y: o.y - 18 - lh / 2, w: 30, h: lh }, [String(count)], 12, lh, 'center', solid(theme.color('--text-muted')), true, 'ui');
        }
      }
    } else if (o.type === 'image') {
      if (o.src.startsWith('data:image/')) prims.push({ k: 'img', box: { x: o.x, y: o.y, w: o.w, h: o.h }, src: o.src });
      else path({ box: { x: o.x, y: o.y, w: o.w, h: o.h }, prst: 'rect', close: true, fill: col('--surface-hover') });
    } else if (o.type === 'comment') {
      const rgb = o.resolved ? theme.color('--text-faint') : parseInt((o.entries[0]?.color || '#3b82f6').replace('#', ''), 16) || 0x3b82f6;
      path({ box: { x: o.x, y: o.y - 32, w: 32, h: 32 }, prst: 'ellipse', close: true, fill: solid(rgb), stroke: solid(0xffffff), sw: 2 });
      if (o.entries.length) {
        const lh = Math.round(12 * 1.3);
        txt({ x: o.x, y: o.y - 16 - lh / 2, w: 32, h: lh }, [String(o.entries.length)], 12, lh, 'center', solid(0xffffff), true, 'ui');
      }
    } else if (o.type === 'stamp') {
      if (o.emoji) {
        const size = Math.max(8, Math.round(o.h * 0.8));
        txt({ x: o.x, y: o.y, w: o.w, h: o.h }, [o.emoji], size, size, 'center', solid(0xffffff), false, 'ui');
      }
    }
    // Keep a paper, its fold and its editable text together when moved in PowerPoint.
    if ((o.type === 'note' || o.type === 'shape') && prims.length > start + 1) {
      for (let i = start; i < prims.length; i++) prims[i].group = bounds;
    }
    const clip = clips?.get(o.id);
    if (clip) for (let i = start; i < prims.length; i++) prims[i].clip = clip;
  }
  return prims;
}

// ---------- SVG backend (one standalone SVG per slide) ----------

const FONT_FAMILY: Record<string, string> = {
  note: `'Tafel Roboto',Calibri,sans-serif`,
  ui: `Calibri,'Segoe UI',sans-serif`,
  display: `Georgia,'Times New Roman',serif`,
};
const hex6 = (c: number) => '#' + (c & 0xffffff).toString(16).padStart(6, '0');

function ptsPath(pts: number[], close: boolean): string {
  let s = '';
  for (let i = 0; i + 1 < pts.length; i += 2) s += `${i ? 'L' : 'M'}${f3(pts[i])} ${f3(pts[i + 1])}`;
  return close ? s + 'Z' : s;
}

function curvePath(p: number[]): string {
  let s = `M${f3(p[0])} ${f3(p[1])}`;
  for (let j = 2; j + 5 < p.length; j += 6) s += `C${f3(p[j])} ${f3(p[j + 1])} ${f3(p[j + 2])} ${f3(p[j + 3])} ${f3(p[j + 4])} ${f3(p[j + 5])}`;
  return s;
}

/** Standalone SVG of one slide in world coordinates (viewBox = slide area). */
export function primsToSvg(prims: Prim[], area: Rect, bg: Col): string {
  const paintAttrs = (fill?: Col | null, stroke?: Col, sw?: number, dash?: boolean, open = false) => {
    let s = ` fill="${fill ? hex6(fill.c) : 'none'}"`;
    if (fill && fill.a < 1) s += ` fill-opacity="${f3(fill.a)}"`;
    if (stroke) {
      s += ` stroke="${hex6(stroke.c)}" stroke-width="${f3(sw ?? 1)}" stroke-linecap="round" stroke-linejoin="round"`;
      if (stroke.a < 1) s += ` stroke-opacity="${f3(stroke.a)}"`;
      if (dash && sw) s += ` stroke-dasharray="${f3(sw * 3.5)} ${f3(sw * 2.5)}"`;
    }
    if (open && !stroke) s += ' stroke="none"';
    return s;
  };
  const clipIds = new Map<string, string>();
  const clipRects: Rect[][] = [];
  const clipKey = (rs: Rect[]) => rs.map(r => `${r.x},${r.y},${r.w},${r.h}`).join(';');
  for (const p of prims) {
    if (!p.clip) continue;
    const key = clipKey(p.clip);
    if (!clipIds.has(key)) { clipIds.set(key, `cp${clipRects.length}`); clipRects.push(p.clip); }
  }
  let body = `<rect x="${f3(area.x)}" y="${f3(area.y)}" width="${f3(area.w)}" height="${f3(area.h)}" fill="${hex6(bg.c)}"${bg.a < 1 ? ` fill-opacity="${f3(bg.a)}"` : ''}/>`;
  if (clipRects.length) {
    body += `<defs>${clipRects.map((rs, i) => `<clipPath id="cp${i}">${rs.map(r => `<rect x="${f3(r.x)}" y="${f3(r.y)}" width="${f3(r.w)}" height="${f3(r.h)}"/>`).join('')}</clipPath>`).join('')}</defs>`;
  }
  for (const p of prims) {
    if (p.only === 'pptx') continue;
    let el = '';
    if (p.k === 'img') {
      el = `<image xlink:href="${escA(p.src)}" x="${f3(p.box.x)}" y="${f3(p.box.y)}" width="${f3(p.box.w)}" height="${f3(p.box.h)}" preserveAspectRatio="none"/>`;
    } else if (p.k === 'text') {
      const anchor = p.align === 'center' ? 'middle' : p.align === 'right' ? 'end' : 'start';
      const x = p.align === 'center' ? p.box.x + p.box.w / 2 : p.align === 'right' ? p.box.x + p.box.w : p.box.x;
      el = `<text font-family="${FONT_FAMILY[p.font]}" font-size="${f3(p.size)}"${p.bold ? ' font-weight="700"' : ''}${p.spacing ? ` letter-spacing="${f3(p.spacing)}"` : ''} fill="${hex6(p.color.c)}"${p.color.a < 1 ? ` fill-opacity="${f3(p.color.a)}"` : ''} text-anchor="${anchor}">` +
        p.lines.map((l, i) => `<tspan x="${f3(x)}" y="${f3(p.box.y + p.size + i * p.lh)}">${esc(l)}</tspan>`).join('') + '</text>';
    } else if (p.k === 'conn') {
      el = `<path d="M${f3(p.a.x)} ${f3(p.a.y)}L${f3(p.b.x)} ${f3(p.b.y)}"${paintAttrs(null, p.stroke, p.sw, p.dash, true)}/>`;
    } else if (p.prst === 'ellipse') {
      el = `<ellipse cx="${f3(p.box.x + p.box.w / 2)}" cy="${f3(p.box.y + p.box.h / 2)}" rx="${f3(p.box.w / 2)}" ry="${f3(p.box.h / 2)}"${paintAttrs(p.fill, p.stroke, p.sw, p.dash)}/>`;
    } else if (p.prst === 'rect' || p.prst === 'roundRect') {
      const r = p.adj ? (p.adj / 100000) * Math.min(p.box.w, p.box.h) : 0;
      el = `<rect x="${f3(p.box.x)}" y="${f3(p.box.y)}" width="${f3(p.box.w)}" height="${f3(p.box.h)}"${r ? ` rx="${f3(r)}"` : ''}${paintAttrs(p.fill, p.stroke, p.sw, p.dash)}/>`;
    } else if (p.curve) {
      el = `<path d="${curvePath(p.curve)}"${paintAttrs(p.fill, p.stroke, p.sw, p.dash, true)}/>`;
    } else if (p.pts) {
      el = `<path d="${ptsPath(p.pts, p.close)}"${paintAttrs(p.fill, p.stroke, p.sw, p.dash, !p.close)}/>`;
    }
    if (el && p.clip) {
      const id = clipIds.get(clipKey(p.clip))!;
      el = `<g clip-path="url(#${id})">${el}</g>`;
    }
    body += el;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${f3(area.x)} ${f3(area.y)} ${f3(area.w)} ${f3(area.h)}" width="${f3(area.w)}" height="${f3(area.h)}">${body}</svg>`;
}

// ---------- PPTX shape backend ----------

const PPTX_FONT: Record<string, string> = { note: 'Calibri', ui: 'Calibri', display: 'Georgia' };
const rgb6 = (c: number) => (c & 0xffffff).toString(16).padStart(6, '0').toUpperCase();

function solidFill(col: Col | null | undefined): string {
  if (!col) return '<a:noFill/>';
  return `<a:solidFill><a:srgbClr val="${rgb6(col.c)}">${col.a < 1 ? `<a:alpha val="${Math.round(col.a * 100000)}"/>` : ''}</a:srgbClr></a:solidFill>`;
}

function lnXml(stroke: Col | undefined, swEmu: number, dash?: boolean, head?: Cap, tail?: Cap): string {
  if (!stroke) return '<a:ln><a:noFill/></a:ln>';
  const end = (cap: Cap | undefined, tag: string) =>
    cap === 'arrow' ? `<a:${tag} type="triangle" w="med" len="med"/>` : cap === 'dot' ? `<a:${tag} type="oval" w="lg" len="lg"/>` : '';
  return `<a:ln w="${Math.min(20116800, Math.max(1, Math.round(swEmu)))}">${solidFill(stroke)}${dash ? '<a:prstDash val="dash"/>' : ''}${end(head, 'headEnd')}${end(tail, 'tailEnd')}</a:ln>`;
}

const grpSp = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

export function primsToPptxShapes(prims: Prim[], xf: Xf, mediaId: (src: string) => string | null, firstId = 2): string {
  let id = firstId;
  let out = '';
  const X = (wx: number) => Math.round(xf.ox + wx * xf.s);
  const Y = (wy: number) => Math.round(xf.oy + wy * xf.s);
  const W = (v: number) => Math.max(0, Math.round(v * xf.s));
  const xfrm = (b: Rect) => `<a:xfrm><a:off x="${X(b.x)}" y="${Y(b.y)}"/><a:ext cx="${W(b.w)}" cy="${W(b.h)}"/></a:xfrm>`;
  const custGeom = (p: PathPrim) => {
    const bw = Math.max(1, W(p.box.w)), bh = Math.max(1, W(p.box.h));
    const pt = (x: number, y: number, tag?: string) => {
      const point = `<a:pt x="${Math.round((x - p.box.x) * xf.s)}" y="${Math.round((y - p.box.y) * xf.s)}"/>`;
      return tag ? `<${tag}>${point}</${tag}>` : point;
    };
    let path = '';
    if (p.curve) {
      const c = p.curve;
      path = pt(c[0], c[1], 'a:moveTo');
      for (let j = 2; j + 5 < c.length; j += 6) path += `<a:cubicBezTo>${pt(c[j], c[j + 1])}${pt(c[j + 2], c[j + 3])}${pt(c[j + 4], c[j + 5])}</a:cubicBezTo>`;
    } else if (p.pts) {
      const pts = p.pts;
      path = pt(pts[0], pts[1], 'a:moveTo');
      for (let i = 2; i + 1 < pts.length; i += 2) path += pt(pts[i], pts[i + 1], 'a:lnTo');
      if (p.close) path += '<a:close/>';
    }
    return `<a:custGeom><a:pathLst><a:path w="${bw}" h="${bh}">${path}</a:path></a:pathLst></a:custGeom>`;
  };
  const geom = (p: PathPrim) => {
    if (p.prst) return `<a:prstGeom prst="${p.prst}"><a:avLst>${p.adj ? `<a:gd name="adj" fmla="val ${p.adj}"/>` : ''}</a:avLst></a:prstGeom>`;
    return custGeom(p);
  };
  let group: Rect | undefined;
  for (const p of prims) {
    if (p.only === 'svg') continue;
    if (group !== p.group) {
      if (group) out += '</p:grpSp>';
      group = p.group;
      if (group) {
        const pos = `x="${X(group.x)}" y="${Y(group.y)}"`;
        const ext = `cx="${W(group.w)}" cy="${W(group.h)}"`;
        out += `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id++}" name="Tafel"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off ${pos}/><a:ext ${ext}/><a:chOff ${pos}/><a:chExt ${ext}/></a:xfrm></p:grpSpPr>`;
      }
    }
    if (p.k === 'img') {
      const rid = mediaId(p.src);
      if (!rid) continue;
      out += `<p:pic><p:nvPicPr><p:cNvPr id="${id++}" name="Picture"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(p.box)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    } else if (p.k === 'text') {
      const algn = p.align === 'center' ? 'ctr' : p.align === 'right' ? 'r' : 'l';
      const sz = Math.min(400000, Math.max(100, Math.round(p.size * xf.s / 12700 * 100)));
      const paras = p.lines.map(l => l
        ? `<a:p><a:pPr algn="${algn}"/><a:r><a:rPr lang="de-DE" sz="${sz}"${p.bold ? ' b="1"' : ''}>${solidFill(p.color)}<a:latin typeface="${PPTX_FONT[p.font]}"/></a:rPr><a:t>${esc(l)}</a:t></a:r></a:p>`
        : '<a:p/>').join('');
      out += `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="Text"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(p.box)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/>${paras}</p:txBody></p:sp>`;
    } else if (p.k === 'conn') {
      const b: Rect = { x: Math.min(p.a.x, p.b.x), y: Math.min(p.a.y, p.b.y), w: Math.abs(p.b.x - p.a.x), h: Math.abs(p.b.y - p.a.y) };
      const flipH = p.b.x < p.a.x ? ' flipH="1"' : '';
      const flipV = p.b.y < p.a.y ? ' flipV="1"' : '';
      out += `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id++}" name="Connector"/><p:cNvCxnSpPr><a:cxnSpLocks noChangeShapeType="1"/></p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm${flipH}${flipV}><a:off x="${X(b.x)}" y="${Y(b.y)}"/><a:ext cx="${W(b.w)}" cy="${W(b.h)}"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom>${lnXml(p.stroke, p.sw * xf.s, p.dash, p.head, p.tail)}</p:spPr></p:cxnSp>`;
    } else {
      out += `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="Shape"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(p.box)}${geom(p)}${solidFill(p.fill)}${lnXml(p.stroke, (p.sw ?? 0) * xf.s, p.dash, p.head, p.tail)}</p:spPr></p:sp>`;
    }
  }
  return group ? out + '</p:grpSp>' : out;
}

/** Full-slide picture: PNG fallback with the standard asvg:svgBlip extension. */
export function fallbackPicXml(pngRid: string, svgRid: string, cx: number, cy: number, size = { cx, cy }): string {
  return `<p:pic><p:nvPicPr><p:cNvPr id="2" name="Slide image"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${pngRid}"><a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="${svgRid}"/></a:ext></a:extLst></a:blip><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${Math.round((size.cx-cx)/2)}" y="${Math.round((size.cy-cy)/2)}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
}

// ---------- package assembly ----------

export interface PptxSlideIn {
  area: Rect;
  prims: Prim[];
  /** Real rendered PNG of this slide area (fallback for older viewers). */
  png?: Uint8Array;
  bg: Col;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const relXml = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`;
const relsXml = (rels: string[]) => `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`;
const bgXml = (bg: Col) => `<p:bg><p:bgPr>${solidFill(bg)}<a:effectLst/></p:bgPr></p:bg>`;

const THEME = `${XML}<a:theme ${NS} name="tafel"><a:themeElements><a:clrScheme name="tafel">` +
  '<a:dk1><a:srgbClr val="1C303F"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1C303F"/></a:dk2><a:lt2><a:srgbClr val="F0F8FD"/></a:lt2>' +
  '<a:accent1><a:srgbClr val="3C8DB6"/></a:accent1><a:accent2><a:srgbClr val="536C7D"/></a:accent2><a:accent3><a:srgbClr val="F6EE8C"/></a:accent3><a:accent4><a:srgbClr val="F1A7BE"/></a:accent4><a:accent5><a:srgbClr val="57BEA8"/></a:accent5><a:accent6><a:srgbClr val="C4DDF5"/></a:accent6>' +
  '<a:hlink><a:srgbClr val="3C8DB6"/></a:hlink><a:folHlink><a:srgbClr val="536C7D"/></a:folHlink></a:clrScheme>' +
  '<a:fontScheme name="tafel"><a:majorFont><a:latin typeface="Georgia"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>' +
  '<a:fmtScheme name="tafel">' +
  '<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>' +
  '<a:lnStyleLst><a:ln w="9525" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/><a:miter lim="800000"/></a:ln><a:ln w="9525" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/><a:miter lim="800000"/></a:ln><a:ln w="9525" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/><a:miter lim="800000"/></a:ln></a:lnStyleLst>' +
  '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>' +
  '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>' +
  '</a:fmtScheme></a:themeElements></a:theme>';

const MASTER = `${XML}<p:sldMaster ${NS}><p:cSld>${bgXml({ c: 0xffffff, a: 1 })}<p:spTree>${grpSp}</p:spTree></p:cSld>` +
  '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
  '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>';

const LAYOUT = `${XML}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${grpSp}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

/** Builds the complete .pptx (ZIP store). No board/session data beyond slide content. */
export function buildPptx(slides: PptxSlideIn[], size: { cx: number; cy: number }): Uint8Array {
  const enc = new TextEncoder();
  // Embedded board images, deduplicated by source.
  const media = new Map<string, { name: string; bytes: Uint8Array; ext: string }>();
  const mediaOf = (src: string) => {
    let m = media.get(src);
    if (!m) {
      const dec = decodeDataUrl(src);
      if (!dec) return null;
      m = { name: `image${media.size + 1}.${dec.ext}`, bytes: dec.bytes, ext: dec.ext };
      media.set(src, m);
    }
    return m;
  };
  const slideRels: string[] = [];
  const slideXmls: string[] = [];
  slides.forEach((slide, i) => {
    const n = i + 1;
    const pngName = `slide${n}.png`, svgName = `slide${n}.svg`;
    const rels = [
      relXml('rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'),
    ];
    if (slide.png) rels.push(
      relXml('rId2', 'image', `../media/${pngName}`),
      relXml('rId3', 'image', `../media/${svgName}`),
    );
    let nextRid = 4;
    const ridBySrc = new Map<string, string>();
    const mediaId = (src: string) => {
      let rid = ridBySrc.get(src);
      if (!rid) {
        const m = mediaOf(src);
        if (!m) return null;
        rid = `rId${nextRid++}`;
        ridBySrc.set(src, rid);
        rels.push(relXml(rid, 'image', `../media/${m.name}`));
      }
      return rid;
    };
    const xf = fitXf(slide.area, size);
    const shapes = slide.png
      ? fallbackPicXml('rId2', 'rId3', Math.round(slide.area.w * xf.s), Math.round(slide.area.h * xf.s), size)
      : primsToPptxShapes(slide.prims, xf, mediaId);
    slideXmls.push(`${XML}<p:sld ${NS}><p:cSld>${bgXml(slide.bg)}<p:spTree>${grpSp}${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`);
    slideRels.push(relsXml(rels));
  });

  const exts = new Set<string>(['png', 'svg']);
  for (const m of media.values()) exts.add(m.ext);
  const ctDefaults: Record<string, string> = { png: 'image/png', svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif' };
  const overrides = [
    '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>',
    '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>',
    '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>',
    '<Override PartName="/ppt/themes/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>',
    ...slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`),
  ].join('');
  const contentTypes = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    [...exts].map(e => `<Default Extension="${e}" ContentType="${ctDefaults[e] ?? 'image/png'}"/>`).join('') + overrides + '</Types>';

  const presentation = `${XML}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
    `<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${2 + i}"/>`).join('')}</p:sldIdLst>` +
    `<p:sldSz cx="${size.cx}" cy="${size.cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;

  const entries: Array<readonly [string, Uint8Array]> = [
    ['[Content_Types].xml', enc.encode(contentTypes)],
    ['_rels/.rels', enc.encode(relsXml([relXml('rId1', 'officeDocument', 'ppt/presentation.xml')]))],
    ['ppt/presentation.xml', enc.encode(presentation)],
    ['ppt/_rels/presentation.xml.rels', enc.encode(relsXml([
      relXml('rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'),
      ...slides.map((_, i) => relXml(`rId${2 + i}`, 'slide', `slides/slide${i + 1}.xml`)),
    ]))],
    ['ppt/themes/theme1.xml', enc.encode(THEME)],
    ['ppt/slideMasters/slideMaster1.xml', enc.encode(MASTER)],
    ['ppt/slideMasters/_rels/slideMaster1.xml.rels', enc.encode(relsXml([
      relXml('rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'),
      relXml('rId2', 'theme', '../themes/theme1.xml'),
    ]))],
    ['ppt/slideLayouts/slideLayout1.xml', enc.encode(LAYOUT)],
    ['ppt/slideLayouts/_rels/slideLayout1.xml.rels', enc.encode(relsXml([relXml('rId1', 'slideMaster', '../slideMasters/slideMaster1.xml')]))],
  ];
  slides.forEach((slide, i) => {
    const n = i + 1;
    entries.push([`ppt/slides/slide${n}.xml`, enc.encode(slideXmls[i])]);
    entries.push([`ppt/slides/_rels/slide${n}.xml.rels`, enc.encode(slideRels[i])]);
    if (!slide.png) return;
    entries.push([`ppt/media/slide${n}.png`, slide.png]);
    entries.push([`ppt/media/slide${n}.svg`, enc.encode(primsToSvg(slide.prims, slide.area, slide.bg))]);
  });
  for (const m of media.values()) entries.push([`ppt/media/${m.name}`, m.bytes]);
  return zipStore(entries);
}
