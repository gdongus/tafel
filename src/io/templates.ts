import type { App } from '../app';
import { NOTE_SIZE } from '../commands';
import type { NewObj, NoteColor } from '../model/types';

export interface Template {
  id: string;
  name: string;
  description: string;
  build: (x: number, y: number) => NewObj[];
}

const note = (x: number, y: number, text: string, color: NoteColor = 'yellow'): NewObj => ({ type: 'note', x, y, w: 176, h: 176, color, text, fontSize: 0, align: 'center' });
const frame = (x: number, y: number, w: number, h: number, title: string): NewObj => ({ type: 'frame', x, y, w, h, title, fill: 'white' });
const heading = (x: number, y: number, text: string, size = 28, w = 520): NewObj => ({ type: 'text', x, y, w, h: Math.round(size * 1.3), text, fontSize: size, bold: true, color: 'dark', align: 'left' });

function columns(x: number, y: number, titles: Array<[string, NoteColor, string[]]>, colW = 440): NewObj[] {
  const out: NewObj[] = [];
  titles.forEach(([title, color, notes], i) => {
    const fx = x + i * (colW + 40);
    out.push(frame(fx, y, colW, 760, title));
    notes.forEach((t, j) => out.push(note(fx + 32 + (j % 2) * 200, y + 32 + Math.floor(j / 2) * 200, t, color)));
  });
  return out;
}

export const TEMPLATES: Template[] = [
  {
    id: 'retro',
    name: 'Retrospektive',
    description: 'Gut gelaufen, verbessern, Maßnahmen',
    build: (x, y) => [
      heading(x, y - 190, 'Retrospektive'),
      ...columns(x, y, [
        ['Gut gelaufen', 'green', ['Was hat uns geholfen?']],
        ['Verbessern', 'pink', ['Was hat gebremst?']],
        ['Maßnahmen', 'blue', ['Was ändern wir konkret?']],
      ]),
    ],
  },
  {
    id: 'kanban',
    name: 'Kanban',
    description: 'Offen, in Arbeit, erledigt',
    build: (x, y) => [
      heading(x, y - 190, 'Kanban-Board'),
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
      const cx = x + 520, cy = y + 300;
      const out: NewObj[] = [
        { type: 'shape', kind: 'ellipse', x: cx - 130, y: cy - 80, w: 260, h: 160, fill: 'violet', stroke: 'violet', strokeWidth: 0, text: 'Unser Thema', fontSize: 24 },
      ];
      const colors: NoteColor[] = ['yellow', 'orange', 'pink', 'blue', 'teal', 'green'];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        out.push(note(cx + Math.cos(a) * 380 - 88, cy + Math.sin(a) * 270 - 88, 'Idee', colors[i]));
      }
      return out;
    },
  },
  {
    id: 'swot',
    name: 'SWOT-Analyse',
    description: 'Stärken, Schwächen, Chancen, Risiken',
    build: (x, y) => [
      heading(x, y - 190, 'SWOT-Analyse'),
      frame(x, y, 520, 420, 'Stärken'),
      frame(x + 560, y, 520, 420, 'Schwächen'),
      frame(x, y + 460, 520, 420, 'Chancen'),
      frame(x + 560, y + 460, 520, 420, 'Risiken'),
      note(x + 32, y + 32, '', 'green'),
      note(x + 592, y + 32, '', 'pink'),
      note(x + 32, y + 492, '', 'blue'),
      note(x + 592, y + 492, '', 'orange'),
    ],
  },
  {
    id: 'flow',
    name: 'Ablauf',
    description: 'Schritte mit Verbindungen',
    build: (x, y) => {
      const kinds = ['round', 'rect', 'diamond', 'round'] as const;
      const labels = ['Start', 'Schritt', 'Entscheidung', 'Ende'];
      return kinds.map((kind, i): NewObj => ({ type: 'shape', kind, x: x + i * 280, y: y + (kind === 'diamond' ? -20 : 0), w: 200, h: kind === 'diamond' ? 160 : 120, fill: i === 0 ? 'green' : i === 3 ? 'pink' : 'white', stroke: 'dark', strokeWidth: 2, text: labels[i], fontSize: 18 }));
    },
  },
];

/** Fügt eine Vorlage in der Bildschirmmitte ein (auf die Notizgröße skaliert) und verbindet Ablauf-Schritte. */
export function insertTemplate(app: App, t: Template): string[] {
  const c = app.viewCenter();
  // Die Vorlagen sind für 176er-Notizen entworfen; alles im selben Verhältnis auf die aktuelle Notizgröße bringen.
  const k = NOTE_SIZE / 176;
  const objs = t.build(0, 0).map(o => ({
    ...o, x: Math.round(o.x * k), y: Math.round(o.y * k), w: Math.round(o.w * k), h: Math.round(o.h * k),
    ...('fontSize' in o && o.fontSize ? { fontSize: Math.max(14, Math.round(o.fontSize * k)) } : {}),
  }) as NewObj);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const o of objs) {
    x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y);
    x1 = Math.max(x1, o.x + o.w); y1 = Math.max(y1, o.y + o.h);
  }
  const dx = c.x - (x0 + x1) / 2, dy = c.y - (y0 + y1) / 2;
  const ids: string[] = [];
  app.board.undo.stopCapturing();
  app.board.transact(() => {
    let z = app.board.minZ() - objs.length;
    for (const o of objs) {
      const isFrame = o.type === 'frame';
      ids.push(app.board.create({ ...o, x: o.x + dx, y: o.y + dy, ...(isFrame ? { z: z++ } : {}) } as NewObj));
    }
    if (t.id === 'flow') {
      for (let i = 0; i + 1 < ids.length; i++) {
        ids.push(app.board.create({ type: 'line', x: 0, y: 0, w: 0, h: 0, from: { id: ids[i], x: 0, y: 0 }, to: { id: ids[i + 1], x: 0, y: 0 }, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2 }));
      }
    }
  });
  app.board.undo.stopCapturing();
  app.zoomToRect({ x: x0 + dx - 40, y: y0 + dy - 40, w: x1 - x0 + 80, h: y1 - y0 + 80 }, true, 1);
  return ids;
}
