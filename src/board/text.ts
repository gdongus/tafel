import { labelSizes, textRects } from '../model/geom';
import type { Obj, Rect, TextObj } from '../model/types';
import type { Theme } from './theme';
import { CanvasTextMetrics } from 'pixi.js';
import { autoFontMax, fitFontSize, LINE_HEIGHT, wrap, type Measure } from '../model/textfit';

export const NOTE_PAD = 13;
/** Variante G: nur Notizen und Formen – Gewicht 350, Laufweite -0.4px in Board-Einheiten. */
export const NOTE_WEIGHT = 350;
export const NOTE_SPACING = -0.4;

/** Joined scripts break apart when graphemes are drawn separately with letter spacing. */
export function noteSpacing(text: string): number {
  return /[\u0590-\u109f\u1780-\u18af\ufb1d-\ufdff\ufe70-\ufefc]/.test(text) ? 0 : NOTE_SPACING;
}

let ctx: CanvasRenderingContext2D | null = null;
const widthCache = new Map<string, number>();

/** Misst Textbreiten mit Canvas 2D; Ergebnisse werden zwischengespeichert. */
export function measurer(family: string, weight = 500, letterSpacing = 0): Measure {
  return (text, size) => {
    const key = `${weight}|${size}|${family}|${letterSpacing}|${text}`;
    let w = widthCache.get(key);
    if (w === undefined) {
      if (!ctx) ctx = document.createElement('canvas').getContext('2d')!;
      ctx.font = `${weight} ${size}px ${family}`;
      w = ctx.measureText(text).width;
      // Pixi setzt den Abstand zwischen Graphemen, auch bei kombinierten Zeichen und Emoji.
      if (letterSpacing && w > 0) {
        const count = /[^\x00-\xff]/.test(text) ? CanvasTextMetrics.graphemeSegmenter(text).length : text.length;
        w += (count - 1) * letterSpacing;
      }
      if (widthCache.size > 50_000) widthCache.clear();
      widthCache.set(key, w);
    }
    return w;
  };
}

export interface Layout {
  lines: string[];
  fontSize: number;
  lineHeight: number;
  height: number;
  /** Höhe oder eine Zeile passt nicht in die Box (auch bei Autogröße am Minimum). */
  clipped?: boolean;
}

/** Ob Höhe oder Zeilenbreite die Box überschreiten. */
export function textClipped(lines: string[], height: number, boxW: number, boxH: number, measure: Measure, fontSize: number): boolean {
  return height > boxH || lines.some(l => l && measure(l, fontSize) > boxW + 0.5);
}

const layoutCache = new Map<string, Layout>();

/**
 * Zieht das letzte Wort der vorletzten Zeile zur letzten Zeile herunter, wenn
 * diese nur ein Wort enthält (verwaistes Wort). Die Zeilenzahl bleibt gleich,
 * daher ändern sich Höhe und Autofit-Schriftgröße nicht. Bei zeichenweise
 * getrennten Wörtern (kein Leerzeichen in der Quelle) wird nichts verschoben.
 */
export function avoidWidow(lines: string[], source: string, fontSize: number, maxWidth: number, measure: Measure): string[] {
  if (lines.length < 2) return lines;
  const last = lines.at(-1)!;
  const prev = lines.at(-2)!;
  if (!/^\S+$/.test(last)) return lines;
  const pair = prev.match(/^(.+\S|\S)\s+(\S+)$/);
  if (!pair) return lines;
  const nextLast = pair[2] + ' ' + last;
  if (!source.trimEnd().endsWith(nextLast) || measure(nextLast, fontSize) > Math.min(maxWidth, measure(prev, fontSize))) return lines;
  return [...lines.slice(0, -2), pair[1], nextLast];
}

/** Bricht Text für eine Box um; fontSize 0 = automatisch passend. */
export function layoutText(text: string, boxW: number, boxH: number, fontSize: number, family: string, weight = 500, balance = false, letterSpacing = 0): Layout {
  const key = `${text}|${boxW}|${boxH}|${fontSize}|${family}|${weight}|${balance}|${letterSpacing}`;
  const hit = layoutCache.get(key);
  if (hit) return hit;
  const m = measurer(family, weight, letterSpacing);
  const size = fontSize > 0 ? fontSize : fitFontSize(text, boxW, boxH, m, 8, autoFontMax(boxW, boxH), false);
  const lines = balance ? [] : wrap(text, size, boxW, m);
  if (balance) {
    // Absatzweise umbrechen, damit avoidWidow keine Zeile über einen manuellen Umbruch verschiebt.
    for (const para of text.split('\n')) lines.push(...avoidWidow(wrap(para, size, boxW, m), para, size, boxW, m));
  }
  const lineHeight = Math.round(size * LINE_HEIGHT);
  const height = lines.length * lineHeight;
  const res = { lines, fontSize: size, lineHeight, height, clipped: textClipped(lines, height, boxW, boxH, m, size) };
  if (layoutCache.size > 5_000) layoutCache.clear();
  layoutCache.set(key, res);
  return res;
}

export function textHeight(o: TextObj, theme: Theme): number {
  return layoutText(o.text || ' ', o.w, 100000, o.fontSize, theme.font(o.heading ? '--font-display' : '--font-ui'), o.bold ? 700 : 400).height;
}

export function labelLayout(text: string, theme: Theme): Layout {
  return layoutText(text, 180, 100000, 14, theme.font('--font-ui'), 400);
}

/** Visible text rectangle: widest measured line (+4 wide), real height, placed by alignment. */
export function visibleTextRect(o: TextObj, lay: Layout, measure: Measure): Rect {
  const w = lay.lines.reduce((m, l) => Math.max(m, measure(l, lay.fontSize)), 0) + 4;
  const x = o.align === 'right' ? o.x + o.w - w : o.align === 'center' ? o.x + (o.w - w) / 2 : o.x;
  return { x, y: o.y, w, h: lay.height };
}

// Measure connector labels without writing back into Yjs.
export function layoutObject(o: Obj, theme: Theme): Obj {
  if (o.type === 'line' && o.label) {
    const { lines, height } = labelLayout(o.label, theme);
    const measure = measurer(theme.font('--font-ui'), 400);
    labelSizes.set(o, { w: lines.reduce((w, l) => Math.max(w, measure(l, 14)), 0) + 16, h: height + 8 });
  }
  if (o.type === 'text') {
    if (!o.text?.trim()) textRects.delete(o);
    else {
      const family = theme.font(o.heading ? '--font-display' : '--font-ui');
      const weight = o.bold ? 700 : 400;
      const lay = layoutText(o.text, Math.max(o.w, 4), 100000, o.fontSize, family, weight);
      textRects.set(o, visibleTextRect(o, lay, measurer(family, weight)));
    }
  }
  return o;
}
