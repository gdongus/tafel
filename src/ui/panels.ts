import { loadSignaling, saveSignaling, DEFAULT_SIGNALING } from '../collab/collab';
import { DELETED_KEY, forgetBoard, formatHash, newSession, parseRoomCode, PEER_COLORS, recentBoards, roomCode, saveUser } from '../collab/session';
import { exportHtml, exportImage, exportJson, exportPdf } from '../io/files';
import { defaults, NOTE_SIZE } from '../commands';
import { objBounds, worldToScreen } from '../model/geom';
import type { CommentObj, Frame, NewObj, Obj } from '../model/types';
import { closePopover, esc, html, keys, openDialog, openPopover, toast } from './dom';
import type { Ctx } from './ctx';
import { icon } from './icons';
import { templatesMenu } from './chrome';
import { themeMode } from './themeMode';

// ---------- Hilfen ----------

function item(label: string, ic: string, kbd?: string, cls = ''): HTMLButtonElement {
  return html<HTMLButtonElement>(
    `<button type="button" class="menu-item ${cls}" role="menuitem">${ic ? icon(ic, 'sm') : '<span class="icon-gap"></span>'}<span class="grow">${esc(label)}</span>${kbd ? `<kbd>${esc(keys(kbd))}</kbd>` : ''}</button>`,
  );
}

