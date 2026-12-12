import { icon } from './icons';
import { isHex, parseColor } from '../board/theme';
import type { Hex } from '../model/types';
import type { Ctx } from './ctx';
import { closePopover, html, openPopover } from './dom';

export function paint(token: string) {
  const value = token.slice(token.indexOf('#'));
  return isHex(value) ? value : /^--[a-z0-9-]+$/.test(token) ? `var(${token})` : 'transparent';
}

const key = 'tafel.colors';
let recent: Hex[] = [];
try {
  recent = (localStorage.getItem(key) || '').split(',').filter(isHex).slice(0, 10) as Hex[];
} catch { /* session only */ }

export function moreColors(ctx: Ctx, parent: Element, initial: () => string, pick: (c: Hex) => void, field?: string) {
  const row = html('<div class="more-colors"><button class="menu-item rainbow"><i></i>Freie Farbe</button></div>');
  parent.append(row);
  row.querySelector('button')!.onclick = () => picker(ctx, initial(), pick, field);
  for (const c of recent) {
    const b = html(`<button aria-label="${c}" data-tip="${c}" style="background:${c}"></button>`);
    b.onclick = () => { closePopover(); pick(c); remember(c); };
    row.lastElementChild!.before(b);
  }
}

function remember(c: Hex) {
  recent = [c, ...recent.filter(v => v !== c)].slice(0, 10);
  try { localStorage.setItem(key, recent.join(',')); } catch { /* session only */ }
}

const byte = (n: number) => Math.round(n).toString(16).padStart(2, '0');

