import type { App } from '../app';
import { NOTE_GAP, NOTE_SIZE } from '../commands';
import { intersects, objBounds, union } from '../model/geom';
import type { Frame, NewObj, NoteColor } from '../model/types';

export interface Template {
  id: string;
  name: string;
  description: string;
  build: (x: number, y: number) => NewObj[];
}

// Maße in Notizgrößen: N = Notiz, G = Abstand. Spalten fassen 3 × 5 Notizen, SWOT-Felder 3 × 3.
const N = NOTE_SIZE, G = NOTE_GAP, STEP = N + G;
const COL_W = 3 * N + 4 * G, COL_H = 5 * N + 6 * G, GAP = 40;

const note = (x: number, y: number, text: string, color: NoteColor = 'yellow'): NewObj => ({ type: 'note', x, y, w: N, h: N, color, text, fontSize: 0, align: 'left' });
const frame = (x: number, y: number, w: number, h: number, title: string, marker?: Frame['marker']): NewObj => ({ type: 'frame', x, y, w, h, title, fill: 'white', marker });
const heading = (x: number, y: number, text: string, size = 56, w = 660): NewObj => ({ type: 'text', x, y: y - 224, w, h: Math.round(size * 1.3), text, fontSize: size, heading: true, bold: false, color: 'dark', align: 'left' });

function columns(x: number, y: number, titles: Array<[string, NoteColor, string[], Frame['marker']?]>): NewObj[] {
  const out: NewObj[] = [];
  titles.forEach(([title, color, notes, marker], i) => {
    const fx = x + i * (COL_W + GAP);
    out.push(frame(fx, y, COL_W, COL_H, title, marker));
    notes.forEach((t, j) => out.push(note(fx + G + (j % 3) * STEP, y + G + Math.floor(j / 3) * STEP, t, color)));
  });
  return out;
}

const SQ = COL_W;

export const TEMPLATES: Template[] = [
  {
    id: 'retro',
    name: 'Retrospektive',
    description: 'Gut gelaufen, verbessern, Maßnahmen',
    build: (x, y) => [
      heading(x, y, 'Retrospektive'),
      ...columns(x, y, [
        ['Gut gelaufen', 'green', ['Was hat uns geholfen?'], 'check'],
        ['Verbessern', 'pink', ['Was hat gebremst?'], 'warning'],
        ['Maßnahmen', 'blue', ['Was ändern wir konkret?'], 'arrow'],
      ]),
    ],
  },
  {
    id: 'kanban',
    name: 'Kanban',
    description: 'Offen, in Arbeit, erledigt',
    build: (x, y) => [
      heading(x, y, 'Kanban-Board'),
      ...columns(x, y, [
        ['Offen', 'yellow', ['Aufgabe 1', 'Aufgabe 2', 'Aufgabe 3']],
        ['In Arbeit', 'orange', ['Aufgabe 4']],
        ['Erledigt', 'green', ['Aufgabe 5']],
      ]),
    ],
  },
  {
    id: 'brainstorm',
    name: 'Brainstorming',
    description: 'Thema in der Mitte, Ideen rundherum',
    build: (x, y) => {
      const cx = x + 400, cy = y + 260;
      const out: NewObj[] = [
        { type: 'shape', kind: 'ellipse', x: cx - 110, y: cy - 65, w: 220, h: 130, fill: 'violet', stroke: 'violet', strokeWidth: 0, text: 'Unser Thema', fontSize: 20 },
      ];
      const colors: NoteColor[] = ['yellow', 'orange', 'pink', 'blue', 'teal', 'green'];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        out.push(note(cx + Math.cos(a) * 300 - N / 2, cy + Math.sin(a) * 210 - N / 2, 'Idee', colors[i]));
      }
      return out;
    },
  },
  {
    id: 'swot',
    name: 'SWOT-Analyse',
    description: 'Stärken, Schwächen, Chancen, Risiken',
    build: (x, y) => [
      heading(x, y, 'SWOT-Analyse'),
      frame(x, y, SQ, SQ, 'Stärken'),
      frame(x + SQ + GAP, y, SQ, SQ, 'Schwächen'),
      frame(x, y + SQ + 2 * GAP, SQ, SQ, 'Chancen'),
      frame(x + SQ + GAP, y + SQ + 2 * GAP, SQ, SQ, 'Risiken'),
      note(x + G, y + G, '', 'green'),
      note(x + SQ + GAP + G, y + G, '', 'pink'),
      note(x + G, y + SQ + 2 * GAP + G, '', 'blue'),
      note(x + SQ + GAP + G, y + SQ + 2 * GAP + G, '', 'orange'),
    ],
  },
  {
    id: 'flow',
    name: 'Ablauf',
    description: 'Schritte mit Verbindungen',
    build: (x, y) => {
      const kinds = ['round', 'rect', 'diamond', 'round'] as const;
      const labels = ['Start', 'Schritt', 'Entscheidung', 'Ende'];
      return kinds.map((kind, i): NewObj => ({ type: 'shape', kind, x: x + i * 220, y: y + (kind === 'diamond' ? -16 : 0), w: 160, h: kind === 'diamond' ? 128 : 96, fill: i === 0 ? 'green' : i === 3 ? 'pink' : 'white', stroke: 'dark', strokeWidth: 2, text: labels[i], fontSize: 16 }));
    },
  },
];

/** Fügt eine Vorlage mittig ein – oder rechts neben den Inhalt, wenn die Mitte belegt ist. */
export function insertTemplate(app: App, t: Template): string[] {
  const c = app.viewCenter();
  const objs = t.build(0, 0);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const o of objs) {
    x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y);
    x1 = Math.max(x1, o.x + o.w); y1 = Math.max(y1, o.y + o.h);
  }
  let dx = c.x - (x0 + x1) / 2, dy = c.y - (y0 + y1) / 2;
  const all = app.board.all();
  const target = { x: x0 + dx - 40, y: y0 + dy - 40, w: x1 - x0 + 80, h: y1 - y0 + 80 };
  if (all.some(o => intersects(objBounds(o, id => app.board.get(id)), target))) {
    const box = union(all.map(o => objBounds(o, id => app.board.get(id))))!;
    dx = box.x + box.w + 80 - x0;
    dy = box.y - y0;
  }
  const ids: string[] = [];
  app.board.action(() => {
    app.board.transact(() => {
      let z = app.board.minZ() - objs.length;
      for (const o of objs) {
        const isFrame = o.type === 'frame';
        ids.push(app.board.create({ ...o, x: o.x + dx, y: o.y + dy, ...(isFrame ? { z: z++ } : {}) } as NewObj));
      }
      if (t.id === 'flow') {
        for (let i = 0; i + 1 < objs.length; i++) {
          ids.push(app.board.create({ type: 'line', x: 0, y: 0, w: 0, h: 0, from: { id: ids[i], x: 0, y: 0 }, to: { id: ids[i + 1], x: 0, y: 0 }, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2 }));
        }
      }
    });
  });
  app.zoomToRect({ x: x0 + dx - 40, y: y0 + dy - 40, w: x1 - x0 + 80, h: y1 - y0 + 80 }, true, 1, Math.min(app.viewW, app.viewH) < 600 ? 12 : 60);
  return ids;
}
