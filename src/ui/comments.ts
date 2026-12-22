import { worldToScreen } from '../model/geom';
import type { CommentObj } from '../model/types';
import { closePopover, esc, html, initials, openPopover, placePopover } from './dom';
import type { Ctx } from './ctx';
import { icon } from './icons';

function ago(t: number): string {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'gerade eben';
  const m = Math.round(s / 60);
  if (m < 60) return `vor ${m} Min.`;
  const h = Math.round(m / 60);
  if (h < 24) return `vor ${h} Std.`;
  return new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
}

// ---------- Kommentar-Popover (Senden, Erledigt, Löschen: je eine Benutzeraktion) ----------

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
    // Gesperrt (z. B. von jemand anderem): nichts mehr senden, erledigen oder löschen.
    const locked = !!c.locked;
    (ta as HTMLTextAreaElement).disabled = locked;
    el.querySelector<HTMLButtonElement>('.compose button')!.disabled = locked;
    el.querySelector<HTMLButtonElement>('[data-resolve]')!.disabled = locked;
    el.querySelector<HTMLButtonElement>('[data-del]')!.disabled = locked;
  };
  const send = () => {
    const text = ta.value.trim();
    const c = app.board.get(id) as CommentObj | undefined;
    if (!text || !c || c.locked) return;
    app.board.action(() => app.board.addEntry(id, { author: ctx.user.name, color: ctx.user.color, text, time: Date.now() }));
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
    placePopover();
  });
  el.querySelector<HTMLButtonElement>('.compose button')!.onclick = send;
  el.querySelector<HTMLButtonElement>('[data-resolve]')!.onclick = () => {
    app.board.action(() => {
      const c = app.board.get(id) as CommentObj | undefined;
      if (c && !c.locked) app.board.update(id, { resolved: !c.resolved } as Partial<CommentObj>);
    });
  };
  el.querySelector<HTMLButtonElement>('[data-del]')!.onclick = () => {
    if ((app.board.get(id) as CommentObj | undefined)?.locked) return;
    app.board.action(() => {
      closePopover();
      app.board.remove([id]);
    });
  };
  render();
  const off = app.board.onChange(changed => {
    if (changed.has(id)) {
      render();
      placePopover();
    }
  });
  openPopover(ctx.root, el, { x: r.left + p.x + 18, y: r.top + p.y - 10 }, {
    side: 'right',
    onClose: () => {
      off();
      const c = app.board.get(id) as CommentObj | undefined;
      // Leere Kommentare nicht stehen lassen; gesperrte bleiben unangetastet.
      if (c && !c.locked && !c.entries.length) app.board.remove([id]);
    },
  });
  ta.focus();
}
