import { formatHash, recentBoards } from '../collab/session';
import { connectObjects, defaults, isConnectable, NOTE_SIZE } from '../commands';
import { fitRect, hasManualRouting, objBounds } from '../model/geom';
import type { Frame, Line, NewObj, Obj } from '../model/types';
import { anchorOf, closePopover, esc, html, isMac, keys, openDialog, openPopover, toast } from './dom';
import type { ActionId, Ctx } from './ctx';
import { icon } from './icons';
import { focusModeOn, setFocusMode, templatesMenu } from './chrome';
import { schemePicker, defaultPaper } from './schemes';
import { themeMode, type ThemeMode } from './themeMode';
import { openDeleteBoard, openLicenses } from './files-ui';

// ---------- Hilfen ----------

function item(label: string, ic: string, kbd?: string, cls = ''): HTMLButtonElement {
  return html<HTMLButtonElement>(
    `<button type="button" class="menu-item ${cls}" role="menuitem">${ic ? icon(ic, 'sm') : '<span class="icon-gap"></span>'}<span class="grow">${esc(label)}</span>${kbd ? `<kbd>${esc(keys(kbd))}</kbd>` : ''}</button>`,
  );
}

function actionItem(ctx: Ctx, id: ActionId, label?: string): HTMLButtonElement {
  const a = ctx.actions.get(id)!;
  const b = item(label ?? a.label, a.icon ?? '', a.kbd);
  if (a.enabled && !a.enabled()) b.disabled = true;
  b.onclick = () => {
    closePopover();
    ctx.run(id);
  };
  return b;
}

// ---------- Kontextmenü (Rechtsklick, langes Drücken) ----------

export function openCanvasMenu(ctx: Ctx, at: { x: number; y: number }, w: { x: number; y: number }): void {
  const { app } = ctx;
  const el = html(`<div class="popover menu" role="menu" aria-label="Kontextmenü"></div>`);
  const sel = app.selected();
  const sep = () => el.append(html('<div class="sep"></div>'));
  if (sel.length) {
    el.append(actionItem(ctx, 'edit.copy'), actionItem(ctx, 'edit.cut'), actionItem(ctx, 'edit.paste'), actionItem(ctx, 'edit.duplicate'));
    sep();
    el.append(actionItem(ctx, 'arrange.front'), actionItem(ctx, 'arrange.back'));
    if (sel.length > 1) el.append(actionItem(ctx, sel.some(o => (o as Obj & { group?: string }).group) ? 'arrange.ungroup' : 'arrange.group'));
    el.append(actionItem(ctx, 'arrange.lock', sel.every(o => o.locked) ? 'Entsperren' : 'Sperren'));
    if (sel.length === 1 && sel[0].type === 'line' && !sel[0].locked) {
      const line = sel[0] as Line;
      const lab = item(line.label ? 'Beschriftung bearbeiten' : 'Beschriftung hinzufügen', 'text');
      lab.onclick = () => {
        closePopover();
        app.startEdit(line.id, false);
      };
      el.append(lab);
      if (hasManualRouting(line)) el.append(actionItem(ctx, 'line.resetRoute', 'Automatische Linienführung'));
    }
    sep();
    el.append(actionItem(ctx, 'view.zoomSelection'));
    const del = actionItem(ctx, 'edit.delete');
    del.classList.add('danger');
    el.append(del);
  } else {
    const note = item('Notiz hier einfügen', 'note', 'N');
    note.onclick = () => {
      closePopover();
      const id = app.board.action(() => app.board.create(defaults(app, 'note', w.x - NOTE_SIZE / 2, w.y - NOTE_SIZE / 2, app.me.name) as NewObj));
      app.state.select([id]);
      app.startEdit(id, true);
    };
    el.append(note, actionItem(ctx, 'edit.paste'));
    sep();
    el.append(actionItem(ctx, 'edit.selectAll'), actionItem(ctx, 'view.fit'));
  }
  openPopover(ctx.root, el, at, { side: 'bottom' });
}

