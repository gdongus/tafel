import robotoLicense from '../fonts/OFL.txt?raw';
import { DELETED_KEY, forgetBoard, formatHash, newSession } from '../collab/session';
import { exportHtml, exportImage, exportJson, exportPdf, exportPptx } from '../io/files';
import type { PptxRatio, PptxScope } from '../io/pptx';
import { esc, html, openDialog, toast } from './dom';
import type { Ctx } from './ctx';
import { icon } from './icons';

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
      await ctx.deletePersisted();
      if (ctx.collab.live) ctx.collab.setLive(false);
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

// ---------- Fremde Datei öffnen ----------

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

// ---------- Licenses ----------

/** The build inserts bundled library notices as a comment in the document head. */
export function openLicenses(ctx: Ctx): void {
  let text = 'Library notices are available in the production build.';
  for (const n of [...document.childNodes, ...document.head.childNodes]) if (n.nodeType === Node.COMMENT_NODE && n.nodeValue?.startsWith('LICENSES')) text = n.nodeValue.slice(9);
  const el = html(`<div class="dialog licenses" lang="en" role="dialog" aria-label="Licenses"><header><h2>Licenses</h2>
    <button type="button" class="btn-icon" aria-label="Close">${icon('x')}</button></header><div class="body"><pre></pre></div></div>`);
  el.querySelector('pre')!.textContent = text + '\n\nRoboto 350 and 700\n' + robotoLicense;
  const close = openDialog(ctx.root, el);
  el.querySelector<HTMLButtonElement>('header button')!.onclick = close;
}

// ---------- Export ----------

export function openExport(ctx: Ctx): void {
  const { app } = ctx;
  const hasSel = app.state.selection.size > 0;
  const frames = app.board.all().filter(o => o.type === 'frame').length;
  let format = 'png', scope = hasSel ? 'selection' : 'all', scale = '2', transparent = false, liveAccess = false;
  let mode = 'edit';
  let ratio: PptxRatio = '16:9';
  const el = html(`<div class="dialog export" role="dialog" aria-label="Exportieren"><header><h2>Exportieren</h2>
    <button type="button" class="btn-icon" aria-label="Schließen">${icon('x')}</button></header>
    <div class="body form"><div class="f-row"><label>Format</label><div data-format></div></div>
    <div class="f-row"><label>Bereich</label><div data-scope></div></div>
    <div class="f-row" data-scale-row><label>Auflösung</label><div data-scale></div></div>
    <div class="f-row" data-mode-row><label>Darstellung</label><div data-mode></div></div>
    <div class="f-row" data-ratio-row><label>Größe</label><div data-ratio></div></div>
    <label class="check" data-adapt><input type="checkbox"> Layout an Folie anpassen</label>
    <label class="check" data-transparent-row><input type="checkbox"> Transparenter Hintergrund</label>
    <label class="check" data-live-row><input type="checkbox"> Live-Zugang mitgeben (Empfänger können mitarbeiten)</label>
    <p class="small" data-note></p>
    <div class="actions"><button type="button" class="btn-ghost" data-cancel>Abbrechen</button><button type="button" class="btn-primary" data-go>${icon('download', 'sm')}Exportieren</button></div></div></div>`);
  const note = el.querySelector<HTMLElement>('[data-note]')!;
  const scopeHost = el.querySelector<HTMLElement>('[data-scope]')!;
  const renderScope = () => {
    const opts: Array<[string, string]> = [['all', 'Ganzes Board']];
    if (hasSel) opts.push(['selection', 'Auswahl']);
    if ((format === 'pdf' || format === 'pptx') && frames) opts.push(['frames', format === 'pptx' ? `Frames als Folien (${frames})` : `Frames als Seiten (${frames})`]);
    if (format === 'html' || format === 'json') {
      scopeHost.replaceChildren(html('<span class="small">Ganzes Board mit allen Daten – lässt sich wieder öffnen und zusammenführen.</span>'));
      return;
    }
    if (!opts.some(o => o[0] === scope)) scope = 'all';
    scopeHost.replaceChildren(seg(opts, scope, v => (scope = v)));
  };
  const adapt = el.querySelector<HTMLElement>('[data-adapt]')!;
  const sync = () => {
    adapt.hidden = format !== 'pptx' || mode !== 'edit' || ratio === 'orig';
    renderScope();
    const image = format === 'png' || format === 'jpeg';
    el.querySelector<HTMLElement>('[data-scale-row]')!.hidden = !image;
    el.querySelector<HTMLElement>('[data-mode-row]')!.hidden = format !== 'pptx';
    el.querySelector<HTMLElement>('[data-ratio-row]')!.hidden = format !== 'pptx';
    el.querySelector<HTMLElement>('[data-transparent-row]')!.hidden = format !== 'png';
    el.querySelector<HTMLElement>('[data-live-row]')!.hidden = format !== 'html';
    note.textContent = format === 'html'
      ? 'Eine einzelne HTML-Datei: tafel samt Board. Öffnen genügt – auch ohne Internet.'
      : format === 'pdf' ? 'Vektor-PDF in A4 mit durchsuchbarem Text. Ausrichtung passend zum Inhalt.'
      : format === 'pptx' ? 'PowerPoint mit einzelnen Elementen oder einer Vektorgrafik pro Folie.' : '';
  };
  el.querySelector('[data-format]')!.append(seg([['png', 'PNG'], ['jpeg', 'JPG'], ['pdf', 'PDF'], ['pptx', 'PPTX'], ['html', 'HTML'], ['json', 'JSON']], format, v => {
    format = v;
    sync();
  }));
  el.querySelector('[data-scale]')!.append(seg([['1', '1×'], ['2', '2×'], ['3', '3×']], scale, v => (scale = v)));
  el.querySelector('[data-mode]')!.append(seg([['edit', 'Bearbeitbar'], ['svg', 'Vektorgrafik']], mode, v => { mode = v; sync(); }));
  el.querySelector('[data-ratio]')!.append(seg([['16:9', '16:9'], ['4:3', '4:3'], ['orig', 'Original']], ratio, v => { ratio = v as PptxRatio; sync(); }));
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
      } else if (format === 'pptx') {
        const n = await exportPptx(app, scope as PptxScope, ratio, mode === 'svg', adapt.querySelector('input')!.checked);
        toast(n ? `PowerPoint mit ${n} ${n === 1 ? 'Folie' : 'Folien'} erstellt` : 'Das Board ist leer');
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
