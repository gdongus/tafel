import { moreColors, paint } from './color';
import { papers } from './schemes';
import { pickSticker } from './stickers';
import { INK_COLORS, SHAPE_KINDS, type InkColor, type LineStyle, type NoteColor, type ShapeKind } from '../model/types';
import { insertTemplate, TEMPLATES } from '../io/templates';
import type { Tool } from '../state';
import { closePopover, esc, html, initials, openPopover, popoverOpen, toast } from './dom';
import type { Ctx } from './ctx';
import { icon } from './icons';
import { fmtTime, openFramesPanel, openMainMenu, openTimer, timerLeft, timerState } from './panels';
import { openShare } from './share';

const shapeIcon = (k: ShapeKind) => (k === 'arrow' ? 'arrowShape' : k);
const SHAPE_NAMES: Record<ShapeKind, string> = { rect: 'Rechteck', round: 'Abgerundet', ellipse: 'Ellipse', triangle: 'Dreieck', diamond: 'Raute', hexagon: 'Sechseck', star: 'Stern', arrow: 'Pfeil' };
const NOTE_NAMES: Partial<Record<NoteColor, string>> = { yellow: 'Zitronengelb', ochre: 'Ocker', lime: 'Limette', orange: 'Sand', pink: 'Pink', violet: 'Gletscherblau', blue: 'Blau', teal: 'Türkis', green: 'Grün', gray: 'Grau' };
export function paperName(c: NoteColor) {
  const colors = papers();
  const i = colors.indexOf(c);
  return colors.length === 20 && i >= 0 ? `Ton ${1 + Math.floor(i / 5)} · ${['Zart', 'Hell', 'Original', 'Dunkel', 'Tief'][i % 5]}` : NOTE_NAMES[c] ?? c;
}
export const INK_NAMES: Record<InkColor, string> = { dark: 'Schwarz', gray: 'Grau', red: 'Rot', orange: 'Orange', yellow: 'Gelb', green: 'Grün', teal: 'Türkis', blue: 'Blau', violet: 'Violett', pink: 'Rosa', white: 'Weiß' };
const LINE_NAMES: Record<LineStyle, string> = { straight: 'Gerade', elbow: 'Rechtwinklig', curve: 'Kurve' };

/** Baut die feste Oberfläche: Werkzeugleiste, Kopfleisten, Zoom, Status, Leer-Hinweis. */
export function buildChrome(ctx: Ctx): void {
  buildToolbar(ctx);
  buildTopLeft(ctx);
  buildTopRight(ctx);
  buildZoombar(ctx);
  buildBottomLeft(ctx);
  buildEmptyHint(ctx);
  initFocusMode(ctx);
}

// ---------- Werkzeugleiste ----------