// ---------- Hauptmenü ----------

export function openMainMenu(ctx: Ctx, anchor: HTMLElement, header: HTMLElement): void {
  const el = html(`<div class="popover menu" role="menu" aria-label="Menü"></div>`);
  el.append(header, actionItem(ctx, 'board.new'));
  const recent = recentBoards().filter(r => r.boardId !== ctx.session.boardId).slice(0, 5);
  if (recent.length) {
    el.append(html('<div class="menu-label">Zuletzt geöffnet</div>'));
    for (const r of recent) {
      const b = item(r.name || 'Unbenanntes Board', 'board');
      b.onclick = () => {
        closePopover();
        location.hash = formatHash(r);
      };
      el.append(b);
    }
  }
  el.append(html('<div class="sep"></div>'));
  el.append(actionItem(ctx, 'file.open'), actionItem(ctx, 'file.save'), actionItem(ctx, 'file.export'));
  const delBoard = item('Von diesem Gerät löschen …', 'trash', undefined, 'danger');
  delBoard.onclick = () => {
    closePopover();
    openDeleteBoard(ctx);
  };
  el.append(delBoard);
  const templ = item('Vorlage einfügen', 'template');
  templ.onclick = () => {
    closePopover();
    openPopover(ctx.root, templatesMenu(ctx), anchor, { side: 'bottom' });
  };
  el.append(templ, actionItem(ctx, 'view.frames'));
  el.append(html('<div class="sep"></div>'));
  const themeRow = html(`<div class="menu-item theme-row" role="group" aria-label="Design"><span class="grow">Design</span></div>`);
  const modes: Array<[ThemeMode, string, string]> = [['system', 'monitor', 'Wie System'], ['light', 'sun', 'Hell'], ['dark', 'moon', 'Dunkel']];
  for (const [m, ic, label] of modes) {
    const b = html<HTMLButtonElement>(`<button type="button" class="btn-icon sm" aria-pressed="${themeMode() === m}" data-tip="${label}">${icon(ic, 'sm')}</button>`);
    b.onclick = () => {
      ctx.run(`view.theme.${m}`);
      themeRow.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    };
    themeRow.append(b);
  }
  const row = html('<label class="menu-item"><span class="grow">Farbschema</span></label>');
  row.append(schemePicker(() => {
    ctx.app.state.noteColor = defaultPaper();
    ctx.app.theme.refresh();
  }));
  el.append(themeRow, row);
  const foc = item('Fokusmodus', 'eye', focusModeOn() ? 'Esc' : '');
  foc.setAttribute('role', 'menuitemcheckbox');
  foc.setAttribute('aria-checked', String(focusModeOn()));
  foc.onclick = () => {
    closePopover();
    setFocusMode(!focusModeOn());
  };
  el.append(foc);
  el.append(actionItem(ctx, 'help.shortcuts'), actionItem(ctx, 'help.palette', 'Alle Befehle'));
  const priv = item('Privacy', '');
  priv.lang = 'en';
  priv.onclick = () => {
    closePopover();
    openPrivacy(ctx);
  };
  el.append(priv);
  const lic = item('Licenses', '');
  lic.lang = 'en';
  lic.onclick = () => {
    closePopover();
    openLicenses(ctx);
  };
  el.append(lic);
  openPopover(ctx.root, el, anchor, { side: 'right' });
}

// ---------- Befehlspalette ----------

interface Result {
  label: string;
  sub?: string;
  /** Screenreader-Name der Zeile (z. B. „Notiz: …“), wenn die sichtbare Zeile keinen Typ trägt. */
  sr?: string;
  icon: string;
  kbd?: string;
  run: () => void;
}

