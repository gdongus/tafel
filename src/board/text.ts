import { CanvasTextMetrics } from 'pixi.js';
import { autoFontMax, fitFontSize, LINE_HEIGHT, wrap, type Measure } from '../model/textfit';

export const NOTE_PAD = 13;
/** Variante G: nur Notizen und Formen – Gewicht 350, Laufweite -0.4px in Board-Einheiten. */
export const NOTE_WEIGHT = 350;
export const NOTE_SPACING = -0.4;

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
  const key = `${text}|${boxW | 0}|${boxH | 0}|${fontSize}|${family}|${weight}|${balance}|${letterSpacing}`;
  const hit = layoutCache.get(key);
  if (hit) return hit;
  const m = measurer(family, weight, letterSpacing);
  const size = fontSize > 0 ? fontSize : fitFontSize(text, boxW, boxH, m, 8, autoFontMax(boxW, boxH));
  const lines = balance ? [] : wrap(text, size, boxW, m);
  if (balance) {
    // Absatzweise umbrechen, damit avoidWidow keine Zeile über einen manuellen Umbruch verschiebt.
    for (const para of text.split('\n')) lines.push(...avoidWidow(wrap(para, size, boxW, m), para, size, boxW, m));
  }
  const lineHeight = Math.round(size * LINE_HEIGHT);
  const res = { lines, fontSize: size, lineHeight, height: lines.length * lineHeight };
  if (layoutCache.size > 5_000) layoutCache.clear();
  layoutCache.set(key, res);
  return res;
}
