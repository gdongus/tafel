import { trimEnds } from '../board/renderer';
// Vector painting of the board for the PDF writer (pdf.ts).
// The writer has already set the transform to world coordinates (y down) and
// clipped to the export area, so everything here uses plain world coordinates.
import type { App } from '../app';
import { labelLayout, layoutText, measurer, NOTE_PAD, noteSpacing, NOTE_WEIGHT } from '../board/text';
import { contains, intersects, labelPosOn, objBounds, polyOf, roundRadius, routedPoints, shapePolygon, shapeTextBox } from '../model/geom';
import type { Cap, CommentObj, Fill, Frame, ImageObj, InkColor, Line, Note, Pen, Rect, Shape, Stamp, TextAlign, TextObj } from '../model/types';
import type { PdfPen } from './pdf';

type Measure = ReturnType<typeof measurer>;

const f = (v: number) => String(Math.round(v * 1000) / 1000);

/** Cubic segments for a circular/elliptical arc from angle a0 to a1 (current point = arc start). */
function arcSegs(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): string {
  const steps = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2)));
  let s = '';
  for (let i = 0; i < steps; i++) {
    const b0 = a0 + (a1 - a0) * i / steps, b1 = a0 + (a1 - a0) * (i + 1) / steps;
    const k = 4 / 3 * Math.tan((b1 - b0) / 4);
    const p3x = cx + rx * Math.cos(b1), p3y = cy + ry * Math.sin(b1);
    s += ` ${f(cx + rx * Math.cos(b0) - k * rx * Math.sin(b0))} ${f(cy + ry * Math.sin(b0) + k * ry * Math.cos(b0))}` +
      ` ${f(p3x + k * rx * Math.sin(b1))} ${f(p3y - k * ry * Math.cos(b1))} ${f(p3x)} ${f(p3y)} c`;
  }
  return s;
}

function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  return `${f(cx + rx)} ${f(cy)} m${arcSegs(cx, cy, rx, ry, 0, Math.PI * 2)} h`;
}

function circlePath(cx: number, cy: number, r: number): string {
  return r > 0 ? ellipsePath(cx, cy, r, r) : '';
}

function roundedRectPath(x: number, y: number, w: number, h: number, r: number, fold = 0): string {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!r && !fold) return `${x} ${y} ${w} ${h} re`;
  const corner = (cx: number, cy: number, i: number) => arcSegs(cx, cy, r, r, i * Math.PI / 2, (i + 1) * Math.PI / 2);
  const right = x + w, bottom = y + h;
  const edge = fold ? `${right} ${bottom - fold * .72} l ${right - fold} ${bottom} l`
    : `${right} ${bottom - r} l` + corner(right - r, bottom - r, 0);
  return `${x + r} ${y} m ${right - r} ${y} l${corner(right - r, y + r, -1)} ${edge} ` +
    `${x + r} ${bottom} l${corner(x + r, bottom - r, 1)} ${x} ${y + r} l${corner(x + r, y + r, 2)} h`;
}

function polyPath(pts: number[], close: boolean, ox = 0, oy = 0): string {
  let s = '';
  for (let i = 0; i + 1 < pts.length; i += 2) s += `${f(pts[i] + ox)} ${f(pts[i + 1] + oy)} ${i ? 'l' : 'm'} `;
  return close ? s + 'h' : s;
}

const widest = (lines: string[], measure: Measure, size: number) => lines.reduce((m, l) => Math.max(m, measure(l, size)), 0);