function objText(o: Obj): string {
  switch (o.type) {
    case 'note': case 'text': case 'shape': return o.text;
    case 'frame': return o.title;
    case 'comment': return o.entries.map(e => e.text).join(' ');
    default: return '';
  }
}

const norm = (s: string) => s.toLocaleLowerCase('de-DE').normalize('NFD').replace(/[̀-ͯ]/g, '');

export function openPalette(ctx: Ctx, mode: '' | 'find' | 'connect' = '', connectFrom?: string): void {
  const { app } = ctx;
  const el = html(`<div class="palette" role="dialog" aria-label="Befehle und Suche">
    <div class="search">${icon('search')}<input type="text" spellcheck="false" autocomplete="off" aria-label="Suchen" aria-controls="palette-results"
      placeholder="${mode === 'find' ? 'Text auf dem Board suchen …' : mode === 'connect' ? 'Zielobjekt suchen …' : 'Befehl oder Text suchen …'}"><kbd>esc</kbd></div>
    <div class="results menu" role="listbox" id="palette-results"></div></div>`);
  const input = el.querySelector('input')!;
  const list = el.querySelector<HTMLElement>('.results')!;
  const close = openDialog(ctx.root, el);
  let results: Result[] = [];
  let active = 0;
  const syncDesc = () => {
    if (results.length) input.setAttribute('aria-activedescendant', `palette-opt-${active}`);
    else input.removeAttribute('aria-activedescendant');
  };

  const search = (q: string): Result[] => {
    const nq = norm(q.trim());
    const tokens = nq.split(/\s+/).filter(Boolean);
    const out: Array<Result & { score: number }> = [];
    if (mode === '') {
      for (const a of ctx.actions.values()) {
        if (a.hidden || (a.enabled && !a.enabled())) continue;
        const hay = norm(`${a.label} ${a.group}`);
        if (tokens.length && !tokens.every(t => hay.includes(t))) continue;
        const score = !tokens.length ? 0 : norm(a.label).startsWith(tokens[0]) ? 3 : 1;
        out.push({ label: a.label, sub: a.group, icon: a.icon ?? 'chevRight', kbd: a.kbd, score, run: () => ctx.run(a.id) });
      }
    }
    if (mode === 'connect') {
      const from = connectFrom ? app.board.get(connectFrom) : undefined;
      if (from) {
        const kindOf: Record<string, string> = { note: 'Notiz', text: 'Text', shape: 'Form', frame: 'Frame', comment: 'Kommentar', line: 'Linie', pen: 'Stift', image: 'Bild', stamp: 'Sticker' };
        const targets = app.board.all().filter(o => o.id !== from.id && isConnectable(o)).sort((a, b) => a.y - b.y || a.x - b.x || a.z - b.z);
        for (const o of targets) {
          const t = objText(o).trim();
          const kind = kindOf[o.type] ?? '';
          const label = t ? t.replace(/\s+/g, ' ').slice(0, 80) : kind;
          if (tokens.length && !tokens.every(x => norm(`${label} ${kind} ${t}`).includes(x))) continue;
          out.push({ label, sub: kind, sr: t ? `${kind}: ${label}` : kind, icon: o.type === 'shape' ? 'shape' : o.type, score: 2, run: () => connectObjects(app, from.id, o.id) });
        }
      }
    } else if (tokens.length || mode === 'find') {
      for (const o of app.board.all()) {
        const t = objText(o);
        if (!t) continue;
        const nt = norm(t);
        if (tokens.length && !tokens.every(x => nt.includes(x))) continue;
        const i = tokens.length ? nt.indexOf(tokens[0]) : 0;
        const snippet = t.replace(/\s+/g, ' ').slice(Math.max(0, i - 20), i + 60);
        const label = (i > 20 ? '…' : '') + snippet;
        const kind = { note: 'Notiz', text: 'Text', shape: 'Form', frame: 'Frame', comment: 'Kommentar' }[o.type as string] ?? '';
        out.push({
          label, sub: kind, sr: kind ? `${kind}: ${label}` : undefined, icon: o.type === 'shape' ? 'shape' : o.type, score: 2,
          run: () => {
            app.state.select([o.id]);
            const b = objBounds(o, id => app.board.get(id));
            app.zoomToRect(b, true, 1.5);
          },
        });
        if (out.length > 300) break;
      }
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 60);
  };

  const render = () => {
    list.innerHTML = '';
    if (!results.length) {
      list.append(html(`<div class="empty">${input.value ? 'Nichts gefunden' : mode === 'connect' ? 'Kein anderes Objekt' : 'Noch kein Text auf dem Board'}</div>`));
      syncDesc();
      return;
    }
    results.forEach((r, i) => {
      const b = html<HTMLButtonElement>(`<button type="button" id="palette-opt-${i}" tabindex="-1" class="menu-item${i === active ? ' active' : ''}" role="option" aria-selected="${i === active}"${r.sr ? ` aria-label="${esc(r.sr)}"` : ''}>
        ${icon(r.icon, 'sm')}<span class="grow">${esc(r.label)}</span>${r.kbd ? `<kbd>${esc(keys(r.kbd))}</kbd>` : r.sub ? `<span class="sub">${esc(r.sub)}</span>` : ''}</button>`);
      b.onpointermove = () => {
        if (active === i) return;
        active = i;
        list.querySelectorAll('.menu-item').forEach((x, j) => x.classList.toggle('active', j === i));
        syncDesc();
      };
      b.onclick = () => pick(i);
      list.append(b);
    });
    syncDesc();
  };
  const pick = (i: number) => {
    const r = results[i];
    if (!r) return;
    close();
    r.run();
  };
  const update = () => {
    results = search(input.value);
    active = 0;
    render();
  };
  input.addEventListener('input', update);
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % Math.max(1, results.length);
      list.querySelectorAll('.menu-item').forEach((x, j) => x.classList.toggle('active', j === active));
      syncDesc();
      list.querySelector('.menu-item.active')?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(active);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });
  update();
  input.focus();
}

