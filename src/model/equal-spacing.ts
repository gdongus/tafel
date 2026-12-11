import type { Rect } from './types';

/**
 * Prüft, ob `moving` zwischen dem nächsten Nachbarn davor und dahinter in
 * der Bewegungsachse so sitzt, dass beide Abstände gleich werden können.
 * `vertical = false` bewegt horizontal (Nachbarn links/rechts), sonst vertikal
 * (oben/unten). Für `vertical` ist `delta` eine y-Verschiebung.
 *
 * Rückgabe: `delta` = nötige Verschiebung auf der Bewegungsachse, `before` =
 * Kante des hinteren Nachbarn zur Mitte hin, `after` = Kante des vorderen
 * Nachbarn zur Mitte hin, `at` = Mitte der gemeinsamen Querüberlappung aller drei.
 */
export function equalSpacing(
  moving: Rect,
  others: Rect[],
  threshold: number,
  vertical: boolean,
): { delta: number; before: number; after: number; at: number } | null {
  const mStart = vertical ? moving.y : moving.x;
  const mSize = vertical ? moving.h : moving.w;
  const mEnd = mStart + mSize;
  const mCrossStart = vertical ? moving.x : moving.y;
  const mCrossEnd = mCrossStart + (vertical ? moving.w : moving.h);

  // Nächste Nachbarn je Seite in einem Durchlauf: davor = größtes Ende <= mStart,
  // dahinter = kleinstes Start >= mEnd. Nur Rechtecke mit Querüberlappung zu
  // `moving` zählen (positive Länge); auf der Bewegungsachse überlappende fallen raus.
  let beforeRect: Rect | null = null;
  let afterRect: Rect | null = null;
  let before = -Infinity;
  let after = Infinity;
  for (const r of others) {
    const crossStart = vertical ? r.x : r.y;
    const crossEnd = crossStart + (vertical ? r.w : r.h);
    if (Math.min(mCrossEnd, crossEnd) <= Math.max(mCrossStart, crossStart)) continue;
    const start = vertical ? r.y : r.x;
    const end = start + (vertical ? r.h : r.w);
    if (end <= mStart) {
      if (end > before) {
        before = end;
        beforeRect = r;
      }
    } else if (start >= mEnd) {
      if (start < after) {
        after = start;
        afterRect = r;
      }
    }
  }
  if (!beforeRect || !afterRect) return null;

  // Gemeinsame Querüberlappung aller drei Rechtecke muss positiv sein.
  const beforeCrossStart = vertical ? beforeRect.x : beforeRect.y;
  const beforeCrossEnd = beforeCrossStart + (vertical ? beforeRect.w : beforeRect.h);
  const afterCrossStart = vertical ? afterRect.x : afterRect.y;
  const afterCrossEnd = afterCrossStart + (vertical ? afterRect.w : afterRect.h);
  const commonStart = Math.max(mCrossStart, beforeCrossStart, afterCrossStart);
  const commonEnd = Math.min(mCrossEnd, beforeCrossEnd, afterCrossEnd);
  if (commonEnd <= commonStart) return null;

  // Zentriert zwischen `before` und `after` sind beide Abstände genau `gap`.
  const gap = (after - before - mSize) / 2;
  if (gap <= 0) return null;
  const delta = (before + after - mSize) / 2 - mStart;
  if (Math.abs(delta) > threshold) return null;
  return { delta, before, after, at: (commonStart + commonEnd) / 2 };
}
