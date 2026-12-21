import type { Ctx } from './ctx';

/** Erzeugt ein Element aus HTML-Text. */
export function html<T extends HTMLElement = HTMLElement>(markup: string): T {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild as T;
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const MOD = isMac ? '⌘' : 'Strg';

/** Tastenkürzel-Anzeige: "Mod+Z" → "⌘Z" bzw. "Strg+Z". */
export function keys(k: string): string {
  const map: Record<string, string> = { Mod: MOD, Shift: isMac ? '⇧' : 'Umschalt', Alt: isMac ? '⌥' : 'Alt' };
  return k.split('+').map(t => map[t] ?? t).join(isMac ? '' : '+');
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

/** Anker für ein Popover: das Element zum Auswahl-Selektor oder ein Punkt oben mittig. */
export function anchorOf(ctx: Ctx, sel: string): HTMLElement | { x: number; y: number } {
  return ctx.root.querySelector<HTMLElement>(sel) ?? { x: innerWidth / 2, y: 80 };
}

// ---------- Tooltips ----------

let tipEl: HTMLElement | null = null;
let tipTimer = 0;
let tipWarm = 0;

/** Tooltips für alle Elemente mit data-tip (und optional data-kbd). Nach dem ersten erscheinen weitere sofort. */
export function initTooltips(root: HTMLElement): void {
  tipEl = html('<div class="tip" role="tooltip"></div>');
  root.appendChild(tipEl);
  const show = (el: HTMLElement) => {
    if (!tipEl) return;
    const tip = el.dataset.tip!;
    const kbd = el.dataset.kbd;
    tipEl.innerHTML = esc(tip) + (kbd ? ` <kbd>${esc(keys(kbd))}</kbd>` : '');
    const r = el.getBoundingClientRect();
    const rail = el.closest('.rail');
    const side = el.dataset.tipSide || (rail || r.left < 80 ? 'right' : r.top < 80 ? 'bottom' : 'top');
    tipEl.style.left = '0px';
    tipEl.style.top = '0px';
    const tr = tipEl.getBoundingClientRect();
    let x = r.left + r.width / 2 - tr.width / 2, y = r.top - tr.height - 8;
    if (side === 'right') { x = (rail ? rail.getBoundingClientRect().right : r.right) + 10; y = r.top + r.height / 2 - tr.height / 2; }
    if (side === 'bottom') { y = r.bottom + 8; }
    x = Math.max(8, Math.min(innerWidth - tr.width - 8, x));
    tipEl.style.left = `${x}px`;
    tipEl.style.top = `${y}px`;
    tipEl.classList.add('show');
  };
  const hide = () => {
    clearTimeout(tipTimer);
    tipEl?.classList.remove('show');
  };
  // Moving between a button and its SVG paths stays within the same tooltip.
  const changedTip = (e: PointerEvent) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-tip]');
    return e.relatedTarget instanceof Element && e.relatedTarget.closest('[data-tip]') === el ? null : el;
  };
  root.addEventListener('pointerover', e => {
    const el = changedTip(e);
    if (!el || e.pointerType === 'touch') return;
    clearTimeout(tipTimer);
    const warm = performance.now() - tipWarm < 600;
    tipTimer = window.setTimeout(() => show(el), warm ? 0 : 450);
  });
  root.addEventListener('pointerout', e => {
    const el = changedTip(e);
    if (!el) return;
    if (tipEl?.classList.contains('show')) tipWarm = performance.now();
    hide();
  });
  root.addEventListener('pointerdown', hide, true);
  root.addEventListener('focusin', e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
    if (el && el.matches(':focus-visible')) show(el);
  });
  root.addEventListener('focusout', hide);
}

// ---------- Popover ----------

addEventListener('resize', () => current?.position());
let current: { position(): void; el: HTMLElement; anchor?: HTMLElement; onClose?: () => void } | null = null;

export function closePopover(): void {
  if (!current) return;
  const c = current;
  const inside = !!document.activeElement && c.el.contains(document.activeElement);
  current = null;
  c.anchor?.setAttribute('aria-expanded', 'false');
  c.el.remove();
  // Fokus zurück zum Auslöser, wenn er im Popover lag (Dialoge merken ihn sich dann als Rückgabeziel).
  if (c.anchor?.isConnected && (inside || document.activeElement === document.body)) c.anchor.focus();
  c.onClose?.();
}

/** Setzt das offene Popover neu, wenn sein Inhalt gewachsen ist. */
export const placePopover = () => current?.position();

export function popoverOpen(): boolean {
  return !!current;
}