// ---------- Privacy and keyboard reference ----------

export function openPrivacy(ctx: Ctx): void {
  const sig = esc(ctx.collab.signalingUrls.join(', '));
  const el = html(`<div class="dialog privacy" role="dialog" lang="en" aria-label="Privacy"><header><h2>Privacy</h2>
    <button type="button" class="btn-icon" aria-label="Close">${icon('x')}</button></header><div class="body">
    <p>tafel stores boards only in your browser and in files you export. It uses no accounts, cookies or analytics.</p>
    <p>Live collaboration is off until you enable it for a board. Your browser then contacts the signaling server (${sig}) to set up connections and the STUN servers stun.l.google.com (Google) and global.stun.twilio.com (Twilio), both in the US, to discover your public IP address. It connects directly to other participants.</p>
    <p>Board content is end-to-end encrypted between browsers. The access key appears only in the link after the # and is never sent to a server. The signaling server cannot read your board. It sees your IP address and a room identifier derived from the board ID. STUN servers and other participants also see your IP address. Participants see the name and color you choose when sharing.</p>
    <p>The web host serving tafel, such as GitHub Pages, sees your IP address and logs it when you load the page.</p>
    </div></div>`);
  const close = openDialog(ctx.root, el);
  el.querySelector<HTMLButtonElement>('header button')!.onclick = close;
}

