import { NOTE_GAP } from '../commands';
import type { Graphics } from 'pixi.js';
import { fitRect, objBounds, union, worldToScreen, type Cam } from '../model/geom';
import type { Line, NewObj, Obj, Rect } from '../model/types';
import type { Peer } from '../collab/collab';
import { esc, html, toast } from './dom';
import type { Ctx } from './ctx';
import { icon } from './icons';

const hexNum = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? parseInt(c.slice(1), 16) : 0x3b82f6);

/** Live-Cursor, fremde Auswahl, Folgen, Plus-Griffe und Minikarte. */
export function initOverlays(ctx: Ctx): void {
  initPlusHandles(ctx);
  initColumnMenus(ctx);
  initPresence(ctx);
  initMinimap(ctx);
}

// Die Menüknöpfe gehören zur Bedienoberfläche und erscheinen nicht im Bildexport.
function initColumnMenus({ app, layer }: Ctx): void {
  const buttons: HTMLButtonElement[] = [];
  app.renderer.onAfterRender(() => {
    let count = 0;
    for (const f of app.renderer.columnMenus()) {
      if (app.editingId === f.id || app.state.tool !== 'select') continue;
      const p = worldToScreen(app.cam, f.x + f.w, f.y);
      if (p.x < 32 || p.x > app.viewW || p.y < 32 || p.y > app.viewH) continue;
      let button = buttons[count++];
      if (!button) {
        button = html<HTMLButtonElement>(`<button type="button" class="btn-icon sm column-menu" aria-haspopup="menu">${icon('more')}</button>`);
        button.onpointerdown = e => e.stopPropagation();
        button.onclick = () => {
          const frame = app.board.get(button.dataset.id!);
          if (!frame) return;
          const rect = button.getBoundingClientRect();
          app.state.select(app.withGroups([frame.id]));
          app.openContextMenu({ x: rect.left, y: rect.bottom }, frame);
        };
        layer.append(button);
        buttons.push(button);
      }
      button.dataset.id = f.id;
      button.setAttribute('aria-label', 'Frame-Menü ' + f.title);
      button.style.transform = `translate(${p.x - 32}px,${p.y - 34}px)`;
    }
    while (buttons.length > count) buttons.pop()!.remove();
  });
}

// ---------- Plus-Griffe: nächste Notiz oder verbundene Form mit einem Klick ----------