export function paint(app: App, area: Rect, only: Set<string> | null, pen: PdfPen, clips?: Map<string, Rect[]> | null): void {
  const { board, theme } = app;
  const get = (id: string) => board.get(id);
  const inkRgba = (c: InkColor) => theme.rgba('--ink-' + c);
  const fillOf = (fill: Fill) => fill === 'none' ? null : theme.rgba(fill === 'white' ? '--shape-fill' : '--note-' + fill);

  /** Set line width/cap/join, then stroke the path. The caller sets the stroke color first. */
  const stroke = (path: string, width: number, cap: number, join: number) => pen.raw(`${f(width)} w ${cap} J ${join} j ${path} S`);

  /** Draw laid-out lines left-aligned into the pen at the given box/align (fill color already set). */
  function textBlock(lines: string[], size: number, lineHeight: number, measure: Measure, boxX: number, boxW: number, topY: number, align: TextAlign, bold: boolean): void {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const w = measure(line, size);
      if (!(w > 0)) continue;
      const x = align === 'right' ? boxX + boxW - w : align === 'center' ? boxX + (boxW - w) / 2 : boxX;
      pen.text(line, x, topY + i * lineHeight, size, w, bold);
    }
  }

  /** Centered single-line label (badges): cx/cy = meeting point of the text box. */
  function centeredText(text: string, cx: number, cy: number, size: number, measure: Measure, bold: boolean): void {
    const w = measure(text, size);
    if (w > 0) pen.text(text, cx - w / 2, cy - Math.round(size * 1.3) / 2, size, w, bold);
  }

  // ---------- objects ----------

  function drawNote(o: Note): void {
    const r = Math.min(theme.num('--radius-note', 4), o.w / 2, o.h / 2);
    const fold = Math.min(o.w, o.h) / 10;
    const fill = theme.rgba('--note-' + o.color);
    pen.color(fill.color, fill.alpha);
    pen.raw(roundedRectPath(o.x, o.y, o.w, o.h, r, fold >= 2 ? fold : 0) + ' f');
    if (fold >= 2) {
      const fx = o.x + o.w - fold, fy = o.y + o.h - fold * .72;
      pen.color(0x28251c, .12);
      pen.raw(polyPath([fx, o.y + o.h, fx + fold * .3, fy, o.x + o.w, fy], true) + ' f');
    }
    const family = theme.font('--font-note');
    const boxW = Math.max(o.w - NOTE_PAD * 2, 4), boxH = Math.max(o.h - NOTE_PAD * 2, 4);
    const sp = noteSpacing(o.text);
    const lay = layoutText(o.text, boxW, boxH, o.fontSize, family, NOTE_WEIGHT, true, sp);
    const top = o.align === 'left' ? o.y + NOTE_PAD : o.y + Math.max(NOTE_PAD, (o.h - lay.height) / 2);
    pen.color(theme.color(theme.paperText(o.color)));
    textBlock(lay.lines, lay.fontSize, lay.lineHeight, measurer(family, NOTE_WEIGHT, sp), o.x + NOTE_PAD, boxW, top, o.align, false);
    if (o.votes?.length) {
      const cx = o.x + o.w - 6, cy = o.y + 6;
      const acc = theme.rgba('--accent');
      pen.color(acc.color, acc.alpha);
      pen.raw(circlePath(cx, cy, 13) + ' f');
      pen.color(theme.color('--accent-contrast'));
      centeredText(String(o.votes.length), cx, cy, 13, measurer(theme.font('--font-ui'), 700), true);
    }
  }

  function drawText(o: TextObj): void {
    const family = theme.font(o.heading ? '--font-display' : '--font-ui');
    const weight = o.bold ? 700 : 400;
    const lay = layoutText(o.text || ' ', Math.max(o.w, 4), 100000, o.fontSize, family, weight);
    const c = inkRgba(o.color);
    pen.color(c.color, c.alpha);
    textBlock(lay.lines, lay.fontSize, lay.lineHeight, measurer(family, weight), o.x, o.w, o.y, o.align, o.bold);
  }

  function drawShape(o: Shape): void {
    let path: string;
    if (o.kind === 'ellipse') path = ellipsePath(o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2);
    else if (o.kind === 'round') path = roundedRectPath(o.x, o.y, o.w, o.h, roundRadius(o));
    else if (o.kind === 'rect') path = `${f(o.x)} ${f(o.y)} ${f(o.w)} ${f(o.h)} re`;
    else {
      const poly = shapePolygon(o.kind, o.w, o.h);
      path = poly ? polyPath(poly, true, o.x, o.y) : roundedRectPath(o.x, o.y, o.w, o.h, 0);
    }
    const fill = fillOf(o.fill);
    const hasStroke = o.strokeWidth > 0;
    if (fill) pen.color(fill.color, fill.alpha);
    if (hasStroke) {
      const c = inkRgba(o.stroke);
      pen.color(c.color, c.alpha, true);
    }
    if (fill && hasStroke) pen.raw(`${f(o.strokeWidth)} w 0 J 1 j ${path} B`);
    else if (fill) pen.raw(path + ' f');
    else if (hasStroke) stroke(path, o.strokeWidth, 0, 1);
    if (o.text) {
      const box = shapeTextBox(o.kind, o.w, o.h);
      const family = theme.font('--font-note');
      const sp = noteSpacing(o.text);
      const lay = layoutText(o.text, Math.max(box.w, 4), Math.max(box.h, 4), o.fontSize, family, NOTE_WEIGHT, false, sp);
      const color = o.fill === 'none' || o.fill === 'white' ? theme.color('--text') : theme.color(theme.paperText(o.fill));
      pen.color(color);
      textBlock(lay.lines, lay.fontSize, lay.lineHeight, measurer(family, NOTE_WEIGHT, sp), o.x + box.x, box.w, o.y + box.y + Math.max(0, (box.h - lay.height) / 2), 'center', false);
    }
  }

  /** Cubic chain as a PDF path, with both ends pulled toward their control points by the trim amounts. */
  function curvePath(raw: number[], trimStart: number, trimEnd: number): string | null {
    if (raw.length < 8 || (raw.length - 2) % 6 !== 0 || !raw.every(Number.isFinite)) return null;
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
    let s = `${f(p[0])} ${f(p[1])} m`;
    for (let j = 2; j < p.length; j += 6) s += ' ' + p.slice(j, j + 6).map(f).join(' ') + ' c';
    return s;
  }

  function drawLine(o: Line): void {
    const { color, alpha } = inkRgba(o.color);
    const flat = polyOf(o, get);
    const trimStart = o.startCap === 'arrow' ? o.width * 1.6 : 0;
    const trimEnd = o.endCap === 'arrow' ? o.width * 1.6 : 0;
    if (flat.length >= 4 && o.width > 0) {
      const trimmed = trimEnds(flat, trimStart, trimEnd);
      const path = o.style === 'curve' ? curvePath(routedPoints(o, get), trimStart, trimEnd) ?? polyPath(trimmed, false) : polyPath(trimmed, false);
      pen.color(color, alpha, true);
      pen.raw(`${f(o.width)} w 1 J 1 j${o.dashed ? ` [${f(o.width * 3.5)} ${f(o.width * 2.5)}] 0 d` : ''} ${path} S`);
      if (o.dashed) pen.raw('[] 0 d');
      const cap = (atEnd: boolean, kind: Cap) => {
        if (kind === 'none') return;
        const n = flat.length;
        const tip = atEnd ? n - 2 : 0;
        const tx = flat[tip], ty = flat[tip + 1];
        if (kind === 'dot') {
          pen.color(color, alpha);
          pen.raw(circlePath(tx, ty, o.width * 1.8) + ' f');
          return;
        }
        const step = atEnd ? -2 : 2;
        let i = tip + step;
        while (i >= 0 && i < n && Math.hypot(flat[i] - tx, flat[i + 1] - ty) < 1e-8) i += step;
        if (i < 0 || i >= n) return;
        const ang = Math.atan2(ty - flat[i + 1], tx - flat[i]);
        const len = 7 + o.width * 2.6, spread = 0.46;
        pen.color(color, alpha, true);
        pen.raw(`${f(o.width)} w 1 J 1 j ${f(tx - Math.cos(ang - spread) * len)} ${f(ty - Math.sin(ang - spread) * len)} m ${f(tx)} ${f(ty)} l ${f(tx - Math.cos(ang + spread) * len)} ${f(ty - Math.sin(ang + spread) * len)} l S`);
      };
      cap(false, o.startCap);
      cap(true, o.endCap);
    }
    if (o.label?.trim()) {
      const lp = labelPosOn(o, flat, get);
      const lay = labelLayout(o.label, theme);
      const measure = measurer(theme.font('--font-ui'), 400);
      const tw = widest(lay.lines, measure, 14), th = lay.height;
      pen.color(theme.color('--surface'), 0.94);
      pen.color(color, 0.35, true);
      pen.raw(`1 w 0 J 0 j ${roundedRectPath(lp.x - tw / 2 - 8, lp.y - th / 2 - 4, tw + 16, th + 8, 6)} B`);
      pen.color(theme.color('--text'));
      textBlock(lay.lines, 14, lay.lineHeight, measure, lp.x - tw / 2, tw, lp.y - th / 2, 'center', false);
    }
  }

  function drawPen(o: Pen): void {
    if (!(o.width > 0) || o.points.length < 2) return;
    const c = inkRgba(o.color);
    const alpha = c.alpha * (o.highlighter ? theme.num('--highlighter-alpha', 0.38) : 1);
    if (o.points.length === 2) {
      pen.color(c.color, alpha);
      pen.raw(circlePath(o.x + o.points[0], o.y + o.points[1], o.width / 2) + ' f');
      return;
    }
    pen.color(c.color, alpha, true);
    stroke(polyPath(o.points, false, o.x, o.y), o.width, 1, 1);
  }

  function drawFrame(o: Frame): void {
    const r = Math.max(0, Math.min(theme.num('--radius-md', 10), o.w / 4, o.h / 4));
    const path = roundedRectPath(o.x, o.y, o.w, o.h, r);
    const fill = fillOf(o.fill);
    if (fill) {
      const a = o.fill === 'white' || o.fill.startsWith('#') ? fill.alpha : theme.num('--frame-fill-alpha', 0.45);
      pen.color(fill.color, a);
      pen.raw(path + ' f');
    }
    const strokeColor = theme.rgba('--frame-stroke');
    if (strokeColor.alpha > 0) {
      pen.color(strokeColor.color, strokeColor.alpha * 0.35, true);
      stroke(path, 3, 0, 0);
      pen.color(strokeColor.color, strokeColor.alpha, true);
      stroke(path, 1, 0, 0);
    }
    if (o.y <= area.y) return;
    const family = theme.font('--font-display');
    const wrapW = Math.max(112, Math.min(o.w - 8, 312));
    const lay = layoutText(o.title || 'Frame', wrapW, 100000, 21, family, 500);
    const measure = measurer(family, 500);
    const titleW = widest(lay.lines, measure, 21);
    const tx = o.x + (o.marker ? 28 : 0);
    pen.color(theme.color('--text'));
    textBlock(lay.lines, 21, 22, measure, tx, wrapW, o.y - 7 - lay.lines.length * 22, 'left', false);
    if (o.marker) {
      const ix = o.x, iy = o.y - 27;
      let icon = '';
      if (o.marker === 'check') icon = `${circlePath(ix + 9, iy + 9, 8)} ${f(ix + 5)} ${f(iy + 9)} m ${f(ix + 8)} ${f(iy + 12)} l ${f(ix + 13)} ${f(iy + 6)} l`;
      else if (o.marker === 'warning') icon = polyPath([1, 16, 9, 2, 17, 16], true, ix, iy);
      else icon = `${f(ix + 3)} ${f(iy + 15)} m ${f(ix + 15)} ${f(iy + 3)} l ${f(ix + 4)} ${f(iy + 3)} m ${f(ix + 15)} ${f(iy + 3)} l ${f(ix + 15)} ${f(iy + 14)} l`;
      const ink: InkColor = o.marker === 'check' ? 'green' : o.marker === 'warning' ? 'red' : 'blue';
      pen.color(theme.color('--ink-' + ink), 1, true);
      stroke(icon, 1.7, 1, 1);
      let count = 0;
      for (const n of board.all()) if (n.type === 'note' && contains(o, n)) count++;
      const labelCx = tx + titleW + 24;
      const pressed = theme.rgba('--surface-pressed');
      pen.color(pressed.color, pressed.alpha);
      pen.raw(roundedRectPath(labelCx - 15, o.y - 28, 30, 20, 5) + ' f');
      pen.color(theme.color('--text-muted'));
      centeredText(String(count), labelCx, o.y - 18, 12, measurer(theme.font('--font-ui'), 600), true);
    }
  }

  function drawImage(o: ImageObj): void {
    if (!o.src.startsWith('data:image/') && !o.src.startsWith('blob:')) {
      const hov = theme.rgba('--surface-hover');
      pen.color(hov.color, hov.alpha);
      pen.raw(`${f(o.x)} ${f(o.y)} ${f(o.w)} ${f(o.h)} re f`);
      return;
    }
    pen.image(o.src, o.x, o.y, o.w, o.h);
  }

  function drawComment(o: CommentObj): void {
    const rgb = o.resolved ? theme.color('--text-faint') : parseInt((o.entries[0]?.color || '#3b82f6').replace('#', ''), 16) || 0x3b82f6;
    const path = `${f(o.x)} ${f(o.y)} m ${f(o.x)} ${f(o.y - 16)} l${arcSegs(o.x + 16, o.y - 16, 16, 16, Math.PI, Math.PI * 2.5)} h`;
    pen.color(rgb, 1);
    pen.color(0xffffff, 1, true);
    pen.raw(`2 w 0 J 0 j ${path} B`);
    if (o.entries.length) {
      pen.color(0xffffff);
      centeredText(String(o.entries.length), o.x + 16, o.y - 16, 12, measurer(theme.font('--font-ui'), 700), true);
    }
  }

  function drawStamp(o: Stamp): void {
    if (o.emoji) {
      pen.color(0xffffff);
      pen.emoji(o.emoji, o.x, o.y, o.w, o.h);
    }
  }

  // board.all() is frames first, then ascending z: the renderer's layer order.
  for (const o of board.all()) {
    if (only && !only.has(o.id)) continue;
    const bounds = o.type === 'comment' ? { x: o.x, y: o.y - 32, w: 32, h: 32 } : objBounds(o, get);
    if (!intersects(bounds, area)) continue;
    pen.raw('q');
    const clip = clips?.get(o.id);
    if (clip) pen.raw(clip.map(r => `${f(r.x)} ${f(r.y)} ${f(r.w)} ${f(r.h)} re`).join(' ') + ' W n');
    switch (o.type) {
      case 'note': drawNote(o); break;
      case 'text': drawText(o); break;
      case 'shape': drawShape(o); break;
      case 'line': drawLine(o); break;
      case 'pen': drawPen(o); break;
      case 'frame': drawFrame(o); break;
      case 'image': drawImage(o); break;
      case 'comment': drawComment(o); break;
      case 'stamp': drawStamp(o); break;
    }
    pen.raw('Q');
  }
}