// Use the registered shortcuts so the reference follows changes to key bindings.
const shortcutLabels: Partial<Record<ActionId, string>> = {
  'tool.select': 'Select', 'tool.note': 'Note', 'tool.text': 'Text',
  'tool.shape': 'Shape', 'tool.line': 'Connector', 'tool.pen': 'Pen', 'tool.highlighter': 'Highlighter',
  'tool.eraser': 'Eraser', 'tool.frame': 'Frame', 'tool.comment': 'Comment', 'tool.stamp': 'Sticker',
  'tool.rect': 'Rectangle', 'tool.ellipse': 'Ellipse', 'insert.image': 'Insert image',
  'edit.undo': 'Undo', 'edit.redo': 'Redo', 'edit.copy': 'Copy', 'edit.cut': 'Cut', 'edit.paste': 'Paste',
  'edit.duplicate': 'Duplicate', 'edit.delete': 'Delete', 'edit.selectAll': 'Select all',
  'edit.text': 'Edit text', 'format.bold': 'Bold',
  'arrange.front': 'Bring to front', 'arrange.back': 'Send to back', 'arrange.group': 'Group',
  'arrange.ungroup': 'Ungroup', 'arrange.lock': 'Lock or unlock',
  'align.left': 'Align left', 'align.hcenter': 'Center horizontally', 'align.right': 'Align right',
  'align.top': 'Align top', 'align.vcenter': 'Center vertically', 'align.bottom': 'Align bottom',
  'distribute.h': 'Distribute horizontally', 'distribute.v': 'Distribute vertically',
  'view.zoomIn': 'Zoom in', 'view.zoomOut': 'Zoom out', 'view.fit': 'Fit all',
  'view.zoom100': 'Zoom to 100%', 'view.zoomSelection': 'Zoom to selection',
  'view.minimap': 'Toggle minimap', 'view.frames': 'Frames',
  'file.save': 'Save as file', 'file.export': 'Export image or PDF', 'file.open': 'Open file',
  'help.palette': 'Commands', 'help.search': 'Search board', 'help.shortcuts': 'Keyboard shortcuts',
};

export function openShortcuts(ctx: Ctx): void {
  const el = html(`<div class="dialog" role="dialog" lang="en" aria-label="Keyboard shortcuts"><header><h2>Keyboard shortcuts</h2>
    <button type="button" class="btn-icon" aria-label="Close">${icon('x')}</button></header><div class="body"><div class="shortcuts"></div></div></div>`);
  const grid = el.querySelector('.shortcuts')!;
  const groups = new Map<string, Array<[string, string]>>();
  const titles: Record<string, string> = {
    Werkzeuge: 'Tools', Einfügen: 'Insert', Bearbeiten: 'Edit', Anordnen: 'Arrange', Ansicht: 'View', Hilfe: 'Help',
  };
  const key = (k: string) => isMac ? keys(k) : k.replace('Mod', 'Ctrl');
  for (const a of ctx.actions.values()) {
    if (!a.kbd) continue;
    const title = titles[a.group] ?? a.group;
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title)!.push([shortcutLabels[a.id] ?? a.label, key(a.kbd)]);
  }
  groups.set('Canvas', [
    ['Pan the canvas', 'Space + drag'],
    ['Zoom', 'Mouse wheel or pinch'],
    ['Pan horizontally', 'Shift + mouse wheel'],
    ['Move objects', 'Arrows (⇧ = 10×)'],
    ['Resize selection', `${key('Alt')} + arrows (⇧ = 10×)`],
    ['Drag a copy', `${key('Alt')} + drag`],
    ['Drag without snapping', `${key('Mod')} + drag`],
    ['Keep proportions', `${key('Shift')} + drag handle`],
    ['Create a note', 'Double-click'],
    ['Next note while typing', 'Tab'],
    ['Keep tool active', 'Double-click tool'],
  ]);
  for (const [g, rows] of groups) {
    grid.append(html(`<h4>${esc(g)}</h4>`));
    for (const [label, k] of rows) grid.append(html(`<div><span>${esc(label)}</span><kbd>${esc(k)}</kbd></div>`));
  }
  const close = openDialog(ctx.root, el);
  el.querySelector<HTMLButtonElement>('header button')!.onclick = close;
}

// ---------- Frames und Präsentation ----------