function initPlusHandles(ctx: Ctx): void {
  const { app } = ctx;
  const sides = [
    { dx: 1, dy: 0, label: 'rechts' },
    { dx: 0, dy: 1, label: 'unten' },
    { dx: -1, dy: 0, label: 'links' },
    { dx: 0, dy: -1, label: 'oben' },
  ];
  const btns = sides.map(side => {
    const b = html<HTMLButtonElement>(`<button type="button" class="plus-handle" hidden aria-label="Neues Element ${side.label}">${icon('plus')}</button>`);
    b.addEventListener('pointerdown', e => e.stopPropagation());
    b.onclick = () => addNext(side.dx, side.dy);
    ctx.layer.append(b);
    return b;
  });
  let sig = '';
  let addedId = '';

  const target = (): Obj | null => {
    if (app.state.selection.size !== 1 || app.state.tool !== 'select' || app.interacting) return null;
    if (app.editingId && (app.editingId !== addedId || !app.state.selection.has(addedId))) return null;
    const o = app.selected()[0];
    return o && !o.locked && (o.type === 'note' || o.type === 'shape') ? o : null;
  };

  const addNext = (dx: number, dy: number) => {
    const o = target();
    if (!o) return;
    const gap = o.type === 'note' ? NOTE_GAP : 80;
    const { id: _id, z: _z, ...rest } = o;
    const copy = { ...rest, x: o.x + dx * (o.w + gap), y: o.y + dy * (o.h + gap), text: '' } as NewObj & { votes?: string[]; group?: string };
    delete copy.votes;
    delete copy.group;
    let nid = '';
    app.board.action(() => {
      app.board.transact(() => {
        nid = app.board.create(copy);
        if (o.type === 'shape') {
          app.board.create({
            type: 'line', x: 0, y: 0, w: 0, h: 0, from: { id: o.id, x: 0, y: 0 }, to: { id: nid, x: 0, y: 0 },
            style: app.state.lineStyle, startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
          } as Omit<Line, 'id' | 'z'>);
        }
      });
    });
    addedId = nid;
    app.state.select([nid]);
    app.startEdit(nid, true);
    // Neues Element sichtbar halten
    const n = app.board.get(nid);
    if (n) {
      const a = worldToScreen(app.cam, n.x, n.y), b = worldToScreen(app.cam, n.x + n.w, n.y + n.h);
      if (a.x < 60 || a.y < 60 || b.x > app.viewW - 60 || b.y > app.viewH - 60) {
        app.animateCam({ ...app.cam, x: app.cam.x - (a.x + b.x - app.viewW) / 2 * 0.6, y: app.cam.y - (a.y + b.y - app.viewH) / 2 * 0.6 }, 240);
      }
    }
  };

  app.renderer.onAfterRender(() => {
    // Beim Weiterbauen bleibt der Zeiger zunächst am Griff des vorigen Elements.
    if (addedId !== app.editingId) addedId = '';
    ctx.layer.classList.toggle('plus-near', !!addedId);
    const o = target();
    const small = o ? o.w * app.cam.z < 36 || o.h * app.cam.z < 36 : true;
    if (!o || small) {
      if (sig) {
        sig = '';
        btns.forEach(b => (b.hidden = true));
      }
      return;
    }
    const a = worldToScreen(app.cam, o.x, o.y), b = worldToScreen(app.cam, o.x + o.w, o.y + o.h);
    const next = `${o.id}|${Math.round(a.x)}|${Math.round(a.y)}|${Math.round(b.x)}|${Math.round(b.y)}`;
    if (next === sig) return;
    sig = next;
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, off = 38;
    const pos = [[b.x + off, cy], [cx, b.y + off], [a.x - off, cy], [cx, a.y - off]];
    btns.forEach((btn, i) => {
      btn.hidden = false;
      btn.style.left = `${pos[i][0]}px`;
      btn.style.top = `${pos[i][1]}px`;
    });
  });
}

// ---------- Anwesenheit: Cursor, Auswahl, Folgen ----------