function buildToolbar(ctx: Ctx): void {
  const { app } = ctx;
  const s = app.state;
  const bar = html(`<div class="floating toolbar" role="toolbar" aria-label="Werkzeuge" aria-orientation="horizontal"></div>`);
  // Untermenüs am dauerhaften Knopf verankern, da „Mehr“ beim Öffnen schließt.
  const show = (menu: HTMLElement, button: HTMLElement) => {
    if (!bar.contains(button)) {
      closePopover();
      button = moreB;
    }
    openPopover(ctx.root, menu, button, { side: innerWidth <= 640 ? 'top' : 'bottom', align: 'center' });
  };
  const btn = (id: string, ic: string, tip: string, kbd?: string, flyout = false, parent: HTMLElement = bar) => {
    const b = html<HTMLButtonElement>(`<button type="button" class="btn-icon" data-id="${id}" data-tip="${esc(tip)}" ${kbd ? `data-kbd="${kbd}"` : ''} aria-label="${esc(tip)}">${icon(ic)}${flyout ? '<span class="corner"></span>' : ''}</button>`);
    parent.append(b);
    return b;
  };
  const toolBtn = (tool: Tool, ic: string, tip: string, kbd: string, fly?: (b: HTMLButtonElement) => HTMLElement, parent: HTMLElement = bar) => {
    const b = btn(tool, ic, tip, kbd, !!fly, parent);
    b.dataset.tool = tool;
    b.onclick = () => {
      const wasActive = s.tool === tool;
      if (!wasActive) s.setTool(tool);
      if (fly && (wasActive || tool !== 'select')) show(fly(b), b);
    };
    if (tool !== 'select') {
      b.dataset.tip = tip + ' · Doppelklick zum Feststellen';
      b.ondblclick = () => {
        closePopover();
        s.setTool(tool, !s.sticky);
      };
    }
    return b;
  };

  toolBtn('select', 'select', 'Auswählen', 'V');
  bar.append(html('<div class="sep"></div>'));

  const makeTemplates = (parent: HTMLElement) => {
    const b = btn('templates', 'template', 'Vorlagen', undefined, false, parent);
    b.onclick = () => show(templatesMenu(ctx), b);
    return b;
  };
  const makeComment = (parent: HTMLElement, inFly = false) => {
    const b = toolBtn('comment', 'comment', 'Kommentar', 'C', undefined, parent);
    if (inFly) b.onclick = () => { s.setTool('comment'); closePopover(); };
    return b;
  };

  toolBtn('note', 'note', 'Notiz', 'N', () => {
    const f = html(`<div class="flyout grid5" role="menu" aria-label="Notizfarbe"><div class="label">Notiz</div></div>`);
    const choose = (c: NoteColor) => {
      s.noteColor = c;
      s.emit('prefs');
      s.setTool('note', s.sticky);
      closePopover();
    };
    for (const c of papers()) {
      const sw = html<HTMLButtonElement>(`<button type="button" class="swatch big" aria-pressed="${s.noteColor === c}" aria-label="${paperName(c)}" data-tip="${paperName(c)}"><i style="--c:var(--note-${c})"></i></button>`);
      sw.onclick = () => choose(c);
      f.append(sw);
    }
    moreColors(ctx, f, () => paint(`--note-${s.noteColor}`), choose);
    return f;
  });
  toolBtn('text', 'text', 'Text', 'T');
  const shapeB = toolBtn('shape', shapeIcon(s.shapeKind), 'Formen', 'S', () => {
    const f = html(`<div class="flyout grid4" role="menu" aria-label="Formen"><div class="label">Formen</div></div>`);
    for (const k of SHAPE_KINDS) {
      const b = html<HTMLButtonElement>(`<button type="button" class="btn-icon" aria-pressed="${s.shapeKind === k}" data-tip="${SHAPE_NAMES[k]}" ${k === 'rect' ? 'data-kbd="R"' : k === 'ellipse' ? 'data-kbd="O"' : ''} aria-label="${SHAPE_NAMES[k]}">${icon(shapeIcon(k))}</button>`);
      b.onclick = () => {
        s.shapeKind = k;
        s.emit('prefs');
        s.setTool('shape', s.sticky);
        closePopover();
      };
      f.append(b);
    }
    return f;
  });
  const lineB = toolBtn('line', s.lineStyle, 'Verbindungslinie', 'L', () => {
    const f = html(`<div class="flyout" role="menu" aria-label="Linien"><div class="label">Linie</div><div class="row"></div></div>`);
    const row = f.querySelector('.row')!;
    for (const st of ['straight', 'elbow', 'curve'] as LineStyle[]) {
      const b = html<HTMLButtonElement>(`<button type="button" class="btn-icon" aria-pressed="${s.lineStyle === st}" data-tip="${LINE_NAMES[st]}" aria-label="${LINE_NAMES[st]}">${icon(st)}</button>`);
      b.onclick = () => {
        s.lineStyle = st;
        s.emit('prefs');
        s.setTool('line', s.sticky);
        closePopover();
      };
      row.append(b);
    }
    return f;
  });
  bar.append(html('<div class="sep"></div>'));
  const penB = btn('pen', 'pen', 'Stift', 'P', true);
  penB.dataset.tool = 'pen';
  let lastDraw: Tool = 'pen';
  penB.onclick = () => {
    const active = s.tool === 'pen' || s.tool === 'highlighter' || s.tool === 'eraser';
    if (!active) s.setTool(lastDraw);
    show(penFlyout(ctx), penB);
  };
  penB.ondblclick = () => s.setTool(lastDraw, true);
  toolBtn('frame', 'frame', 'Frame', 'F');
  const makeStamp = (parent: HTMLElement) => {
    const button = toolBtn('stamp', 'stamp', 'Sticker', 'K', undefined, parent);
    // The modal would otherwise intercept the second click.
    let timer = 0;
    const choose = () => pickSticker(ctx.root, s.stamp, emoji => {
      s.stamp = emoji;
      s.emit('prefs');
      s.setTool('stamp', s.tool === 'stamp' && s.sticky);
    });
    button.onclick = e => {
      clearTimeout(timer);
      if (!e.detail) choose();
      else timer = window.setTimeout(() => { if (button.isConnected) choose(); }, 320);
    };
    button.ondblclick = () => {
      clearTimeout(timer);
      closePopover();
      s.setTool('stamp', !(s.tool === 'stamp' && s.sticky));
    };
    return button;
  };
  const makeImage = (parent: HTMLElement, closeFirst = false) => {
    const b = btn('image', 'image', 'Bild', 'Shift+Mod+U', false, parent);
    b.onclick = () => { if (closeFirst) closePopover(); ctx.run('insert.image'); };
    return b;
  };
  // Übrige Werkzeuge: auf breitem Desktop hinter „Mehr“, auf schmalen Bildschirmen direkt in der Leiste.
  const appendOverflow = (parent: HTMLElement, inFly = false) => {
    makeTemplates(parent).classList.add('is-overflow');
    makeComment(parent, inFly).classList.add('is-overflow');
    makeStamp(parent).classList.add('is-overflow');
    makeImage(parent, inFly).classList.add('is-overflow');
  };
  appendOverflow(bar);
  const moreB = btn('more-tools', 'plus', 'Mehr Werkzeuge');
  moreB.onclick = () => {
    const f = html(`<div class="flyout grid4 more-fly" role="menu" aria-label="Mehr Werkzeuge"><div class="label">Mehr</div></div>`);
    appendOverflow(f, true);
    show(f, moreB);
    syncTools();
  };

  const syncTools = () => {
    const t = s.tool;
    if (t === 'pen' || t === 'highlighter' || t === 'eraser') lastDraw = t;
    ctx.root.querySelectorAll<HTMLButtonElement>('.toolbar [data-tool], .more-fly [data-tool]').forEach(b => {
      const on = b.dataset.tool === t || (b === penB && (t === 'pen' || t === 'highlighter' || t === 'eraser'));
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('sticky', on && s.sticky);
    });
    moreB.setAttribute('aria-pressed', String(t === 'comment' || t === 'stamp'));
    moreB.classList.toggle('sticky', s.sticky && (t === 'stamp' || t === 'comment'));
    penB.innerHTML = icon(lastDraw) + '<span class="corner"></span>';
    shapeB.innerHTML = icon(shapeIcon(s.shapeKind)) + '<span class="corner"></span>';
    lineB.innerHTML = icon(s.lineStyle) + '<span class="corner"></span>';
    bar.querySelectorAll('.tool-lock').forEach(el => el.remove());
    bar.querySelectorAll('.sticky').forEach(b => b.append(html(`<span class="tool-lock" aria-label="Festgestellt, Esc zum Beenden">${icon('lock')}</span>`)));
  };
  s.on('tool', syncTools);
  s.on('prefs', syncTools);
  ctx.root.append(bar);
  syncTools();
}