export function sortedFrames(ctx: Ctx): Frame[] {
  return ctx.app.board.all().filter((o): o is Frame => o.type === 'frame').sort((a, b) => (Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x));
}

export function openFramesPanel(ctx: Ctx, anchor?: HTMLElement): void {
  const frames = sortedFrames(ctx);
  const el = html(`<div class="popover menu frames-panel" role="menu" aria-label="Frames"></div>`);
  if (!frames.length) {
    el.append(html(`<div class="empty-small">Noch keine Frames.<br>Mit <kbd>F</kbd> einen Frame aufziehen.</div>`));
  } else {
    const head = html(`<div class="frames-head"><span>Frames</span><button type="button" class="btn-primary sm">${icon('present', 'sm')}Präsentieren</button></div>`);
    head.querySelector('button')!.onclick = () => {
      closePopover();
      startPresentation(ctx, 0);
    };
    el.append(head);
    frames.forEach((f, i) => {
      const b = html<HTMLButtonElement>(`<button type="button" class="menu-item frame-item" role="menuitem"><span class="num">${i + 1}</span><span class="grow">${esc(f.title || 'Frame')}</span></button>`);
      b.onclick = () => {
        ctx.app.state.select([f.id]);
        ctx.app.zoomToRect({ x: f.x, y: f.y, w: f.w, h: f.h }, true, 4);
      };
      b.ondblclick = () => {
        closePopover();
        startPresentation(ctx, i);
      };
      b.onkeydown = e => {
        if (e.key === 'Enter' && e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          closePopover();
          startPresentation(ctx, i);
        }
      };
      el.append(b);
    });
  }
  openPopover(ctx.root, el, anchor ?? anchorOf(ctx, '[data-menu]'), { side: 'top' });
}

let presenting: (() => void) | null = null;

export function startPresentation(ctx: Ctx, start: number): void {
  const { app } = ctx;
  if (presenting) presenting();
  const frames = sortedFrames(ctx);
  if (!frames.length) {
    toast('Lege zuerst Frames an (Taste F) – jeder Frame wird eine Folie');
    return;
  }
  let i = Math.max(0, Math.min(frames.length - 1, start));
  app.state.clearSelection();
  ctx.root.classList.add('presenting');
  app.state.setTool('select');
  const bar = html(`<div class="floating present-bar" role="toolbar" aria-label="Präsentation">
    <button type="button" class="btn-icon" data-prev aria-label="Zurück">${icon('chevLeft')}</button><span class="title"></span>
    <button type="button" class="btn-icon" data-next aria-label="Weiter">${icon('chevRight')}</button><span class="vsep"></span>
    <button type="button" class="btn-icon" data-exit aria-label="Beenden" data-tip="Beenden" data-kbd="Esc">${icon('x')}</button></div>`);
  ctx.root.append(bar);
  const title = bar.querySelector<HTMLElement>('.title')!;
  const go = (n: number) => {
    i = Math.max(0, Math.min(frames.length - 1, n));
    const f = app.board.get(frames[i].id) as Frame | undefined ?? frames[i];
    title.textContent = `${i + 1} / ${frames.length} · ${f.title || 'Frame'}`;
    app.presentFitZ = fitRect({ x: f.x, y: f.y, w: f.w, h: f.h }, app.viewW - Math.max(0, app.railInset - 60), app.viewH, 60, 8).z;
    app.zoomToRect({ x: f.x, y: f.y, w: f.w, h: f.h }, true, 8);
  };
  app.presentSwipe = dir => go(i + dir);
  const onKey = (e: KeyboardEvent) => {
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) go(i + 1);
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(frames.length - 1);
    else if (e.key === 'Escape') stop();
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const onResize = () => go(i);
  const onFs = () => {
    if (!document.fullscreenElement) stop();
  };
  const stop = () => {
    presenting = null;
    app.presentSwipe = null;
    app.presentFitZ = 0;
    removeEventListener('keydown', onKey, true);
    removeEventListener('resize', onResize);
    document.removeEventListener('fullscreenchange', onFs);
    ctx.root.classList.remove('presenting');
    bar.remove();
    app.state.setTool('select');
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  };
  presenting = stop;
  bar.querySelector<HTMLButtonElement>('[data-prev]')!.onclick = () => go(i - 1);
  bar.querySelector<HTMLButtonElement>('[data-next]')!.onclick = () => go(i + 1);
  bar.querySelector<HTMLButtonElement>('[data-exit]')!.onclick = stop;
  addEventListener('keydown', onKey, true);
  addEventListener('resize', onResize);
  document.documentElement.requestFullscreen?.().then(() => document.addEventListener('fullscreenchange', onFs)).catch(() => {});
  go(i);
}

