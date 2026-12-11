import type { App } from '../app';
import { shapeTextBox, worldToScreen } from '../model/geom';
import type { Frame, Note, Shape, TextObj } from '../model/types';
import { layoutText } from './text';

const NOTE_PAD = 16;

/**
 * Texteingabe direkt auf dem Objekt: ein Eingabefeld (DOM) liegt während des Bearbeitens
 * genau über dem Objekt, in passender Schrift und Größe. Änderungen gehen sofort ins Board,
 * damit andere live mitlesen.
 */
export class Editor {
  private el: HTMLDivElement;
  private id: string | null = null;
  private timer = 0;
  private unsub: Array<() => void> = [];

  constructor(private readonly app: App, host: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'text-editor';
    this.el.spellcheck = true;
    this.el.setAttribute('role', 'textbox');
    this.el.setAttribute('aria-multiline', 'true');
    host.appendChild(this.el);
    this.el.addEventListener('input', () => this.onInput());
    this.el.addEventListener('blur', () => this.stop());
    this.el.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        this.el.blur();
      }
      if (e.key === 'Tab' && this.id) {
        // Tab: nächste Notiz rechts daneben (schnelles Brainstorming)
        const o = this.app.board.get(this.id);
        if (o?.type === 'note') {
          e.preventDefault();
          this.el.blur();
          // Neue Notiz wie beim Plus-Griff: gleicher Abstand, ohne Gruppe, eigene Autorschaft.
          const nid = this.app.board.create({ ...o, id: undefined, z: undefined, votes: undefined, group: undefined, author: this.app.me.name, text: '', x: o.x + o.w + 32 } as never);
          this.app.state.select([nid]);
          this.app.startEdit(nid, true);
        }
      }
    });
    this.el.addEventListener('paste', e => {
      // Nur reinen Text übernehmen
      e.preventDefault();
      const text = e.clipboardData?.getData('text/plain') ?? '';
      document.execCommand('insertText', false, text);
    });
    app.startEdit = (id, selectAll) => this.start(id, selectAll ?? false);
  }

  get active(): boolean {
    return this.id !== null;
  }

  start(id: string, selectAll: boolean): void {
    const o = this.app.board.get(id);
    if (!o || o.locked) return;
    if (this.id) this.stop();
    this.id = id;
    this.app.editingId = id;
    const text = o.type === 'frame' ? o.title : 'text' in o ? (o as Note).text : '';
    this.el.textContent = text;
    try {
      this.el.contentEditable = 'plaintext-only';
    } catch {
      this.el.contentEditable = 'true';
    }
    if (this.el.contentEditable !== 'plaintext-only') this.el.contentEditable = 'true';
    this.el.dataset.type = o.type;
    this.el.style.display = 'flex';
    this.app.renderer.setHidden(id + ':text', true);
    this.position();
    this.unsub.push(this.app.onCam(() => this.position()));
    this.unsub.push(this.app.board.onChange(ch => {
      if (!this.id) return;
      if (!this.app.board.has(this.id)) this.stop();
      else if (ch.has(this.id)) this.position();
    }));
    this.el.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(this.el);
    if (!selectAll) range.collapse(false);
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    this.app.board.undo.stopCapturing();
    this.app.state.emit('selection');
  }

  private value(): string {
    return (this.el.innerText ?? '').replace(/\n$/, '');
  }

  private onInput(): void {
    this.position();
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.commit(), 120);
  }

  private commit(): void {
    const id = this.id;
    if (!id) return;
    const o = this.app.board.get(id);
    if (!o) return;
    const v = this.value();
    if (o.type === 'frame') this.app.board.update(id, { title: v } as Partial<Frame>);
    else if (o.type === 'text') {
      const lay = layoutText(v || ' ', o.w, 100000, o.fontSize, this.app.theme.font('--font-ui'), o.bold ? 700 : 400);
      this.app.board.update(id, { text: v, h: Math.max(lay.height, o.fontSize * 1.3) } as Partial<TextObj>);
    } else if (o.type === 'note' || o.type === 'shape') this.app.board.update(id, { text: v } as Partial<Note>);
  }

  stop(): void {
    const id = this.id;
    if (!id) return;
    clearTimeout(this.timer);
    this.commit();
    this.id = null;
    this.app.editingId = null;
    this.unsub.forEach(u => u());
    this.unsub = [];
    this.el.style.display = 'none';
    this.el.contentEditable = 'false';
    this.app.renderer.setHidden(id + ':text', false);
    const o = this.app.board.get(id);
    // Leere Textobjekte nicht stehen lassen.
    if (o?.type === 'text' && !o.text.trim()) {
      this.app.board.remove([id]);
      this.app.state.clearSelection();
    }
    this.app.board.undo.stopCapturing();
    this.app.state.emit('selection');
  }

  /** Legt das Eingabefeld deckungsgleich über das Objekt. */
  private position(): void {
    const id = this.id;
    if (!id) return;
    const o = this.app.board.get(id);
    if (!o) return;
    const cam = this.app.cam;
    const z = cam.z;
    const s = this.el.style;
    const th = this.app.theme;
    let box = { x: o.x, y: o.y, w: o.w, h: o.h };
    let fontSize = 16, weight = 500, family = th.font('--font-note'), color = th.raw('--note-text'), align = 'center', justify = 'center';
    const v = this.value();
    if (o.type === 'note') {
      box = { x: o.x + NOTE_PAD, y: o.y + NOTE_PAD, w: o.w - NOTE_PAD * 2, h: o.h - NOTE_PAD * 2 };
      fontSize = layoutText(v, box.w, box.h, o.fontSize, family, 500).fontSize;
      align = o.align;
    } else if (o.type === 'shape') {
      const tb = shapeTextBox(o.kind, o.w, o.h);
      box = { x: o.x + tb.x, y: o.y + tb.y, w: tb.w, h: tb.h };
      family = th.font('--font-ui');
      fontSize = layoutText(v, box.w, box.h, (o as Shape).fontSize, family, 500).fontSize;
      color = o.fill === 'none' || o.fill === 'white' ? th.raw('--text') : th.raw('--note-text');
    } else if (o.type === 'text') {
      family = th.font('--font-ui');
      fontSize = o.fontSize;
      weight = o.bold ? 700 : 400;
      color = th.raw(`--ink-${o.color}`);
      align = o.align;
      justify = 'flex-start';
      box = { x: o.x, y: o.y, w: o.w, h: Math.max(o.h, o.fontSize * 1.3) };
    } else if (o.type === 'frame') {
      const p = worldToScreen(cam, o.x, o.y);
      Object.assign(s, {
        left: `${p.x - 4}px`, top: `${p.y - 26}px`, width: `${Math.max(120, Math.min(o.w * z, 320))}px`, height: '22px',
        fontSize: '13px', fontWeight: '600', fontFamily: th.font('--font-ui'), color: th.raw('--text'), textAlign: 'left',
        justifyContent: 'flex-start', alignItems: 'center', lineHeight: '22px', padding: '0 4px', transform: 'none',
      });
      return;
    }
    const p = worldToScreen(cam, box.x, box.y);
    Object.assign(s, {
      left: `${p.x}px`,
      top: `${p.y}px`,
      width: `${box.w}px`,
      height: `${box.h}px`,
      transform: `scale(${z})`,
      transformOrigin: '0 0',
      fontSize: `${fontSize}px`,
      fontWeight: String(weight),
      fontFamily: family,
      lineHeight: `${Math.round(fontSize * 1.3)}px`,
      color,
      textAlign: align,
      justifyContent: justify,
      alignItems: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center',
      padding: '0',
    });
  }
}
