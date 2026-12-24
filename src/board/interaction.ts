import { textHeight } from './text';
import { drawCap } from './renderer';
import { gaps, Guides } from './guides';
import type { Graphics } from 'pixi.js';
import type { App } from '../app';
import { cloneObjects, createAt, defaults, mapLinePoints, NOTE_SIZE } from '../commands';
import { contains, dockRect, edgeAnchor, offsetAnchor, shiftedParallelEnds, type Anchor, anchorFor, clamp, curveMidpoint, dockedEnds, flattenCurve, labelOnOf, labelPosOf, routedPoints, MAX_ZOOM, MIN_ZOOM, normRect, objBounds, polyOf, screenToWorld, segmentAt, simplify, smooth, snapRect, union, viewRect, worldToScreen, type Cam } from '../model/geom';
import type { Endpoint, Line, NewObj, Obj, Pen, Rect, TextObj } from '../model/types';
import { focusAction } from '../ui/dom';

/** Abstand zum Rand (Bildschirm-px), ab dem ein Linienende genau dort statt an der Seitenmitte andockt. */
const EDGE_TOL = 16;
/** Touch: so lange ohne Bewegung drücken, bis aus Verschieben ein Auswahlrahmen wird. */
const LONG_PRESS_MS = 450;
/** Touch: Bewegung in px, bis zu der eine Berührung als Antippen gilt. */
const TAP_SLOP = 8;
const DOT_ANCHORS = [{ ax: 0.5, ay: 0 }, { ax: 1, ay: 0.5 }, { ax: 0.5, ay: 1 }, { ax: 0, ay: 0.5 }, { ax: 0.5, ay: 0.5 }];
import { hitObj, hitRect, hitTest, insideLabel, setHitSlop } from './hit';

type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

type Drag =
  | { kind: 'pan'; sx: number; sy: number; cam: Cam; samples: Array<{ t: number; x: number; y: number }>; emptyTouch?: boolean; menu?: boolean; present?: boolean }
  | { kind: 'move'; start: { x: number; y: number }; orig: Map<string, Obj>; moved: boolean; others: Rect[]; box: Rect }
  | { kind: 'marquee'; start: { x: number; y: number }; cur: { x: number; y: number }; additive: boolean; base: Set<string> }
  | { kind: 'resize'; handle: Handle; box: Rect; orig: Map<string, Obj>; keepAspect: boolean }
  | { kind: 'create'; start: { x: number; y: number }; cur: { x: number; y: number } }
  | { kind: 'line'; from: Endpoint; cur: { x: number; y: number }; target: Obj | null; moved: boolean }
  | { kind: 'endpoint'; id: string; end: 'from' | 'to'; target: Obj | null; orig: Line; cur?: { x: number; y: number } }
  | { kind: 'segdrag'; id: string; original: Line; seg: number; grab: { x: number; y: number }; startPts: number[]; startWpts: number[]; moved: boolean }
  | { kind: 'wptdrag'; id: string; index: number; grab: { x: number; y: number }; startPts: number[]; startWpts: number[]; moved: boolean }
  | { kind: 'curvedrag'; id: string; grab: { x: number; y: number }; startCtrl: number[]; chord?: number[]; moved: boolean }
  | { kind: 'labeldrag'; id: string; grab: { x: number; y: number }; startAt: { x: number; y: number }; moved: boolean }
  | { kind: 'pen'; points: number[] }
  | { kind: 'erase'; removed: Set<string> }
  | { kind: 'pinch'; d0: number; cam: Cam; mid: { x: number; y: number } };

const HANDLE_R = 6;
/** Zusätzliche Trefferfläche (px) für Finger an Griffen, Punkten und Linienenden. */
const TOUCH_EXTRA = 8;
const DOT_OFFSET = 14;

/** Zeiger-, Rad- und Touch-Bedienung der Fläche sowie das Overlay (Auswahl, Griffe, Hilfslinien). */
export class Interaction {
  // Between two clicks the preview is local, with no open undo transaction.
  private pendingLine: Extract<Drag, { kind: 'line' }> | null = null;
  private drag: Drag | null = null;
  private hoverId?: string;
  // Board updates replace objects, including the waypoints of a hovered line.
  private get hover(): Obj | null {
    return this.hoverId ? this.app.board.get(this.hoverId) ?? null : null;
  }
  private edge: ReturnType<typeof edgeAnchor> = null;
  private hoverDot: { id: string; side: number } | null = null;
  private readonly guides = new Guides();
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private space = false;
  private momentum = 0;
  private trackpadUntil = 0;
  private longPress = 0;
  /** Letzte Eingabe kam per Finger: größere Trefferflächen. */
  private touch = false;
  /** Letzte Zeigerposition auf der Fläche (Bildschirm-px), für die Nähe zu den Plus-Griffen. */
  private lastPointer: { x: number; y: number } | null = null;
  /** Auswahl per Tastatur getroffen: Plus-Griffe zeigen, bis die Maus wieder fährt. */
  private kbdPlus = false;
  /** Letztes Antippen der leeren Fläche (für Doppeltippen). */
  private lastTap = { t: 0, x: 0, y: 0 };
  /** Auswahl vor dem aktuellen Drücken (für Zwei-Finger-Gesten). */
  private selBefore = new Set<string>();
  private pending: (() => void) | null = null;
  private pendingRaf = 0;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private lastClick = { t: 0, x: 0, y: 0 };
  /** Die laufende Geste hat eine Benutzeraktion im Board begonnen (ein Undo-Schritt). */
  private dragAction = false;
  /** Undo-Schritte vor der laufenden Geste. */
  private undoBefore = 0;

  constructor(private readonly app: App, private readonly el: HTMLElement) {
    el.addEventListener('pointerdown', e => this.down(e));
    el.addEventListener('pointermove', e => this.move(e));
    el.addEventListener('pointerup', e => this.up(e));
    el.addEventListener('pointercancel', e => this.up(e));
    el.addEventListener('pointerleave', () => {
      if (!this.drag) this.setHover(null);
      this.app.pointerWorld = null;
      this.lastPointer = null;
      this.updatePlusNear(null);
    });
    el.addEventListener('wheel', e => this.wheel(e), { passive: false });
    el.addEventListener('dblclick', e => this.dblclick(e));
    el.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('keydown', e => {
      // Escape bricht eine laufende Geste ab; die Tastenkürzel sehen das Ereignis dann nicht mehr.
      if (e.key === 'Escape' && this.drag && this.drag.kind !== 'pan' && this.drag.kind !== 'pinch') {
        e.preventDefault();
        this.revertDrag();
        if (app.state.tool !== 'select') app.state.setTool('select');
      }
      if (!this.isTyping(e) && (e.key === 'Tab' || e.key.startsWith('Arrow'))) {
        this.kbdPlus = true;
        this.updatePlusNear(this.lastPointer);
      }
      if (e.code === 'Space' && !this.isTyping(e) && !focusAction(e)) {
        if (!this.space) {
          this.space = true;
          this.updateCursor();
        }
        e.preventDefault();
      }
    });
    addEventListener('keyup', e => {
      if (e.code === 'Space') {
        this.space = false;
        this.updateCursor();
      }
    });
    addEventListener('blur', () => {
      this.space = false;
      this.updateCursor();
      // Fensterwechsel mitten in einer Geste: Aktion sicher beenden statt offen zu lassen.
      if (this.drag) {
        this.cancelDrag();
        this.app.interacting = false;
        this.el.classList.remove('is-dragging');
      }
    });
    app.renderer.overlayFn = (g, cam) => this.drawOverlay(g, cam);
    app.state.on('tool', () => {
      if (app.state.tool !== 'line') {
        this.pendingLine = null;
        if (this.drag?.kind === 'line') this.cancelDrag();
      }
      // Eine begonnene Form oder ein Strich gehört zum Werkzeug, mit dem sie begonnen wurde.
      if (this.drag?.kind === 'create' || this.drag?.kind === 'pen') this.cancelDrag();
      this.updateCursor();
      app.renderer.requestRender();
    });
    app.state.on('selection', () => {
      app.renderer.requestRender();
      this.updatePlusNear(this.lastPointer);
    });
    app.placeAtCenter = () => this.placeAtCenter();
    this.updateCursor();
  }

