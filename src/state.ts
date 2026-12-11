import type { InkColor, LineStyle, NoteColor, ShapeKind } from './model/types';

export type Tool = 'select' | 'hand' | 'note' | 'text' | 'shape' | 'line' | 'pen' | 'highlighter' | 'eraser' | 'frame' | 'comment' | 'stamp';

type Listener = () => void;

/** Lokaler Zustand: Werkzeug, Voreinstellungen, Auswahl. Nicht Teil des geteilten Boards. */
export class AppState {
  tool: Tool = 'select';
  shapeKind: ShapeKind = 'rect';
  lineStyle: LineStyle = 'curve';
  noteColor: NoteColor = 'yellow';
  penColor: InkColor = 'dark';
  penWidth = 3;
  highlighterColor: InkColor = 'yellow';
  stamp = '👍';
  /** Werkzeug nach einmaliger Nutzung beibehalten (Doppelklick auf Werkzeug). */
  sticky = false;
  readonly selection = new Set<string>();
  private readonly listeners = new Map<string, Set<Listener>>();

  /** `drag`: ein Element wird gerade gezogen (verschoben, vergrößert, Linienende umgehängt). */
  on(event: 'tool' | 'selection' | 'prefs' | 'drag', l: Listener): () => void {
    let s = this.listeners.get(event);
    if (!s) this.listeners.set(event, (s = new Set()));
    s.add(l);
    return () => s!.delete(l);
  }

  emit(event: 'tool' | 'selection' | 'prefs' | 'drag'): void {
    this.listeners.get(event)?.forEach(l => l());
  }

  setTool(t: Tool, sticky = false): void {
    this.tool = t;
    this.sticky = sticky;
    this.emit('tool');
  }

  select(ids: Iterable<string>): void {
    const next = new Set(ids);
    if (next.size === this.selection.size && [...next].every(id => this.selection.has(id))) return;
    this.selection.clear();
    next.forEach(id => this.selection.add(id));
    this.emit('selection');
  }

  toggle(id: string): void {
    if (this.selection.has(id)) this.selection.delete(id);
    else this.selection.add(id);
    this.emit('selection');
  }

  clearSelection(): void {
    if (!this.selection.size) return;
    this.selection.clear();
    this.emit('selection');
  }
}