function initPresence(ctx: Ctx): void {
  const { app, collab } = ctx;
  const cursors = new Map<number, HTMLElement>();
  const tags = new Map<number, HTMLElement>();
  let peers: Peer[] = [];
  let camKey = '';
  const followFrame = html(`<div class="follow-frame" hidden><span></span></div>`);
  ctx.layer.append(followFrame);

  const placeCursors = (fromCam: boolean) => {
    const seen = new Set<number>();
    for (const p of peers) {
      if (!p.cursor) continue;
      seen.add(p.clientId);
      let el = cursors.get(p.clientId);
      if (!el) {
        el = html(`<div class="cursor" style="--pc:${esc(p.color)}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 2.5 16.5 8.8l-6 1.7-2.6 5.8Z" fill="var(--pc)" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg><span class="tag"></span></div>`);
        ctx.layer.append(el);
        cursors.set(p.clientId, el);
      }
      el.style.setProperty('--pc', p.color);
      const tag = el.querySelector<HTMLElement>('.tag')!;
      if (tag.textContent !== p.name) tag.textContent = p.name;
      const s = worldToScreen(app.cam, p.cursor.x, p.cursor.y);
      el.style.transition = fromCam ? 'none' : '';
      el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
    }
    for (const [id, el] of cursors) {
      if (!seen.has(id)) {
        el.remove();
        cursors.delete(id);
      }
    }
  };

  const selBounds = (ids: string[]): Rect | null => union(ids.map(id => app.board.get(id)).filter((o): o is Obj => !!o).map(o => objBounds(o, i => app.board.get(i))));

  const placeTags = () => {
    const seen = new Set<number>();
    for (const p of peers) {
      const ids = p.editing ? [p.editing] : p.selection ?? [];
      const b = ids.length ? selBounds(ids) : null;
      if (!b) continue;
      seen.add(p.clientId);
      let el = tags.get(p.clientId);
      if (!el) {
        el = html(`<div class="peer-tag"></div>`);
        ctx.layer.append(el);
        tags.set(p.clientId, el);
      }
      el.style.setProperty('--pc', p.color);
      const text = p.editing ? `${p.name} schreibt …` : p.name;
      if (el.textContent !== text) el.textContent = text;
      const s = worldToScreen(app.cam, b.x, b.y);
      el.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y - 4).toFixed(1)}px) translateY(-100%)`;
    }
    for (const [id, el] of tags) {
      if (!seen.has(id)) {
        el.remove();
        tags.delete(id);
      }
    }
  };

  // Fremde Auswahl als farbiger Rahmen im WebGL-Overlay
  app.overlayHooks.push((g: Graphics, cam: Cam) => {
    for (const p of peers) {
      const ids = p.editing ? [p.editing] : p.selection ?? [];
      if (!ids.length) continue;
      const color = hexNum(p.color);
      for (const id of ids) {
        const o = app.board.get(id);
        if (!o) continue;
        const b = objBounds(o, i => app.board.get(i));
        const a = worldToScreen(cam, b.x, b.y);
        g.rect(a.x - 3, a.y - 3, b.w * cam.z + 6, b.h * cam.z + 6).stroke({ width: 2, color, alpha: 0.9 });
      }
    }
  });

  let selKey = '';
  const follow = () => {
    if (app.following === null) {
      followFrame.hidden = true;
      return;
    }
    const p = peers.find(x => x.clientId === app.following);
    if (!p) {
      app.following = null;
      followFrame.hidden = true;
      toast('Die Person hat das Board verlassen');
      app.root.dispatchEvent(new CustomEvent('tafel:follow'));
      return;
    }
    followFrame.hidden = false;
    followFrame.style.setProperty('--pc', p.color);
    followFrame.querySelector('span')!.textContent = `Du folgst ${p.name}`;
    if (p.viewport && p.viewport.w > 0) app.animateCam(fitRect(p.viewport, app.viewW, app.viewH, 0, 8), 220);
  };

  collab.onChange(() => {
    peers = collab.peers();
    placeCursors(false);
    placeTags();
    const key = peers.map(p => `${p.clientId}:${p.color}:${p.editing}:${(p.selection ?? []).join(',')}`).join('|');
    if (key !== selKey) {
      selKey = key;
      app.renderer.requestRender();
    }
    if (app.following !== null) follow();
  });
  app.root.addEventListener('tafel:follow', follow);
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && app.following !== null) {
      app.following = null;
      follow();
      app.root.dispatchEvent(new CustomEvent('tafel:follow'));
    }
  });

  app.renderer.onAfterRender(() => {
    const c = app.cam;
    const key = `${c.x}|${c.y}|${c.z}`;
    if (key !== camKey) {
      camKey = key;
      if (cursors.size) placeCursors(true);
    }
    if (tags.size || peers.some(p => p.selection?.length || p.editing)) placeTags();
    // Folgen endet, sobald man selbst die Ansicht bewegt (Interaktion setzt following = null).
    if (!followFrame.hidden && app.following === null) {
      followFrame.hidden = true;
      app.root.dispatchEvent(new CustomEvent('tafel:follow'));
    }
  });
}

// ---------- Minikarte ----------

function initMinimap(ctx: Ctx): void {
  const { app } = ctx;
  const KEY = 'tafel.minimap';
  const el = html(`<div class="floating minimap" hidden><canvas aria-label="Minikarte: klicken, um dorthin zu springen"></canvas></div>`);
  const canvas = el.querySelector('canvas')!;
  ctx.root.append(el);
  let visible = false;
  let raf = 0;
  let map = { x: 0, y: 0, s: 1 };
  const W = 200, H = 140;

  const css = (name: string) => {
    const { color, alpha } = app.theme.rgba(name);
    return `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${alpha})`;
  };

  // Objektebene als Bild und Inhaltgrenzen: entstehen nur bei Board- oder Themewechsel.
  // Die Kamera kopiert bei unverändertem Kartenausschnitt nur dieses Bild (kein Durchlauf).
  let off: HTMLCanvasElement | null = null;
  let offMap = { x: NaN, y: NaN, s: NaN };
  let content: Rect | null = null;
  let contentCached = false;
  let rects: Array<{ x: number; y: number; w: number; h: number; fill: string; stroke: string | null }> = [];

  const draw = () => {
    raf = 0;
    if (!visible) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== W * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }
    const c = app.cam;
    const view = { x: -c.x / c.z, y: -c.y / c.z, w: app.viewW / c.z, h: app.viewH / c.z };
    if (!contentCached) {
      content = app.contentBounds();
      contentCached = true;
      off = null;
      const colors = new Map<string, string>();
      const col = (name: string) => colors.get(name) ?? (colors.set(name, css(name)), colors.get(name)!);
      rects = [];
      for (const o of app.board.all()) {
        if (o.type === 'line' || o.type === 'comment') continue;
        if (o.type === 'frame') {
          rects.push({ x: o.x, y: o.y, w: o.w, h: o.h, fill: col('--surface'), stroke: col('--border-strong') });
          continue;
        }
        const fill = o.type === 'note' ? col(`--note-${o.color}`) : o.type === 'shape' && o.fill !== 'none' && o.fill !== 'white' ? col(`--note-${o.fill}`) : col('--text-faint');
        rects.push({ x: o.x, y: o.y, w: o.w, h: o.h, fill, stroke: null });
      }
    }
    const all = union([view, ...(content ? [content] : [])])!;
    const pad = 8;
    const s = Math.min((W - pad * 2) / all.w, (H - pad * 2) / all.h);
    map = { x: pad - all.x * s + (W - pad * 2 - all.w * s) / 2, y: pad - all.y * s + (H - pad * 2 - all.h * s) / 2, s };
    // Ändert die Kamera den Kartenausschnitt, entsteht die Objektebene mit dem neuen
    // Maßstab neu (gleiche Rechnung wie bisher); sonst wird nur das Bild kopiert.
    if (!off || off.width !== W * dpr || off.height !== H * dpr || offMap.x !== map.x || offMap.y !== map.y || offMap.s !== map.s) {
      off = document.createElement('canvas');
      off.width = W * dpr;
      off.height = H * dpr;
      const og = off.getContext('2d')!;
      og.setTransform(dpr, 0, 0, dpr, 0, 0);
      const tx = (x: number) => map.x + x * s, ty = (y: number) => map.y + y * s;
      for (const r of rects) {
        const w = Math.max(1, r.w * s), h = Math.max(1, r.h * s);
        og.fillStyle = r.fill;
        og.fillRect(tx(r.x), ty(r.y), w, h);
        if (r.stroke) {
          og.strokeStyle = r.stroke;
          og.strokeRect(tx(r.x) + 0.5, ty(r.y) + 0.5, w, h);
        }
      }
      offMap = { ...map };
    }
    const g = canvas.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.drawImage(off, 0, 0, W, H);
    const tx = (x: number) => map.x + x * s, ty = (y: number) => map.y + y * s;
    g.strokeStyle = css('--accent');
    g.lineWidth = 1.5;
    g.fillStyle = css('--accent-soft');
    g.fillRect(tx(view.x), ty(view.y), view.w * s, view.h * s);
    g.strokeRect(tx(view.x), ty(view.y), view.w * s, view.h * s);
  };
  const schedule = () => {
    if (visible && !raf) raf = requestAnimationFrame(draw);
  };
  const scheduleContent = () => {
    contentCached = false;
    schedule();
  };
  const setVisible = (v: boolean) => {
    visible = v;
    el.hidden = !v;
    try {
      localStorage.setItem(KEY, v ? '1' : '0');
    } catch {
      /* egal */
    }
    app.root.dispatchEvent(new CustomEvent('tafel:minimap-state', { detail: v }));
    schedule();
  };
  const jump = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    const wx = (e.clientX - r.left - map.x) / map.s, wy = (e.clientY - r.top - map.y) / map.s;
    const z = app.cam.z;
    app.setCam({ x: app.viewW / 2 - wx * z, y: app.viewH / 2 - wy * z, z });
  };
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    jump(e);
  });
  canvas.addEventListener('pointermove', e => {
    if (canvas.hasPointerCapture(e.pointerId)) jump(e);
  });
  app.root.addEventListener('tafel:minimap', () => setVisible(!visible));
  app.onCam(schedule);
  app.board.onChange(scheduleContent);
  app.theme.onChange(scheduleContent);
  let stored = false;
  try {
    stored = localStorage.getItem(KEY) === '1';
  } catch {
    /* egal */
  }
  setVisible(stored);
}
