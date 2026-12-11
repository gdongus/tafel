import type { SnapResult } from '../model/geom';
import type { Rect } from '../model/types';

interface Guide {
  vertical: boolean;
  at: number;
  start: number;
  end: number;
  centered?: boolean;
  spacing?: boolean;
}

interface Fade extends Guide {
  active: boolean;
  since: number;
  from: number;
}

function opacity(line: Fade, now: number): number {
  const elapsed = now - line.since;
  return line.active ? Math.min(1, line.from + elapsed / 90) : Math.max(0, line.from - elapsed / 130);
}

/** Die Achse bleibt beim Ziehen dieselbe, auch wenn ihre Enden wandern. */
export class Guides {
  private lines: Fade[] = [];

  update(now: number, snap?: SnapResult['guides']): void {
    const next: Guide[] = [];
    if (snap) {
      const centerX = snap.v.some(v => v.centered);
      const centerY = snap.h.some(h => h.centered);
      for (const v of snap.v) {
        if (centerX && !v.centered && !v.spacing) continue;
        next.push({ vertical: true, at: v.x, start: v.y0, end: v.y1, centered: v.centered, spacing: v.spacing });
      }
      for (const h of snap.h) {
        if (centerY && !h.centered && !h.spacing) continue;
        next.push({ vertical: false, at: h.y, start: h.x0, end: h.x1, centered: h.centered, spacing: h.spacing });
      }
    }
    for (const line of this.lines) {
      const match = next.findIndex(g => g.vertical === line.vertical && g.spacing === line.spacing && (g.spacing || g.at === line.at));
      const active = match >= 0;
      if (active) Object.assign(line, next.splice(match, 1)[0]);
      if (active !== line.active) {
        line.from = opacity(line, now);
        line.since = now;
        line.active = active;
      }
    }
    for (const g of next) this.lines.push({ ...g, active: true, since: now, from: 0 });
  }

  draw(now: number, reduced: boolean, paint: (line: Guide, alpha: number) => void): boolean {
    let animating = false;
    this.lines = this.lines.filter(line => {
      const alpha = reduced ? Number(line.active) : opacity(line, now);
      if (alpha !== Number(line.active)) animating = true;
      if (alpha > 0) paint(line, alpha);
      return line.active || alpha > 0;
    });
    return animating;
  }
}

/** Sichtbare Abschnitte in Weltkoordinaten, auch bei überlappenden Hindernissen. */
export function gaps({ vertical, at, start, end }: Guide, objects: Rect[], pad: number): number[][] {
  const cuts: number[][] = [];
  for (const o of objects) {
    const edge = vertical ? o.x : o.y;
    if (at < edge - pad || at > edge + (vertical ? o.w : o.h) + pad) continue;
    const low = vertical ? o.y : o.x;
    const high = low + (vertical ? o.h : o.w);
    if (high + pad > start && low - pad < end) cuts.push([low - pad, high + pad]);
  }
  cuts.sort((a, b) => a[0] - b[0]);
  const result = [];
  for (const [low, high] of cuts) {
    if (low > start) result.push([start, low]);
    start = Math.max(start, high);
  }
  if (start < end) result.push([start, end]);
  return result;
}
