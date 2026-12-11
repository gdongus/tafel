import { autoFontMax, fitFontSize, LINE_HEIGHT, wrap, type Measure } from '../model/textfit';

let ctx: CanvasRenderingContext2D | null = null;
const widthCache = new Map<string, number>();

/** Misst Textbreiten mit Canvas 2D; Ergebnisse werden zwischengespeichert. */
export function measurer(family: string, weight = 500): Measure {
  return (text, size) => {
    const key = `${weight}|${size}|${family}|${text}`;
    let w = widthCache.get(key);
    if (w === undefined) {
      if (!ctx) ctx = document.createElement('canvas').getContext('2d')!;
      ctx.font = `${weight} ${size}px ${family}`;
      w = ctx.measureText(text).width;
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

/** Bricht Text für eine Box um; fontSize 0 = automatisch passend. */
export function layoutText(text: string, boxW: number, boxH: number, fontSize: number, family: string, weight = 500): Layout {
  const key = `${text}|${boxW | 0}|${boxH | 0}|${fontSize}|${family}|${weight}`;
  const hit = layoutCache.get(key);
  if (hit) return hit;
  const m = measurer(family, weight);
  const size = fontSize > 0 ? fontSize : fitFontSize(text, boxW, boxH, m, 8, autoFontMax(boxW, boxH));
  const lines = text ? wrap(text, size, boxW, m) : [''];
  const lineHeight = Math.round(size * LINE_HEIGHT);
  const res = { lines, fontSize: size, lineHeight, height: lines.length * lineHeight };
  if (layoutCache.size > 5_000) layoutCache.clear();
  layoutCache.set(key, res);
  return res;
}
