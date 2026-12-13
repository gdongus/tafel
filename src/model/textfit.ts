/** Breite eines Textes bei gegebener Schriftgröße (in px). */
export type Measure = (text: string, fontSize: number) => number;

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Bricht Text in Zeilen um, die höchstens `maxWidth` breit sind. */
export function wrap(text: string, fontSize: number, maxWidth: number, measure: Measure): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/(\s+)/).filter(w => w.length);
    let line = '';
    for (const word of words) {
      const candidate = line + word;
      if (measure(candidate.trimEnd(), fontSize) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line.trim()) lines.push(line.trimEnd());
      line = word.trimStart();
      // Einzelnes Wort länger als die Zeile: zeichenweise umbrechen.
      if (measure(line, fontSize) > maxWidth) {
        const parts = graphemes.segment(line);
        line = '';
        for (const { segment } of parts) {
          if (line && measure(line + segment, fontSize) > maxWidth) {
            lines.push(line);
            line = '';
          }
          line += segment;
        }
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

export const LINE_HEIGHT = 1.3;

/**
 * Obergrenze der automatischen Schriftgröße: etwa ein Fünftel der Textbox (Standardnotiz: 21),
 * damit kurze Texte nicht die ganze Notiz füllen; große Notizen bekommen weiter große Schrift.
 */
export function autoFontMax(boxW: number, boxH: number): number {
  return Math.max(12, Math.min(96, Math.round(Math.min(boxW, boxH) / 4.5)));
}

/**
 * Größte Schriftgröße (zwischen min und max), bei der der Text in die Box passt.
 * So bleiben kurze Notizen groß und lange werden automatisch kleiner gesetzt.
 */
export function fitFontSize(text: string, boxW: number, boxH: number, measure: Measure, min = 8, max = 48, preferWords = true): number {
  if (!text.trim()) return Math.min(max, Math.max(min, Math.round(boxH / 7)));
  const words = text.split(/\s+/).filter(Boolean);
  const fits = (size: number, wholeWords: boolean) => {
    if (wholeWords && !words.every(w => measure(w, size) <= boxW)) return false;
    const lines = wrap(text, size, boxW, measure);
    // A soft break must not strand closing punctuation on a line of its own.
    if (lines.some(l => /^[?!.,:;…]+$/.test(l) && !text.split('\n').includes(l))) return false;
    return lines.length * Math.round(size * LINE_HEIGHT) <= boxH && lines.every(l => measure(l, size) <= boxW + 0.5);
  };
  const search = (from: number, wholeWords: boolean) => {
    let lo = from, hi = max, best = 0;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (fits(mid, wholeWords)) {
        best = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return best;
  };
  // Wörter möglichst nicht trennen; nur wenn ein Wort selbst klein nicht passt, zeichenweise umbrechen.
  return (preferWords && search(Math.max(min, 12), true)) || search(min, false) || min;
}