function picker(ctx: Ctx, original: string, pick: (c: Hex) => void, field?: string) {
  const { app } = ctx;
  const ids = field ? app.selected().map(o => o.id) : [];
  const box = html(`<div class="popover color-picker" role="dialog" aria-label="Freie Farbe">
    <div class="sv" tabindex="0" aria-label="Sättigung und Helligkeit"><i></i></div>
    <div class="tones"><button class="btn-icon" aria-label="Ausgangsfarbe" data-tip="Ausgangsfarbe"><i></i></button>
    <input type="range" min="0" max="360" aria-label="Farbton">
    <input type="range" min="0" max="255" aria-label="Deckkraft"><output></output>
    </div><div class="actions">
    <button class="btn-icon" aria-label="Pipette" data-tip="Farbe von der Tafel aufnehmen">${icon('crosshair')}</button>
    <input class="field" aria-label="HEX" maxlength="9" spellcheck="false">
    <button class="btn-primary" aria-label="Übernehmen">Übernehmen</button></div></div>`);
  const [hue, opacity, hex] = box.querySelectorAll('input');
  const [before, drop, done] = box.querySelectorAll('button');
  const sv = box.querySelector<HTMLElement>('.sv')!;
  const old = parseColor(original.startsWith('var(') ? app.theme.raw(original.slice(4, -1)) : original);
  const start = '#' + old.color.toString(16).padStart(6, '0') + (old.alpha < 1 ? byte(old.alpha * 255) : '');
  let s = 0, v = 0, pending: Hex | undefined;
  const preview = (value?: Hex) => {
    if (field) app.renderer.previewColor(ids, field, value);
  };
  function update(input?: string, init = false) {
    if (input) {
      const [r, g, b] = input.slice(1, 7).match(/../g)!.map(x => parseInt(x, 16) / 255);
      v = Math.max(r, g, b);
      const delta = v - Math.min(r, g, b);
      s = v ? delta / v : 0;
      if (delta) hue.valueAsNumber = (360 + 60 * (v === r ? (g-b)/delta : v === g ? 2+(b-r)/delta : 4+(r-g)/delta)) % 360;
      opacity.valueAsNumber = parseInt(input.slice(7) || 'ff', 16);
    }
    const h = hue.valueAsNumber;
    const rgb = [5, 3, 1].map(n => {
      const k = (n + h / 60) % 6;
      return byte(255 * v * (1 - s * Math.max(0, Math.min(k, 4-k, 1))));
    }).join('');
    const base = input?.slice(0, 7) ?? '#' + rgb;
    const c = (base + (opacity.value === '255' ? '' : byte(opacity.valueAsNumber))).toUpperCase() as Hex;
    box.style.setProperty('--h', `hsl(${h} 100% 50%)`);
    box.style.setProperty('--rgb', base);
    sv.firstElementChild!.setAttribute('style', `left:${s*100}%;top:${(1-v)*100}%`);
    box.querySelector("output")!.value = Math.round(opacity.valueAsNumber * 100 / 255) + "%";
    before.style.setProperty('--old', start);
    before.querySelector('i')!.style.background = c;
    done.disabled = false;
    hex.removeAttribute('aria-invalid');
    if (!input || init || document.activeElement !== hex) hex.value = c;
    if (!init) preview(pending = c);
  }
  hue.oninput = () => update();
  opacity.oninput = () => update(box.style.getPropertyValue('--rgb') + byte(opacity.valueAsNumber));
  hex.oninput = () => {
    const c = '#' + hex.value.trim().replace(/^#/, '');
    if (isHex(c)) update(c);
    else { hex.setAttribute('aria-invalid', 'true'); done.disabled = true; }
  };
  hex.onfocus = () => hex.select();
  box.onkeydown = e => {
    if (e.key === 'Enter' && e.target === hex && !hex.hasAttribute('aria-invalid')) closePopover();
  };
  sv.onkeydown = e => {
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    e.stopPropagation();
    const step = e.shiftKey ? .1 : .01;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') s = clamp(s + (e.key === 'ArrowLeft' ? -step : step));
    else v = clamp(v + (e.key === 'ArrowDown' ? -step : step));
    update();
  };
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  sv.onpointerdown = e => {
    sv.setPointerCapture(e.pointerId);
    const r = sv.getBoundingClientRect();

    const move = (p: PointerEvent) => {
      s = clamp((p.clientX-r.left)/r.width);
      v = 1-clamp((p.clientY-r.top)/r.height);
      update();
    };
    move(e);
    sv.onpointermove = move;
    sv.onlostpointercapture = () => { sv.onpointermove = null; };
  };
  before.onclick = () => { update(start, true); pending = undefined; preview(); };
  done.onclick = () => closePopover();
  function sample(e: PointerEvent) {
    stop();
    const canvas = app.renderer.app.canvas;
    if (e.target !== canvas && !(e.target as Element).closest('.board')) return;
    e.preventDefault();
    e.stopPropagation();
    const r = canvas.getBoundingClientRect();
    const g = document.createElement('canvas').getContext('2d')!;
    g.fillStyle = app.theme.raw('--canvas');
    g.fillRect(0, 0, 1, 1);
    g.imageSmoothingEnabled = false;
    app.renderer.renderNow();
    g.drawImage(canvas, (e.clientX-r.left)*canvas.width/r.width, (e.clientY-r.top)*canvas.height/r.height, 1, 1, 0, 0, 1, 1);
    update('#' + Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3), byte).join(''));
  }
  function stop() {
    window.removeEventListener('pointerdown', sample, true);
    app.root.classList.remove('sampling');
    box.style.visibility = '';
  }
  drop.onclick = () => {
    app.root.classList.add('sampling');
    box.style.visibility = 'hidden';
    window.addEventListener('pointerdown', sample, true);
  };
  box.oncancel = () => { pending = undefined; };
  update(original === 'transparent' ? '#FFFFFF' : start, true);
  const bounds = app.selectionBounds();
  const narrow = innerWidth < 600;
  const bottom = bounds && (bounds.y + bounds.h/2)*app.cam.z + app.cam.y < innerHeight/2;
  const left = bounds && (bounds.x + bounds.w/2)*app.cam.z + app.cam.x > innerWidth/2;
  openPopover(ctx.root, box, { x: narrow ? (innerWidth-288)/2 : left ? 12 : innerWidth-300, y: narrow ? (bottom ? innerHeight-352 : 4) : (innerHeight-332)/2 }, {
    onClose: () => {
      stop();
      preview();
      if (pending && !hex.hasAttribute('aria-invalid')) { pick(pending); remember(pending); }
    },
  });
}