function penFlyout(ctx: Ctx): HTMLElement {
  const s = ctx.app.state;
  const f = html(`<div class="flyout pen-fly" role="menu" aria-label="Stift"><div class="row tools"></div><div class="label">Farbe</div><div class="row colors"></div><div class="label">Stärke</div><div class="row widths"></div></div>`);
  const tools = f.querySelector('.tools')!;
  for (const [t, label, kbd] of [['pen', 'Stift', 'P'], ['highlighter', 'Textmarker', 'Shift+P'], ['eraser', 'Radierer', 'E']] as Array<[Tool, string, string]>) {
    const b = html<HTMLButtonElement>(`<button type="button" class="btn-icon" aria-pressed="${s.tool === t}" data-tip="${label}" data-kbd="${kbd}" aria-label="${label}">${icon(t)}</button>`);
    b.onclick = () => {
      s.setTool(t);
      tools.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    };
    tools.append(b);
  }
  const colors = f.querySelector('.colors')!;
  const hl = () => s.tool === 'highlighter';
  const choose = (c: InkColor) => {
    if (hl()) s.highlighterColor = c;
    else {
      s.penColor = c;
      if (s.tool === 'eraser') s.setTool('pen');
    }
    s.emit('prefs');
  };
  for (const c of INK_COLORS.filter(c => c !== 'white')) {
    const cur = hl() ? s.highlighterColor : s.penColor;
    const b = html<HTMLButtonElement>(`<button type="button" class="swatch" aria-pressed="${cur === c}" aria-label="${INK_NAMES[c]}"><i style="--c:var(--ink-${c})"></i></button>`);
    b.onclick = () => {
      choose(c);
      colors.querySelectorAll('.swatch').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    };
    colors.append(b);
  }
  moreColors(ctx, colors, () => paint(`--ink-${hl() ? s.highlighterColor : s.penColor}`), choose);
  const widths = f.querySelector('.widths')!;
  for (const w of [2, 3, 5, 8, 12]) {
    const b = html<HTMLButtonElement>(`<button type="button" class="btn-icon sm width-btn" aria-pressed="${s.penWidth === w}" aria-label="Stärke ${w}"><i style="width:${Math.min(16, w + 2)}px;height:${Math.min(16, w + 2)}px"></i></button>`);
    b.onclick = () => {
      s.penWidth = w;
      s.emit('prefs');
      widths.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    };
    widths.append(b);
  }
  return f;
}

