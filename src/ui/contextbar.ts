import { moreColors, paint } from './color';
import { papers } from './schemes';
import { pickSticker } from './stickers';
import { frameTitleHeight } from '../board/hit';
import { toggleVote } from '../commands';
import { hasManualRouting, worldToScreen } from '../model/geom';
import {
  INK_COLORS, SHAPE_KINDS,
  type Cap, type Fill, type InkColor, type Line, type LineStyle, type NoteColor, type Obj, type ShapeKind, type TextAlign,
} from '../model/types';
import { closePopover, esc, html, keys, openPopover } from './dom';
import type { ActionId, Ctx } from './ctx';
import { icon } from './icons';
import { INK_NAMES, paperName } from './chrome';
import { openCommentPopover } from './comments';

const NOTE_SIZES: Array<[number, string]> = [[0, 'Auto'], [14, 'S'], [20, 'M'], [28, 'L'], [40, 'XL']];
const TEXT_SIZES = [14, 18, 22, 32, 48, 64, 96];
/** Rahmenformate (Breite × Höhe in Board-Einheiten), angelehnt an Miro. */
const FRAME_FORMATS: Array<[string, number, number]> = [
  ['16:9', 1600, 900], ['4:3', 1200, 900], ['1:1', 900, 900], ['A4 quer', 1123, 794], ['A4 hoch', 794, 1123],
  ['Handy', 390, 844], ['Tablet', 820, 1180], ['Desktop', 1440, 1024],
];
const SHAPE_TEXT = [12, 14, 16, 20, 28, 36];
const fills = (): Fill[] => [...papers(), 'none', 'white'];
const fillVar = (f: Fill) => (f === 'white' ? 'var(--shape-fill)' : f === 'none' ? 'transparent' : paint(`--note-${f}`));
const fillName = (f: Fill) => (f === 'none' ? 'Keine Füllung' : f === 'white' ? 'Weiß' : paperName(f));
const shapeIcon = (k: ShapeKind) => (k === 'arrow' ? 'arrowShape' : k);
const capIcon = (c: Cap, start: boolean) => (c === 'arrow' ? (start ? 'arrowStart' : 'arrowEnd') : c === 'dot' ? (start ? 'dotStart' : 'dotEnd') : 'noArrow');
const nextAlign = (a: TextAlign): TextAlign => (a === 'left' ? 'center' : a === 'center' ? 'right' : 'left');
const alignIcon = (a: TextAlign) => (a === 'left' ? 'textLeft' : a === 'center' ? 'textCenter' : 'textRight');

/**
 * Kontextleiste über der Auswahl: zeigt nur, was für die gewählten Objekte sinnvoll ist,
 * und folgt der Auswahl beim Zoomen und Verschieben.
 */
export class ContextBar {
  private readonly el: HTMLElement;
  private sig = '';
  private raf = 0;

