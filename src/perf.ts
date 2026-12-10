import type { App } from './app';
import { NOTE_COLORS, SHAPE_KINDS, type NewObj } from './model/types';

const WORDS = ['Idee', 'Kunde', 'Ziel', 'Risiko', 'Test', 'Plan', 'Frage', 'Daten', 'Team', 'Start', 'Budget', 'Feedback', 'Prototyp', 'Termin', 'Analyse'];

/** Erzeugt ein realistisch gemischtes Board für Leistungsmessungen (?perf=N). Deterministisch. */
export function generateDemo(app: App, n: number): void {
  let seed = 42;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const words = (k: number) => Array.from({ length: k }, () => pick(WORDS)).join(' ');
  const cols = Math.ceil(Math.sqrt(n));
  const ids: string[] = [];
  app.board.transact(() => {
    for (let i = 0; i < n; i++) {
      const x = (i % cols) * 240, y = Math.floor(i / cols) * 240;
      const r = rnd();
      let o: NewObj;
      if (r < 0.6) o = { type: 'note', x, y, w: 176, h: 176, color: pick(NOTE_COLORS), text: words(1 + Math.floor(rnd() * 8)), fontSize: 0, align: 'center' };
      else if (r < 0.8) o = { type: 'shape', x, y: y + 20, w: 180, h: 120, kind: pick(SHAPE_KINDS), fill: 'white', stroke: 'dark', strokeWidth: 2, text: words(2), fontSize: 16 };
      else if (r < 0.9) o = { type: 'text', x, y: y + 60, w: 200, h: 30, text: words(3), fontSize: 22, bold: rnd() < 0.3, color: 'dark', align: 'left' };
      else if (ids.length > 1) {
        const a = ids[ids.length - 1], b = ids[Math.floor(rnd() * ids.length)];
        o = { type: 'line', x: 0, y: 0, w: 0, h: 0, from: { id: a, x: 0, y: 0 }, to: { id: b, x: 0, y: 0 }, style: 'curve', startCap: 'none', endCap: 'arrow', color: 'gray', width: 2 };
      } else o = { type: 'note', x, y, w: 176, h: 176, color: 'yellow', text: 'Start', fontSize: 0, align: 'center' };
      ids.push(app.board.create(o));
    }
  });
  app.board.undo.clear();
}