export function templatesMenu(ctx: Ctx): HTMLElement {
  const el = html(`<div class="flyout templates-fly" role="menu" aria-label="Vorlagen"><div class="label">Vorlagen</div></div>`);
  for (const t of TEMPLATES) {
    const b = html<HTMLButtonElement>(`<button type="button" class="menu-item tall" role="menuitem"><span class="grow"><b>${esc(t.name)}</b><small>${esc(t.description)}</small></span></button>`);
    b.onclick = () => {
      closePopover();
      insertTemplate(ctx.app, t);
    };
    el.append(b);
  }
  return el;
}

// ---------- Oben links ----------

function buildTopLeft(ctx: Ctx): void {
  const { app } = ctx;
  const el = html(`<div class="floating topleft">
    <div class="logo" aria-hidden="true">${icon('logo')}</div>
    <span class="wordmark" aria-hidden="true">tafel</span>
    <span class="vsep tall"></span>
    <input class="board-name" spellcheck="false" maxlength="80" aria-label="Board-Name" placeholder="Unbenanntes Board">
    <button type="button" class="btn-icon" data-menu aria-label="Menü" data-tip="Menü" aria-haspopup="menu">${icon('chev')}</button>
  </div>`);
  const input = el.querySelector<HTMLInputElement>('.board-name')!;
  const fit = () => {
    input.style.width = `${Math.max(60, Math.min(280, (input.value || input.placeholder).length * 8.2 + 20))}px`;
  };
  const sync = () => {
    const name = app.board.getMeta<string>('name') ?? '';
    if (document.activeElement !== input) input.value = name;
    document.title = `${name || 'Unbenanntes Board'} · tafel`;
    fit();
  };
  input.addEventListener('input', () => {
    app.board.setMeta('name', input.value);
    fit();
  });
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter' || e.key === 'Escape') input.blur();
  });
  input.addEventListener('focus', () => input.select());
  app.board.onMeta(sync);
  sync();
  const menu = el.querySelector<HTMLButtonElement>('[data-menu]')!;
  menu.onclick = () => openMainMenu(ctx, menu);
  ctx.root.append(el);
}