  constructor(private readonly ctx: Ctx) {
    this.el = html('<div class="ctx" role="toolbar" aria-label="Auswahl bearbeiten" hidden></div>');
    this.el.addEventListener('pointerdown', e => e.stopPropagation());
    ctx.layer.append(this.el);
    const { app } = ctx;
    app.state.on('selection', () => this.update(true));
    app.state.on('tool', () => this.update());
    app.board.onChange(changed => {
      for (const id of app.state.selection) if (changed.has(id)) return this.update();
    });
    app.onCam(() => this.schedulePosition());
    new ResizeObserver(() => this.schedulePosition()).observe(ctx.layer);
    // Wie bei Miro: Während des Ziehens ist die Leiste weg; sie erscheint erst nach dem Loslassen.
    app.state.on('drag', () => this.hide());
    for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => requestAnimationFrame(() => this.update()));
  }

  private hide(): void {
    this.el.hidden = true;
    this.el.classList.remove('pop');
  }

  private schedulePosition(): void {
    if (this.raf || this.el.hidden) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.position();
    });
  }

  update(selectionChanged = false): void {
    const { app } = this.ctx;
    if (app.interacting) {
      // Auswahl beim Drücken: erst nach dem Loslassen zeigen (sonst verdeckt die Leiste das Ziehen).
      if (selectionChanged) this.hide();
      return;
    }
    const objs = app.selected();
    if (!objs.length || app.state.tool !== 'select') {
      this.el.hidden = true;
      this.sig = '';
      return;
    }
    // Neu aufbauen nur, wenn sich Darstellung oder Auswahl ändert – nicht bei Text oder Position.
    const sig = JSON.stringify(objs.map(o => {
      const { x: _x, y: _y, w: _w, h: _h, text: _t, points: _p, entries: _e, ...rest } = o as Obj & { text?: string; points?: number[]; entries?: unknown };
      return rest;
    }));
    const wasHidden = this.el.hidden;
    if (sig !== this.sig) {
      this.sig = sig;
      this.el.replaceChildren(...this.build(objs));
    }
    this.el.hidden = false;
    if (selectionChanged || wasHidden) {
      this.el.classList.remove('pop');
      void this.el.offsetWidth;
      this.el.classList.add('pop');
    }
    this.position();
  }

  private position(): void {
    const { app } = this.ctx;
    const b = app.selectionBounds();
    if (!b) return;
    const tl = worldToScreen(app.cam, b.x, b.y);
    const br = worldToScreen(app.cam, b.x + b.w, b.y + b.h);
    const left = app.railInset;
    const right = app.viewW - 8, bottom = app.viewH - 8;
    const sel = app.selected();
    const plus = sel.length === 1 && (sel[0].type === 'note' || sel[0].type === 'shape') && !sel[0].locked;
    const gap = plus ? (matchMedia('(pointer: coarse)').matches ? 62 : 54) : 12;
    let top = tl.y;
    for (const o of sel) if (o.type === 'frame') top = Math.min(top, (o.y - frameTitleHeight(o, app.cam.z)) * app.cam.z + app.cam.y);
    // Die Blase sitzt mit fester Größe über ihrem Punkt; die Leiste darf sie nicht verdecken.
    for (const o of sel) if (o.type === 'comment') top = Math.min(top, o.y * app.cam.z + app.cam.y - 34);
    const cx = (tl.x + br.x) / 2, cy = (tl.y + br.y) / 2;
    this.el.style.maxWidth = `${right - left}px`;
    this.el.classList.remove('upright');
    const space = Math.max(tl.x - left, right - br.x);
    const above = top - 8, below = bottom - br.y;
    // Hohe Elemente: falls nötig die Aktionen als Spalte neben die Auswahl setzen.
    if (Math.max(above, below) < this.el.offsetHeight + gap && space < this.el.offsetWidth + gap && space >= 68 && sel[0].type === 'note') {
      this.el.classList.add('upright');
    }
    const w = this.el.offsetWidth, h = this.el.offsetHeight;
    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));
    let x = cx - w / 2, y = top - gap - h;
    if (above < h + gap) {
      if (below >= h + gap) y = br.y + gap;
      else if (space >= w + gap) {
        x = right - br.x >= w + gap ? br.x + gap : tl.x - gap - w;
        y = cy - h / 2;
      } else if (space >= w + 10 && Math.max(cy - 8, bottom - cy) >= h + 16) {
        // Schmale Lücke seitlich: ober- oder unterhalb des mittleren Plus-Griffs.
        x = right - br.x >= w + 10 ? br.x + 10 : tl.x - 10 - w;
        y = cy - 8 >= h + 16 ? cy - 16 - h : cy + 16;
      } else {
        // Bei sehr hohem Zoom seitlich am mittleren Plus-Griff vorbeirücken.
        if (plus && Math.max(cx - left, right - cx) >= w + 16) x = cx - left >= w + 16 ? cx - 16 - w : cx + 16;
        y = above >= below ? top - h - 10 : br.y + 10;
      }
    }
    this.el.style.left = `${Math.round(clamp(x, left, right - w))}px`;
    this.el.style.top = `${Math.round(clamp(y, 8, bottom - h))}px`;
  }

  // ---------- Bausteine ----------

  private side(): 'top' | 'bottom' {
    return this.el.getBoundingClientRect().top > innerHeight / 2 ? 'top' : 'bottom';
  }

  private patch(objs: Obj[], fn: (o: Obj) => Partial<Obj> | null): void {
    const { board } = this.ctx.app;
    board.action(() => {
      board.transact(() => {
        for (const o of objs) {
          if (o.locked) continue;
          const p = fn(o);
          if (p) board.update(o.id, p);
        }
      });
    });
  }

  private button(ic: string, tip: string, onClick: (b: HTMLButtonElement) => void, opts: { pressed?: boolean; kbd?: string; label?: string; cls?: string } = {}): HTMLButtonElement {
    const b = html<HTMLButtonElement>(
      `<button type="button" class="${opts.label ? 'btn-ghost' : 'btn-icon sm'} ${opts.cls ?? ''}" data-tip="${esc(tip)}" ${opts.kbd ? `data-kbd="${opts.kbd}"` : ''} aria-label="${esc(tip)}" ${opts.pressed !== undefined ? `aria-pressed="${opts.pressed}"` : ''}>${ic ? icon(ic, 'sm') : ''}${opts.label ? `<span>${esc(opts.label)}</span>` : ''}</button>`,
    );
    b.onclick = () => onClick(b);
    return b;
  }

  private colorButton(cssColor: string, tip: string, open: (b: HTMLButtonElement) => HTMLElement): HTMLButtonElement {
    const b = html<HTMLButtonElement>(`<button type="button" class="swatch" data-tip="${esc(tip)}" aria-label="${esc(tip)}" aria-haspopup="true"><i style="--c:${cssColor}" class="${cssColor === 'transparent' ? 'none' : ''}"></i></button>`);
    b.onclick = () => openPopover(this.ctx.root, open(b), b, { side: this.side(), align: 'center' });
    return b;
  }

  private swatches<T extends string>(values: T[], current: T | undefined, css: (v: T) => string, name: (v: T) => string, pick: (v: T) => void, cols = 6, field = 'color'): HTMLElement {
    const grid = html(`<div class="swatch-grid" style="grid-template-columns: repeat(${values.length > 12 ? 5 : cols}, 36px)"></div>`);
    for (const v of values) {
      const c = css(v);
      const s = html<HTMLButtonElement>(`<button type="button" class="swatch" aria-pressed="${v === current}" aria-label="${esc(name(v))}" data-tip="${esc(name(v))}"><i style="--c:${c}" class="${c === 'transparent' ? 'none' : ''}"></i></button>`);
      s.onclick = () => {
        current = v;
        pick(v);
        grid.querySelectorAll('.swatch').forEach(x => x.setAttribute('aria-pressed', String(x === s)));
      };
      grid.append(s);
    }
    moreColors(this.ctx, grid, () => css(current ?? values[0]), c => pick(c as T), field);
    return grid;
  }

  private widths(values: number[], current: number | undefined, pick: (w: number) => void): HTMLElement {
    const row = html('<div class="width-row"></div>');
    for (const w of values) {
      const b = html<HTMLButtonElement>(`<button type="button" class="btn-icon sm width-btn line" aria-pressed="${w === current}" aria-label="Stärke ${w}" data-tip="${w} px"><i style="height:${Math.max(1, Math.min(8, w))}px"></i></button>`);
      b.onclick = () => {
        pick(w);
        row.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      };
      row.append(b);
    }
    return row;
  }

  private dropdown<T extends string | number>(label: string, tip: string, items: Array<[T, string]>, current: T | undefined, pick: (v: T) => void, ic = ''): HTMLButtonElement {
    const b = html<HTMLButtonElement>(`<button type="button" class="btn-ghost" data-tip="${esc(tip)}" aria-label="${esc(tip)}" aria-haspopup="menu">${ic ? icon(ic, 'sm') : ''}<span>${esc(label)}</span>${icon('chev', 'xs chev')}</button>`);
    b.onclick = () => {
      const m = html('<div class="popover menu compact" role="menu"></div>');
      for (const [v, l] of items) {
        const it = html<HTMLButtonElement>(`<button type="button" class="menu-item" role="menuitemradio" aria-checked="${v === current}"><span class="grow">${esc(l)}</span>${v === current ? icon('check', 'sm') : ''}</button>`);
        it.onclick = () => {
          closePopover();
          pick(v);
        };
        m.append(it);
      }
      openPopover(this.ctx.root, m, b, { side: this.side(), align: 'start' });
    };
    return b;
  }

  private panel(...children: HTMLElement[]): HTMLElement {
    const p = html('<div class="popover ctx-pop"></div>');
    p.append(...children);
    return p;
  }

  private label(t: string): HTMLElement {
    return html(`<div class="menu-label">${esc(t)}</div>`);
  }

  // ---------- Inhalt je Auswahl ----------

  private build(objs: Obj[]): HTMLElement[] {
    const out: HTMLElement[] = [];
    const sep = () => out.push(html('<span class="vsep"></span>'));
    const types = new Set(objs.map(o => o.type));
    const one = types.size === 1 ? objs[0].type : null;
    const allLocked = objs.every(o => o.locked);

    if (!allLocked && one) out.push(...this.typeControls(one, objs));
    if (!allLocked && objs.length > 1) {
      if (out.length) sep();
      out.push(this.alignButton(objs.length));
      const unlockedObjs = objs.filter(o => !o.locked);
      const grouped = unlockedObjs.some(o => o.group);
      if (grouped || unlockedObjs.length >= 2) {
        out.push(this.button(grouped ? 'ungroup' : 'group', grouped ? 'Gruppierung aufheben' : 'Gruppieren', () => this.ctx.run(grouped ? 'arrange.ungroup' : 'arrange.group'), { kbd: grouped ? 'Shift+Mod+G' : 'Mod+G' }));
      }
    }
    const actions = html('<div class="actions"></div>');
    if (out.length) sep();
    if (!allLocked) {
      actions.append(this.button('copy', 'Kopieren', () => this.ctx.run('edit.copy'), { kbd: 'Mod+C' }));
      actions.append(this.button('trash', 'Löschen', () => this.ctx.run('edit.delete'), { kbd: 'Delete', cls: 'danger' }));
    }
    if (allLocked) actions.append(this.button('lock', 'Entsperren', () => this.ctx.run('arrange.lock'), { pressed: true, kbd: 'Shift+Mod+L' }));
    actions.append(this.button('more', 'Mehr', b => this.moreMenu(b)));
    out.push(actions);
    return out;
  }

  private typeControls(type: Obj['type'], objs: Obj[]): HTMLElement[] {
    const { app } = this.ctx;
    const s = app.state;
    const first = objs[0] as Obj & Record<string, unknown>;
    const out: HTMLElement[] = [];
    switch (type) {
      case 'note': {
        out.push(html(`<span class="ctx-type sr-only">${icon('note', 'sm')}<span>Notiz</span></span>`));
        const color = first.color as NoteColor;
        out.push(this.colorButton(paint(`--note-${color}`), 'Farbe', () => this.panel(this.swatches(papers(), color, c => paint(`--note-${c}`), c => paperName(c), c => {
          s.noteColor = c;
          s.emit('prefs');
          this.patch(objs, () => ({ color: c }));
        }, 5))));
        const fs = first.fontSize as number;
        out.push(this.dropdown(NOTE_SIZES.find(([v]) => v === fs)?.[1] ?? `${fs}`, 'Schriftgröße', NOTE_SIZES.map(([v, l]) => [v, l === 'Auto' ? 'Automatisch' : `${l} · ${v}`] as [number, string]), fs, v => this.patch(objs, () => ({ fontSize: v }))));
        out.push(this.alignToggle(objs, first.align as TextAlign));
        const votes = objs.reduce((n, o) => n + ((o as { votes?: string[] }).votes?.length ?? 0), 0);
        const mine = objs.some(o => (o as { votes?: string[] }).votes?.includes(this.ctx.user.id));
        const v = this.button('vote', mine ? 'Stimme zurücknehmen' : 'Abstimmen', () => app.board.action(() => toggleVote(app, this.ctx.user.id)), { pressed: mine, cls: 'vote-btn' });
        if (votes) v.append(html(`<span class="vote-count">${votes}</span>`));
        out.push(v);
        break;
      }
      case 'shape': {
        const kind = first.kind as ShapeKind;
        const kb = this.button(shapeIcon(kind), 'Form ändern', b => {
          const grid = html('<div class="icon-grid"></div>');
          for (const k of SHAPE_KINDS) {
            const it = this.button(shapeIcon(k), k, () => {
              closePopover();
              this.patch(objs, () => ({ kind: k }));
            }, { pressed: k === kind });
            grid.append(it);
          }
          openPopover(this.ctx.root, this.panel(grid), b, { side: this.side(), align: 'center' });
        });
        out.push(kb);
        const fill = first.fill as Fill;
        out.push(this.colorButton(fillVar(fill), 'Füllung', () => this.panel(this.swatches(fills(), fill, fillVar, fillName, f => this.patch(objs, () => ({ fill: f })), 6, 'fill'))));
        const stroke = first.stroke as InkColor;
        out.push(this.strokeButton(objs, stroke, first.strokeWidth as number, [0, 1, 2, 4, 6], 'stroke', 'strokeWidth'));
        const fs = first.fontSize as number;
        out.push(this.dropdown(`${fs}`, 'Schriftgröße', SHAPE_TEXT.map(v => [v, `${v}`] as [number, string]), fs, v => this.patch(objs, () => ({ fontSize: v })), 'textSize'));
        break;
      }
      case 'text': {
        const fs = first.fontSize as number;
        out.push(this.dropdown(`${fs}`, 'Schriftgröße', TEXT_SIZES.map(v => [v, `${v}`] as [number, string]), fs, v => this.patch(objs, () => ({ fontSize: v })), 'textSize'));
        out.push(this.button('bold', 'Fett', () => this.patch(objs, o => ({ bold: !(o as { bold: boolean }).bold })), { pressed: !!first.bold, kbd: 'Mod+B' }));
        const color = first.color as InkColor;
        out.push(this.colorButton(paint(`--ink-${color}`), 'Textfarbe', () => this.panel(this.swatches(INK_COLORS, color, c => paint(`--ink-${c}`), c => INK_NAMES[c], c => this.patch(objs, () => ({ color: c }))))));
        out.push(this.alignToggle(objs, first.align as TextAlign));
        break;
      }
      case 'line': {
        const style = first.style as LineStyle;
        const names: Record<LineStyle, string> = { straight: 'Gerade', elbow: 'Rechtwinklig', curve: 'Kurve' };
        out.push(this.button(style, `Linienart: ${names[style]}`, b => {
          const row = html('<div class="icon-grid"></div>');
          for (const st of ['straight', 'elbow', 'curve'] as LineStyle[]) {
            row.append(this.button(st, names[st], () => {
              closePopover();
              s.lineStyle = st;
              s.emit('prefs');
              this.patch(objs, () => ({ style: st, waypoints: undefined, autoDock: undefined, ctrl: undefined }));
            }, { pressed: st === style }));
          }
          openPopover(this.ctx.root, this.panel(row), b, { side: this.side(), align: 'center' });
        }));
        // Cycle forward, reverse, both, neither. Apply one direction to the selection.
        const start = first.startCap === 'arrow', end = first.endCap === 'arrow';
        const next = start ? (end ? 'keine' : 'beide') : (end ? 'zum Anfang' : 'zum Ende');
        out.push(this.button('arrowBoth', `Pfeilspitzen wechseln · ${next}`, () => {
          this.patch(objs, () => ({
            startCap: start !== end ? 'arrow' : 'none',
            endCap: end ? 'none' : 'arrow',
          }));
        }));
        out.push(this.button('', 'Anfang und Ende festlegen', b => this.capMenu(b, objs), { label: 'Enden' }));
        out.push(this.strokeButton(objs, first.color as InkColor, first.width as number, [1, 2, 3, 5, 8], 'color', 'width'));
        out.push(this.button('dash', 'Gestrichelt', () => this.patch(objs, o => ({ dashed: !(o as { dashed?: boolean }).dashed || undefined })), { pressed: !!first.dashed }));
        if (objs.length === 1) out.push(this.button('text', first.label ? 'Beschriftung bearbeiten' : 'Beschriftung hinzufügen', () => app.startEdit(first.id, false)));
        if (objs.some(o => o.type === 'line' && hasManualRouting(o))) out.push(this.button('straight', 'Automatische Linienführung', () => this.ctx.run('line.resetRoute')));
        break;
      }
      case 'pen':
        out.push(this.strokeButton(objs, first.color as InkColor, first.width as number, first.highlighter ? [8, 14, 20, 28] : [2, 3, 5, 8, 12], 'color', 'width'));
        break;
      case 'frame': {
        const fill = first.fill as Fill;
        out.push(this.colorButton(fillVar(fill), 'Hintergrund', () => this.panel(this.swatches(fills(), fill, fillVar, fillName, f => this.patch(objs, () => ({ fill: f })), 6, 'fill'))));
        if (objs.length === 1) out.push(this.button('text', 'Titel ändern', () => app.startEdit(first.id, true), { label: 'Titel', cls: 'frame-action' }));
        if (objs.length === 1) out.push(this.button('frame', 'Format', b => this.frameFormats(first, b), { label: 'Format', cls: 'frame-action' }));
        break;
      }
      case 'stamp': {
        const emoji = first.emoji as string;
        const b = html<HTMLButtonElement>(`<button type="button" class="emoji-btn sm" data-tip="Sticker ändern" aria-label="Sticker ändern">${esc(emoji)}</button>`);
        b.onclick = () => pickSticker(this.ctx.root, emoji, e => this.patch(objs, () => ({ emoji: e })));
        out.push(b);
        break;
      }
      case 'comment':
        if (objs.length === 1) {
          out.push(this.button('comment', 'Kommentar öffnen', () => openCommentPopover(this.ctx, first.id), { label: 'Öffnen' }));
          out.push(this.button('check', first.resolved ? 'Wieder öffnen' : 'Als erledigt markieren', () => this.patch(objs, o => ({ resolved: !(o as { resolved: boolean }).resolved })), { pressed: !!first.resolved }));
        }
        break;
      default:
        break;
    }
    return out;
  }

  private alignToggle(objs: Obj[], a: TextAlign): HTMLButtonElement {
    return this.button(alignIcon(a ?? 'left'), 'Ausrichtung', () => this.patch(objs, () => ({ align: nextAlign(a ?? 'left') })));
  }

  /** Anfang und Ende getrennt wählen – auch Punkte, nicht nur Pfeile. */
  private capMenu(anchor: HTMLButtonElement, objs: Obj[]): void {
    const row = (key: 'startCap' | 'endCap', label: string, start: boolean) => {
      const r = html(`<div class="width-row" role="group" aria-label="${label}"></div>`);
      for (const v of ['none', 'arrow', 'dot'] as Cap[]) {
        const name = v === 'none' ? 'kein Symbol' : v === 'arrow' ? 'Pfeil' : 'Punkt';
        const b = this.button(capIcon(v, start), `${label}: ${name}`, () => {
          this.patch(objs, () => ({ [key]: v }) as Partial<Obj>);
          r.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        }, { pressed: objs.every(o => (o as Line)[key] === v) });
        r.append(b);
      }
      return r;
    };
    openPopover(this.ctx.root, this.panel(
      this.label('Anfang'), row('startCap', 'Anfang', true),
      this.label('Ende'), row('endCap', 'Ende', false),
      this.button('swapEnds', 'Enden tauschen', () => {
        closePopover();
        this.patch(objs, o => {
          const line = this.ctx.app.board.get(o.id);
          return line?.type === 'line' ? { startCap: line.endCap, endCap: line.startCap } : null;
        });
      }, { label: 'Tauschen' }),
    ), anchor, { side: this.side(), align: 'center' });
  }

  private strokeButton(objs: Obj[], color: InkColor, width: number, widths: number[], colorKey: string, widthKey: string): HTMLButtonElement {
    const b = html<HTMLButtonElement>(`<button type="button" class="swatch ring" data-tip="Farbe und Stärke" aria-label="Farbe und Stärke" aria-haspopup="true"><i style="--c:${paint(`--ink-${color}`)}"></i></button>`);
    b.onclick = () => {
      const p = this.panel(
        this.label('Farbe'),
        this.swatches(INK_COLORS, color, c => paint(`--ink-${c}`), c => INK_NAMES[c], c => {
          if (objs.every(o => o.type === 'pen' && !o.highlighter)) {
            this.ctx.app.state.penColor = c;
            this.ctx.app.state.emit('prefs');
          }
          this.patch(objs, o => colorKey === 'stroke' && o.type === 'shape' && !o.strokeWidth && c.startsWith('#')
            ? { stroke: c, strokeWidth: 2 } : { [colorKey]: c } as Partial<Obj>);
        }, 6, colorKey),
        this.label('Stärke'),
        this.widths(widths, width, w => this.patch(objs, () => ({ [widthKey]: w }) as Partial<Obj>)),
      );
      openPopover(this.ctx.root, p, b, { side: this.side(), align: 'center' });
    };
    return b;
  }

  private alignButton(n: number): HTMLButtonElement {
    return this.button('alignLeft', 'Ausrichten und verteilen', b => {
      const grid = html('<div class="icon-grid cols3"></div>');
      for (const id of ['align.left', 'align.hcenter', 'align.right', 'align.top', 'align.vcenter', 'align.bottom'] as const) {
        const a = this.ctx.actions.get(id)!;
        grid.append(this.button(a.icon!, a.label, () => this.ctx.run(id), { kbd: a.kbd }));
      }
      if (n > 2) {
        for (const id of ['distribute.h', 'distribute.v'] as const) {
          const a = this.ctx.actions.get(id)!;
          grid.append(this.button(a.icon!, a.label, () => this.ctx.run(id), { kbd: a.kbd }));
        }
      }
      openPopover(this.ctx.root, this.panel(grid), b, { side: this.side(), align: 'center' });
    });
  }

  /** Rahmenformate wie bei Miro; die linke obere Ecke bleibt stehen. */
  private frameFormats(frame: Obj, anchor: HTMLButtonElement): void {
    const m = html('<div class="popover menu" role="menu" aria-label="Format"></div>');
    for (const [label, w, h] of FRAME_FORMATS) {
      const b = html<HTMLButtonElement>(`<button type="button" class="menu-item" role="menuitem"><span class="grow">${esc(label)}</span><kbd class="dim">${w} × ${h}</kbd></button>`);
      b.onclick = () => {
        closePopover();
        this.patch([frame], () => ({ w, h }));
      };
      m.append(b);
    }
    openPopover(this.ctx.root, m, anchor, { side: this.side() });
  }

  private moreMenu(anchor: HTMLButtonElement): void {
    const m = html('<div class="popover menu" role="menu"></div>');
    const add = (id: ActionId, label?: string, danger = false) => {
      const a = this.ctx.actions.get(id)!;
      const b = html<HTMLButtonElement>(`<button type="button" class="menu-item${danger ? ' danger' : ''}" role="menuitem">${a.icon ? icon(a.icon, 'sm') : '<span style="width:16px"></span>'}<span class="grow">${esc(label ?? a.label)}</span>${a.kbd ? `<kbd>${esc(keys(a.kbd))}</kbd>` : ''}</button>`);
      if (a.enabled && !a.enabled()) b.disabled = true;
      b.onclick = () => {
        closePopover();
        this.ctx.run(id);
      };
      m.append(b);
    };
    if (!this.ctx.app.selected().every(o => o.locked)) add('arrange.lock', 'Sperren');
    add('edit.duplicate');
    add('edit.copy');
    add('edit.cut');
    m.append(html('<div class="sep"></div>'));
    add('arrange.front');
    add('arrange.back');
    add('view.zoomSelection');
    m.append(html('<div class="sep"></div>'));
    add('file.export', 'Auswahl exportieren …');
    add('edit.delete', undefined, true);
    openPopover(this.ctx.root, m, anchor, { side: this.side(), align: 'end' });
  }
}
