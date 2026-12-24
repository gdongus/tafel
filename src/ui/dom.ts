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
let current: { position(): void; el: HTMLElement; anchor?: HTMLElement; onClose?: () => void; prev?: HTMLElement | null; root?: HTMLElement } | null = null;

export function closePopover(): void {
  if (!current) return;
  const c = current;
  const inside = !!document.activeElement && c.el.contains(document.activeElement);
  current = null;
  c.anchor?.setAttribute('aria-expanded', 'false');
  c.el.remove();
  // Fokus zurück zum Auslöser, wenn er im Popover lag (Dialoge merken ihn sich dann als Rückgabeziel).
  if (c.anchor?.isConnected && (inside || document.activeElement === document.body)) c.anchor.focus();
  else if (!c.anchor && (inside || document.activeElement === document.body)) {
    if (c.prev && c.prev.isConnected && c.prev !== document.body) c.prev.focus();
    else c.root?.querySelector<HTMLElement>('.board')?.focus();
  }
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
  current = { position, el, anchor: isEl ? anchor : undefined, onClose: opts.onClose, prev: document.activeElement instanceof HTMLElement ? document.activeElement : null, root };
  if (isEl) anchor.setAttribute('aria-expanded', 'true');
  const firstInput = el.querySelector<HTMLElement>('input:not(.board-name), textarea, [autofocus]');
  if (el.getAttribute('role') === 'menu' && inputModality === 'keyboard') {
    const stops = menuStops(el);
    (stops.find(s => !s.classList.contains('board-name')) ?? stops[0])?.focus();
  } else if (inputModality === 'keyboard' && el.getAttribute('role') !== 'menu') {
    if (firstInput) firstInput.focus();
    else focusables(el)[0]?.focus();
  }
  else firstInput?.focus();
  return el;
}

document.addEventListener('pointerdown', e => {
  if (!current) return;
  const t = e.target as Node;
  if (current.el.contains(t) || current.anchor?.contains(t)) return;
  closePopover();
}, true);
const FOCUSABLE = 'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])';

function focusables(el: HTMLElement): HTMLElement[] {
  return [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(x => x.tabIndex >= 0 && x.getClientRects().length > 0);
}

/** Tastaturstationen eines Menüs in Lesereihenfolge (Namensfeld und Gruppenknöpfe eingeschlossen). */
function menuStops(el: HTMLElement): HTMLElement[] {
  const all = [...el.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]')]
    .filter(x => !(x as HTMLButtonElement).disabled && x.getClientRects().length > 0 && (x.tagName === 'SELECT' || !x.closest('select')));
  const item = (x: HTMLElement) => x.matches('[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]');
  if (!all.some(item)) return all;
  return all.filter(x => item(x) || x.matches('input,select,textarea') || x.closest('[role="group"]') || x.closest('.menu-item'));
}

const labelOf = (x: HTMLElement) =>
  (x.getAttribute('aria-label') || x.textContent || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function trapTab(el: HTMLElement, e: KeyboardEvent): void {
  e.preventDefault();
  e.stopPropagation();
  const list = focusables(el);
  if (!list.length) return;
  const i = list.indexOf(document.activeElement as HTMLElement);
  const n = i < 0 ? (e.shiftKey ? list.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + list.length) % list.length;
  list[n].focus();
}

function moveFocusFrom(anchor: HTMLElement | undefined, dir: number): void {
  const all = [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(x => x.tabIndex >= 0 && x.getClientRects().length > 0);
  if (!anchor) return;
  const next = all[all.indexOf(anchor) + dir];
  if (next) next.focus();
  else anchor.blur();
}

document.addEventListener('keydown', e => {
  if (!current) return;
  const el = current.el;
  const target = e.target as HTMLElement | null;
  const inside = !!target && el.contains(target);
  const select = inside ? target.closest('select') : null;
  if (e.key === 'Escape' && select && CSS.supports('selector(:open)') && select.matches(':open')) return;
  if (e.key === 'Escape') {
    e.stopPropagation();
    el.dispatchEvent(new Event('cancel'));
    closePopover();
    return;
  }
  const typing = !!target && (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
  if (el.getAttribute('role') === 'menu') {
    // Native selects own their arrow keys and typeahead; Tab still follows menu navigation.
    if (select && e.key !== 'Tab') return;
    const stops = menuStops(el);
    const hasItems = stops.some(x => x.matches('[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]'));
    if (e.key === 'Tab') {
      if (hasItems) {
        e.preventDefault();
        e.stopPropagation();
        const anchor = current.anchor;
        closePopover();
        moveFocusFrom(anchor, e.shiftKey ? -1 : 1);
      } else trapTab(el, e);
      return;
    }
    const idx = stops.indexOf(document.activeElement as HTMLElement);
    const goTo = (n: number) => stops[(n % stops.length + stops.length) % stops.length]?.focus();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      if (stops.length) goTo(idx < 0 ? (e.key === 'ArrowDown' ? 0 : stops.length - 1) : idx + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (!typing) {
        e.preventDefault();
        e.stopPropagation();
      }
    } else if (e.key === 'Home' || e.key === 'End') {
      if (!typing) {
        e.preventDefault();
        e.stopPropagation();
        goTo(e.key === 'Home' ? 0 : stops.length - 1);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (!inside) {
        e.preventDefault();
        e.stopPropagation();
      }
    } else if (hasItems && inside && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !typing) {
      const ch = e.key.toLocaleLowerCase('de-DE').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (/^[a-z0-9]$/.test(ch)) {
        e.preventDefault();
        e.stopPropagation();
        for (let k = 1; k <= stops.length; k++) {
          const s = stops[(idx + k) % stops.length];
          if (s && labelOf(s).startsWith(ch)) {
            s.focus();
            break;
          }
        }
      }
    }
    return;
  }
  if (e.key === 'Tab') trapTab(el, e);
  else if (e.key.startsWith('Arrow') && !typing && target?.tagName !== 'SELECT' && !target?.classList.contains('sv')) {
    e.preventDefault();
    e.stopPropagation();
  }
}, true);

// ---------- Tastaturfokus an Bedienelementen ----------

const ACTIONABLE = 'button,a[href],[role=button],[role=menuitem],summary,input[type=checkbox],input[type=radio]';
/** Wie die Oberfläche zuletzt bedient wurde – entscheidet, ob ein Popover per Tastatur geöffnet wurde. */
let inputModality: string | null = null;
document.addEventListener('pointerdown', e => {
  inputModality = e.pointerType === 'touch' ? 'touch' : 'mouse';
}, true);
document.addEventListener('keydown', () => {
  inputModality = 'keyboard';
}, true);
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