// ---------- Oben rechts ----------

let beeped = 0;

function beep(): void {
  try {
    const ac = new AudioContext();
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.15, ac.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.6);
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + 0.65);
    o.onended = () => void ac.close();
  } catch {
    /* ohne Ton */
  }
}

function buildTopRight(ctx: Ctx): void {
  const { app, collab } = ctx;
  const el = html(`<div class="floating topright">
    <button type="button" class="timer-chip" data-timer-chip hidden aria-label="Timer">${icon('timer', 'sm')}<span></span></button>
    <button type="button" class="btn-icon" data-timer data-tip="Timer" aria-label="Timer">${icon('timer')}</button>
    <button type="button" class="btn-icon" data-comments data-tip="Kommentar" aria-label="Kommentar" aria-pressed="false">${icon('comment')}</button>
    <div class="avatars" role="group" aria-label="Im Board"></div>
    <button type="button" class="btn-primary" data-share aria-label="Teilen">${icon('link')}<span class="label">Teilen</span></button>
  </div>`);
  const avatars = el.querySelector<HTMLElement>('.avatars')!;
  const renderAvatars = () => {
    const peers = collab.peers();
    avatars.innerHTML = '';
    const shown = peers.slice(0, 4);
    for (const p of shown) {
      const following = app.following === p.clientId;
      const b = html<HTMLButtonElement>(`<button type="button" class="avatar${following ? ' following' : ''}" style="--pc:${esc(p.color)}" data-tip="${esc(following ? `${p.name} nicht mehr folgen` : `${p.name} folgen`)}" aria-label="${esc(p.name)} folgen">${esc(initials(p.name))}</button>`);
      b.onclick = () => {
        app.following = following ? null : p.clientId;
        app.root.dispatchEvent(new CustomEvent('tafel:follow'));
        renderAvatars();
      };
      avatars.append(b);
    }
    if (peers.length > shown.length) avatars.append(html(`<span class="avatar more">+${peers.length - shown.length}</span>`));
    const me = html<HTMLButtonElement>(`<button type="button" class="avatar me" style="--pc:${esc(ctx.user.color)}" data-tip="${esc(ctx.user.name)} (du)" aria-label="Du: ${esc(ctx.user.name)}">${esc(initials(ctx.user.name))}</button>`);
    me.onclick = () => openShare(ctx);
    avatars.append(me);
  };
  let last = '';
  collab.onChange(() => {
    // Nur neu zeichnen, wenn sich Personen geändert haben (nicht bei jeder Zeigerbewegung).
    const key = collab.peers().map(p => `${p.clientId}:${p.name}:${p.color}`).join('|') + `|${app.following}|${ctx.user.name}|${ctx.user.color}`;
    if (key !== last) {
      last = key;
      renderAvatars();
    }
  });
  app.root.addEventListener('tafel:follow', () => {
    last = '';
    renderAvatars();
  });
  renderAvatars();

  const share = el.querySelector<HTMLButtonElement>('[data-share]')!;
  share.onclick = () => openShare(ctx, share);
  const timerBtn = el.querySelector<HTMLButtonElement>('[data-timer]')!;
  timerBtn.onclick = () => openTimer(ctx, timerBtn);
  const commentsBtn = el.querySelector<HTMLButtonElement>('[data-comments]')!;
  commentsBtn.onclick = () => app.state.setTool('comment');
  const syncComments = () => commentsBtn.setAttribute('aria-pressed', String(app.state.tool === 'comment'));
  app.state.on('tool', syncComments);
  syncComments();

  const chip = el.querySelector<HTMLButtonElement>('[data-timer-chip]')!;
  chip.onclick = () => openTimer(ctx, chip);
  let tick = 0;
  const syncTimer = () => {
    const t = timerState(ctx);
    clearInterval(tick);
    chip.hidden = !t;
    timerBtn.hidden = !!t;
    if (!t) return;
    const upd = () => {
      const left = timerLeft(t);
      chip.querySelector('span')!.textContent = fmtTime(left);
      const done = left <= 0;
      chip.classList.toggle('done', done);
      if (done && t.end !== undefined) {
        clearInterval(tick);
        if (beeped !== t.end && Date.now() - t.end < 5000) {
          beeped = t.end;
          beep();
        }
      }
    };
    upd();
    if (t.end !== undefined) tick = window.setInterval(upd, 250);
  };
  app.board.onMeta(syncTimer);
  syncTimer();
  ctx.root.append(el);
}