function actionItem(ctx: Ctx, id: string, label?: string): HTMLButtonElement {
  const a = ctx.actions.get(id)!;
  const b = item(label ?? a.label, a.icon ?? '', a.kbd);
  if (a.enabled && !a.enabled()) b.disabled = true;
  b.onclick = () => {
    closePopover();
    ctx.run(id);
  };
  return b;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

function ago(t: number): string {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'gerade eben';
  const m = Math.round(s / 60);
  if (m < 60) return `vor ${m} Min.`;
  const h = Math.round(m / 60);
  if (h < 24) return `vor ${h} Std.`;
  return new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
}

function anchorOf(ctx: Ctx, sel: string): HTMLElement | { x: number; y: number } {
  return ctx.root.querySelector<HTMLElement>(sel) ?? { x: innerWidth / 2, y: 80 };
}

/** Kopiert Text; Rückgabe, ob es geklappt hat (die Aufrufer verlassen sich darauf). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    if (!ok) {
      toast('Kopieren nicht möglich');
      return false;
    }
  }
  toast('Kopiert');
  return true;
}

function seg(options: Array<[string, string]>, value: string, onChange: (v: string) => void): HTMLElement {
  const el = html(`<div class="seg" role="radiogroup"></div>`);
  for (const [v, label] of options) {
    const b = html<HTMLButtonElement>(`<button type="button" role="radio" aria-checked="${v === value}">${esc(label)}</button>`);
    b.onclick = () => {
      el.querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      onChange(v);
    };
    el.appendChild(b);
  }
  return el;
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

export function openMainMenu(ctx: Ctx, anchor: HTMLElement): void {
  const el = html(`<div class="popover menu" role="menu" aria-label="Menü"></div>`);
  el.append(actionItem(ctx, 'board.new'));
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
  el.append(templ);
  el.append(html('<div class="sep"></div>'));
  const themeRow = html(`<div class="menu-item theme-row" role="group" aria-label="Design"><span class="grow">Design</span></div>`);
  const modes: Array<[string, string, string]> = [['system', 'monitor', 'Wie System'], ['light', 'sun', 'Hell'], ['dark', 'moon', 'Dunkel']];
  for (const [m, ic, label] of modes) {
    const b = html<HTMLButtonElement>(`<button type="button" class="btn-icon sm" aria-pressed="${themeMode() === m}" data-tip="${label}">${icon(ic, 'sm')}</button>`);
    b.onclick = () => {
      ctx.run(`view.theme.${m}`);
      themeRow.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    };
    themeRow.append(b);
  }
  el.append(themeRow);
  el.append(actionItem(ctx, 'help.shortcuts'), actionItem(ctx, 'help.palette', 'Alle Befehle'));
  const priv = item('Datenschutz', '');
  priv.onclick = () => {
    closePopover();
    openPrivacy(ctx);
  };
  el.append(priv);
  const lic = item('Lizenzen', '');
  lic.onclick = () => {
    closePopover();
    openLicenses(ctx);
  };
  el.append(lic);
  openPopover(ctx.root, el, anchor, { side: 'bottom' });
}

// ---------- Von diesem Gerät löschen ----------

/** Bestätigt und löscht das Board aus diesem Browser; danach öffnet ein neues leeres Board im selben Tab. */
export function openDeleteBoard(ctx: Ctx): void {
  const { session } = ctx;
  const name = ctx.app.board.getMeta<string>('name') || 'Unbenanntes Board';
  const el = html(`<div class="dialog privacy" role="dialog" aria-label="Board löschen"><header><h2>Board von diesem Gerät löschen?</h2>
    <button type="button" class="btn-icon" aria-label="Schließen">${icon('x')}</button></header><div class="body">
    <p>Löscht das Board „${esc(name)}“ mit Verlauf und Einstellungen aus diesem Browser. Exportierte Dateien und die Kopien anderer Personen bleiben erhalten.</p>
    <div class="actions"><button type="button" class="btn-secondary" data-cancel>Abbrechen</button><button type="button" class="btn-primary" data-delete>Löschen</button></div>
    </div></div>`);
  const close = openDialog(ctx.root, el);
  const cancel = el.querySelector<HTMLButtonElement>('[data-cancel]')!;
  const del = el.querySelector<HTMLButtonElement>('[data-delete]')!;
  el.querySelector<HTMLButtonElement>('header button')!.onclick = close;
  cancel.onclick = close;
  cancel.focus();
  del.onclick = async () => {
    del.disabled = true;
    cancel.disabled = true;
    try {
      if (ctx.collab.live) ctx.collab.setLive(false);
      await ctx.deletePersisted();
      try {
        localStorage.removeItem(`tafel.live.${session.boardId}`);
        localStorage.removeItem(`tafel.cam.${session.boardId}`);
      } catch {
        /* Einstellungen sind freiwillig */
      }
      forgetBoard(session.boardId);
      try {
        sessionStorage.setItem(DELETED_KEY, '1');
      } catch {
        /* Merker ist freiwillig */
      }
      close();
      location.hash = formatHash(newSession());
    } catch {
      toast('Board konnte nicht gelöscht werden');
      del.disabled = false;
      cancel.disabled = false;
    }
  };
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

export function openPalette(ctx: Ctx, mode: '' | 'find'): void {
  const { app } = ctx;
  const el = html(`<div class="palette" role="dialog" aria-label="Befehle und Suche">
    <div class="search">${icon('search')}<input type="text" spellcheck="false" autocomplete="off" aria-label="Suchen" aria-controls="palette-results"
      placeholder="${mode === 'find' ? 'Text auf dem Board suchen …' : 'Befehl oder Text suchen …'}"><kbd>esc</kbd></div>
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
    if (mode !== 'find') {
      for (const a of ctx.actions.values()) {
        if (a.hidden || (a.enabled && !a.enabled())) continue;
        const hay = norm(`${a.label} ${a.group}`);
        if (tokens.length && !tokens.every(t => hay.includes(t))) continue;
        const score = !tokens.length ? 0 : norm(a.label).startsWith(tokens[0]) ? 3 : 1;
        out.push({ label: a.label, sub: a.group, icon: a.icon ?? 'chevRight', kbd: a.kbd, score, run: () => ctx.run(a.id) });
      }
    }
    if (tokens.length || mode === 'find') {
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
      list.append(html(`<div class="empty">${input.value ? 'Nichts gefunden' : 'Noch kein Text auf dem Board'}</div>`));
      syncDesc();
      return;
    }
    results.forEach((r, i) => {
      const b = html<HTMLButtonElement>(`<button type="button" id="palette-opt-${i}" class="menu-item${i === active ? ' active' : ''}" role="option" aria-selected="${i === active}"${r.sr ? ` aria-label="${esc(r.sr)}"` : ''}>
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

// ---------- Datenschutz ----------

export function openPrivacy(ctx: Ctx): void {
  const sig = esc(ctx.collab.signalingUrls.join(', '));
  const el = html(`<div class="dialog privacy" role="dialog" aria-label="Datenschutz"><header><h2>Datenschutz</h2>
    <button type="button" class="btn-icon" aria-label="Schließen">${icon('x')}</button></header><div class="body">
    <p>tafel speichert Boards nur in deinem Browser und in Dateien, die du selbst exportierst. Es gibt kein Konto, keine Cookies und keine Auswertung.</p>
    <p>Live-Zusammenarbeit ist für jedes Board aus, bis du sie einschaltest. Dann verbindet sich dein Browser mit dem Vermittlungsdienst (${sig}), der den Verbindungsaufbau vermittelt, mit den STUN-Servern stun.l.google.com (Google) und global.stun.twilio.com (Twilio, beide USA), die deine öffentliche IP-Adresse ermitteln, und direkt mit den anderen Teilnehmern. Die Inhalte sind zwischen den Browsern Ende-zu-Ende verschlüsselt: Der Zugangsschlüssel steht nur im Link hinter dem # und geht nie an einen Server, sodass der Vermittlungsdienst den Board-Inhalt nicht lesen kann. Er sieht aber deine IP-Adresse und eine Raumkennung, die aus der Board-ID abgeleitet ist; auch die STUN-Server und die anderen Teilnehmer sehen deine IP-Adresse. Name und Farbe, die du unter „Teilen“ wählst, sehen die anderen Teilnehmer.</p>
    <p>Der Webserver, von dem du tafel lädst (zum Beispiel GitHub Pages), sieht deine IP-Adresse und protokolliert sie beim Laden der Seite.</p>
    </div></div>`);
  const close = openDialog(ctx.root, el);
  el.querySelector<HTMLButtonElement>('header button')!.onclick = close;
}

/** Dialog beim ersten Öffnen eines fremden Links: erst fragen, dann verbinden. */
export function openSharedBoard(ctx: Ctx): void {
  const el = html(`<div class="dialog privacy" role="dialog" aria-label="Geteiltes Board"><header><h2>Geteiltes Board</h2>
    <button type="button" class="btn-icon" aria-label="Schließen">${icon('x')}</button></header><div class="body">
    <p>Dieses Board wurde mit dir geteilt. Zum gemeinsamen Arbeiten verbindet sich dein Browser mit einem Vermittlungsdienst; dabei sehen dieser, die STUN-Server von Google und Twilio und die anderen Teilnehmer deine IP-Adresse.</p>
    <div class="actions"><button type="button" class="btn-secondary" data-local>Nur lokal</button><button type="button" class="btn-primary" data-go>Live verbinden</button></div>
    </div></div>`);
  const close = openDialog(ctx.root, el);
  el.querySelector<HTMLButtonElement>('header button')!.onclick = close;
  el.querySelector<HTMLButtonElement>('[data-local]')!.onclick = close;
  el.querySelector<HTMLButtonElement>('[data-go]')!.onclick = () => {
    ctx.collab.setLive(true);
    close();
  };
}

/** Rückfrage beim Öffnen einer Datei aus einem anderen Board. Escape oder Klick daneben bricht ab. */
export function openForeignBoard(ctx: Ctx): Promise<'own' | 'insert' | null> {
  return new Promise(resolve => {
    const shared = ctx.collab.live && ctx.collab.peers().length > 0;
    const el = html(`<div class="dialog privacy" role="dialog" aria-label="Datei öffnen"><header><h2>Datei öffnen</h2>
    <button type="button" class="btn-icon" aria-label="Schließen">${icon('x')}</button></header><div class="body">
    <p>Die Datei enthält ein anderes Board.</p>
    ${shared ? '<p>Der Inhalt wird auch an die verbundenen Personen übertragen.</p>' : ''}
    <div class="actions"><button type="button" class="btn-secondary" data-insert>In dieses Board einfügen</button><button type="button" class="btn-primary" data-own>Als eigenes Board öffnen</button></div>
    </div></div>`);
    const close = openDialog(ctx.root, el, () => resolve(null));
    const pick = (v: 'own' | 'insert') => {
      resolve(v);
      close();
    };
    el.querySelector<HTMLButtonElement>('header button')!.onclick = close;
    el.querySelector<HTMLButtonElement>('[data-insert]')!.onclick = () => pick('insert');
    const own = el.querySelector<HTMLButtonElement>('[data-own]')!;
    own.onclick = () => pick('own');
    own.focus();
  });
}

// ---------- Tastenkürzel ----------

/** Lizenzhinweise der mitgelieferten Bibliotheken (vom Build als Kommentar in den <head> gesetzt). */
export function openLicenses(ctx: Ctx): void {
  let text = 'Lizenzhinweise sind nur in der gebauten Datei enthalten.';
  for (const n of [...document.childNodes, ...document.head.childNodes]) if (n.nodeType === Node.COMMENT_NODE && n.nodeValue?.startsWith('LICENSES')) text = n.nodeValue.slice(9);
  const el = html(`<div class="dialog licenses" role="dialog" aria-label="Lizenzen"><header><h2>Lizenzen</h2>
    <button type="button" class="btn-icon" aria-label="Schließen">${icon('x')}</button></header><div class="body"><pre></pre></div></div>`);
  el.querySelector('pre')!.textContent = text;
  const close = openDialog(ctx.root, el);
  el.querySelector<HTMLButtonElement>('header button')!.onclick = close;
}

export function openShortcuts(ctx: Ctx): void {
  const el = html(`<div class="dialog" role="dialog" aria-label="Tastenkürzel"><header><h2>Tastenkürzel</h2>
    <button type="button" class="btn-icon" aria-label="Schließen">${icon('x')}</button></header><div class="body"><div class="shortcuts"></div></div></div>`);
  const grid = el.querySelector('.shortcuts')!;
  const groups = new Map<string, Array<[string, string]>>();
  for (const a of ctx.actions.values()) {
    if (!a.kbd) continue;
    if (!groups.has(a.group)) groups.set(a.group, []);
    groups.get(a.group)!.push([a.label, keys(a.kbd)]);
  }
  groups.set('Fläche', [
    ['Verschieben der Ansicht', `${isMacLabel('Leertaste')} + Ziehen`],
    ['Zoomen', `${keys('Mod')} + Scrollen`],
    ['Objekte schieben', 'Pfeiltasten (⇧ = 10×)'],
    ['Größe der Auswahl ändern', `${keys('Alt')} + Pfeiltasten (⇧ = 10×)`],
    ['Kopie ziehen', `${keys('Alt')} + Ziehen`],
    ['Ohne Einrasten ziehen', `${keys('Mod')} + Ziehen`],
    ['Seitenverhältnis halten', `${keys('Shift')} + Griff`],
    ['Notiz anlegen', 'Doppelklick'],
    ['Nächste Notiz beim Schreiben', 'Tab'],
    ['Werkzeug behalten', 'Doppelklick auf Werkzeug'],
  ]);
  for (const [g, rows] of groups) {
    grid.append(html(`<h4>${esc(g)}</h4>`));
    for (const [label, k] of rows) grid.append(html(`<div><span>${esc(label)}</span><kbd>${esc(k)}</kbd></div>`));
  }
  const close = openDialog(ctx.root, el);
  el.querySelector<HTMLButtonElement>('header button')!.onclick = close;
}

function isMacLabel(s: string): string {
  return s;
}

// ---------- Teilen ----------

export function openShare(ctx: Ctx, anchor?: HTMLElement): void {
  const { collab, session, user } = ctx;
  const local = location.protocol === 'file:';
  const link = location.href.split('#')[0] + formatHash(session);
  const el = html(`<div class="popover panel share" role="dialog" aria-label="Teilen">
    <h3>Board teilen</h3>
    <p>${local
      ? 'Diese Datei ist lokal geöffnet. Schicke die Datei und den Raum-Code: Wer beides hat, arbeitet live mit.'
      : 'Wer den Link hat, kann live mitarbeiten. Die Verbindung läuft direkt zwischen den Browsern und ist Ende-zu-Ende verschlüsselt.'}</p>
    <p class="small" data-privacy>Beim Live-Teilen sehen der Vermittlungsdienst, die STUN-Server von Google und Twilio und die anderen Teilnehmer deine IP-Adresse. Inhalte bleiben Ende-zu-Ende verschlüsselt.</p>
    <div class="row"><input class="field" readonly value="${esc(local ? roomCode(session) : link)}" aria-label="${local ? 'Raum-Code' : 'Link'}">
      <button type="button" class="btn-primary" data-copy>${icon('link', 'sm')}Kopieren</button></div>
    <div class="peers-line hint">${icon('wifi', 'sm')}<span></span><button type="button" class="btn-secondary" data-live>Live schalten</button></div>
    <div class="sep"></div>
    <label class="label-sm">Dein Name</label>
    <div class="row"><input class="field" data-name maxlength="32" value="${esc(user.name)}" aria-label="Dein Name"></div>
    <div class="color-row" role="radiogroup" aria-label="Deine Farbe"></div>
    <details><summary>Erweitert</summary>
      <div class="adv">
        <label class="label-sm">Anderem Raum beitreten</label>
        <div class="row"><input class="field" data-join placeholder="Link oder Raum-Code"><button type="button" class="btn-secondary" data-join-go>Beitreten</button></div>
        <label class="label-sm">Ohne Vermittlungsdienst verbinden</label>
        <p class="small">Einladung erzeugen, per Chat schicken, Antwort zurück einfügen.</p>
        <div class="row"><button type="button" class="btn-secondary" data-offer>Einladung erstellen</button><button type="button" class="btn-secondary" data-accept>Einladung annehmen</button></div>
        <div class="manual"></div>
        <label class="label-sm">Vermittlungsdienste (Signaling)</label>
        <textarea class="field" data-sig rows="2" spellcheck="false"></textarea>
        <div class="row"><button type="button" class="btn-secondary" data-sig-save>Übernehmen</button><button type="button" class="btn-ghost" data-sig-reset>Standard</button></div>
      </div>
    </details>
  </div>`);
  const peersLine = el.querySelector<HTMLElement>('.peers-line span')!;
  const liveBtn = el.querySelector<HTMLButtonElement>('[data-live]')!;
  const updatePeers = () => {
    const n = collab.peers().length;
    const st = collab.status();
    peersLine.textContent = n > 0 ? `${n} ${n === 1 ? 'Person' : 'Personen'} verbunden` : !collab.live && !collab.manual.size ? 'Live aus – nur in diesem Browser' : st === 'unreachable' ? 'Vermittlung nicht erreichbar' : st === 'connecting' ? 'Warte auf andere …' : 'Offline – Änderungen werden gespeichert und später abgeglichen';
    liveBtn.textContent = collab.live ? 'Live beenden' : 'Live schalten';
    liveBtn.className = collab.live ? 'btn-ghost' : 'btn-secondary';
  };
  updatePeers();
  const off = collab.onChange(updatePeers);
  liveBtn.onclick = () => {
    collab.setLive(!collab.live);
    updatePeers();
  };
  el.querySelector<HTMLButtonElement>('[data-copy]')!.onclick = async () => {
    if (!(await copyText(local ? roomCode(session) : link))) return;
    if (!collab.live) {
      collab.setLive(true);
      toast('Live-Zusammenarbeit ist an');
      updatePeers();
    }
  };

  const name = el.querySelector<HTMLInputElement>('[data-name]')!;
  name.addEventListener('input', () => {
    user.name = name.value.trim() || user.name;
    saveUser(user);
    collab.setUser(user);
    ctx.app.me.name = user.name;
  });
  const colors = el.querySelector<HTMLElement>('.color-row')!;
  for (const c of PEER_COLORS) {
    const b = html<HTMLButtonElement>(`<button type="button" class="swatch" role="radio" aria-pressed="${c === user.color}" aria-label="Farbe ${c}"><i style="--c:${c}"></i></button>`);
    b.onclick = () => {
      user.color = c;
      saveUser(user);
      collab.setUser(user);
      ctx.app.me.color = c;
      colors.querySelectorAll('.swatch').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    };
    colors.append(b);
  }

  const join = el.querySelector<HTMLInputElement>('[data-join]')!;
  el.querySelector<HTMLButtonElement>('[data-join-go]')!.onclick = () => {
    const s = parseRoomCode(join.value);
    if (!s) return toast('Link oder Code nicht erkannt');
    location.hash = formatHash(s);
  };

  const manual = el.querySelector<HTMLElement>('.manual')!;
  const codeBox = (label: string, value: string) => {
    const box = html(`<div class="code-box"><label class="label-sm">${esc(label)}</label><textarea class="field" readonly rows="3"></textarea>
      <button type="button" class="btn-secondary">${icon('copy', 'sm')}Kopieren</button></div>`);
    box.querySelector('textarea')!.value = value;
    box.querySelector('button')!.onclick = () => copyText(value);
    return box;
  };
  const inputBox = (label: string, btn: string, go: (v: string) => Promise<void>) => {
    const box = html(`<div class="code-box"><label class="label-sm">${esc(label)}</label><textarea class="field" rows="3" spellcheck="false"></textarea>
      <button type="button" class="btn-primary">${esc(btn)}</button></div>`);
    const ta = box.querySelector('textarea')!;
    box.querySelector('button')!.onclick = async () => {
      try {
        await go(ta.value.trim());
      } catch (e) {
        toast(`Das hat nicht geklappt: ${(e as Error).message}`);
      }
    };
    return box;
  };
  el.querySelector<HTMLButtonElement>('[data-offer]')!.onclick = async () => {
    manual.innerHTML = '<p class="small">Erzeuge Einladung …</p>';
    const peer = collab.createManual();
    peer.onOpen = () => toast('Direkt verbunden');
    const offer = await peer.createOffer();
    manual.innerHTML = '';
    manual.append(codeBox('1. Einladung schicken', offer), inputBox('2. Antwort einfügen', 'Verbinden', async v => {
      await peer.acceptAnswer(v);
      manual.innerHTML = '<p class="small">Verbinde …</p>';
    }));
  };
  el.querySelector<HTMLButtonElement>('[data-accept]')!.onclick = () => {
    manual.innerHTML = '';
    const peer = collab.createManual();
    peer.onOpen = () => toast('Direkt verbunden');
    manual.append(inputBox('1. Einladung einfügen', 'Antwort erzeugen', async v => {
      const answer = await peer.acceptOffer(v);
      manual.innerHTML = '';
      manual.append(codeBox('2. Antwort zurückschicken', answer));
    }));
  };

  const sig = el.querySelector<HTMLTextAreaElement>('[data-sig]')!;
  sig.value = loadSignaling().join('\n');
  el.querySelector<HTMLButtonElement>('[data-sig-save]')!.onclick = () => {
    const list = sig.value.split(/\s+/).filter(s => /^wss?:\/\//.test(s));
    saveSignaling(list);
    collab.reconnect(list);
    toast(list.length ? 'Vermittlungsdienste übernommen' : 'Ohne Vermittlungsdienst – nur direkte Verbindungen');
  };
  el.querySelector<HTMLButtonElement>('[data-sig-reset]')!.onclick = () => {
    sig.value = DEFAULT_SIGNALING.join('\n');
  };

  openPopover(ctx.root, el, anchor ?? anchorOf(ctx, '[data-share]'), { side: 'bottom', align: 'end', onClose: () => void off() });
  name.blur();
}

// ---------- Export ----------

export function openExport(ctx: Ctx): void {
  const { app } = ctx;
  const hasSel = app.state.selection.size > 0;
  const frames = app.board.all().filter(o => o.type === 'frame').length;
  let format = 'png', scope = hasSel ? 'selection' : 'all', scale = '2', transparent = false, liveAccess = false;
  const el = html(`<div class="dialog export" role="dialog" aria-label="Exportieren"><header><h2>Exportieren</h2>
    <button type="button" class="btn-icon" aria-label="Schließen">${icon('x')}</button></header>
    <div class="body form"><div class="f-row"><label>Format</label><div data-format></div></div>
    <div class="f-row"><label>Bereich</label><div data-scope></div></div>
    <div class="f-row" data-scale-row><label>Auflösung</label><div data-scale></div></div>
    <label class="check" data-transparent-row><input type="checkbox"> Transparenter Hintergrund</label>
    <label class="check" data-live-row><input type="checkbox"> Live-Zugang mitgeben (Empfänger können mitarbeiten)</label>
    <p class="small" data-note></p>
    <div class="actions"><button type="button" class="btn-ghost" data-cancel>Abbrechen</button><button type="button" class="btn-primary" data-go>${icon('download', 'sm')}Exportieren</button></div></div></div>`);
  const note = el.querySelector<HTMLElement>('[data-note]')!;
  const scopeHost = el.querySelector<HTMLElement>('[data-scope]')!;
  const renderScope = () => {
    const opts: Array<[string, string]> = [['all', 'Ganzes Board']];
    if (hasSel) opts.push(['selection', 'Auswahl']);
    if (format === 'pdf' && frames) opts.push(['frames', `Frames als Seiten (${frames})`]);
    if (format === 'html' || format === 'json') {
      scopeHost.replaceChildren(html('<span class="small">Ganzes Board mit allen Daten – lässt sich wieder öffnen und zusammenführen.</span>'));
      return;
    }
    if (!opts.some(o => o[0] === scope)) scope = 'all';
    scopeHost.replaceChildren(seg(opts, scope, v => (scope = v)));
  };
  const sync = () => {
    renderScope();
    const image = format === 'png' || format === 'jpeg';
    el.querySelector<HTMLElement>('[data-scale-row]')!.hidden = !image;
    el.querySelector<HTMLElement>('[data-transparent-row]')!.hidden = format !== 'png';
    el.querySelector<HTMLElement>('[data-live-row]')!.hidden = format !== 'html';
    note.textContent = format === 'html'
      ? 'Eine einzelne HTML-Datei: tafel samt Board. Öffnen genügt – auch ohne Internet.'
      : format === 'pdf' ? 'PDF in A4, Hoch- oder Querformat passend zum Inhalt.' : '';
  };
  el.querySelector('[data-format]')!.append(seg([['png', 'PNG'], ['jpeg', 'JPG'], ['pdf', 'PDF'], ['html', 'HTML'], ['json', 'JSON']], format, v => {
    format = v;
    sync();
  }));
  el.querySelector('[data-scale]')!.append(seg([['1', '1×'], ['2', '2×'], ['3', '3×']], scale, v => (scale = v)));
  el.querySelector<HTMLInputElement>('[data-transparent-row] input')!.onchange = e => (transparent = (e.target as HTMLInputElement).checked);
  el.querySelector<HTMLInputElement>('[data-live-row] input')!.onchange = e => (liveAccess = (e.target as HTMLInputElement).checked);
  sync();
  const close = openDialog(ctx.root, el);
  el.querySelector<HTMLButtonElement>('header button')!.onclick = close;
  el.querySelector<HTMLButtonElement>('[data-cancel]')!.onclick = close;
  el.querySelector<HTMLButtonElement>('[data-go]')!.onclick = async () => {
    const go = el.querySelector<HTMLButtonElement>('[data-go]')!;
    go.disabled = true;
    try {
      if (!app.board.size && format !== 'html' && format !== 'json') {
        toast('Das Board ist leer');
        return;
      }
      if (format === 'png' || format === 'jpeg') await exportImage(app, format, scope as 'all' | 'selection', Number(scale), transparent);
      else if (format === 'pdf') {
        const n = await exportPdf(app, scope as 'all' | 'selection' | 'frames');
        toast(`PDF mit ${n} ${n === 1 ? 'Seite' : 'Seiten'} erstellt`);
      } else if (format === 'html') exportHtml(app, ctx.session, liveAccess);
      else exportJson(app, ctx.session.boardId);
      close();
    } catch (e) {
      toast(`Export fehlgeschlagen: ${(e as Error).message}`);
    } finally {
      go.disabled = false;
    }
  };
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
      el.append(b);
    });
  }
  openPopover(ctx.root, el, anchor ?? anchorOf(ctx, '[data-frames]'), { side: 'top' });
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
  app.state.setTool('hand');
  ctx.root.classList.add('presenting');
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
    app.zoomToRect({ x: f.x, y: f.y, w: f.w, h: f.h }, true, 8);
  };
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

// ---------- Kommentare ----------

export function openCommentPopover(ctx: Ctx, id: string): void {
  const { app } = ctx;
  const c0 = app.board.get(id) as CommentObj | undefined;
  if (!c0) return;
  const p = worldToScreen(app.cam, c0.x, c0.y);
  const r = app.renderer.host.getBoundingClientRect();
  const el = html(`<div class="popover comment-pop" role="dialog" aria-label="Kommentar">
    <div class="head"><span>Kommentar</span><span class="row">
      <button type="button" class="btn-icon sm" data-resolve data-tip="Erledigt">${icon('check', 'sm')}</button>
      <button type="button" class="btn-icon sm" data-del data-tip="Löschen">${icon('trash', 'sm')}</button></span></div>
    <div class="entries"></div>
    <div class="compose"><textarea class="field" rows="1" placeholder="Kommentar schreiben …" aria-label="Kommentar"></textarea>
      <button type="button" class="btn-primary" aria-label="Senden">${icon('arrowEnd', 'sm')}</button></div></div>`);
  const entries = el.querySelector<HTMLElement>('.entries')!;
  const ta = el.querySelector('textarea')!;
  const render = () => {
    const c = app.board.get(id) as CommentObj | undefined;
    if (!c) return closePopover();
    entries.hidden = !c.entries.length;
    entries.innerHTML = '';
    for (const e of c.entries) {
      entries.append(html(`<div class="comment-entry"><span class="avatar" style="--pc:${esc(e.color)}">${esc(initials(e.author))}</span>
        <div><span class="who">${esc(e.author)}</span><span class="when">${esc(ago(e.time))}</span><p>${esc(e.text)}</p></div></div>`));
    }
    entries.scrollTop = entries.scrollHeight;
    el.querySelector('[data-resolve]')!.setAttribute('aria-pressed', String(c.resolved));
  };
  const send = () => {
    const text = ta.value.trim();
    const c = app.board.get(id) as CommentObj | undefined;
    if (!text || !c) return;
    app.board.addEntry(id, { author: ctx.user.name, color: ctx.user.color, text, time: Date.now() });
    ta.value = '';
    ta.style.height = '';
  };
  ta.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  });
  ta.addEventListener('input', () => {
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(120, ta.scrollHeight)}px`;
  });
  el.querySelector<HTMLButtonElement>('.compose button')!.onclick = send;
  el.querySelector<HTMLButtonElement>('[data-resolve]')!.onclick = () => {
    const c = app.board.get(id) as CommentObj | undefined;
    if (c) app.board.update(id, { resolved: !c.resolved } as Partial<CommentObj>);
  };
  el.querySelector<HTMLButtonElement>('[data-del]')!.onclick = () => {
    closePopover();
    app.board.remove([id]);
  };
  render();
  const off = app.board.onChange(changed => {
    if (changed.has(id)) render();
  });
  openPopover(ctx.root, el, { x: r.left + p.x + 18, y: r.top + p.y - 10 }, {
    side: 'right',
    onClose: () => {
      off();
      const c = app.board.get(id) as CommentObj | undefined;
      // Leere Kommentare nicht stehen lassen.
      if (c && !c.entries.length) app.board.remove([id]);
    },
  });
  ta.focus();
}
