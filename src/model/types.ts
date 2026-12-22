// Datenmodell von tafel. Jedes Objekt liegt als Y.Map im Yjs-Dokument;
// hier steht seine schlichte JSON-Form, mit der Rendering und Werkzeuge arbeiten.

export type Hex = `#${string}`;
export type NoteColor = Hex | `p${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}` | 'yellow' | 'ochre' | 'lime' | 'orange' | 'pink' | 'violet' | 'blue' | 'teal' | 'green' | 'gray';
export const NOTE_COLORS: NoteColor[] = ['yellow', 'orange', 'pink', 'violet', 'blue', 'ochre', 'lime', 'green', 'teal', 'gray'];

/** Farben für Formen, Text, Linien und Stift: Namen aus theme.css (--ink-*). */
export type InkColor = Hex | 'dark' | 'gray' | 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'blue' | 'violet' | 'pink' | 'white';
export const INK_COLORS: InkColor[] = ['dark', 'gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'violet', 'pink', 'white'];

/** Füllfarben für Formen und Frames: Notizfarben, Weiß oder keine Füllung. */
export type Fill = NoteColor | 'white' | 'none';

export type ShapeKind = 'rect' | 'round' | 'ellipse' | 'triangle' | 'diamond' | 'hexagon' | 'star' | 'arrow';
export const SHAPE_KINDS: ShapeKind[] = ['rect', 'round', 'ellipse', 'triangle', 'diamond', 'hexagon', 'star', 'arrow'];

export type TextAlign = 'left' | 'center' | 'right';
export type LineStyle = 'straight' | 'elbow' | 'curve';
export type Cap = 'none' | 'arrow' | 'dot';

export interface Base {
  id: string;
  type: ObjType;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Stapelreihenfolge; größere Werte liegen oben. */
  z: number;
  locked?: boolean;
  /** Gruppen-Id: Objekte derselben Gruppe werden gemeinsam ausgewählt. */
  group?: string;
}

export interface Note extends Base {
  type: 'note';
  color: NoteColor;
  text: string;
  /** 0 = automatisch passend. */
  fontSize: number;
  align: TextAlign;
  /** Client-Ids derer, die für die Notiz gestimmt haben. */
  votes?: string[];
  author?: string;
}

export interface TextObj extends Base {
  type: 'text';
  text: string;
  fontSize: number;
  bold: boolean;
  heading?: boolean;
  color: InkColor;
  align: TextAlign;
}

export interface Shape extends Base {
  type: 'shape';
  kind: ShapeKind;
  fill: Fill;
  stroke: InkColor;
  strokeWidth: number;
  text: string;
  fontSize: number;
}

export interface Endpoint {
  /** Gebundenes Objekt; ohne Id ist der Punkt frei. */
  id?: string;
  /** Freier Punkt in Weltkoordinaten (oder letzter bekannter Punkt). */
  x: number;
  y: number;
  /** Relativer Anker (0…1). Die Mitte (0.5, 0.5) wählt die zugewandte Seite automatisch. */
  ax?: number;
  ay?: number;
}

export interface Line extends Base {
  type: 'line';
  from: Endpoint;
  to: Endpoint;
  style: LineStyle;
  startCap: Cap;
  endCap: Cap;
  color: InkColor;
  width: number;
  dashed?: boolean;
  /** Manuelle Führung (straight/elbow): innere Punkte in Weltkoordinaten [x0, y0, …]. Fehlt = automatisch. */
  waypoints?: number[];
  /** A horizontal detour can dock at the top or bottom without losing the original anchors. */
  autoDock?: boolean;
  /** Interior points of one or more cubic segments, including the joins. */
  ctrl?: number[];
  /** Beschriftung der Linie (per Doppelklick). */
  label?: string;
  /** Mitte der Beschriftung in Weltkoordinaten [x, y]; fehlt = Mitte der Linie. */
  labelAt?: number[];
  /** Lage auf der Linie: [Anteil 0…1 der Länge, Versatz x, Versatz y] vom nächsten Linienpunkt. */
  labelOn?: number[];
}

export interface Pen extends Base {
  type: 'pen';
  /** Punkte relativ zu x/y: [x0, y0, x1, y1, …]. */
  points: number[];
  color: InkColor;
  width: number;
  highlighter: boolean;
}

export interface Frame extends Base {
  type: 'frame';
  title: string;
  marker?: 'check' | 'warning' | 'arrow';
  fill: Fill;
}

export interface ImageObj extends Base {
  type: 'image';
  src: string;
}

export interface CommentEntry {
  author: string;
  color: string;
  text: string;
  time: number;
}

export interface CommentObj extends Base {
  type: 'comment';
  entries: CommentEntry[];
  resolved: boolean;
}

export interface Stamp extends Base {
  type: 'stamp';
  emoji: string;
}

export type Obj = Note | TextObj | Shape | Line | Pen | Frame | ImageObj | CommentObj | Stamp;
export type ObjType = Obj['type'];

/** Neue Objekte ohne Id und Stapelwert. */
export type NewObj = Obj extends infer O ? (O extends Obj ? Omit<O, 'id' | 'z'> & { z?: number } : never) : never;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const STAMPS = ['👍', '❤️', '⭐', '🎉', '💡', '❓', '✅', '🔥', '👀', '😂'];