// ---------- Zoom ----------

function buildZoombar(ctx: Ctx): void {
  const { app } = ctx;
  const el = html(`<div class="floating zoombar" role="group" aria-label="Zoom">
    <button type="button" class="btn-icon" data-minimap data-tip="Minikarte" data-kbd="M" aria-label="Minikarte">${icon('minimap', 'sm')}</button>
    <span class="vsep"></span>
    <button type="button" class="btn-icon" data-out data-tip="Verkleinern" data-kbd="Mod+-" aria-label="Verkleinern">${icon('minus', 'sm')}</button>
    <button type="button" class="zoom-label" aria-label="Zoomstufe" aria-haspopup="menu">100 %</button>
    <button type="button" class="btn-icon" data-in data-tip="Vergrößern" data-kbd="Mod+=" aria-label="Vergrößern">${icon('plus', 'sm')}</button>
  </div>`);
  el.querySelector<HTMLButtonElement>('[data-out]')!.onclick = () => ctx.run('view.zoomOut');
  el.querySelector<HTMLButtonElement>('[data-in]')!.onclick = () => ctx.run('view.zoomIn');
  const mm = el.querySelector<HTMLButtonElement>('[data-minimap]')!;
  mm.onclick = () => ctx.run('view.minimap');
  app.root.addEventListener('tafel:minimap-state', e => mm.setAttribute('aria-pressed', String((e as CustomEvent<boolean>).detail)));
  const label = el.querySelector<HTMLButtonElement>('.zoom-label')!;
  label.onclick = () => {
    const m = html(`<div class="popover menu" role="menu" aria-label="Zoom"></div>`);
    const add = (text: string, kbd: string | undefined, run: () => void) => {
      const b = html<HTMLButtonElement>(`<button type="button" class="menu-item" role="menuitem"><span class="grow">${esc(text)}</span>${kbd ? `<kbd>${esc(kbd)}</kbd>` : ''}</button>`);
      b.onclick = () => {
        closePopover();
        run();
      };
      m.append(b);
    };
    add('Alles zeigen', '⇧1', () => ctx.run('view.fit'));
    if (app.state.selection.size) add('Auf Auswahl zoomen', '⇧2', () => ctx.run('view.zoomSelection'));
    m.append(html('<div class="sep"></div>'));
    for (const z of [0.25, 0.5, 1, 1.5, 2, 4]) {
      add(`${z * 100} %`, z === 1 ? '⇧0' : undefined, () => {
        const c = app.cam, cx = app.viewW / 2, cy = app.viewH / 2;
        app.animateCam({ x: cx - ((cx - c.x) / c.z) * z, y: cy - ((cy - c.y) / c.z) * z, z }, 200);
      });
    }
    openPopover(ctx.root, m, label, { side: 'top', align: 'end' });
  };
  let raf = 0;
  app.onCam(() => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      label.textContent = `${Math.round(app.cam.z * 100)} %`;
    });
  });
  ctx.root.append(el);
}

// ---------- Unten links ----------