// ---------- Timer (für alle sichtbar, im Board gespeichert) ----------

export interface TimerState {
  /** Ende als Zeitpunkt (ms seit 1970), wenn er läuft. */
  end?: number;
  /** Restzeit in ms, wenn pausiert. */
  left?: number;
  total: number;
}

export function timerState(ctx: Ctx): TimerState | null {
  return (ctx.app.board.getMeta<TimerState>('timer') as TimerState | undefined) ?? null;
}

export function timerLeft(t: TimerState): number {
  return t.end !== undefined ? Math.max(0, t.end - Date.now()) : (t.left ?? 0);
}

export function fmtTime(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function openTimer(ctx: Ctx, anchor?: HTMLElement): void {
  const { app } = ctx;
  const set = (t: TimerState | null) => app.board.setMeta('timer', t);
  const el = html(`<div class="popover panel timer-panel" role="dialog" aria-label="Timer"><h3>Timer</h3><div class="timer-body"></div></div>`);
  const body = el.querySelector<HTMLElement>('.timer-body')!;
  let tick = 0;
  const render = () => {
    const t = timerState(ctx);
    body.innerHTML = '';
    if (!t) {
      body.append(html('<p>Für alle im Board sichtbar.</p>'));
      const row = html('<div class="preset-row"></div>');
      for (const m of [1, 3, 5, 10, 15, 25]) {
        const b = html<HTMLButtonElement>(`<button type="button" class="btn-secondary">${m} min</button>`);
        b.onclick = () => set({ end: Date.now() + m * 60000, total: m * 60000 });
        row.append(b);
      }
      body.append(row);
      return;
    }
    const big = html(`<div class="timer-big" aria-live="off">${fmtTime(timerLeft(t))}</div>`);
    const row = html('<div class="row"></div>');
    const running = t.end !== undefined;
    const pause = html<HTMLButtonElement>(`<button type="button" class="btn-primary">${icon(running ? 'pause' : 'play', 'sm')}${running ? 'Pause' : 'Weiter'}</button>`);
    pause.onclick = () => set(running ? { left: timerLeft(t), total: t.total } : { end: Date.now() + (t.left ?? 0), total: t.total });
    const plus = html<HTMLButtonElement>('<button type="button" class="btn-secondary">+1 min</button>');
    plus.onclick = () => set(t.end !== undefined ? { ...t, end: Math.max(t.end, Date.now()) + 60000, total: t.total + 60000 } : { ...t, left: (t.left ?? 0) + 60000, total: t.total + 60000 });
    const stop = html<HTMLButtonElement>('<button type="button" class="btn-ghost">Beenden</button>');
    stop.onclick = () => set(null);
    row.append(pause, plus, stop);
    body.append(big, row);
    clearInterval(tick);
    tick = window.setInterval(() => (big.textContent = fmtTime(timerLeft(t))), 250);
  };
  render();
  const off = app.board.onMeta(render);
  openPopover(ctx.root, el, anchor ?? anchorOf(ctx, '[data-timer]'), { side: 'bottom', align: 'end', onClose: () => { off(); clearInterval(tick); } });
}
