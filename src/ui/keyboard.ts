import { deleteSelection, nudge, pasteText, rememberClip, resizeSelection, serializeSelection, defaults } from '../commands';
import { insertImages } from '../io/files';
import { screenToWorld } from '../model/geom';
import type { NewObj } from '../model/types';
import { focusAction, popoverOpen } from './dom';
import type { ActionId, Ctx } from './ctx';
import { importFile } from './actions';

const MODS = ['Shift', 'Alt', 'Mod'] as const;

/** "Shift+Mod+Z" → kanonische Form mit fester Reihenfolge der Modifikatoren. */
export function canonical(k: string): string {
  let key: string;
  let mods: string[];
  if (k === '+') return '+';
  if (k.endsWith('++')) {
    key = '+';
    mods = k.slice(0, -2).split('+');
  } else {
    const parts = k.split('+');
    key = parts.pop()!;
    mods = parts;
  }
  const set = new Set(mods);
  return [...MODS.filter(m => set.has(m)), key.length === 1 ? key.toUpperCase() : key].join('+');
}

const CODE_KEYS: Record<string, string> = {
  BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Slash: '/', Comma: ',', Period: '.', NumpadAdd: '+', NumpadSubtract: '-',
};

/** Mögliche Kürzel eines Tastendrucks (Buchstaben nach Belegung, Ziffern nach Taste). */
export function combos(e: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey'>): string[] {
  const mod = e.ctrlKey || e.metaKey;
  let key: string;
  if (/^[a-z]$/i.test(e.key)) key = e.key.toUpperCase();
  else if (e.code.startsWith('Key') && (e.altKey || mod)) key = e.code.slice(3);
  else if (e.code.startsWith('Digit')) key = e.code.slice(5);
  else if (e.code.startsWith('Numpad') && /\d$/.test(e.code)) key = e.code.slice(-1);
  else if (e.key.length === 1) key = e.key;
  else key = e.key === 'Dead' ? CODE_KEYS[e.code] ?? e.key : e.key;
  const build = (shift: boolean) => [shift ? 'Shift' : '', e.altKey ? 'Alt' : '', mod ? 'Mod' : '', key].filter(Boolean).join('+');
  const out = [build(e.shiftKey)];
  // Satzzeichen enthalten die Umschalttaste schon („?“, „+“): auch ohne Shift prüfen.
  if (e.shiftKey && key.length === 1 && !/[A-Z0-9]/.test(key)) out.push(build(false));
  if (CODE_KEYS[e.code] && CODE_KEYS[e.code] !== key) out.push([e.shiftKey ? 'Shift' : '', e.altKey ? 'Alt' : '', mod ? 'Mod' : '', CODE_KEYS[e.code]].filter(Boolean).join('+'));
  return out;
}

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el instanceof Element && el.closest('select') !== null));
}