function buildBottomLeft(ctx: Ctx): void {
  const { collab } = ctx;
  const el = html(`<div class="floating bottomleft">
    <button type="button" class="btn-icon sm" data-undo data-tip="Rückgängig" data-kbd="Mod+Z" aria-label="Rückgängig">${icon('undo', 'sm')}</button>
    <button type="button" class="btn-icon sm" data-redo data-tip="Wiederholen" data-kbd="Shift+Mod+Z" aria-label="Wiederholen">${icon('redo', 'sm')}</button>
    <span class="vsep"></span>
    <button type="button" class="status" data-status aria-label="Verbindung"><span class="live"></span><span class="txt">Offline</span></button>
    <span class="vsep"></span>
    <button type="button" class="btn-icon sm" data-frames data-tip="Frames" data-kbd="Shift+F" aria-label="Frames">${icon('frame', 'sm')}</button>
    <button type="button" class="btn-icon sm" data-help data-tip="Keyboard shortcuts" data-kbd="?" aria-label="Keyboard shortcuts">${icon('keyboard', 'sm')}</button>
  </div>`);
  // Rückgängig/Wiederholen sitzen unten links statt am Ende der Werkzeugleiste.
  const mUndo = el.querySelector<HTMLButtonElement>('[data-undo]')!;
  const mRedo = el.querySelector<HTMLButtonElement>('[data-redo]')!;
  mUndo.onclick = () => ctx.run('edit.undo');
  mRedo.onclick = () => ctx.run('edit.redo');
  const syncUndo = () => {
    mUndo.disabled = !ctx.app.board.undo.canUndo();
    mRedo.disabled = !ctx.app.board.undo.canRedo();
  };
  for (const ev of ['stack-item-added', 'stack-item-popped', 'stack-cleared'] as const) ctx.app.board.undo.on(ev, syncUndo);
  syncUndo();
  const status = el.querySelector<HTMLButtonElement>('[data-status]')!;
  const txt = status.querySelector('.txt')!;
  let last = '';
  const sync = () => {
    const n = collab.peers().length;
    const st = collab.status();
    const ps = ctx.persistState();
    const t =
      ps === 'session'
        ? 'Nicht gespeichert'
        : st === 'unreachable'
          ? 'Vermittlung nicht erreichbar'
          : n > 0
            ? `${n + 1} online`
            : collab.signalingConnected()
              ? 'Live bereit'
              : !collab.live
                ? 'Lokal'
                : st === 'offline'
                  ? 'Offline'
                  : 'Nur lokal';
    const tip =
      ps === 'session'
        ? 'Änderungen werden in diesem Browser nicht gespeichert. Als Datei speichern, um sie zu behalten.'
        : ps === 'loading'
          ? 'Wird geladen …'
          : n > 0
            ? 'Live verbunden'
            : 'Lokal gespeichert. Teilen, um gemeinsam zu arbeiten';
    // Text und Tooltip gemeinsam vergleichen, damit ein reiner Tooltip-Wechsel
    // (z. B. `loading` nach `saved`) trotz gleichem Text nachgezogen wird.
    const key = `${t}|${tip}`;
    if (key === last) return;
    last = key;
    txt.textContent = t;
    status.classList.toggle('on', ps !== 'session' && st !== 'unreachable' && (n > 0 || collab.signalingConnected()));
    status.dataset.tip = tip;
  };
  collab.onChange(sync);
  ctx.onPersistChange(sync);
  setInterval(sync, 2000);
  sync();
  status.onclick = () => {
    if (ctx.persistState() === 'session') ctx.run('file.save');
    else openShare(ctx, status);
  };
  const frames = el.querySelector<HTMLButtonElement>('[data-frames]')!;
  frames.onclick = () => openFramesPanel(ctx, frames);
  el.querySelector<HTMLButtonElement>('[data-help]')!.onclick = () => ctx.run('help.shortcuts');
  ctx.root.append(el);
}

// ---------- Leeres Board ----------

function buildEmptyHint(ctx: Ctx): void {
  const { app } = ctx;
  const el = html(`<div class="empty-hint" hidden>
    <b>Leeres Board</b>
    <div>Doppelklick legt eine Notiz an</div>
    <div class="templates"></div>
  </div>`);
  const host = el.querySelector('.templates')!;
  for (const t of TEMPLATES.slice(0, 4)) {
    const b = html<HTMLButtonElement>(`<button type="button" class="btn-secondary">${icon(t.id, 'prev')}${esc(t.name)}</button>`);
    b.onclick = () => insertTemplate(app, t);
    host.append(b);
  }
  const sync = () => {
    el.hidden = app.board.size > 0;
  };
  app.board.onChange(sync);
  sync();
  ctx.layer.append(el);
}

