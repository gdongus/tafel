import { NOTE_GAP } from '../commands';
import type { App } from '../app';
import { diffRange, mergeText } from '../model/board';
import { labelOnOf, labelPosOf, shapeTextBox, validLabelOn, worldToScreen } from '../model/geom';
import type { Line, Note, TextObj } from '../model/types';
import { labelLayout, textHeight, layoutText, NOTE_PAD, noteSpacing, NOTE_WEIGHT } from './text';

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
  /** Zuletzt mit dem Board synchronisierter Text; fremde Änderungen werden dagegen verrechnet. */
  private base = '';
  private composing = false;
  /** Eigener Schreibvorgang läuft: die dadurch ausgelöste Änderungsmeldung nicht als fremd behandeln. */
  private writing = false;
  /** Diese Sitzung hat eine Aktion im Board begonnen (nur dann beendet `stop()` sie auch). */
  private actionOpen = false;

  constructor(private readonly app: App, host: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'text-editor';
    this.el.spellcheck = true;
    this.el.setAttribute('role', 'textbox');
    this.el.setAttribute('aria-multiline', 'true');
    host.appendChild(this.el);
    // Nach dem Drehen oder Verkleinern des Fensters bleibt die Eingabe sichtbar.
    addEventListener('resize', () => {
      if (this.id) this.el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    // Am Fensterrand scrollt der Browser die Textebene zur Schreibmarke.
    // Den Versatz auf das ganze Board übertragen, damit Text und Objekt zusammenbleiben.
    host.addEventListener('scroll', () => {
      const { scrollLeft: x, scrollTop: y } = host;
      if (!x && !y) return;
      host.scrollTo(0, 0);
      if (this.id) app.setCam({ ...app.cam, x: app.cam.x - x, y: app.cam.y - y });
    });
    this.el.addEventListener('input', e => this.onInput(e as InputEvent));
    this.el.addEventListener('compositionstart', () => {
      this.composing = true;
    });
    this.el.addEventListener('compositionend', () => {
      this.composing = false;
      if (this.id) this.flush();
    });
    this.el.addEventListener('blur', () => this.stop());
    this.el.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        this.el.blur();
        if (e.key === 'Escape' && app.state.sticky) app.state.setTool('select');
      }
      if (e.key === 'Tab' && this.id) {
        // Bearbeitung beenden, ohne dass der Fokus auf einen Knopf der Leisten springt.
        const o = this.app.board.get(this.id);
        e.preventDefault();
        this.el.blur();
        // Tab: nächste Notiz rechts daneben (schnelles Brainstorming)
        if (o?.type === 'note' && !e.shiftKey) {
          // Neue Notiz wie beim Plus-Griff: gleicher Abstand, ohne Gruppe, eigene Autorschaft.
          const nid = this.app.board.action(() => this.app.board.create({ ...o, id: undefined, z: undefined, votes: undefined, group: undefined, author: this.app.me.name, text: '', x: o.x + o.w + NOTE_GAP } as never));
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
    const text = o.type === 'frame' ? o.title : o.type === 'line' ? (o.label ?? '') : 'text' in o ? (o as Note).text : '';
    this.base = text;
    this.composing = false;
    this.el.textContent = text;
    try {
      this.el.contentEditable = 'plaintext-only';
    } catch {
      this.el.contentEditable = 'true';
    }
    if (this.el.contentEditable !== 'plaintext-only') this.el.contentEditable = 'true';
    this.el.dataset.type = o.type;
    this.el.style.display = o.type === 'frame' ? 'block' : 'flex';
    this.app.renderer.setHidden(id + ':text', true);
    this.position();
    this.unsub.push(this.app.onCam(() => this.position()), this.app.theme.onChange(() => this.position()));
    this.unsub.push(this.app.board.onChange(ch => {
      if (!this.id) return;
      const now = this.app.board.get(this.id);
      // Gelöscht oder von jemand anderem gesperrt: Bearbeitung beenden. Bis dahin Getipptes bleibt.
      if (!now || now.locked) this.stop();
      else if (ch.has(this.id)) {
        // Fremde Textänderung: eigene Eingaben zuerst verrechnen, dann den zusammengeführten
        // Text übernehmen. Während einer IME-Komposition nichts übernehmen, danach nachholen.
        if (this.writing || this.composing) this.position();
        else this.flush();
      }
    }));
    this.el.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(this.el);
    if (!selectAll) range.collapse(false);
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    this.app.board.beginAction();
    this.actionOpen = true;
    this.app.state.emit('selection');
  }

  private value(): string {
    return (this.el.innerText ?? '').replace(/\n$/, '');
  }

  private onInput(e?: InputEvent): void {
    this.position();
    clearTimeout(this.timer);
    // Während einer IME-Komposition weder schreiben noch einen fremden Stand übernehmen.
    if (this.composing || e?.isComposing) return;
    this.timer = window.setTimeout(() => this.commit(), 120);
  }

  /** Textposition des Cursors im Eingabefeld (Zeichen vor der Einfügemarke). */
  private caretOffset(): number {
    const sel = getSelection();
    if (!sel?.anchorNode || !this.el.contains(sel.anchorNode)) return this.value().length;
    const range = document.createRange();
    range.selectNodeContents(this.el);
    range.setEnd(sel.anchorNode, sel.anchorOffset);
    return range.toString().length;
  }

  private setCaret(offset: number): void {
    const sel = getSelection();
    if (!sel) return;
    const range = document.createRange();
    const node = this.el.firstChild;
    range.setStart(node ?? this.el, node ? Math.min(offset, node.textContent?.length ?? 0) : 0);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  /**
   * Eingabefeld und Board zusammenführen: eigene Eingaben gegen `base` mit dem aktuellen
   * (ggf. fremden) Stand verrechnen, schreiben und den zusammengeführten Text ins Feld
   * übernehmen – außer es ist gerade eine IME-Komposition läuft.
   */
  private flush(): void {
    const id = this.id;
    if (!id || this.writing) return;
    const o = this.app.board.get(id);
    if (!o) return;
    const local = this.value();
    if (o.type !== 'line' && o.type !== 'frame' && !('text' in o)) {
      this.position();
      return;
    }
    const cur = o.type === 'line' ? o.label ?? '' : o.type === 'frame' ? o.title : (o as Note).text ?? '';
    if (cur === this.base && local === cur) {
      this.position();
      return;
    }
    const merged = cur === this.base ? local : mergeText(this.base, local, cur);
    if (merged !== cur) {
      let patch: Partial<Note> | Partial<Line> = o.type === 'frame' ? { title: merged } as object : { text: merged };
      if (o.type === 'line') {
        patch = { label: merged.trim() ? merged : undefined };
        if (!merged.trim()) {
          patch.labelAt = undefined;
          patch.labelOn = undefined;
        } else if (!validLabelOn(o.labelOn)) {
          // Gespeichert wird der Platz auf der Linie; auf kurzen Linien weicht nur die Anzeige aus.
          const get = (id: string) => this.app.board.get(id);
          patch.labelOn = labelOnOf(o, get);
          const lp = labelPosOf({ ...o, labelOn: patch.labelOn }, get);
          patch.labelAt = [lp.x, lp.y];
        }
      }
      if (o.type === 'text') {
        (patch as Partial<TextObj>).h = textHeight({ ...o, text: merged }, this.app.theme);
      }
      // Grow only while typing, never on a font-size change.
      if ((o.type === 'note' || o.type === 'shape') && merged && o.fontSize) {
        const box = o.type === 'note' ? { w: o.w - 2 * NOTE_PAD, h: o.h - 2 * NOTE_PAD } : shapeTextBox(o.kind, o.w, o.h);
        const { height } = layoutText(merged, Math.max(4, box.w), box.h, o.fontSize, this.app.theme.font('--font-note'), NOTE_WEIGHT, o.type === 'note', noteSpacing(merged));
        if (height > box.h) {
          // Rectangles and notes use fixed padding. Other shapes reserve a fraction of their height.
          const ratio = o.type === 'shape' && o.kind !== 'rect' && o.kind !== 'round' && o.h > 0 ? box.h / o.h : 1;
          patch.h = o.h + Math.ceil((height - box.h) / ratio);
        }
      }
      this.writing = true;
      try {
        this.app.board.update(id, patch);
      } finally {
        this.writing = false;
      }
    }
    this.base = merged;
    if (merged !== local && !this.composing) {
      // Fremde Änderungen vor dem Cursor verschieben ihn um ihre Länge.
      const caret = this.caretOffset();
      this.el.textContent = merged;
      const { p, del, ins } = diffRange(local, merged);
      this.setCaret(caret <= p ? caret : p + ins.length + Math.max(0, caret - p - del));
    }
    this.position();
  }

  private commit(): void {
    this.flush();
  }

  stop(): void {
    const id = this.id;
    if (!id) return;
    clearTimeout(this.timer);
    this.commit();
    this.composing = false;
    this.id = null;
    this.app.editingId = null;
    this.unsub.forEach(u => u());
    this.unsub = [];
    this.el.style.display = 'none';
    this.el.contentEditable = 'false';
    this.app.renderer.setHidden(id + ':text', false);
    const o = this.app.board.get(id);
    // Leere Textobjekte nicht stehen lassen.
    if (o?.type === 'text' && !o.locked && !o.text.trim()) {
      this.app.board.remove([id]);
      this.app.state.clearSelection();
    }
    if (this.actionOpen) {
      this.actionOpen = false;
      this.app.board.endAction();
    }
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
    let fontSize = 16, weight = NOTE_WEIGHT, family = th.font('--font-note'), color = '', align = 'center', justify = 'center';
    const v = this.value();
    let spacing = noteSpacing(v);
    if (o.type === 'note') {
      color = th.raw(th.paperText(o.color));
      box = { x: o.x + NOTE_PAD, y: o.y + NOTE_PAD, w: o.w - NOTE_PAD * 2, h: o.h - NOTE_PAD * 2 };
      fontSize = layoutText(v, box.w, box.h, o.fontSize, family, weight, false, spacing).fontSize;
      align = o.align;
      if (align === 'left') justify = 'flex-start';
    } else if (o.type === 'shape') {
      const tb = shapeTextBox(o.kind, o.w, o.h);
      box = { x: o.x + tb.x, y: o.y + tb.y, w: tb.w, h: tb.h };
      fontSize = layoutText(v, box.w, box.h, o.fontSize, family, weight, false, spacing).fontSize;
      color = o.fill === 'none' || o.fill === 'white' ? th.raw('--text') : th.raw(th.paperText(o.fill));
    } else if (o.type === 'text') {
      family = th.font(o.heading ? '--font-display' : '--font-ui');
      fontSize = o.fontSize;
      weight = o.bold ? 700 : 400;
      spacing = 0;
      color = th.raw(`--ink-${o.color}`);
      align = o.align;
      justify = 'flex-start';
    } else if (o.type === 'line') {
      const lp = labelPosOf(o, id => this.app.board.get(id));
      const h = Math.max(28, labelLayout(v, th).height);
      box = { x: lp.x - 90, y: lp.y - h / 2, w: 180, h };
      fontSize = 14;
      weight = 400;
      spacing = 0;
      family = th.font('--font-ui');
      color = th.raw('--text');
      align = 'center';
      justify = 'center';
    } else if (o.type === 'frame') {
      const p = worldToScreen(cam, o.x, o.y);
      Object.assign(s, {
        left: `${p.x - 4}px`, width: `${Math.max(120, Math.min(o.w * z, 320))}px`, height: 'auto',
        fontSize: '21px', fontWeight: '500', fontFamily: th.font('--font-display'), letterSpacing: 'normal', color: th.raw('--text'), textAlign: 'left',
        lineHeight: '22px', padding: '0 4px', transform: 'none',
      });
      s.top = `${Math.max(8, p.y - 7 - this.el.offsetHeight)}px`;
      return;
    }
    const p = worldToScreen(cam, box.x, box.y);
    Object.assign(s, {
      left: `${p.x}px`,
      top: `${p.y}px`,
      width: `${box.w}px`,
      // Freitext wächst sofort mit dem Cursor, nicht erst beim verzögerten Board-Update.
      height: o.type === 'text' ? 'auto' : `${box.h}px`,
      transform: `scale(${z})`,
      transformOrigin: '0 0',
      fontSize: `${fontSize}px`,
      fontWeight: String(weight),
      fontFamily: family,
      // Board-Einheiten vor scale(z): visuell wächst die Laufweite mit dem Zoom wie auf der Fläche.
      letterSpacing: spacing ? `${spacing}px` : 'normal',
      lineHeight: `${Math.round(fontSize * 1.3)}px`,
      color,
      textAlign: align,
      justifyContent: justify,
      alignItems: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center',
      padding: '0',
    });
    if (this.el.scrollHeight > this.el.clientHeight) s.justifyContent = 'flex-start';
  }
}