export function initKeyboard(ctx: Ctx, boardEl: HTMLElement): void {
  const { app } = ctx;
  const map = new Map<string, ActionId>();
  for (const a of ctx.actions.values()) {
    for (const k of [a.kbd, ...(a.alt ?? [])]) if (k) map.set(canonical(k), a.id);
  }
  // Kopieren, Ausschneiden, Einfügen laufen über die nativen Ereignisse (funktioniert auch ohne Berechtigung).
  const native = new Set(['Mod+C', 'Mod+X', 'Mod+V']);

  let resizing = false;
  addEventListener('keydown', e => {
    if (e.defaultPrevented || isTyping(e.target) || e.isComposing) return;
    if ((e.key === ' ' || e.key === 'Enter') && focusAction(e)) return;
    if (document.querySelector('.dialog-backdrop')) return;
    // Auf einem Menüeintrag gehören Tasten dem Menü, nicht der Fläche.
    if (e.target instanceof Element && e.target.closest('[role^="menuitem"]')) return;
    // Werkzeug aktiv und Fokus auf der Fläche: Enter legt in der Mitte an wie ein Antippen dort.
    if (e.key === 'Enter' && !e.shiftKey && !popoverOpen() && (e.target === boardEl || document.activeElement === boardEl || document.activeElement === document.body) && app.placeAtCenter()) {
      e.preventDefault();
      return;
    }
    const list = combos(e);

    if (e.key === 'Escape') {
      if (popoverOpen()) return;
      if (app.state.tool !== 'select') app.state.setTool('select');
      else app.state.clearSelection();
      return;
    }
    // Eine Folge gleicher Pfeiltasten ist ein Undo-Schritt; Verschieben und Größe ändern sind getrennte.
    if (e.key.startsWith('Arrow') && resizing !== e.altKey) {
      resizing = e.altKey;
      app.board.undo.stopCapturing();
    }
    if (e.key.startsWith('Arrow') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      if (app.state.selection.size) nudge(app, dx * step, dy * step);
      else app.setCam({ ...app.cam, x: app.cam.x - dx * step * 40, y: app.cam.y - dy * step * 40 });
      return;
    }
    if (e.code.startsWith('Arrow') && e.altKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const dx = e.code === 'ArrowLeft' ? -1 : e.code === 'ArrowRight' ? 1 : 0;
      const dy = e.code === 'ArrowUp' ? -1 : e.code === 'ArrowDown' ? 1 : 0;
      if (app.state.selection.size) resizeSelection(app, dx * step, dy * step);
      return;
    }
    for (const c of list) {
      if (native.has(c)) return;
      const id = map.get(c);
      if (!id) continue;
      const a = ctx.actions.get(id)!;
      e.preventDefault();
      if (!a.enabled || a.enabled()) ctx.run(id);
      return;
    }
  });

  const at = () => app.pointerWorld ?? app.viewCenter();

  document.addEventListener('copy', e => {
    if (isTyping(e.target) || !app.state.selection.size) return;
    const data = serializeSelection(app);
    if (!data) return;
    e.clipboardData?.setData('text/plain', data);
    rememberClip(data);
    e.preventDefault();
  });
  document.addEventListener('cut', e => {
    if (isTyping(e.target) || !app.state.selection.size) return;
    const data = serializeSelection(app);
    if (!data) return;
    e.clipboardData?.setData('text/plain', data);
    rememberClip(data);
    e.preventDefault();
    app.board.action(() => deleteSelection(app));
  });
  document.addEventListener('paste', e => {
    if (isTyping(e.target) || document.querySelector('.dialog-backdrop')) return;
    const dt = e.clipboardData;
    if (!dt) return;
    e.preventDefault();
    const files = [...dt.files].filter(f => f.type.startsWith('image/'));
    if (files.length) {
      void insertImages(app, files, at());
      return;
    }
    const text = dt.getData('text/plain');
    if (app.board.action(() => pasteText(app, text || null, at()))) return;
    if (!text.trim()) return;
    // Fremder Text wird zu einem Textobjekt (mehrere Zeilen bleiben erhalten).
    const p = at();
    const lines = text.trim().split('\n');
    const o = defaults(app, 'text', p.x, p.y) as NewObj & { text: string; w: number; h: number };
    const id = app.board.action(() => app.board.create({ ...o, text: text.trim(), w: Math.min(640, Math.max(160, Math.max(...lines.map(l => l.length)) * 11)), h: lines.length * 29 } as NewObj));
    app.state.select([id]);
  });

  boardEl.addEventListener('dragover', e => {
    if (e.dataTransfer?.types.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  });
  boardEl.addEventListener('drop', e => {
    const files = [...(e.dataTransfer?.files ?? [])];
    if (!files.length) return;
    e.preventDefault();
    const r = boardEl.getBoundingClientRect();
    const w = screenToWorld(app.cam, e.clientX - r.left, e.clientY - r.top);
    const images = files.filter(f => f.type.startsWith('image/'));
    if (images.length) void insertImages(app, images, w);
    for (const f of files) if (/\.(html?|json)$/i.test(f.name)) void importFile(ctx, f);
  });
}