/** Öffnet ein Popover an einem Element; ein Klick daneben oder Escape schließt es. */
export function openPopover(
  root: HTMLElement,
  el: HTMLElement,
  anchor: HTMLElement | { x: number; y: number },
  opts: { side?: 'right' | 'bottom' | 'top' | 'left'; align?: 'start' | 'end' | 'center'; onClose?: () => void } = {},
): HTMLElement {
  const isEl = anchor instanceof HTMLElement;
  if (current && isEl && current.anchor === anchor) {
    closePopover();
    return el;
  }
  closePopover();
  root.appendChild(el);
  const position = () => {
    el.style.left = el.style.top = '0px';
    el.style.maxHeight = '';
    const r = isEl ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0, height: 0 };
    const pr = { width: el.offsetWidth, height: el.offsetHeight };
    const rail = isEl && anchor.closest('.rail');
    const side = rail ? 'right' : opts.side ?? 'bottom';
    let x = 0, y = 0;
    if (side === 'right') { x = (rail ? rail.getBoundingClientRect().right : r.right) + 10; y = r.top + r.height / 2 - pr.height / 2; }
    if (side === 'left') { x = r.left - pr.width - 10; y = r.top + r.height / 2 - pr.height / 2; }
    if (side === 'bottom') { y = r.bottom + 8; x = opts.align === 'end' ? r.right - pr.width : opts.align === 'center' ? r.left + r.width / 2 - pr.width / 2 : r.left; }
    if (side === 'top') { y = r.top - pr.height - 8; x = opts.align === 'end' ? r.right - pr.width : opts.align === 'center' ? r.left + r.width / 2 - pr.width / 2 : r.left; }
    x = Math.max(8, Math.min(innerWidth - pr.width - 8, x));
    y = Math.max(8, Math.min(innerHeight - pr.height - 8, y));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    // Wächst der Inhalt nach dem Öffnen (etwa „Erweitert“), bleibt er im Fenster und wird scrollbar.
    el.style.maxHeight = `${innerHeight - y - 8}px`;
  };
  position();
  current = { position, el, anchor: isEl ? anchor : undefined, onClose: opts.onClose };
  if (isEl) anchor.setAttribute('aria-expanded', 'true');
  const first = el.querySelector<HTMLElement>('input:not(.board-name), textarea, [autofocus]');
  first?.focus();
  return el;
}

document.addEventListener('pointerdown', e => {
  if (!current) return;
  const t = e.target as Node;
  if (current.el.contains(t) || current.anchor?.contains(t)) return;
  closePopover();
}, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && current) {
    e.stopPropagation();
    current.el.dispatchEvent(new Event('cancel'));
    closePopover();
  }
}, true);

// ---------- Tastaturfokus an Bedienelementen ----------

const ACTIONABLE = 'button,a[href],[role=button],[role=menuitem],summary,input[type=checkbox],input[type=radio]';
let pointerFocus: HTMLElement | null = null;
let downEl: HTMLElement | null = null;
document.addEventListener(
  'pointerdown',
  e => {
    downEl = ((e.target as HTMLElement).closest?.(ACTIONABLE) as HTMLElement | null) ?? null;
    pointerFocus = downEl;
  },
  true,
);
document.addEventListener('pointerup', () => {
  downEl = null;
}, true);
document.addEventListener('focusin', e => {
  const t = e.target as HTMLElement;
  if (downEl && t === downEl) pointerFocus = t;
  else if (pointerFocus === t) pointerFocus = null;
});

/** Leertaste/Enter gehören einem per Tastatur fokussierten Bedienelement – nicht nach einem Zeigerklick darauf. */
export function focusAction(e: Event): boolean {
  const t = e.target as HTMLElement | null;
  return !!t?.matches?.(':focus-visible') && t.matches(ACTIONABLE) && document.activeElement !== pointerFocus;
}

// ---------- Dialoge ----------

export function openDialog(root: HTMLElement, content: HTMLElement, onClose?: () => void): () => void {
  const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (content.getAttribute('role') === 'dialog') content.setAttribute('aria-modal', 'true');
  content.tabIndex = -1;
  const back = html('<div class="dialog-backdrop"></div>');
  back.appendChild(content);
  root.appendChild(back);
  const focusables = () =>
    [...content.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],[tabindex]:not([tabindex="-1"])')].filter(
      el => !(el as HTMLButtonElement).disabled && el.tabIndex >= 0 && el.getClientRects().length > 0,
    );
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    back.remove();
    removeEventListener('keydown', onKey, true);
    onClose?.();
    if (prev && prev !== document.body && document.contains(prev)) prev.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      const list = focusables();
      if (!list.length) {
        e.preventDefault();
        content.focus();
        return;
      }
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (!content.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    }
  };
  addEventListener('keydown', onKey, true);
  // Aufrufer, die selbst fokussieren (z. B. die Palette), behalten ihren Fokus.
  queueMicrotask(() => {
    if (!closed && back.isConnected && !content.contains(document.activeElement)) (focusables()[0] ?? content).focus();
  });
  back.addEventListener('pointerdown', e => {
    if (e.target === back) close();
  });
  return close;
}

// ---------- Toasts ----------

let toastHost: HTMLElement | null = null;

export function initToasts(root: HTMLElement): void {
  toastHost = html('<div class="toasts" aria-live="polite"></div>');
  root.appendChild(toastHost);
}

export function toast(message: string, action?: { label: string; run: () => void }, ms = 3200): void {
  if (!toastHost) return;
  const el = html(`<div class="toast"><span>${esc(message)}</span></div>`);
  if (action) {
    const b = html<HTMLButtonElement>(`<button type="button">${esc(action.label)}</button>`);
    b.onclick = () => {
      action.run();
      remove();
    };
    el.appendChild(b);
  }
  toastHost.appendChild(el);
  while (toastHost.children.length > 3) toastHost.firstElementChild?.remove();
  const remove = () => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 200);
  };
  setTimeout(remove, ms);
}