  private isTyping(e: Event): boolean {
    const t = e.target as HTMLElement | null;
    return !!t && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || (t instanceof Element && t.closest('select') !== null));
  }

  private local(e: { clientX: number; clientY: number }) {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private world(e: { clientX: number; clientY: number }) {
    const p = this.local(e);
    return screenToWorld(this.app.cam, p.x, p.y);
  }

  private get z() {
    return this.app.cam.z;
  }

  /** Bündelt Modelländerungen auf höchstens eine pro Bild (flüssig, auch mit vielen Ereignissen). */
  private schedule(fn: () => void): void {
    this.pending = fn;
    if (this.pendingRaf) return;
    this.pendingRaf = requestAnimationFrame(() => {
      this.pendingRaf = 0;
      const f = this.pending;
      this.pending = null;
      f?.();
    });
  }

  /** Beginnt die Undo-Aktion dieser Geste (nur einmal pro Geste). */
  private beginDragAction(): void {
    if (this.dragAction) return;
    this.dragAction = true;
    this.app.board.beginAction();
    this.undoBefore = this.app.board.undo.undoStack.length;
  }

  /** Beendet die Undo-Aktion dieser Geste; danach ist die Geste ein Undo-Schritt. */
  private endDragAction(): void {
    if (!this.dragAction) return;
    this.dragAction = false;
    this.app.board.endAction();
  }

  private flush(): void {
    if (this.pendingRaf) cancelAnimationFrame(this.pendingRaf);
    this.pendingRaf = 0;
    const f = this.pending;
    this.pending = null;
    f?.();
  }

  // ---------- Zeiger ----------

  private down(e: PointerEvent): void {
    if (e.target !== this.el && !(e.target as HTMLElement).classList?.contains('board-canvas')) return;
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
    e.preventDefault();
    cancelAnimationFrame(this.momentum);
    this.el.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, this.local(e));
    this.lastPointer = this.pointers.get(e.pointerId)!;
    this.touch = e.pointerType === 'touch';
    setHitSlop(this.touch ? 6 + TOUCH_EXTRA : 6);
    const app = this.app;
    app.following = null;

    if (this.pointers.size === 2) {
      // Zwei Finger: Zoomen und Verschieben. Was der erste Finger ausgewählt oder verändert hat, gilt nicht.
      if (this.drag) this.revertDrag();
      else this.cancelDrag();
      app.interacting = true;
      const [a, b] = [...this.pointers.values()];
      this.drag = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), cam: { ...app.cam }, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      return;
    }
    if (this.pointers.size > 2) return;

    const s = this.local(e);
    const w = screenToWorld(app.cam, s.x, s.y);
    const tool = app.state.tool;
    app.interacting = true;
    this.selBefore = new Set(app.state.selection);

    if (app.root.classList.contains('presenting') || this.space || e.button === 1 || e.button === 2) {
      // Präsentation: Ein-Finger-Wisch wechselt die Folie, außer die Ansicht ist weiter hineingezoomt.
      const swipe = e.pointerType === 'touch' && app.root.classList.contains('presenting') && app.presentFitZ > 0 && (app.goal ?? app.cam).z <= app.presentFitZ * 1.005;
      this.drag = { kind: 'pan', sx: s.x, sy: s.y, cam: { ...app.cam }, samples: [{ t: performance.now(), x: s.x, y: s.y }], menu: e.button === 2, ...(swipe ? { present: true } : {}) };
      this.updateCursor();
      return;
    }
    if (e.button !== 0) return;

    switch (tool) {
      case 'select': return this.downSelect(e, s, w);
      case 'note': case 'text': case 'stamp': case 'comment': return this.placeAt(tool, w);
      case 'shape': case 'frame':
        this.beginDragAction();
        this.drag = { kind: 'create', start: w, cur: w };
        return;
      case 'line': {
        this.beginDragAction();
        if (this.pendingLine) {
          this.drag = this.pendingLine;
          this.pendingLine = null;
          this.previewLine(this.drag, w);
          return;
        }
        const dot = this.dotAt(s);
        const target = this.connectTarget(w);
        const from = dot ? { ...w, id: dot.id, ...DOT_ANCHORS[dot.side] } : target ? { ...w, id: target.id } : w;
        this.drag = { kind: 'line', from, cur: w, target: null, moved: false };
        return;
      }
      case 'pen': case 'highlighter':
        this.beginDragAction();
        this.drag = { kind: 'pen', points: [w.x, w.y] };
        app.renderer.requestRender();
        return;
      case 'eraser':
        this.beginDragAction();
        this.drag = { kind: 'erase', removed: new Set() };
        this.erase(w);
        return;
    }
  }

  private downSelect(e: PointerEvent, s: { x: number; y: number }, w: { x: number; y: number }): void {
    const app = this.app;
    // 1. Verbindungspunkte am Rand: neue Linie aus einem Objekt ziehen
    const dot = this.dotAt(s);
    if (dot) {
      const o = app.board.get(dot.id)!;
      this.beginDragAction();
      this.drag = { kind: 'line', from: { id: o.id, x: w.x, y: w.y, ...DOT_ANCHORS[dot.side] }, cur: w, target: null, moved: false };
      return;
    }
    // 2. Griffe der Auswahl
    const sel = app.selected();
    if (sel.length === 1 && sel[0].type === 'line' && !sel[0].locked) {
      const end = this.endpointAt(sel[0], s);
      if (end) {
        this.beginDragAction();
        this.drag = { kind: 'endpoint', id: sel[0].id, end, target: null, orig: sel[0] };
        app.state.emit('drag');
        return;
      }
      // Segment, Ecke, Kurvenmitte oder Beschriftung ziehen (nur bei Auswahl sichtbar).
      const feature = this.lineFeature(sel[0], s, w);
      if (feature) {
        this.beginDragAction();
        this.drag = feature;
        app.state.emit('drag');
        return;
      }
    }
    const handle = this.handleAt(s);
    if (handle) {
      const box = app.selectionBounds()!;
      this.beginDragAction();
      const orig = new Map(sel.map(o => [o.id, o]));
      const keepAspect = e.shiftKey || sel.some(o => o.type === 'note' || o.type === 'image' || o.type === 'stamp') || sel.length > 1;
      this.drag = { kind: 'resize', handle, box, orig, keepAspect };
      app.state.emit('drag');
      return;
    }
    // 3. Objekte
    const hit = hitTest(app.board, w.x, w.y, this.z);
    if (hit) {
      // Doppelklick-Erkennung selbst übernehmen, weil pointerdown den Standard unterdrückt.
      let ids = app.withGroups([hit.id]);
      if (e.shiftKey || e.metaKey || e.ctrlKey) {
        const next = new Set(app.state.selection);
        const has = ids.every(id => next.has(id));
        ids.forEach(id => (has ? next.delete(id) : next.add(id)));
        app.state.select(next);
        if (has) return;
      } else if (!app.state.selection.has(hit.id)) app.state.select(ids);
      ids = [...app.state.selection];
      let objs = ids.map(id => app.board.get(id)!).filter(Boolean);
      if (objs.every(o => o.locked)) return;
      // Die Geste beginnt hier: auch eine Alt-Kopie gehört zum selben Undo-Schritt wie das Ziehen.
      this.beginDragAction();
      if (e.altKey) {
        const clones = cloneObjects(app, objs.filter(o => !o.locked), 0, 0);
        app.state.select(clones);
        objs = clones.map(id => app.board.get(id)!);
      }
      this.beginMove(objs.filter(o => !o.locked), w);
      if (e.pointerType === 'touch') {
        const move = this.drag;
        clearTimeout(this.longPress);
        this.longPress = window.setTimeout(() => {
          if (this.drag !== move || move?.kind !== 'move' || move.moved) return;
          this.cancelDrag();
          app.interacting = false;
          navigator.vibrate?.(10);
          // Das Loslassen darf keinen Eintrag auslösen, der unter dem Finger aufgegangen ist.
          this.el.addEventListener('touchend', e => e.preventDefault(), { once: true });
          this.openMenuAt(s, w);
        }, LONG_PRESS_MS);
      }
      return;
    }
    // 4. Leere Fläche. Touch wie bei Miro: ein Finger verschiebt die Ansicht, Antippen hebt die Auswahl auf,
    //    langes Drücken und dann Ziehen zieht einen Auswahlrahmen auf.
    if (e.pointerType === 'touch') {
      const pan: Drag = { kind: 'pan', sx: s.x, sy: s.y, cam: { ...app.cam }, samples: [{ t: performance.now(), x: s.x, y: s.y }], emptyTouch: true };
      this.drag = pan;
      clearTimeout(this.longPress);
      this.longPress = window.setTimeout(() => {
        if (this.drag !== pan || this.panMoved(pan)) return;
        app.setCam(pan.cam);
        app.state.clearSelection();
        this.drag = { kind: 'marquee', start: w, cur: w, additive: false, base: new Set() };
        navigator.vibrate?.(10);
        app.renderer.requestRender();
      }, LONG_PRESS_MS);
      return;
    }
    const additive = e.shiftKey || e.metaKey || e.ctrlKey;
    if (!additive) app.state.clearSelection();
    this.drag = { kind: 'marquee', start: w, cur: w, additive, base: new Set(app.state.selection) };
  }

  private beginMove(objs: Obj[], w: { x: number; y: number }): void {
    const app = this.app;
    const orig = new Map<string, Obj>();
    for (const o of objs) orig.set(o.id, o);
    // Frames nehmen ihren Inhalt mit.
    for (const f of objs) {
      if (f.type !== 'frame') continue;
      for (const o of app.board.all()) {
        if (orig.has(o.id) || o.locked) continue;
        const b = objBounds(o, id => app.board.get(id));
        if (o.type !== 'line' && b.x >= f.x && b.y >= f.y && b.x + b.w <= f.x + f.w && b.y + b.h <= f.y + f.h) orig.set(o.id, o);
      }
    }
    // Carry manual paths only when both of their anchors move together.
    if (orig.size > 1) for (const o of app.board.all()) {
      if (o.type === 'line' && !o.locked && o.from.id && o.to.id && orig.has(o.from.id) && orig.has(o.to.id)) orig.set(o.id, o);
    }
    const box = union([...orig.values()].filter(o => o.type !== 'line').map(o => objBounds(o, id => app.board.get(id)))) ?? { x: w.x, y: w.y, w: 0, h: 0 };
    const v = viewRect(app.cam, app.viewW, app.viewH);
    const others = app.board.all()
      .filter(o => !orig.has(o.id) && o.type !== 'line' && o.type !== 'pen' && o.type !== 'comment')
      .map(o => objBounds(o, id => app.board.get(id)))
      .filter(b => b.x < v.x + v.w && b.x + b.w > v.x && b.y < v.y + v.h && b.y + b.h > v.y);
    this.beginDragAction();
    this.drag = { kind: 'move', start: w, orig, moved: false, others, box };
  }

  private move(e: PointerEvent): void {
    const app = this.app;
    const s = this.local(e);
    const w = screenToWorld(app.cam, s.x, s.y);
    app.pointerWorld = w;
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, s);
    app.onPointer?.(w);
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') this.kbdPlus = false;
    this.lastPointer = s;
    const d = this.drag;
    if (!d) {
      if (this.pendingLine) return this.previewLine(this.pendingLine, w);
      this.updatePlusNear(s);
      this.updateHover(s, w, e.pointerType);
      return;
    }
    switch (d.kind) {
      case 'pinch': {
        if (this.pointers.size < 2) return;
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const z = clamp(d.cam.z * (dist / (d.d0 || 1)), MIN_ZOOM, MAX_ZOOM);
        const wx = (d.mid.x - d.cam.x) / d.cam.z, wy = (d.mid.y - d.cam.y) / d.cam.z;
        app.setCam({ z, x: mid.x - wx * z, y: mid.y - wy * z });
        return;
      }
      case 'pan': {
        app.setCam({ ...d.cam, x: d.cam.x + s.x - d.sx, y: d.cam.y + s.y - d.sy });
        d.samples.push({ t: performance.now(), x: s.x, y: s.y });
        if (d.samples.length > 8) d.samples.shift();
        return;
      }
      case 'move': {
        const dx0 = w.x - d.start.x, dy0 = w.y - d.start.y;
        if (!d.moved) {
          if (Math.hypot(dx0 * this.z, dy0 * this.z) < 3) return;
          d.moved = true;
          app.renderer.setLifted([...d.orig.values()].filter(o => o.type === 'note').map(o => o.id), true);
          this.el.classList.add('is-dragging');
          app.state.emit('drag');
        }
        let dx = dx0, dy = dy0;
        // Mod gedrückt: frei verschieben ohne Einrasten.
        const snap = e.metaKey || e.ctrlKey ? null : snapRect({ ...d.box, x: d.box.x + dx, y: d.box.y + dy }, d.others, 6 / this.z);
        if (snap) {
          dx += snap.dx;
          dy += snap.dy;
        }
        this.schedule(() => {
          this.applyMove(d, dx, dy);
          this.guides.update(performance.now(), snap?.guides);
          app.renderer.requestRender();
        });
        return;
      }
      case 'marquee': {
        d.cur = w;
        const r = normRect(d.start.x, d.start.y, w.x, w.y);
        const hits = hitRect(app.board, r).map(o => o.id);
        const ids = new Set(d.additive ? [...d.base, ...hits] : hits);
        app.state.select(app.withGroups(ids));
        app.renderer.requestRender();
        return;
      }
      case 'resize':
        this.schedule(() => this.applyResize(d, w, e.shiftKey));
        return;
      case 'create': {
        d.cur = w;
        if (e.shiftKey) {
          // Umschalt: gleiche Seitenlängen (Quadrat, Kreis)
          const dx = w.x - d.start.x, dy = w.y - d.start.y;
          const m = Math.max(Math.abs(dx), Math.abs(dy));
          d.cur = { x: d.start.x + Math.sign(dx || 1) * m, y: d.start.y + Math.sign(dy || 1) * m };
        }
        app.renderer.requestRender();
        return;
      }
      case 'line': return this.previewLine(d, w);
      case 'endpoint': {
        const line = app.board.get(d.id) as Line | undefined;
        if (!line) return;
        const other = d.end === 'from' ? line.to.id : line.from.id;
        d.cur = w;
        d.target = this.connectionCandidate(w, other);
        const ep: Endpoint = d.target ? this.bind(d.target, w) : { x: w.x, y: w.y };
        const pins = dockedEnds(line, id => app.board.get(id));
        const fixed = line.autoDock ? { ...pins, autoDock: undefined, waypoints: routedPoints(line, id => app.board.get(id)).slice(2, -2) } : {};
        // Shift against the drag-start ends so repeated moves stay at the same slot.
        const shifted = ep.id ? shiftedParallelEnds({ ...d.orig, ...fixed, [d.end]: ep },
          app.board.all().filter(x => x.type === 'line' && x.id !== d.id) as Line[], i => app.board.get(i)) : null;
        this.schedule(() => app.board.update(d.id, shifted ? { ...fixed, ...shifted } : { ...fixed, [d.end]: ep } as Partial<Line>));
        app.renderer.requestRender();
        return;
      }
      case 'segdrag': {
        const wpts = this.segDragWaypoints(d, w);
        if (wpts === d.startWpts) {
          // Replace any pending offset when the pointer returns to its starting lane.
          if (d.moved) {
            const { waypoints, autoDock, from, to } = d.original;
            this.schedule(() => app.board.update(d.id, {
              waypoints, autoDock, ...(autoDock ? { from, to } : {}),
            }));
          }
        } else {
          d.moved = true;
          const line = app.board.get(d.id);
          if (line?.type !== 'line') return;
          const patch: Partial<Line> = { waypoints: wpts };
          if (!d.startWpts.length && d.startPts[1] === d.startPts[3] && line.from.id && line.to.id) patch.autoDock = true;
          if (line.autoDock && wpts.length > 4) Object.assign(patch, dockedEnds(line, id => app.board.get(id)), { autoDock: undefined });
          this.schedule(() => app.board.update(d.id, patch));
          app.renderer.requestRender();
        }
        return;
      }
      case 'wptdrag': {
        const wpts = this.wptDragWaypoints(d, w);
        if (wpts.some((v, i) => v !== d.startWpts[i])) {
          d.moved = true;
          this.schedule(() => app.board.update(d.id, { waypoints: wpts } as Partial<Line>));
          app.renderer.requestRender();
        }
        return;
      }
      case 'curvedrag': {
        const delta = { x: w.x - d.grab.x, y: w.y - d.grab.y };
        if (Math.hypot(delta.x, delta.y) > 0.01) {
          d.moved = true;
          // Both handles contribute 3/8 at t=0.5. Keep the midpoint under the pointer.
          const ctrl = d.startCtrl.map((v, i) => v + (i % 2 ? delta.y : delta.x) * (d.startCtrl.length === 4 ? 4 / 3 : 1));
          // Snap the apex to the perpendicular bisector, even on a diagonal.
          // Larger lateral moves and drags away from the handle retain free shaping.
          if (d.chord) {
            const [x, y, , , , , bx, by] = d.chord;
            const dx = bx - x, dy = by - y, len = Math.hypot(dx, dy);
            const mx = (ctrl[0] + ctrl[2] - x - bx) / 2;
            const my = (ctrl[1] + ctrl[3] - y - by) / 2;
            const drift = (mx * dx + my * dy) / (len || 1);
            const snap = clamp((16 - Math.abs(drift) * .75 * this.z) / 8, 0, 1);
            if (len && snap) {
              const ox = mx - drift * dx / len, oy = my - drift * dy / len;
              const arc = [x + dx / 3 + ox, y + dy / 3 + oy, bx - dx / 3 + ox, by - dy / 3 + oy];
              for (let i = 0; i < 4; i++) ctrl[i] += (arc[i] - ctrl[i]) * snap;
            }
          }
          this.schedule(() => app.board.update(d.id, { ctrl } as Partial<Line>));
          app.renderer.requestRender();
        }
        return;
      }
      case 'labeldrag': {
        const delta = { x: w.x - d.grab.x, y: w.y - d.grab.y };
        if (Math.hypot(delta.x, delta.y) > 0.01) {
          d.moved = true;
          const at = { x: d.startAt.x + delta.x, y: d.startAt.y + delta.y };
          const patch: Partial<Line> = { labelAt: [at.x, at.y] };
          const line = app.board.get(d.id);
          if (line?.type === 'line') patch.labelOn = labelOnOf(line, i => app.board.get(i), at);
          this.schedule(() => app.board.update(d.id, patch));
          app.renderer.requestRender();
        }
        return;
      }
      case 'pen': {
        const n = d.points.length;
        const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
        for (const ce of coalesced.length ? coalesced : [e]) {
          const p = this.world(ce);
          if (Math.hypot(p.x - d.points[d.points.length - 2], p.y - d.points[d.points.length - 1]) * this.z >= 1.5) d.points.push(p.x, p.y);
        }
        if (d.points.length !== n) app.renderer.requestRender();
        return;
      }
      case 'erase':
        this.erase(w);
        return;
    }
  }

  private applyMove(d: Extract<Drag, { kind: 'move' }>, dx: number, dy: number): void {
    const app = this.app;
    app.board.transact(() => {
      for (const o of d.orig.values()) {
        if (o.type === 'line') {
          const mv = (e: Endpoint): Endpoint => (e.id && app.board.has(e.id) ? e : { ...(e.id ? { id: e.id } : {}), x: e.x + dx, y: e.y + dy });
          // Wandern beide Enden mit (frei oder an mitbewegten Objekten), wandern Ecken und Beschriftung mit.
          const shifted = (e: Endpoint) => !(e.id && app.board.has(e.id)) || d.orig.has(e.id);
          const points = shifted(o.from) && shifted(o.to) ? mapLinePoints(o, (x, y) => [x + dx, y + dy]) : {};
          app.board.update(o.id, { from: mv(o.from), to: mv(o.to), ...points } as Partial<Line>);
        } else app.board.update(o.id, { x: o.x + dx, y: o.y + dy });
      }
    });
  }

  private applyResize(d: Extract<Drag, { kind: 'resize' }>, w: { x: number; y: number }, shift: boolean): void {
    const app = this.app;
    const b = d.box;
    const h = d.handle;
    let x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
    if (h.includes('w')) x0 = Math.min(w.x, x1 - 8);
    if (h.includes('e')) x1 = Math.max(w.x, x0 + 8);
    if (h.includes('n')) y0 = Math.min(w.y, y1 - 8);
    if (h.includes('s')) y1 = Math.max(w.y, y0 + 8);
    if ((d.keepAspect || shift) && h.length === 2) {
      const sx = (x1 - x0) / b.w, sy = (y1 - y0) / b.h;
      const s = Math.max(sx, sy);
      const nw = b.w * s, nh = b.h * s;
      if (h.includes('w')) x0 = x1 - nw; else x1 = x0 + nw;
      if (h.includes('n')) y0 = y1 - nh; else y1 = y0 + nh;
    }
    const sx = (x1 - x0) / b.w, sy = (y1 - y0) / b.h;
    const single = d.orig.size === 1;
    app.board.transact(() => {
      for (const o of d.orig.values()) {
        const nx = x0 + (o.x - b.x) * sx, ny = y0 + (o.y - b.y) * sy;
        if (o.type === 'line') {
          const mv = (e: Endpoint): Endpoint => (e.id && app.board.has(e.id) ? e : { x: x0 + (e.x - b.x) * sx, y: y0 + (e.y - b.y) * sy });
          const scaled = (e: Endpoint) => !(e.id && app.board.has(e.id)) || d.orig.has(e.id);
          const points = scaled(o.from) && scaled(o.to) ? mapLinePoints(o, (x, y) => [x0 + (x - b.x) * sx, y0 + (y - b.y) * sy]) : {};
          app.board.update(o.id, { from: mv(o.from), to: mv(o.to), ...points } as Partial<Line>);
        } else if (o.type === 'pen') {
          app.board.update(o.id, { x: nx, y: ny, w: o.w * sx, h: o.h * sy, points: o.points.map((v, i) => (i % 2 ? v * sy : v * sx)) } as Partial<Pen>);
        } else if (o.type === 'text') {
          if (h === 'e' || h === 'w') {
            const width = Math.max(40, o.w * sx);
            app.board.update(o.id, { x: h === 'w' && single ? o.x + o.w - width : nx, w: width, h: textHeight({ ...o, w: width }, app.theme) });
          } else app.board.update(o.id, { x: nx, y: ny, w: o.w * sx, h: o.h * sy, fontSize: Math.max(6, Math.round(o.fontSize * sy * 10) / 10) } as Partial<TextObj>);
        } else if (o.type === 'comment') {
          app.board.update(o.id, { x: nx, y: ny });
        } else {
          const patch: Partial<Obj> = { x: nx, y: ny, w: Math.max(8, o.w * sx), h: Math.max(8, o.h * sy) };
          if (!single && o.type === 'shape' && o.fontSize) (patch as Partial<Obj> & { fontSize: number }).fontSize = Math.max(6, o.fontSize * Math.min(sx, sy));
          app.board.update(o.id, patch);
        }
      }
    });
  }

  private up(e: PointerEvent): void {
    const app = this.app;
    this.pointers.delete(e.pointerId);
    const d = this.drag;
    if (!d) {
      this.endDragAction();
      app.interacting = false;
      return;
    }
    if (d.kind === 'pinch') {
      if (this.pointers.size < 2) this.drag = null;
      this.endDragAction();
      app.interacting = false;
      return;
    }
    this.flush();
    const w = this.world(e);
    // Hit-test the release while the target dots are still visible.
    if (d.kind === 'line' && e.type !== 'pointercancel') this.previewLine(d, w);
    this.drag = null;
    app.interacting = false;
    this.guides.update(performance.now());
    this.el.classList.remove('is-dragging');
    try {
    switch (d.kind) {
      case 'pan':
        if (d.present) {
          const p = this.local(e), dx = p.x - d.sx, dy = p.y - d.sy;
          app.presentSwipe?.(e.type !== 'pointercancel' && Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : -1) : 0);
        } else if (d.menu && !this.panMoved(d)) this.openMenuAt(this.local(e), w);
        else if (d.emptyTouch && !this.panMoved(d)) this.tapEmpty(w);
        else this.startMomentum(d.samples);
        break;
      case 'move':
        app.renderer.setLifted(d.orig.keys(), false);
        if (!d.moved) {
          // Klick ohne Bewegung auf eine ausgewählte Gruppe wählt nur das Objekt (wie Doppelklick-Vorstufe).
          const now = performance.now();
          const isDouble = now - this.lastClick.t < 400 && Math.hypot(w.x - this.lastClick.x, w.y - this.lastClick.y) * this.z < 6;
          this.lastClick = { t: now, x: w.x, y: w.y };
          if (isDouble) this.dblclickAt(w);
        }
        break;
      case 'resize': break;
      case 'create': this.finishCreate(d); break;
      case 'line':
        if (e.type !== 'pointercancel') this.finishLine(d);
        break;
      case 'endpoint': break;
      case 'segdrag': case 'wptdrag': case 'curvedrag': case 'labeldrag': {
        if (!d.moved) {
          // Zweiter Klick ohne Ziehen auf der Linie: Beschriftung bearbeiten.
          const now = performance.now();
          const isDouble = now - this.lastClick.t < 400 && Math.hypot(w.x - this.lastClick.x, w.y - this.lastClick.y) * this.z < 6;
          this.lastClick = { t: now, x: w.x, y: w.y };
          if (isDouble) this.dblclickAt(w);
        }
        break;
      }
      case 'pen': this.finishPen(d); break;
      case 'erase': break;
      case 'marquee': {
        // Defer body clicks so a drag can still select contents inside the frame.
        if (e.type === 'pointerup' && e.pointerType === 'mouse' && !d.additive &&
            Math.hypot(w.x - d.start.x, w.y - d.start.y) * this.z < 3) {
          const hit = hitTest(app.board, d.start.x, d.start.y, this.z, { frameBody: true });
          if (hit?.type === 'frame') app.state.select(app.withGroups([hit.id]));
        }
        break;
      }
    }
    } finally {
      // Auch bei Abbruch oder Fehlern endet die Geste als ein Undo-Schritt.
      this.endDragAction();
    }
    this.updateCursor();
    this.updateHover(this.local(e), w, e.pointerType);
    app.renderer.requestRender();
    app.state.emit('selection');
  }

  /** Antippen der leeren Fläche: Auswahl aufheben; zweimal kurz hintereinander wie Doppelklick. */
  private tapEmpty(w: { x: number; y: number }): void {
    const now = performance.now();
    const double = now - this.lastTap.t < 350 && Math.hypot(w.x - this.lastTap.x, w.y - this.lastTap.y) * this.z < 24;
    this.lastTap = double ? { t: 0, x: 0, y: 0 } : { t: now, x: w.x, y: w.y };
    if (double) this.dblclickAt(w);
    else this.app.state.clearSelection();
  }

  /** Kontextmenü (Rechtsklick, langes Drücken): Ziel auswählen, dann Menü öffnen. */
  private openMenuAt(s: { x: number; y: number }, w: { x: number; y: number }): void {
    const app = this.app;
    const hit = hitTest(app.board, w.x, w.y, this.z);
    if (hit && !app.state.selection.has(hit.id)) app.state.select(app.withGroups([hit.id]));
    if (!hit) app.state.clearSelection();
    const r = this.el.getBoundingClientRect();
    app.openContextMenu({ x: r.left + s.x, y: r.top + s.y }, w);
  }

  /** Hat sich ein Finger beim Verschieben über die Tipp-Toleranz hinaus bewegt? */
  private panMoved(d: Extract<Drag, { kind: 'pan' }>): boolean {
    return d.samples.some(p => Math.hypot(p.x - d.sx, p.y - d.sy) > TAP_SLOP);
  }

  private cancelDrag(): void {
    clearTimeout(this.longPress);
    this.flush();
    if (this.drag?.kind === 'move') app_unlift(this.app, this.drag);
    this.drag = null;
    this.guides.update(performance.now());
    this.app.renderer.requestRender();
    this.endDragAction();
  }

  /** Bricht die Geste ab und stellt Objekte und Auswahl von vorher wieder her. */
  private revertDrag(): void {
    const { board, state } = this.app;
    const own = this.dragAction;
    this.pending = null;
    this.cancelDrag();
    if (own && board.undo.undoStack.length > this.undoBefore) {
      board.undo.undo();
      board.undo.clear(false);
    }
    this.app.interacting = false;
    this.el.classList.remove('is-dragging');
    this.lastClick.t = 0;
    state.select([...this.selBefore].filter(id => board.has(id)));
    state.emit('selection');
  }

  private startMomentum(samples: Array<{ t: number; x: number; y: number }>): void {
    const now = performance.now();
    const recent = samples.filter(p => now - p.t < 100);
    if (recent.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = recent[0], b = recent[recent.length - 1];
    const dt = Math.max(1, b.t - a.t);
    let vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt;
    if (Math.hypot(vx, vy) < 0.25) return;
    let last = performance.now();
    const step = () => {
      const t = performance.now();
      const ms = t - last;
      last = t;
      const c = this.app.cam;
      this.app.setCam({ ...c, x: c.x + vx * ms, y: c.y + vy * ms });
      const f = Math.pow(0.994, ms);
      vx *= f;
      vy *= f;
      if (Math.hypot(vx, vy) > 0.02) this.momentum = requestAnimationFrame(step);
    };
    this.momentum = requestAnimationFrame(step);
  }

  // ---------- Erstellen ----------

  private afterCreate(id: string, edit: boolean): void {
    const app = this.app;
    app.state.select([id]);
    if (!app.state.sticky) app.state.setTool('select');
    if (edit) app.startEdit(id, true);
  }

  /** Erzeugt in der Bildschirmmitte wie ein Antippen dort (Tastatur); besetzte Plätze weichen aus. */
  placeAtCenter(): boolean {
    const app = this.app;
    const tool = app.state.tool;
    if (!['note', 'text', 'stamp', 'comment', 'shape', 'frame'].includes(tool)) return false;
    const c = app.viewCenter();
    if (tool === 'shape' || tool === 'frame') {
      this.beginDragAction();
      try {
        this.finishCreate({ kind: 'create', start: c, cur: c }, true);
      } finally {
        this.endDragAction();
      }
    } else this.placeAt(tool as 'note' | 'text' | 'stamp' | 'comment', c, true);
    return true;
  }

  private placeAt(tool: 'note' | 'text' | 'stamp' | 'comment', w: { x: number; y: number }, shift = false): void {
    const app = this.app;
    app.interacting = false;
    const id = createAt(app, tool, w, shift);
    if (tool === 'comment') {
      app.state.select([id]);
      if (!app.state.sticky) app.state.setTool('select');
      app.openComment(id);
      return;
    }
    this.afterCreate(id, tool === 'note' || tool === 'text');
  }

  private finishCreate(d: Extract<Drag, { kind: 'create' }>, shift = false): void {
    const app = this.app;
    const tool = app.state.tool as 'shape' | 'frame';
    const r = normRect(d.start.x, d.start.y, d.cur.x, d.cur.y);
    const dragged = r.w * this.z > 8 && r.h * this.z > 8;
    if (!dragged && shift) {
      this.afterCreate(createAt(app, tool, d.start, true), tool === 'shape' && !app.state.sticky);
      return;
    }
    const base = defaults(app, tool, 0, 0) as NewObj & Rect;
    const o = dragged ? { ...base, ...r } : { ...base, x: d.start.x - base.w / 2, y: d.start.y - base.h / 2 };
    const id = app.board.create(o as NewObj);
    if (tool === 'frame') {
      // Frame unter vorhandene Objekte legen, die er umschließt, aber über den Frame, in dem er liegt.
      const frames = app.board.all().filter(f => f.type === 'frame' && f.id !== id);
      const i = frames.findLastIndex(f => contains(f, o as Rect));
      const below = frames[i]?.z, above = frames[i + 1]?.z ?? below + 1;
      app.board.update(id, { z: i < 0 ? app.board.minZ() - 1 : (below + above) / 2 });
    }
    this.afterCreate(id, tool === 'shape' && !app.state.sticky);
  }

  private previewLine(d: Extract<Drag, { kind: 'line' }>, w: { x: number; y: number }): void {
    d.cur = w;
    d.moved = Math.hypot(w.x - d.from.x, w.y - d.from.y) * this.z > 4;
    d.target = this.connectionCandidate(w, d.from.id);
    this.app.renderer.requestRender();
  }

  private finishLine(d: Extract<Drag, { kind: 'line' }>): void {
    const app = this.app;
    if (!d.moved) {
      if (app.state.tool === 'select' && d.from.ax !== undefined) app.state.setTool('line');
      if (app.state.tool === 'line') {
        app.state.clearSelection();
        this.pendingLine = d;
      }
      return;
    }
    const id = app.board.connect({
      type: 'line', x: 0, y: 0, w: 0, h: 0, ...this.lineGeometry(d),
      startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
    });
    app.state.select([id]);
    if (app.state.tool === 'line' && !app.state.sticky) app.state.setTool('select');
  }

  private lineGeometry(d: Extract<Drag, { kind: 'line' }>) {
    const app = this.app;
    let from = d.from;
    if (from.id && !app.board.get(from.id)) from = { x: from.x, y: from.y };
    const fromObj = from.id ? app.board.get(from.id) : undefined;
    const to: Endpoint = d.target ? this.bind(d.target, d.cur) : { x: d.cur.x, y: d.cur.y };
    if (fromObj && from.ax === undefined) from = this.bind(fromObj, { x: from.x, y: from.y });
    return { from, to, style: app.state.lineStyle };
  }

  private finishPen(d: Extract<Drag, { kind: 'pen' }>): void {
    const app = this.app;
    const hl = app.state.tool === 'highlighter';
    const width = hl ? 18 : app.state.penWidth;
    let pts = d.points.length > 4 ? smooth(simplify(d.points, 0.6 / this.z), 2) : d.points;
    if (pts.length === 4 && pts[0] === pts[2] && pts[1] === pts[3]) pts = pts.slice(0, 2);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]);
      y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]);
    }
    const rel = pts.map((v, i) => Math.round((i % 2 ? v - y0 : v - x0) * 100) / 100);
    app.board.create({ type: 'pen', x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0), points: rel, color: hl ? app.state.highlighterColor : app.state.penColor, width, highlighter: hl });
  }

  private erase(w: { x: number; y: number }): void {
    const d = this.drag;
    if (d?.kind !== 'erase') return;
    const app = this.app;
    const r = 8 / this.z;
    for (const o of app.board.all()) {
      if (o.type !== 'pen' || d.removed.has(o.id) || o.locked) continue;
      if (hitObj(app.board, o, w.x, w.y, this.z, r)) {
        d.removed.add(o.id);
        app.board.remove([o.id]);
      }
    }
  }

  // ---------- Doppelklick, Rad ----------

  private dblclick(e: MouseEvent): void {
    // pointerdown verhindert den Standard nicht bei allen Browsern gleich; doppelte Auslösung vermeiden.
    if (performance.now() - this.lastClick.t < 30) return;
    // Doppeltippen erkennt tafel selbst (iOS löst dblclick nicht zuverlässig aus).
    if (this.touch) return;
    // Doppelklicks in Eingabefeldern oder Leisten über der Fläche gehören nicht der Fläche.
    if (e.target !== this.el && !(e.target as HTMLElement).classList?.contains('board-canvas')) return;
    this.dblclickAt(this.world(e));
  }

  private dblclickAt(w: { x: number; y: number }): void {
    const app = this.app;
    if (app.state.tool !== 'select' || app.root.classList.contains('presenting')) return;
    this.lastClick.t = performance.now();
    const hit = hitTest(app.board, w.x, w.y, this.z);
    // Gruppe ausgewählt: Doppelklick wählt das einzelne Element darin (wie Miro).
    if (hit && (hit as Obj & { group?: string }).group && app.state.selection.size > 1 && app.state.selection.has(hit.id)) {
      app.state.select([hit.id]);
      return;
    }
    if (hit && !hit.locked) {
      if (hit.type === 'note' || hit.type === 'text' || hit.type === 'shape' || hit.type === 'frame' || hit.type === 'line') {
        app.state.select([hit.id]);
        app.startEdit(hit.id, false);
      } else if (hit.type === 'comment') app.openComment(hit.id);
      return;
    }
    if (!hit) {
      // Doppelklick auf leere Fläche: Notiz anlegen (schnellster Weg zur ersten Idee)
      const id = app.board.action(() => app.board.create({ ...defaults(app, 'note', w.x - NOTE_SIZE / 2, w.y - NOTE_SIZE / 2, app.me.name) } as NewObj));
      this.afterCreate(id, true);
    }
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    cancelAnimationFrame(this.momentum);
    const app = this.app;
    app.following = null;
    const s = this.local(e);
    const lineMode = e.deltaMode === 1;
    const dx = lineMode ? e.deltaX * 16 : e.deltaX;
    const dy = lineMode ? e.deltaY * 16 : e.deltaY;
    const now = performance.now();
    // WheelEvent nennt kein Gerät. Eine erkannte Trackpad-Geste bleibt bis zur nächsten Pause im Pan-Modus.
    const mouseWheel = lineMode || (now >= this.trackpadUntil && dx === 0 && Math.abs(dy) >= 24 && Number.isInteger(dy));
    if (e.ctrlKey || e.metaKey || (!e.shiftKey && mouseWheel)) {
      const k = e.ctrlKey && !mouseWheel ? 0.0105 : 0.0024;
      app.zoomAt(s.x, s.y, Math.exp(-dy * k));
    } else {
      if (!e.shiftKey && (dx || dy)) this.trackpadUntil = now + 120;
      app.setCam({ ...app.cam, x: app.cam.x - (e.shiftKey && !dx ? dy : dx), y: app.cam.y - (e.shiftKey && !dx ? 0 : dy) });
    }
  }

  // ---------- Hover, Griffe, Cursor ----------

  /**
   * Plus-Griffe nur zeigen, wenn der Zeiger nahe an der Auswahl ist (Maus),
   * nach Finger-Bedienung oder nach Tastatur-Auswahl. Die Klasse trägt die Fläche;
   * die Griffe selbst liegen in der DOM-Ebene darüber.
   */
  private updatePlusNear(s: { x: number; y: number } | null): void {
    const app = this.app;
    let near = this.touch || this.kbdPlus;
    if (!near && s && !this.drag && app.state.tool === 'select') {
      const sel = app.selected();
      if (sel.length === 1 && (sel[0].type === 'note' || sel[0].type === 'shape') && !sel[0].locked) {
        const b = app.selectionBounds();
        if (b) {
          const p0 = worldToScreen(app.cam, b.x, b.y), p1 = worldToScreen(app.cam, b.x + b.w, b.y + b.h);
          const m = 56;
          near = s.x >= p0.x - m && s.x <= p1.x + m && s.y >= p0.y - m && s.y <= p1.y + m;
        }
      }
    }
    if (near !== this.el.classList.contains('plus-near')) {
      this.el.classList.toggle('plus-near', near);
      app.renderer.requestRender();
    }
  }

  private updateHover(s: { x: number; y: number }, w: { x: number; y: number }, pointerType: string): void {
    const app = this.app;
    if (app.state.tool === 'select') {
      const dot = this.dotAt(s);
      if (dot?.side !== this.hoverDot?.side) app.renderer.requestRender();
      this.hoverDot = dot;
      const h = this.handleAt(s);
      if (h) {
        this.setCursor(h === 'e' || h === 'w' ? 'ew-resize' : h === 'n' || h === 's' ? 'ns-resize' : h === 'nw' || h === 'se' ? 'nwse-resize' : 'nesw-resize');
        this.setHover(null);
        return;
      }
      if (this.hoverDot) {
        this.setCursor('crosshair');
        return;
      }
      const selNow = app.selected();
      if (selNow.length === 1 && selNow[0].type === 'line' && !selNow[0].locked && !app.editingId) {
        if (this.endpointAt(selNow[0], s) || this.lineFeature(selNow[0], s, w)) {
          this.setCursor('move');
          return;
        }
      }
      this.updateCursor();
      const hit = hitTest(app.board, w.x, w.y, this.z, { frameBody: pointerType === 'mouse' }) ?? null;
      // Zwischen Objekt und seinen Verbindungspunkten bleibt der Hover stehen, damit man sie erreicht.
      if (!hit && this.hover && this.hover.type !== 'frame' && this.hover.type !== 'line' && this.nearDots(this.hover, s)) return;
      this.setHover(hit);
    } else if (app.state.tool === 'line') {
      this.connectionCandidate(w);
    } else this.setHover(null);
  }

  private setHover(o: Obj | null): void {
    if (this.hoverId === o?.id) return;
    this.edge = null;
    this.hoverId = o?.id;
    this.app.renderer.requestRender();
  }

  private setCursor(c: string): void {
    if (this.el.style.cursor !== c) this.el.style.cursor = c;
  }

  updateCursor(): void {
    const t = this.app.state.tool;
    if (this.drag?.kind === 'pan') return this.setCursor('grabbing');
    if (this.app.root.classList.contains('presenting') || this.space) return this.setCursor('grab');
    if (t === 'select') return this.setCursor('default');
    if (t === 'eraser') return this.setCursor('cell');
    this.setCursor('crosshair');
  }

  /** Griffe der Auswahl in Bildschirmkoordinaten. */
  private handles(): Array<{ h: Handle; x: number; y: number }> {
    const app = this.app;
    const sel = app.selected();
    if (!sel.length || sel.some(o => o.locked)) return [];
    if (sel.length === 1 && (sel[0].type === 'line' || sel[0].type === 'comment')) return [];
    const b = app.selectionBounds();
    if (!b) return [];
    const p0 = worldToScreen(app.cam, b.x, b.y), p1 = worldToScreen(app.cam, b.x + b.w, b.y + b.h);
    const pad = 4;
    const out: Array<{ h: Handle; x: number; y: number }> = [
      { h: 'nw', x: p0.x - pad, y: p0.y - pad }, { h: 'ne', x: p1.x + pad, y: p0.y - pad },
      { h: 'sw', x: p0.x - pad, y: p1.y + pad }, { h: 'se', x: p1.x + pad, y: p1.y + pad },
    ];
    const one = sel.length === 1 ? sel[0] : null;
    if (one && (one.type === 'text' || one.type === 'shape' || one.type === 'frame')) {
      out.push({ h: 'e', x: p1.x + pad, y: (p0.y + p1.y) / 2 }, { h: 'w', x: p0.x - pad, y: (p0.y + p1.y) / 2 });
    }
    if (one && (one.type === 'shape' || one.type === 'frame') && p1.y - p0.y > 40) {
      out.push({ h: 'n', x: (p0.x + p1.x) / 2, y: p0.y - pad }, { h: 's', x: (p0.x + p1.x) / 2, y: p1.y + pad });
    }
    return out;
  }

  /** Zusatz-Trefferfläche in px: Maus 3, Finger mehr. */
  private slop(): number {
    return this.touch ? 3 + TOUCH_EXTRA : 3;
  }

  private handleAt(s: { x: number; y: number }): Handle | null {
    for (const h of this.handles()) if (Math.abs(s.x - h.x) <= HANDLE_R + this.slop() && Math.abs(s.y - h.y) <= HANDLE_R + this.slop()) return h.h;
    return null;
  }

  private endpointAt(line: Line, s: { x: number; y: number }): 'from' | 'to' | null {
    const pts = polyOf(line, id => this.app.board.get(id));
    const a = worldToScreen(this.app.cam, pts[0], pts[1]);
    const b = worldToScreen(this.app.cam, pts[pts.length - 2], pts[pts.length - 1]);
    if (Math.hypot(s.x - a.x, s.y - a.y) <= 6 + this.slop()) return 'from';
    if (Math.hypot(s.x - b.x, s.y - b.y) <= 6 + this.slop()) return 'to';
    return null;
  }

  /** Greifbare Teile einer ausgewählten Linie: Beschriftung, Ecken, Kurvenmitte, Segmente. */
  private lineFeature(line: Line, s: { x: number; y: number }, w: { x: number; y: number }): Drag | null {
    const get = (id: string) => this.app.board.get(id);
    const near = (p: { x: number; y: number }) => {
      const q = worldToScreen(this.app.cam, p.x, p.y);
      return Math.hypot(s.x - q.x, s.y - q.y) <= 6 + this.slop();
    };
    if (line.label?.trim()) {
      const lp = labelPosOf(line, get);
      const q = worldToScreen(this.app.cam, lp.x, lp.y);
      if (insideLabel(line, w.x - lp.x, w.y - lp.y) || Math.hypot(s.x - q.x, s.y - q.y) <= 18 + this.slop()) return { kind: 'labeldrag', id: line.id, grab: w, startAt: lp, moved: false };
    }
    const pts = routedPoints(line, get);
    if (line.style === 'curve') {
      const startCtrl = pts.slice(2, -2);
      if (near(curveMidpoint(pts))) return { kind: 'curvedrag', id: line.id, grab: w, startCtrl,
        chord: pts.length === 8 ? pts : undefined, moved: false };
      const seg = segmentAt(flattenCurve(pts), w.x, w.y);
      if (seg && seg.dist <= (6 + this.slop()) / this.z) return { kind: 'curvedrag', id: line.id, grab: w, startCtrl, moved: false };
      return null;
    }
    // A flat automatic elbow has two coincident corners. Drag it as one segment.
    if (!line.waypoints && pts.length === 8 && pts[2] === pts[4] && pts[3] === pts[5]) pts.splice(2, 4);
    const startWpts = pts.slice(2, -2);
    for (let i = 0; i < startWpts.length; i += 2) {
      if (near({ x: startWpts[i], y: startWpts[i + 1] })) return { kind: 'wptdrag', id: line.id, index: i / 2, grab: w, startPts: pts, startWpts, moved: false };
    }
    const seg = segmentAt(pts, w.x, w.y);
    if (seg && seg.dist <= (6 + this.slop()) / this.z) return { kind: 'segdrag', id: line.id, original: line, seg: seg.seg, grab: w, startPts: pts, startWpts, moved: false };
    return null;
  }

  /** Neue Ecken beim Ziehen eines Segments: Innere Segmente wandern, an den Enden entsteht ein Umweg. */
  private segDragWaypoints(d: Extract<Drag, { kind: 'segdrag' }>, w: { x: number; y: number }): number[] {
    const P = d.startPts;
    const seg = d.seg;
    const px = P[seg * 2], py = P[seg * 2 + 1], qx = P[seg * 2 + 2], qy = P[seg * 2 + 3];
    const dx = qx - px, dy = qy - py;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return d.startWpts;
    const nx = -dy / len, ny = dx / len;
    const amt = (w.x - d.grab.x) * nx + (w.y - d.grab.y) * ny;
    if (Math.abs(amt) < 0.01) return d.startWpts;
    const off = { x: nx * amt, y: ny * amt };
    const wpts = d.startWpts.slice();
    const W = wpts.length / 2;
    if (seg >= 1 && seg <= W - 1) {
      // Beide Enden sind Ecken: das Segment wandern lassen (Mitte des U).
      wpts.splice((seg - 1) * 2, 4, px + off.x, py + off.y, qx + off.x, qy + off.y);
    } else if (W) {
      // Keep a short lead at the bound end and avoid doubling back along the next segment.
      const k = seg === 0 ? 0.25 : 0.75;
      const x = px + k * dx, y = py + k * dy;
      if (seg === 0) wpts.splice(0, 2, x, y, x + off.x, y + off.y, qx + off.x, qy + off.y);
      else wpts.splice(wpts.length - 2, 2, px + off.x, py + off.y, x + off.x, y + off.y, x, y);
    } else {
      // Segment an einem Linienende: Umweg mit zwei neuen Ecken quer zur Richtung.
      wpts.splice(seg * 2, 0, px + off.x, py + off.y, qx + off.x, qy + off.y);
    }
    return wpts;
  }

  /** Neue Ecken beim Ziehen einer Ecke: achsparallel bleibt achsparallel, Nachbarn wandern mit. */
  private wptDragWaypoints(d: Extract<Drag, { kind: 'wptdrag' }>, w: { x: number; y: number }): number[] {
    const P = d.startPts;
    const wi = d.index;
    const pi = wi + 1;
    const pt = (i: number) => ({ x: P[i * 2], y: P[i * 2 + 1] });
    const prev = pt(pi - 1), cur = pt(pi), next = pt(pi + 1);
    const prevEnd = pi - 1 === 0;
    const nextEnd = pi + 1 === P.length / 2 - 1;
    const delta = { x: w.x - d.grab.x, y: w.y - d.grab.y };
    const wpts = d.startWpts.slice();
    const setW = (i: number, x: number, y: number) => { wpts[i * 2] = x; wpts[i * 2 + 1] = y; };
    const shiftW = (i: number, mx: number, my: number) => setW(i, wpts[i * 2] + mx, wpts[i * 2 + 1] + my);
    const axisOf = (a: { x: number; y: number }, b: { x: number; y: number }): 'h' | 'v' | null => {
      if (Math.abs(b.x - a.x) < 0.5 && Math.abs(b.y - a.y) < 0.5) return null;
      if (Math.abs(b.y - a.y) < 0.5) return 'h';
      if (Math.abs(b.x - a.x) < 0.5) return 'v';
      return null;
    };
    const A = axisOf(prev, cur), B = axisOf(cur, next);
    if (A && B && !prevEnd && !nextEnd) {
      if (A === B) {
        if (A === 'h') setW(wi, cur.x + delta.x, cur.y); else setW(wi, cur.x, cur.y + delta.y);
      } else if (Math.abs(delta.x) >= Math.abs(delta.y)) {
        setW(wi, cur.x + delta.x, cur.y);
        shiftW(A === 'h' ? wi + 1 : wi - 1, delta.x, 0);
      } else {
        setW(wi, cur.x, cur.y + delta.y);
        shiftW(A === 'v' ? wi + 1 : wi - 1, 0, delta.y);
      }
    } else if (A && B && prevEnd && !nextEnd) {
      const mv = A === 'v' ? { x: 0, y: delta.y } : { x: delta.x, y: 0 };
      setW(wi, cur.x + mv.x, cur.y + mv.y);
      shiftW(wi + 1, mv.x, mv.y);
    } else if (A && B && nextEnd && !prevEnd) {
      const mv = B === 'v' ? { x: 0, y: delta.y } : { x: delta.x, y: 0 };
      setW(wi, cur.x + mv.x, cur.y + mv.y);
      shiftW(wi - 1, mv.x, mv.y);
    } else {
      setW(wi, cur.x + delta.x, cur.y + delta.y);
    }
    return wpts;
  }

  /** Only the object under a connector or a moving endpoint offers anchors. */
  private connecting() {
    return this.drag
      ? this.drag.kind === 'line' || this.drag.kind === 'endpoint'
      : this.app.state.tool === 'line';
  }

  private dots() {
    return this.connecting() ? this.pointsFor(this.hover) : [];
  }

  private pointsFor(o: Obj | null | undefined, includeCenter = true) {
    const app = this.app;
    if (!o || o.locked || o.type === 'line' || o.type === 'pen' || o.type === 'comment' || o.type === 'frame' || app.editingId) return [];
    const p0 = worldToScreen(app.cam, o.x, o.y), p1 = worldToScreen(app.cam, o.x + o.w, o.y + o.h);
    if (p1.x - p0.x < 24 || p1.y - p0.y < 24) return [];
    const r = dockRect(o);
    const rp0 = worldToScreen(app.cam, r.x, r.y), rp1 = worldToScreen(app.cam, r.x + r.w, r.y + r.h);
    const cx = (rp0.x + rp1.x) / 2, cy = (rp0.y + rp1.y) / 2;
    const points = DOT_ANCHORS.slice(0, 4).map((anchor, side) => {
      const p = offsetAnchor(o, anchor, DOT_OFFSET / this.z);
      return { id: o.id, side, ...worldToScreen(app.cam, p.x, p.y) };
    });
    if (includeCenter) points.push({ id: o.id, side: 4, x: cx, y: cy });
    return points;
  }

  private nearDots(o: Obj, s: { x: number; y: number }): boolean {
    const p0 = worldToScreen(this.app.cam, o.x, o.y), p1 = worldToScreen(this.app.cam, o.x + o.w, o.y + o.h);
    const m = DOT_OFFSET + 10;
    return s.x >= p0.x - m && s.x <= p1.x + m && s.y >= p0.y - m && s.y <= p1.y + m;
  }

  // Leave room for free edge anchors on small objects without shrinking touch targets.
  private dotRadius(o: Obj): number {
    return this.touch ? 5 + this.slop() : Math.min(8, Math.min(o.w, o.h) * this.z / 5);
  }

  private dotAt(s: { x: number; y: number }, exclude?: string): { id: string; side: number } | null {
    // Preserve the edge shortcut on an unselected object without drawing
    // permanent handles or taking clicks away from a selected object's grips.
    const state = this.app.state;
    if (state.tool === 'line' || this.drag?.kind === 'endpoint' || this.drag?.kind === 'line') {
      const objects = this.app.board.all();
      for (let i = objects.length - 1; i >= 0; i--) {
        const o = objects[i];
        if (o.id === exclude || !this.nearDots(o, s)) continue;
        const dot = this.pointsFor(o).find(d => Math.hypot(s.x - d.x, s.y - d.y) <= this.dotRadius(o));
        if (dot) return dot;
      }
      return null;
    }
    const points = !this.drag && state.tool === 'select' && !state.selection.size && !this.touch
      ? this.pointsFor(this.hover, false) : this.dots();
    for (const d of points) if (Math.hypot(s.x - d.x, s.y - d.y) <= 5 + this.slop()) return d;
    return null;
  }

  // Keep the dots reachable across the gap between the border and the dot.
  private connectionCandidate(w: { x: number; y: number }, exclude?: string): Obj | null {
    const s = worldToScreen(this.app.cam, w.x, w.y);
    const prev = this.hover;
    const dot = this.dotAt(s, exclude);
    const hit = dot ? this.app.board.get(dot.id) : this.connectTarget(w, exclude);
    this.setHover(hit ?? (prev && prev.id !== exclude && this.nearDots(prev, s) ? prev : null));
    this.edge = dot ? DOT_ANCHORS[dot.side] : hit ? edgeAnchor(hit, w, EDGE_TOL / this.z) : null;
    this.app.renderer.requestRender();
    this.hoverDot = dot;
    return hit ?? null;
  }

  /** Gebundener Endpunkt: fester Anker am Rand oder am Seitenpunkt, sonst automatisch die Mitte. */
  private bind(o: Obj, p: { x: number; y: number }): Endpoint {
    const q = worldToScreen(this.app.cam, p.x, p.y);
    const dot = this.pointsFor(o).find(d => Math.hypot(d.x - q.x, d.y - q.y) <= this.dotRadius(o));
    return { id: o.id, x: p.x, y: p.y, ...(dot ? DOT_ANCHORS[dot.side] : anchorFor(o, p, EDGE_TOL / this.z)) };
  }

  /** Objekt, an das eine Linie andocken kann (nicht Linien, Stift, Kommentare). */
  private connectTarget(w: { x: number; y: number }, exclude?: string): Obj | null {
    const board = this.app.board;
    const all = board.all();
    // Einheitlicher Vorlauf, unabhängig vom Zoom. Nur für Verbindungen.
    const tol = EDGE_TOL / this.z;
    for (let i = all.length - 1; i >= 0; i--) {
      const o = all[i];
      if (o.id === exclude || o.type === 'line' || o.type === 'pen' || o.type === 'comment' || o.type === 'frame') continue;
      if (hitObj(board, o, w.x, w.y, this.z, tol) || (o.type !== 'shape' && edgeAnchor(o, w, tol))) return o;
    }
    return null;
  }

  // ---------- Overlay ----------

  private drawOverlay(g: Graphics, cam: Cam): void {
    const app = this.app;
    const accent = app.theme.color('--selection');
    const surface = app.theme.color('--surface');
    const toS = (x: number, y: number) => worldToScreen(cam, x, y);
    const rectS = (r: Rect) => {
      const a = toS(r.x, r.y);
      return { x: a.x, y: a.y, w: r.w * cam.z, h: r.h * cam.z };
    };
    const outline = (o: Obj, color: number, width: number, alpha = 1) => {
      if (o.type === 'line') {
        const pts = polyOf(o, id => app.board.get(id));
        const p = toS(pts[0], pts[1]);
        g.moveTo(p.x, p.y);
        for (let i = 2; i < pts.length; i += 2) {
          const q = toS(pts[i], pts[i + 1]);
          g.lineTo(q.x, q.y);
        }
        g.stroke({ width: width + 3, color, alpha: alpha * 0.35, cap: 'round', join: 'round' });
        return;
      }
      if (o.type === 'comment') {
        const p = toS(o.x, o.y);
        g.circle(p.x + 16, p.y - 16, 19).stroke({ width, color, alpha });
        return;
      }
      const r = rectS(objBounds(o, id => app.board.get(id)));
      const pad = o.type === 'pen' || o.type === 'note' ? 4 : 2;
      g.rect(r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2).stroke({ width, color, alpha });
    };

    // Auswahl anderer Teilnehmer
    for (const hook of app.overlayHooks) hook(g, cam);

    // Hover
    if (this.hover && !app.state.selection.has(this.hover.id) && !this.drag) outline(this.hover, accent, 1.25, 0.45);

    const outside = (o: Obj, a: Anchor) => {
      const p = offsetAnchor(o, a, DOT_OFFSET / cam.z);
      return toS(p.x, p.y);
    };
    // Auswahl: ruhiger, feiner Rahmen; die Trefferflächen der Griffe bleiben unverändert.
    const sel = app.selected();
    const moving = this.drag?.kind === 'move' && this.drag.moved;
    for (const o of sel) outline(o, accent, sel.length > 1 ? 1 : 1.25, sel.length > 1 ? 0.6 : 1);
    if (sel.length > 1 && !moving) {
      const b = app.selectionBounds();
      if (b) {
        const r = rectS(b);
        g.rect(r.x - 4, r.y - 4, r.w + 8, r.h + 8).stroke({ width: 1.25, color: accent, alpha: 0.85 });
      }
    }
    if (!moving) {
      for (const h of this.handles()) {
        g.roundRect(h.x - HANDLE_R + 2.5, h.y - HANDLE_R + 2.5, HANDLE_R * 2 - 5, HANDLE_R * 2 - 5, 2).fill(surface).stroke({ width: 1.25, color: accent });
      }
      if (sel.length === 1 && sel[0].type === 'line' && !sel[0].locked) {
        const line = sel[0];
        const pts = routedPoints(line, id => app.board.get(id));
        for (const [x, y] of [[pts[0], pts[1]], [pts[pts.length - 2], pts[pts.length - 1]]]) {
          const p = toS(x, y);
          g.circle(p.x, p.y, 5).fill(surface).stroke({ width: 1.25, color: accent });
        }
        if (line.style === 'curve') {
          const m = curveMidpoint(pts);
          const p = toS(m.x, m.y);
          g.circle(p.x, p.y, 5).fill(surface).stroke({ width: 1.25, color: accent });
        } else {
          for (let i = 2; i < pts.length - 2; i += 2) {
            const p = toS(pts[i], pts[i + 1]);
            g.rect(p.x - 5, p.y - 5, 10, 10).fill(surface).stroke({ width: 1.25, color: accent });
          }
          for (let i = 0; i + 3 < pts.length; i += 2) {
            const p = toS((pts[i] + pts[i + 2]) / 2, (pts[i + 1] + pts[i + 3]) / 2);
            g.circle(p.x, p.y, 3.5).fill(accent);
          }
        }
      }
      const dots = this.dots();
      for (const d of dots) {
        const active = this.hoverDot?.id === d.id && this.hoverDot.side === d.side;
        g.circle(d.x, d.y, active ? 6 : 4.5).fill(active ? accent : surface).stroke({ width: 1.25, color: accent });
        if (d.side === 4) g.circle(d.x, d.y, 2).fill(active ? surface : accent);
      }
      const o = this.hover;
      const a = this.edge;
      if (a && o && !o.locked && this.connecting() && this.hoverDot?.side !== 4) {
        const p = outside(o, a);
        g.circle(p.x, p.y, 6).fill(accent).stroke({ width: 2, color: surface });
      }
    }

    // Beim Ausblenden die aktuellen Objektpositionen berücksichtigen.
    let obstacles: Rect[] | undefined;
    const animating = this.guides.draw(performance.now(), this.reducedMotion.matches, (line, alpha) => {
      const { vertical, at } = line;
      const axis = Math.floor(at * cam.z + (vertical ? cam.x : cam.y)) + 0.5;
      const offset = vertical ? cam.y : cam.x;
      const stroke = { width: 1, color: app.theme.color('--guide'), alpha };
      const segment = (a: number, b: number) => {
        if (vertical) g.moveTo(axis, a).lineTo(axis, b);
        else g.moveTo(a, axis).lineTo(b, axis);
      };
      if (line.centered) {
        // Die gemeinsame Achse durch beide Objekte führen.
        segment(line.start * cam.z + offset - 16, line.end * cam.z + offset + 16);
        g.stroke(stroke);
        return;
      }
      obstacles ??= app.renderer.guideObstacles();
      for (const [start, end] of gaps(line, obstacles, 4 / cam.z)) {
        const a = start * cam.z + offset, b = end * cam.z + offset;
        segment(a, b);
        if (line.spacing) {
          for (const end of [a, b]) {
            const pos = Math.floor(end) + 0.5;
            if (vertical) g.moveTo(axis - 4, pos).lineTo(axis + 4, pos);
            else g.moveTo(pos, axis - 4).lineTo(pos, axis + 4);
          }
        }
        g.stroke(stroke);
      }
    });
    if (animating) app.renderer.requestRender();

    const d = this.drag ?? this.pendingLine;
    if (!d) return;
    if (d.kind === 'marquee') {
      const r = rectS(normRect(d.start.x, d.start.y, d.cur.x, d.cur.y));
      const fill = app.theme.rgba('--marquee-fill');
      g.rect(r.x, r.y, r.w, r.h).fill(fill).stroke({ width: 1, color: accent });
    }
    if (d.kind === 'create') {
      const r = rectS(normRect(d.start.x, d.start.y, d.cur.x, d.cur.y));
      if (app.state.tool === 'frame') g.roundRect(r.x, r.y, r.w, r.h, 6).fill({ color: surface, alpha: 0.6 }).stroke({ width: 1.5, color: accent });
      else if (app.state.shapeKind === 'ellipse') g.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2).stroke({ width: 2, color: app.theme.color('--ink-dark') });
      else g.rect(r.x, r.y, r.w, r.h).stroke({ width: 2, color: app.theme.color('--ink-dark') });
    }
    if ((d.kind === 'line' || d.kind === 'endpoint') && d.target) outline(d.target, accent, 2);
    if (d.kind === 'line' && this.pendingLine) {
      const f = d.from;
      const o = f.id && app.board.get(f.id);
      const a = o && (f.ax === undefined ? edgeAnchor(o, f, EDGE_TOL / this.z) : f as Anchor);
      const p = o && a ? outside(o, a) : toS(f.x, f.y);
      g.circle(p.x, p.y, 5).fill(surface).stroke({ width: 2, color: accent });
    }
    if (d.kind === 'line' && d.moved) {
      const path = polyOf(this.lineGeometry(d), id => app.board.get(id));
      for (let i = 0; i < path.length; i += 2) {
        const p = toS(path[i], path[i + 1]);
        path[i] = p.x;
        path[i + 1] = p.y;
        if (i === 0) g.moveTo(p.x, p.y);
        else g.lineTo(p.x, p.y);
      }
      g.stroke({ width: 2, color: accent, cap: 'round', join: 'round' });
      drawCap(g, path, true, 'arrow', 2, accent);
    }
    if (d.kind === 'pen' && d.points.length >= 2) {
      const hl = app.state.tool === 'highlighter';
      const { color, alpha } = app.theme.rgba(`--ink-${hl ? app.state.highlighterColor : app.state.penColor}`);
      const width = (hl ? 18 : app.state.penWidth) * cam.z;
      const p0 = toS(d.points[0], d.points[1]);
      g.moveTo(p0.x, p0.y);
      for (let i = 2; i < d.points.length; i += 2) {
        const p = toS(d.points[i], d.points[i + 1]);
        g.lineTo(p.x, p.y);
      }
      if (d.points.length === 2) g.circle(p0.x, p0.y, width / 2).fill({ color, alpha });
      else g.stroke({ width, color, cap: 'round', join: 'round', alpha: alpha * (hl ? app.theme.num('--highlighter-alpha', 0.38) : 1) });
    }
  }
}

function app_unlift(app: App, d: Extract<Drag, { kind: 'move' }>): void {
  app.renderer.setLifted(d.orig.keys(), false);
}