// ---------- Fokusmodus (Standard: aus; nach Ruhe blenden die Leisten aus) ----------

let focusOn = false;
let focusTimer = 0;
let focusExit: HTMLButtonElement | null = null;
let focusCtx: Ctx | null = null;
const FOCUS_IDLE = 1400;
const FOCUS_EDGE = 24;

export function focusModeOn(): boolean {
  return focusOn;
}

export function setFocusMode(on: boolean): void {
  focusOn = on;
  const root = focusCtx?.root;
  if (!root) return;
  root.classList.toggle('focus-mode', on);
  root.classList.toggle('focus-hidden', false);
  if (focusExit) focusExit.hidden = !on;
  clearTimeout(focusTimer);
  if (on) {
    root.querySelector<HTMLElement>('.board')?.focus();
    if (!matchMedia('(pointer: coarse)').matches) toast('Fokusmodus an – Esc beendet ihn');
    focusArm();
  } else if (document.activeElement === focusExit) root.querySelector<HTMLElement>('.board')?.focus();
}

function focusTyping(): boolean {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.isContentEditable || a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT');
}

/** Menüs, Dialoge, Bearbeitung, Auswahl und Tastaturfokus in den Leisten: nie ausblenden. */
function focusBusy(): boolean {
  if (popoverOpen() || document.querySelector('.dialog-backdrop')) return true;
  if (focusCtx?.app.editingId || focusTyping()) return true;
  if (document.querySelector('.ctx:not([hidden])')) return true;
  const a = document.activeElement;
  return a instanceof HTMLElement && a !== focusExit && !!a.closest('.floating');
}

function focusArm(): void {
  clearTimeout(focusTimer);
  if (!focusOn) return;
  focusTimer = window.setTimeout(focusHide, FOCUS_IDLE);
}

function focusWake(): void {
  if (!focusOn || !focusCtx) return;
  focusCtx.root.classList.remove('focus-hidden');
  focusArm();
}

function focusHide(): void {
  if (!focusOn || !focusCtx) return;
  if (focusCtx.root.classList.contains('presenting') || focusBusy()) return focusArm();
  focusCtx.root.classList.add('focus-hidden');
}

function initFocusMode(ctx: Ctx): void {
  if (focusCtx) return;
  focusCtx = ctx;
  focusExit = html<HTMLButtonElement>(`<button type="button" class="focus-exit" data-focus-exit hidden aria-label="Fokusmodus beenden" data-tip="Fokusmodus beenden" data-kbd="Esc">${icon('x', 'sm')}<span>Fokusmodus beenden</span></button>`);
  focusExit.onclick = () => setFocusMode(false);
  ctx.root.append(focusExit);
  const nearEdge = (e: PointerEvent) => e.clientX < FOCUS_EDGE || e.clientY < FOCUS_EDGE || e.clientX > innerWidth - FOCUS_EDGE || e.clientY > innerHeight - FOCUS_EDGE;
  const poke = () => {
    if (!ctx.root.classList.contains('focus-hidden')) focusArm();
  };
  addEventListener('pointermove', e => {
    if (!focusOn) return;
    if (nearEdge(e)) focusWake();
    else poke();
  });
  addEventListener('pointerdown', e => {
    if (!focusOn) return;
    if (e.pointerType === 'touch' || nearEdge(e)) focusWake();
    else poke();
  });
  addEventListener('focusin', e => {
    if (!focusOn) return;
    const t = e.target as HTMLElement;
    if (t !== focusExit && t.closest?.('.floating')) focusWake();
  });
  // Escape beendet den Fokusmodus nur, wenn kein Menü, Dialog oder Textfeld Vorrang hat.
  addEventListener('keydown', e => {
    if (!focusOn) return;
    if (e.key === 'Escape') {
      if (popoverOpen() || document.querySelector('.dialog-backdrop') || ctx.app.editingId || focusTyping() || ctx.root.classList.contains('presenting')) return;
      e.preventDefault();
      e.stopPropagation();
      setFocusMode(false);
      return;
    }
    focusWake();
  }, true);
}
