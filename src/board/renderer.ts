import { Application, Container, Graphics, GraphicsContext, NineSliceSprite, Rectangle, Sprite, Text, TextStyle, Texture, TilingSprite } from 'pixi.js';
import type { Board } from '../model/board';
import { clamp, contains, dockRect, flattenCurve, routedPoints, intersects, roundRadius, labelPosOn, objBounds, polyBounds, shapePolygon, shapeTextBox, viewRect, type Cam } from '../model/geom';
import type { Cap, CommentObj, Fill, Frame, ImageObj, InkColor, Line, Note, Obj, Pen, Rect, Shape, Stamp, TextObj } from '../model/types';
import { labelLayout, layoutText, NOTE_PAD, noteSpacing, NOTE_WEIGHT } from './text';
import { frameTitles } from './hit';
import { GifDecoder, gifInfo, MAX_GIF_PIXELS } from './gif';
import type { Theme } from './theme';

/** Laufender GIF-Kanal: ein Decoder wird von allen Objekten mit gleicher Quelle geteilt. */
interface GifChannel {
  dec: GifDecoder;
  rgba: Uint8ClampedArray;
  version: number;
  delayMs: number;
  due: number;
  timer: number;
  subs: Set<string>;
  animated: boolean;
  broken: boolean;
}

/** Canvas eines Bildobjekts mit animierter GIF-Quelle. */
interface GifSlot {
  src: string;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: Texture;
  version: number;
}

interface Node {
  id: string;
  c: Container;
  bounds: Rect;
  type: Obj['type'];
  text?: Text;
  /** Hinweis auf abgeschnittenen Text (nur Anzeige, nie im Export). */
  hint?: Graphics;
  /** Schriftgröße in Weltpunkten, für Detailstufen beim Herauszoomen. */
  fontSize: number;
  /** Lineare Abhängigkeiten: Linien, die an diesem Objekt hängen. */
  sig: string;
  /** Signatur ohne Position: gleich = nur verschieben statt neu zeichnen. */
  shapeSig: string;
  counterScale?: Container;
  titleMetrics?: { width: number; height: number; limit: number };
  /** Text wurde schon einmal gezeigt (gerastert); neue Texte werden gestaffelt eingeblendet. */
  textShown?: boolean;
}

/** Höchstens so viele Texte pro Bild erstmals rastern, damit Zoomen und Laden flüssig bleiben. */
const TEXT_REVEALS_PER_FRAME = 32;

type OverlayFn = (g: Graphics, cam: Cam) => void;

/**
 * Zeichnet das Board mit PixiJS (WebGL).
 * Gezeichnet wird nur bei Bedarf (Änderung, Kamera, Overlay), nicht in einer Dauerschleife:
 * das spart Rechenzeit und Akku, gerade auf älteren Rechnern.
 */
export class Renderer {
  readonly app: Application;
  // Eigene Render-Gruppe: Verschieben und Zoomen ändert nur eine Matrix auf der GPU,
  // statt die Transformation jedes Objekts neu zu berechnen.
  readonly world = new Container({ isRenderGroup: true });
  private readonly frameLayer = new Container();
  private readonly objLayer = new Container();
  private readonly overlay = new Graphics();
  private readonly overlayLayer = new Container();
  private grid!: TilingSprite;
  private readonly nodes = new Map<string, Node>();
  private readonly counters = new Map<string, { label: Text; notes: Set<string> }>();
  private readonly linesByObj = new Map<string, Set<string>>();
  private readonly lineEnds = new Map<string, string[]>();
  private readonly hidden = new Set<string>();
  private readonly lifted = new Set<string>();
  private readonly images = new Map<string, Texture>();
  private readonly gifChannels = new Map<string, GifChannel>();
  private readonly gifSlots = new Map<string, GifSlot>();
  private gifMotion: MediaQueryList | null = null;
  private readonly onGifVisibility = (): void => this.evaluateGifs();
  private readonly onGifMotion = (): void => this.evaluateGifs();
  private readonly noteContexts = new Map<string, GraphicsContext>();
  private readonly styles = new Map<string, TextStyle>();
  private readonly pendingText = new Set<Node>();
  private shadowTex!: Texture;
  private shadowLiftTex!: Texture;
  private smoothLines = true;
  private raf = 0;
  private camDirty = true;
  private resTimer = 0;
  private textRes = 1;
  private resQueue: Node[] = [];
  private readonly resQueued = new Set<Node>();
  private resRaf = 0;
  private readonly afterRender = new Set<() => void>();
  overlayFn: OverlayFn | null = null;
  cam: Cam = { x: 0, y: 0, z: 1 };
  width = 0;
  height = 0;
  /** Zähler für Leistungsmessungen. */
  stats = { frames: 0, lastFrameMs: 0 };

  private constructor(
    readonly host: HTMLElement,
    readonly board: Board,
    readonly theme: Theme,
    app: Application,
  ) {
    this.app = app;
  }

  static async create(host: HTMLElement, board: Board, theme: Theme): Promise<Renderer> {
    const app = new Application();
    // Kantenglättung (MSAA) bleibt immer an: Ohne sie lässt Safari auf dem iPhone dünne Konturen
    // je nach Lage im Pixelraster ganz weg (Rechtecke mit nur zwei Seiten). ?aa=0 schaltet sie für Messungen ab.
    const antialias = new URLSearchParams(location.search).get('aa') !== '0';
    await app.init({
      resizeTo: host,
      antialias,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      backgroundAlpha: 0,
      autoStart: false,
      // Nur WebGL: WebGPU- und Canvas-Renderer kämen sonst als Ausweichlösung mit ins Bundle (rund 90 kB).
      preference: ['webgl'],
      // Pixis Ereignis-, Filter-, Barrierefreiheits- und DOM-Systeme nicht laden: tafel verarbeitet
      // Zeiger selbst (interaction.ts) und nutzt weder Filter noch Masken.
      skipExtensionImports: true,
      powerPreference: 'high-performance',
      eventMode: 'none',
      eventFeatures: { move: false, globalMove: false, click: false, wheel: false },
    });
    app.ticker.stop();
    const r = new Renderer(host, board, theme, app);
    r.smoothLines = antialias;
    r.setup();
    return r;
  }

  private setup(): void {
    const { app } = this;
    this.host.appendChild(app.canvas);
    app.canvas.classList.add('board-canvas');
    app.stage.eventMode = 'none';
    this.objLayer.sortableChildren = true;
    this.frameLayer.sortableChildren = true;
    this.world.addChild(this.frameLayer, this.objLayer);
    this.grid = new TilingSprite({ texture: Texture.WHITE, width: 1, height: 1 });
    this.overlayLayer.addChild(this.overlay);
    app.stage.addChild(this.grid, this.world, this.overlayLayer);
    this.buildThemeTextures();
    this.theme.onChange(() => {
      // Geteilte Geometrien mit alten Farben erst nach dem Neuaufbau freigeben.
      const old = [...this.noteContexts.values()];
      this.noteContexts.clear();
      this.styles.clear();
      this.buildThemeTextures();
      for (const o of this.board.all()) this.upsert(o, true);
      old.forEach(c => c.destroy());
      this.requestRender(true);
    });
    document.addEventListener('visibilitychange', this.onGifVisibility);
    this.gifMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.gifMotion.addEventListener?.('change', this.onGifMotion);
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.host);
    this.resize();
    this.board.onChange((changed, removed) => this.sync(changed, removed));
    for (const o of this.board.all()) this.upsert(o);
    this.requestRender(true);
  }

  private resize(): void {
    this.width = this.host.clientWidth;
    this.height = this.host.clientHeight;
    this.app.renderer.resize(this.width, this.height);
    this.grid.width = this.width;
    this.grid.height = this.height;
    this.requestRender(true);
  }

  private buildThemeTextures(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Punktraster
    const size = 48;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    // Weicher Punkt: feste Mitte, auslaufende Kante statt hartem Kreis.
    const dot = this.theme.rgba('--canvas-dot');
    const rgb = `${(dot.color >> 16) & 255},${(dot.color >> 8) & 255},${dot.color & 255}`;
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, 2.3);
    grad.addColorStop(0, `rgba(${rgb},${dot.alpha})`);
    grad.addColorStop(0.55, `rgba(${rgb},${dot.alpha})`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(size / 2, size / 2, 2.3, 0, Math.PI * 2);
    g.fill();
    const old = this.grid.texture;
    this.grid.texture = Texture.from(c);
    if (old && old !== Texture.WHITE) old.destroy(true);
    // Weiche Schatten für Notizen als 9-Slice-Texturen (ein Zeichenaufruf pro Notiz, gut bündelbar)
    const mk = (blur: number, offY: number, alpha: number) => {
      const s = 128, inset = 32;
      const cv = document.createElement('canvas');
      cv.width = cv.height = s * dpr;
      const x = cv.getContext('2d')!;
      x.scale(dpr, dpr);
      x.shadowColor = `rgba(20,24,40,${this.theme.dark ? alpha * 2.2 : alpha})`;
      x.shadowBlur = blur * dpr;
      // Nur den Schatten ins Bild schieben. So bleibt unter der gefalteten
      // Ecke ein weicher Verlauf ohne ausgestanzte rechteckige Kante.
      x.shadowOffsetX = 2 * s * dpr;
      x.shadowOffsetY = offY * dpr;
      x.beginPath();
      x.roundRect(inset - 2 * s, inset, s - inset * 2, s - inset * 2, [4, 4, 22, 4]);
      x.fill();
      const t = Texture.from(cv);
      t.source.resolution = dpr;
      t.update(); // Auch den Texturrahmen für die 9-Slice-Ränder auf CSS-Pixel umstellen.
      return t;
    };
    this.shadowTex?.destroy(true);
    this.shadowLiftTex?.destroy(true);
    this.shadowTex = mk(7, 3, 0.13);
    this.shadowLiftTex = mk(24, 10, 0.24);
  }

  // ---------- Kamera ----------

  setCam(cam: Cam): void {
    if (cam.x === this.cam.x && cam.y === this.cam.y && cam.z === this.cam.z) return;
    const zoomChanged = cam.z !== this.cam.z;
    this.cam = cam;
    this.camDirty = true;
    if (zoomChanged) this.scheduleTextRes();
    this.requestRender();
  }

  onAfterRender(fn: () => void): () => void {
    this.afterRender.add(fn);
    return () => this.afterRender.delete(fn);
  }

  requestRender(cam = false): void {
    if (cam) this.camDirty = true;
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.frame();
    });
  }

  /** Zeichnet sofort (für Tests und Export). */
  renderNow(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.frame();
  }

  private frame(): void {
    const t0 = performance.now();
    const { cam } = this;
    // Supersample thin diagonals only on boards with connectors. Cap the extra
    // pixel count on large screens and keep native density on high-DPI displays.
    const dpr = window.devicePixelRatio || 1;
    const density = Math.min(dpr, 2);
    const extra = this.smoothLines && this.lineEnds.size ? Math.sqrt(8_294_400 / (this.width * this.height)) : 0;
    const resolution = Math.max(density, Math.min(clamp(dpr, 2, 3), extra));
    if (resolution !== this.app.renderer.resolution) {
      this.app.renderer.resize(this.width, this.height, resolution);
      this.applyTextRes();
    }
    if (this.camDirty) {
      this.camDirty = false;
      this.world.position.set(cam.x, cam.y);
      this.world.scale.set(cam.z);
      this.updateGrid();
      this.cull();
      for (const n of this.nodes.values()) if (n.counterScale) n.counterScale.scale.set(Math.min(1 / cam.z, n.titleMetrics?.limit ?? Infinity));
    }
    if (this.pendingText.size) this.revealTexts();
    this.overlay.clear();
    this.overlayFn?.(this.overlay, cam);
    this.app.render();
    this.stats.frames++;
    this.stats.lastFrameMs = performance.now() - t0;
    this.afterRender.forEach(f => f());
  }

  private revealTexts(): void {
    let budget = TEXT_REVEALS_PER_FRAME;
    for (const n of this.pendingText) {
      if (budget <= 0) break;
      this.pendingText.delete(n);
      const t = n.text;
      if (!t || t.destroyed || !n.c.visible || this.nodes.get(n.id) !== n) continue;
      if (n.fontSize * this.cam.z < 3.5 || this.hidden.has(n.id + ':text')) continue;
      t.visible = true;
      n.textShown = true;
      budget--;
    }
    if (this.pendingText.size) this.requestRender();
  }

  private updateGrid(): void {
    const { cam } = this;
    let step = 24;
    while (step * cam.z < 12) step *= 4;
    const s = step * cam.z;
    this.grid.tileScale.set(s / 48);
    this.grid.tilePosition.set(cam.x - s / 2, cam.y - s / 2);
    // Sanftes Einblenden (Smoothstep), volle Deckkraft erst ab 28 px Rasterabstand.
    const t = clamp(Math.min((s - 12) / 16, step > 24 ? (48 - s) / 8 : 1), 0, 1);
    this.grid.alpha = t * t * (3 - 2 * t) * 0.9;
    this.grid.visible = this.grid.alpha > 0.02;
  }

  /** Blendet Objekte außerhalb des sichtbaren Bereichs aus und vereinfacht kleine Texte. */
  private cull(): void {
    const { cam } = this;
    const m = 120 / cam.z;
    const v = viewRect(cam, this.width, this.height);
    const view = { x: v.x - m, y: v.y - m, w: v.w + m * 2, h: v.h + m * 2 };
    let stale = false;
    for (const n of this.nodes.values()) {
      const vis = !this.hidden.has(n.id) && intersects(n.bounds, view);
      n.c.visible = vis;
      if (n.hint) n.hint.visible = !this.hidden.has(n.id + ':text');
      if (vis && n.text) {
        const want = n.fontSize * cam.z >= 3.5 && !this.hidden.has(n.id + ':text');
        if (want && !n.textShown) {
          n.text.visible = false;
          this.pendingText.add(n);
          continue;
        }
        n.text.visible = want;
        // Beim Verschieben neu sichtbar gewordene Texte bekommen die aktuelle Auflösung.
        if (n.text.visible && n.text.resolution !== this.textRes && !this.resTimer && !this.resQueued.has(n)) {
          this.resQueue.push(n);
          this.resQueued.add(n);
          stale = true;
        }
      }
    }
    if (stale) this.pumpRes();
    this.evaluateGifs();
  }

  private scheduleTextRes(): void {
    clearTimeout(this.resTimer);
    this.resTimer = window.setTimeout(() => {
      this.resTimer = 0;
      this.applyTextRes();
    }, 140);
  }

  /** Texte in einer zum Zoom passenden Auflösung erzeugen: scharf, aber nicht verschwenderisch. */
  private applyTextRes(): void {
    const dpr = this.app.renderer.resolution;
    const want = this.cam.z * dpr;
    const steps = [0.25, 0.5, 1, 1.5, 2, 3, 4];
    this.textRes = steps.find(s => s >= want) ?? 4;
    this.resQueue = [];
    this.resQueued.clear();
    for (const n of this.nodes.values()) if (n.text && n.c.visible && n.text.visible && n.text.resolution !== this.textRes) this.resQueue.push(n);
    // Größte Texte zuerst (am Ende der Liste, weil von hinten abgearbeitet wird)
    this.resQueue.sort((a, b) => a.fontSize - b.fontSize);
    this.pumpRes();
  }

  /**
   * Neu-Rastern von Texten kostet Zeit; deshalb nur einige pro Bild, damit Zoomen flüssig bleibt.
   * Die eigentliche Arbeit passiert beim nächsten Zeichnen.
   */
  private pumpRes(): void {
    if (this.resRaf) return;
    let budget = 24;
    while (this.resQueue.length && budget > 0) {
      const n = this.resQueue.pop()!;
      this.resQueued.delete(n);
      const t = n.text;
      if (!t || t.destroyed || !n.c.visible || t.resolution === this.textRes) continue;
      t.resolution = this.textRes;
      budget--;
    }
    this.requestRender();
    if (this.resQueue.length) {
      this.resRaf = requestAnimationFrame(() => {
        this.resRaf = 0;
        this.pumpRes();
      });
    }
  }

  /** Nachträglich sichtbar gewordene Texte bekommen ihre Auflösung beim nächsten Zoom-Ende. */
  refreshTextRes(): void {
    this.applyTextRes();
  }

  // ---------- Objekte ----------

  private sync(changed: Set<string>, removed: Set<string>): void {
    const touched = new Set<string>(changed);
    for (const id of changed) this.linesByObj.get(id)?.forEach(l => touched.add(l));
    for (const id of removed) {
      this.linesByObj.get(id)?.forEach(l => touched.add(l));
      this.drop(id);
    }
    for (const id of touched) {
      const o = this.board.get(id);
      if (o) this.upsert(o);
    }
    // Nur Retro-Spalten zählen Notizen. Bei einer verschobenen Spalte alle prüfen,
    // bei einer verschobenen Notiz nur deren Zugehörigkeit aktualisieren.
    for (const [id, { label, notes }] of this.counters) {
      const frame = this.board.get(id)!;
      if (changed.has(id)) {
        this.countNotes(frame, notes);
      } else {
        for (const key of removed) notes.delete(key);
        for (const key of changed) {
          const note = this.board.get(key);
          if (note?.type === 'note' && contains(frame, note)) notes.add(key);
          else notes.delete(key);
        }
      }
      label.text = String(notes.size);
    }
    // Sichtbarkeit der geänderten Objekte setzt upsert selbst; kein Durchlauf über alle nötig.
    this.evaluateGifs();
    this.requestRender();
  }

  /** Nur sichtbare Spalten mit Platz zwischen Überschrift und Menü. */
  *columnMenus(): Iterable<Frame> {
    for (const id of this.counters.keys()) {
      const n = this.nodes.get(id)!;
      const f = this.board.get(id);
      if (f?.type === 'frame' && n.c.visible && f.w * this.cam.z > n.titleMetrics!.width + 44) yield f;
    }
  }

  private countNotes(frame: Rect, notes: Set<string>): void {
    notes.clear();
    for (const o of this.board.all()) if (o.type === 'note' && contains(frame, o)) notes.add(o.id);
  }

  private drop(id: string): void {
    this.counters.delete(id);
    const n = this.nodes.get(id);
    if (!n) return;
    n.c.destroy({ children: true });
    this.nodes.delete(id);
    const tex = this.images.get(id);
    if (tex) {
      tex.destroy(true);
      this.images.delete(id);
    }
    this.releaseGifSlot(id);
    this.unindex(id);
  }

  private index(o: Line): void {
    this.unindex(o.id);
    const ends: string[] = [];
    for (const e of [o.from, o.to]) {
      if (!e.id) continue;
      let s = this.linesByObj.get(e.id);
      if (!s) this.linesByObj.set(e.id, (s = new Set()));
      s.add(o.id);
      ends.push(e.id);
    }
    this.lineEnds.set(o.id, ends);
  }

  /** Entfernt eine Linie aus dem Rückwärtsindex (nur bei ihren Endpunkten, nicht über alle Objekte). */
  private unindex(lineId: string): void {
    const ends = this.lineEnds.get(lineId);
    if (!ends) return;
    for (const id of ends) {
      const s = this.linesByObj.get(id);
      if (!s) continue;
      s.delete(lineId);
      if (!s.size) this.linesByObj.delete(id);
    }
    this.lineEnds.delete(lineId);
  }

  private signature(o: Obj): string {
    if (o.type === 'line') {
      const get = (id?: string) => {
        const t = id ? this.board.get(id) : undefined;
        if (!t) return '';
        const r = dockRect(t);
        return `${t.x},${t.y},${t.w},${t.h};${r.x},${r.y},${r.w},${r.h}`;
      };
      return JSON.stringify(o) + get(o.from.id) + get(o.to.id);
    }
    if (o.type === 'image') return `${o.x},${o.y},${o.w},${o.h},${o.z},${o.src.length}`;
    return JSON.stringify(o);
  }

  // Local preview only. Read fresh values on every redraw, including cancellation.
  previewColor(ids: string[], field: string, value?: string): void {
    for (const id of ids) {
      const o = this.board.get(id);
      if (!o || o.locked) continue;
      const outline = field === 'stroke' && o.type === 'shape' && !o.strokeWidth ? { strokeWidth: 2 } : {};
      this.upsert(value ? { ...o, ...outline, [field]: value } : o, true);
    }
    this.requestRender();
  }

  private upsert(o: Obj, force = false): void {
    let n = this.nodes.get(o.id);
    const sig = this.signature(o) + (this.lifted.has(o.id) ? 'L' : '');
    if (n && !force && n.sig === sig) return;
    const shapeSig = o.type === 'line' || o.type === 'image' ? sig : this.signature({ ...o, x: 0, y: 0, z: 0 } as Obj) + (this.lifted.has(o.id) ? 'L' : '');
    if (n && !force && n.type === o.type && n.shapeSig === shapeSig && o.type !== 'line') {
      // Schneller Weg: nur Position oder Stapelreihenfolge geändert (z. B. beim Ziehen).
      n.sig = sig;
      if (n.titleMetrics) frameTitles.set(o, n.titleMetrics);
      n.c.zIndex = o.z;
      if (this.lifted.has(o.id)) n.c.position.set(o.x + o.w / 2, o.y + o.h / 2);
      else n.c.position.set(o.x, o.y);
      n.bounds = o.type === 'comment' ? { x: o.x - 2, y: o.y - 40, w: 40, h: 42 } : { x: o.x - 30, y: o.y - 30, w: o.w + 60, h: o.h + 60 };
      n.c.visible = !this.hidden.has(o.id) && intersects(n.bounds, this.paddedView());
      return;
    }
    if (n && n.type !== o.type) {
      this.drop(o.id);
      n = undefined;
    }
    if (!n) {
      n = { id: o.id, c: new Container(), bounds: { x: 0, y: 0, w: 0, h: 0 }, type: o.type, fontSize: 16, sig: '', shapeSig: '' };
      n.c.eventMode = 'none';
      (o.type === 'frame' ? this.frameLayer : this.objLayer).addChild(n.c);
      this.nodes.set(o.id, n);
    }
    n.sig = sig;
    n.shapeSig = shapeSig;
    n.c.removeChildren().forEach(ch => ch.destroy({ children: true }));
    n.text = undefined;
    n.hint = undefined;
    n.counterScale = undefined;
    n.titleMetrics = undefined;
    n.c.zIndex = o.z;
    n.c.position.set(o.x, o.y);
    n.c.scale.set(1);
    n.c.pivot.set(0, 0);
    switch (o.type) {
      case 'note': this.drawNote(n, o); break;
      case 'text': this.drawText(n, o); break;
      case 'shape': this.drawShape(n, o); break;
      case 'line': this.drawLine(n, o); break;
      case 'pen': this.drawPen(n, o); break;
      case 'frame': this.drawFrame(n, o); break;
      case 'image': this.drawImage(n, o); break;
      case 'comment': this.drawComment(n, o); break;
      case 'stamp': this.drawStamp(n, o); break;
    }
    if (o.type === 'line') {
      this.index(o);
      n.bounds = objBounds(o, id => this.board.get(id));
    } else if (o.type === 'comment') n.bounds = { x: o.x - 2, y: o.y - 40, w: 40, h: 42 };
    else n.bounds = { x: o.x - 30, y: o.y - 30, w: o.w + 60, h: o.h + 60 };
    // Die draw-Funktionen setzen n.text; TypeScript sieht das nach dem Zurücksetzen oben nicht.
    const text = n.text as Text | undefined;
    if (text) text.resolution = this.textRes;
    const vis = !this.hidden.has(o.id) && intersects(n.bounds, this.paddedView());
    n.c.visible = vis;
    if (text) {
      // Neuer Text: im nächsten Bild einblenden (gestaffelt, falls viele auf einmal entstehen).
      text.visible = false;
      n.textShown = false;
      if (vis) this.pendingText.add(n);
    }
  }

  private paddedView(): Rect {
    const m = 120 / this.cam.z;
    const v = viewRect(this.cam, this.width || 1, this.height || 1);
    return { x: v.x - m, y: v.y - m, w: v.w + m * 2, h: v.h + m * 2 };
  }

  private fillOf(fill: Fill): { color: number; alpha: number } | null {
    if (fill === 'none') return null;
    if (fill === 'white') return this.theme.rgba('--shape-fill');
    return this.theme.rgba(`--note-${fill}`);
  }

  private ink(c: InkColor): number {
    return this.theme.color(`--ink-${c}`);
  }

  private addLabel(n: Node, t: Text, size: number, box: Rect): void {
    n.c.addChild(t);
    n.text = t;
    n.fontSize = size;
    if (box.w <= 0 || box.h <= 0) t.alpha = 0;
    else if (t.width > box.w || t.height > box.h) {
      t.mask = n.c.addChild(new Graphics().rect(box.x, box.y, box.w, box.h).fill());
    }
  }

  /** Pille mit drei Punkten unten mittig, wenn Text abgeschnitten ist; nur Anzeige. */
  private overflowHint(n: Node, o: Note | Shape, textColor: number, fill: { color: number; alpha: number } | null): void {
    const w = 28, h = 14;
    const x = Math.max(0, Math.min(o.w / 2 - w / 2, Math.max(0, o.w - w)));
    const y = Math.max(0, o.h - h - 4);
    const g = new Graphics();
    g.roundRect(x, y, w, h, 7).fill(fill ?? this.theme.rgba('--surface'));
    g.stroke({ width: 1, color: textColor, alpha: 0.35 });
    for (const dx of [8, 14, 20]) g.circle(x + dx, y + h / 2, 2.2).fill(textColor);
    g.label = 'overflow-hint';
    g.eventMode = 'none';
    g.visible = !this.hidden.has(o.id + ':text');
    n.hint = g;
    n.c.addChild(g);
  }

  private makeText(text: string, boxW: number, boxH: number, fontSize: number, color: number, weight: number, align: 'left' | 'center' | 'right', family: string, balance = false, letterSpacing = 0): { t: Text; size: number; height: number; clipped: boolean } {
    const lay = layoutText(text, Math.max(boxW, 4), Math.max(boxH, 4), fontSize, family, weight, balance, letterSpacing);
    // Gleiche Schriftstile teilen sich ein TextStyle-Objekt (weniger Speicher bei vielen Notizen).
    // Pixis Typen erlauben nur Hunderterschritte, Canvas unterstützt auch 350.
    const key = `${family}|${lay.fontSize}|${weight}|${color}|${lay.lineHeight}|${align}|${letterSpacing}`;
    let style = this.styles.get(key);
    if (!style) {
      style = new TextStyle({ fontFamily: family, fontSize: lay.fontSize, fontWeight: String(weight) as TextStyle['fontWeight'], fill: color, lineHeight: lay.lineHeight, align, padding: 2, letterSpacing });
      if (this.styles.size > 2000) this.styles.clear();
      this.styles.set(key, style);
    }
    const t = new Text({ text: lay.lines.join('\n'), resolution: this.textRes, style });
    return { t, size: lay.fontSize, height: lay.height, clipped: lay.clipped ?? false };
  }

  /**
   * Notizen gleicher Größe und Farbe teilen sich eine Geometrie: spart Speicher und GPU-Puffer,
   * weil Boards meist aus vielen gleich großen Notizen bestehen.
   */
  private noteBody(w: number, h: number, color: string): Graphics {
    const key = `${Math.round(w * 10)}|${Math.round(h * 10)}|${color}`;
    let ctx = this.noteContexts.get(key);
    if (!ctx) {
      const draw = (g: GraphicsContext | Graphics) => {
        const fill = this.theme.rgba(`--note-${color}`);
        const r = Math.min(this.theme.num('--radius-note', 4), w / 2, h / 2);
        // Matte, leicht asymmetrische Falte. Die Ecke bleibt selbst auf farbigen Frames frei.
        const f = Math.min(w, h) / 10;
        if (f < 2) return g.roundRect(0, 0, w, h, r).fill(fill);
        const x = w - f, y = h - f * 0.72;
        g.moveTo(r, 0).lineTo(w - r, 0).quadraticCurveTo(w, 0, w, r)
          .lineTo(w, y).lineTo(x, h).lineTo(r, h).quadraticCurveTo(0, h, 0, h - r)
          .lineTo(0, r).quadraticCurveTo(0, 0, r, 0).closePath().fill(fill);
        g.poly([x, h, x + f * 0.3, y, w, y]).fill({ color: 0x28251c, alpha: 0.12 });
        return g;
      };
      // Sehr viele verschiedene Größen: eigene Geometrie, die mit dem Objekt freigegeben wird.
      if (this.noteContexts.size >= 500) return draw(new Graphics()) as Graphics;
      ctx = draw(new GraphicsContext()) as GraphicsContext;
      this.noteContexts.set(key, ctx);
    }
    return new Graphics(ctx);
  }

  private drawNote(n: Node, o: Note): void {
    const lift = this.lifted.has(o.id);
    const sh = new NineSliceSprite({ texture: lift ? this.shadowLiftTex : this.shadowTex, leftWidth: 32, rightWidth: 32, topHeight: 32, bottomHeight: 32 });
    sh.width = o.w + 64;
    sh.height = o.h + 64;
    sh.position.set(-32, -32);
    const body = this.noteBody(o.w, o.h, o.color);
    n.c.addChild(sh, body);
    if (lift) {
      n.c.pivot.set(o.w / 2, o.h / 2);
      n.c.position.set(o.x + o.w / 2, o.y + o.h / 2);
      n.c.scale.set(1.025);
    }
    const family = this.theme.font('--font-note');
    const { t, size, height, clipped } = this.makeText(o.text, o.w - NOTE_PAD * 2, o.h - NOTE_PAD * 2, o.fontSize, this.theme.color(this.theme.paperText(o.color)), NOTE_WEIGHT, o.align, family, true, noteSpacing(o.text));
    t.anchor.set(o.align === 'left' ? 0 : o.align === 'right' ? 1 : 0.5, 0);
    t.position.set(o.align === 'left' ? NOTE_PAD : o.align === 'right' ? o.w - NOTE_PAD : o.w / 2, o.align === 'left' ? NOTE_PAD : Math.max(NOTE_PAD, (o.h - height) / 2));
    this.addLabel(n, t, size, { x: NOTE_PAD, y: NOTE_PAD, w: o.w - NOTE_PAD * 2, h: o.h - NOTE_PAD * 2 });
    if (clipped && o.text.trim()) this.overflowHint(n, o, this.theme.color(this.theme.paperText(o.color)), this.theme.rgba(`--note-${o.color}`));
    if (o.votes?.length) {
      const r = 13;
      const badge = new Graphics().circle(o.w - 6, 6, r).fill(this.theme.rgba('--accent'));
      const label = new Text({ text: String(o.votes.length), resolution: 2, style: { fontFamily: this.theme.font('--font-ui'), fontSize: 13, fontWeight: '700', fill: this.theme.color('--accent-contrast') } });
      label.anchor.set(0.5);
      label.position.set(o.w - 6, 6);
      n.c.addChild(badge, label);
    }
  }

  private drawText(n: Node, o: TextObj): void {
    const family = this.theme.font(o.heading ? '--font-display' : '--font-ui');
    const { t, size } = this.makeText(o.text || ' ', o.w, 100000, o.fontSize, this.ink(o.color), o.bold ? 700 : 400, o.align, family);
    t.alpha = this.theme.rgba(`--ink-${o.color}`).alpha;
    t.anchor.set(o.align === 'left' ? 0 : o.align === 'right' ? 1 : 0.5, 0);
    t.position.set(o.align === 'left' ? 0 : o.align === 'right' ? o.w : o.w / 2, 0);
    this.addLabel(n, t, size, { x: 0, y: 0, w: o.w, h: o.h });
  }

  private drawShape(n: Node, o: Shape): void {
    const g = new Graphics();
    const poly = shapePolygon(o.kind, o.w, o.h);
    if (o.kind === 'ellipse') g.ellipse(o.w / 2, o.h / 2, o.w / 2, o.h / 2);
    else if (o.kind === 'round') g.roundRect(0, 0, o.w, o.h, roundRadius(o));
    else if (o.kind === 'rect') g.rect(0, 0, o.w, o.h);
    else if (poly) g.poly(poly, true);
    const fill = this.fillOf(o.fill);
    if (fill) g.fill(fill);
    if (o.strokeWidth > 0) g.stroke({ width: o.strokeWidth, ...this.theme.rgba(`--ink-${o.stroke}`), alignment: 0.5, join: 'round' });
    n.c.addChild(g);
    if (o.text) {
      const box = shapeTextBox(o.kind, o.w, o.h);
      const family = this.theme.font('--font-note');
      const color = o.fill === 'none' || o.fill === 'white' ? this.theme.color('--text') : this.theme.color(this.theme.paperText(o.fill));
      const { t, size, height, clipped } = this.makeText(o.text, box.w, box.h, o.fontSize, color, NOTE_WEIGHT, 'center', family, false, noteSpacing(o.text));
      t.anchor.set(0.5, 0);
      t.position.set(box.x + box.w / 2, box.y + Math.max(0, (box.h - height) / 2));
      this.addLabel(n, t, size, box);
      if (clipped && o.text.trim()) this.overflowHint(n, o, color, this.fillOf(o.fill));
    }
  }

  private drawLine(n: Node, o: Line): void {
    n.c.position.set(0, 0);
    const path = routedPoints(o, id => this.board.get(id));
    // Twice the samples give a quarter of the interpolation error without
    // increasing the cost of hit tests or obstacle routing.
    const poly = o.style === 'curve' ? flattenCurve(path, undefined, 2) : path;
    const { color, alpha } = this.theme.rgba(`--ink-${o.color}`);
    const g = new Graphics();
    // Linie am Pfeil etwas kürzen, damit die Spitze sauber endet.
    const trimmed = trimEnds(poly, o.startCap === 'arrow' ? o.width * 1.6 : 0, o.endCap === 'arrow' ? o.width * 1.6 : 0);
    if (o.dashed) dashPoly(g, trimmed, o.width * 3.5, o.width * 2.5);
    else {
      g.moveTo(trimmed[0], trimmed[1]);
      for (let i = 2; i < trimmed.length; i += 2) g.lineTo(trimmed[i], trimmed[i + 1]);
    }
    g.stroke({ width: o.width, color, cap: 'round', join: 'round' });
    g.alpha = alpha;
    // The first and last distinct Bézier controls give the exact endpoint tangents.
    drawCap(g, path, false, o.startCap, o.width, color);
    drawCap(g, path, true, o.endCap, o.width, color);
    n.c.addChild(g);
    if (o.label?.trim()) {
      const lp = labelPosOn(o, poly, id => this.board.get(id));
      const layout = labelLayout(o.label, this.theme);
      const t = new Text({ text: layout.lines.join('\n'), resolution: this.textRes, style: { fontFamily: this.theme.font('--font-ui'), fontSize: 14, lineHeight: layout.lineHeight, align: 'center', fill: this.theme.color('--text') } });
      t.anchor.set(0.5);
      t.position.set(lp.x, lp.y);
      const bg = new Graphics()
        .roundRect(lp.x - t.width / 2 - 8, lp.y - t.height / 2 - 4, t.width + 16, t.height + 8, 6)
        .fill({ color: this.theme.color('--surface'), alpha: 0.94 })
        .stroke({ width: 1, color, alpha: 0.35 });
      n.c.addChild(bg, t);
      n.text = t;
      n.fontSize = 14;
    }
  }

  private drawPen(n: Node, o: Pen): void {
    const g = new Graphics();
    const p = o.points;
    if (p.length === 2) g.circle(p[0], p[1], o.width / 2).fill({ color: this.ink(o.color) });
    else {
      g.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
      g.stroke({ width: o.width, color: this.ink(o.color), cap: 'round', join: 'round' });
    }
    g.alpha = this.theme.rgba(`--ink-${o.color}`).alpha;
    if (o.highlighter) g.alpha *= this.theme.num('--highlighter-alpha', 0.38);
    n.c.addChild(g);
  }

  private drawFrame(n: Node, o: Frame): void {
    const fill = this.fillOf(o.fill);
    const r = Math.max(0, Math.min(this.theme.num('--radius-md', 10), o.w / 4, o.h / 4));
    const g = new Graphics().roundRect(0, 0, o.w, o.h, r);
    if (fill) g.fill({ color: fill.color, alpha: o.fill === 'white' || o.fill.startsWith('#') ? fill.alpha : this.theme.num('--frame-fill-alpha', 0.45) });
    // Ruhige Kontur: weicher Außenrand plus scharfe 1-px-Linie.
    const stroke = this.theme.rgba('--frame-stroke');
    if (stroke.alpha > 0) {
      g.stroke({ width: 3, color: stroke.color, alpha: stroke.alpha * 0.35 });
      g.stroke({ width: 1, color: stroke.color, alpha: stroke.alpha, pixelLine: true });
    }
    n.c.addChild(g);
    // Titel beim Herauszoomen auf die Framebreite begrenzen.
    const cs = new Container();
    this.counters.delete(o.id);
    const t = new Text({ text: o.title || 'Frame', resolution: 2, style: {
      fontFamily: this.theme.font('--font-display'), fontSize: 21, lineHeight: 22,
      wordWrap: true, breakWords: true, whiteSpace: 'pre', wordWrapWidth: Math.max(112, Math.min(o.w - 8, 312)),
      fontWeight: '500', fill: this.theme.color('--text'),
    } });
    t.anchor.set(0, 1);
    t.position.set(0, -7);
    cs.addChild(t);
    if (o.marker === 'check' || o.marker === 'warning' || o.marker === 'arrow') {
      const icon = new Graphics();
      if (o.marker === 'check') {
        icon.circle(9, 9, 8).moveTo(5, 9).lineTo(8, 12).lineTo(13, 6);
      } else if (o.marker === 'warning') {
        icon.poly([1, 16, 9, 2, 17, 16]);
      } else {
        icon.moveTo(3, 15).lineTo(15, 3).moveTo(4, 3).lineTo(15, 3).lineTo(15, 14);
      }
      const ink = o.marker === 'check' ? 'green' : o.marker === 'warning' ? 'red' : 'blue';
      icon.stroke({ width: 1.7, color: this.ink(ink), join: 'round', cap: 'round' });
      icon.position.set(0, -27);
      t.x = 28;
      const notes = new Set<string>();
      this.countNotes(o, notes);
      const label = new Text({ text: String(notes.size), resolution: 2, style: {
        fontFamily: this.theme.font('--font-ui'), fontSize: 12, fontWeight: '600', fill: this.theme.color('--text-muted'),
      } });
      label.label = 'note-count';
      label.anchor.set(0.5);
      label.position.set(t.x + t.width + 24, -18);
      const badge = new Graphics().roundRect(label.x - 15, -28, 30, 20, 5).fill(this.theme.rgba('--surface-pressed'));
      cs.addChild(icon, badge, label);
      this.counters.set(o.id, { label, notes });
    }
    // Einzeilige Titel dürfen beim Herauszoomen den 80er Zwischenraum der SWOT-Felder nutzen.
    const maxScale = t.height <= 30 ? 2.4 : 2;
    n.titleMetrics = { width: cs.width, height: t.height + 7, limit: Math.min(maxScale, o.w / (cs.width + 12)) };
    frameTitles.set(o, n.titleMetrics);
    cs.visible = !this.hidden.has(o.id + ':text');
    cs.scale.set(Math.min(1 / this.cam.z, n.titleMetrics.limit));
    n.c.addChild(cs);
    n.counterScale = cs;
  }

  private imageSprite(n: Node, o: ImageObj, tex: Texture): void {
    const s = new Sprite(tex);
    s.width = o.w;
    s.height = o.h;
    n.c.addChild(s);
  }

  private drawImage(n: Node, o: ImageObj): void {
    // Nur eigene Bilder laden (Data-URL aus dem Einfügen oder Blob der Seite selbst).
    if (!o.src.startsWith('data:image/') && !o.src.startsWith('blob:')) {
      n.c.addChild(new Graphics().rect(0, 0, o.w, o.h).fill(this.theme.rgba('--surface-hover')));
      return;
    }
    if (o.src.startsWith('data:image/gif')) {
      const slot = this.gifSlots.get(o.id);
      if (slot && slot.src === o.src && this.gifChannels.has(o.src)) {
        this.imageSprite(n, o, slot.tex);
        this.evaluateGifs();
        return;
      }
      if (slot) this.releaseGifSlot(o.id);
      const imgTex = this.images.get(o.id);
      if (imgTex && (imgTex as Texture & { _src?: number })._src === o.src.length) {
        this.imageSprite(n, o, imgTex);
        return;
      }
      const ch = this.gifChannel(o.src);
      if (ch) {
        const canvas = document.createElement('canvas');
        canvas.width = ch.dec.width;
        canvas.height = ch.dec.height;
        const slot2: GifSlot = { src: o.src, canvas, ctx: canvas.getContext('2d')!, tex: Texture.from(canvas), version: -1 };
        this.gifSlots.set(o.id, slot2);
        ch.subs.add(o.id);
        this.paintGifSlot(o.id);
        this.imageSprite(n, o, slot2.tex);
        this.evaluateGifs();
        return;
      }
      // Defektes GIF: gleicher Weg wie ein Standbild (Browser zeigt Frame 1 oder Platzhalter).
    }
    let tex = this.images.get(o.id);
    if (!tex || (tex as Texture & { _src?: number })._src !== o.src.length) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        const t = Texture.from(img);
        (t as Texture & { _src?: number })._src = o.src.length;
        const old = this.images.get(o.id);
        this.images.set(o.id, t);
        if (old && old !== t) old.destroy(true);
        const cur = this.board.get(o.id);
        if (cur) this.upsert(cur, true);
        this.requestRender();
      };
      img.src = o.src;
      const ph = new Graphics().rect(0, 0, o.w, o.h).fill(this.theme.rgba('--surface-hover'));
      n.c.addChild(ph);
      return;
    }
    this.imageSprite(n, o, tex);
  }

  /** Bytes einer GIF-Data-URL; null, wenn sie nicht als Base64 vorliegt. */
  private gifChannel(src: string): GifChannel | null {
    let ch = this.gifChannels.get(src);
    if (ch) return ch.broken ? null : ch;
    const comma = src.indexOf(',');
    if (comma < 0 || !src.slice(0, comma).includes('base64')) return null;
    let bytes: Uint8Array;
    try {
      const bin = atob(src.slice(comma + 1));
      bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    } catch {
      return null;
    }
    const info = gifInfo(bytes);
    if (info && info.width * info.height > MAX_GIF_PIXELS) return null;
    const dec = new GifDecoder(bytes);
    const first = dec.next();
    if (!first) return null;
    ch = { dec, rgba: first.rgba, version: 0, delayMs: first.delayMs, due: 0, timer: 0, subs: new Set(), animated: dec.frames > 1, broken: false };
    this.gifChannels.set(src, ch);
    return ch;
  }

  private paintGifSlot(id: string): void {
    const slot = this.gifSlots.get(id);
    const ch = slot ? this.gifChannels.get(slot.src) : undefined;
    if (!slot || !ch) return;
    const img = slot.ctx.createImageData(ch.dec.width, ch.dec.height);
    img.data.set(ch.rgba);
    slot.ctx.putImageData(img, 0, 0);
    slot.tex.source.update();
    slot.version = ch.version;
  }

  private gifPaused(): boolean {
    return document.visibilityState !== 'visible' || !!this.gifMotion?.matches;
  }

  private gifEligible(id: string): boolean {
    const o = this.board.get(id);
    if (!o || o.type !== 'image' || !this.gifSlots.has(id) || this.hidden.has(id)) return false;
    if (o.w * this.cam.z < 16) return false;
    return intersects({ x: o.x, y: o.y, w: o.w, h: o.h }, viewRect(this.cam, this.width || 1, this.height || 1));
  }

  private disarmGif(ch: GifChannel): void {
    if (ch.timer) clearTimeout(ch.timer);
    ch.timer = 0;
    ch.due = 0;
  }

  private armGif(ch: GifChannel): void {
    if (ch.timer || ch.broken || !ch.animated) return;
    const now = performance.now();
    if (!ch.due) ch.due = now + ch.delayMs;
    ch.timer = window.setTimeout(() => {
      ch.timer = 0;
      ch.due = 0;
      this.tickGif(ch);
    }, Math.max(0, ch.due - now));
  }

  private tickGif(ch: GifChannel): void {
    if (ch.broken || !ch.animated || this.gifPaused()) return;
    let any = false;
    for (const id of ch.subs) if (this.gifEligible(id)) { any = true; break; }
    if (!any) return;
    const f = ch.dec.next();
    if (!f) {
      ch.broken = true;
      ch.animated = false;
      return;
    }
    ch.version++;
    ch.delayMs = f.delayMs;
    for (const id of ch.subs) if (this.gifEligible(id)) this.paintGifSlot(id);
    this.requestRender();
    this.armGif(ch);
  }

  /** Nur sichtbare GIFs spielen; ohne sichtbare GIF läuft kein Timer und kein Bild. */
  private evaluateGifs(): void {
    if (!this.gifChannels.size) return;
    const paused = this.gifPaused();
    let painted = false;
    for (const ch of this.gifChannels.values()) {
      if (paused || ch.broken || !ch.animated) {
        this.disarmGif(ch);
        continue;
      }
      let any = false;
      for (const id of ch.subs) {
        if (!this.gifEligible(id)) continue;
        any = true;
        if (this.gifSlots.get(id)?.version !== ch.version) {
          this.paintGifSlot(id);
          painted = true;
        }
      }
      if (any) this.armGif(ch);
      else this.disarmGif(ch);
    }
    if (painted) this.requestRender();
  }

  private releaseGifSlot(id: string): void {
    const slot = this.gifSlots.get(id);
    if (!slot) return;
    this.gifSlots.delete(id);
    const ch = this.gifChannels.get(slot.src);
    if (ch) {
      ch.subs.delete(id);
      if (!ch.subs.size) {
        this.disarmGif(ch);
        this.gifChannels.delete(slot.src);
      }
    }
    slot.tex.destroy(true);
    slot.canvas.width = 0;
    slot.canvas.height = 0;
  }

  private drawComment(n: Node, o: CommentObj): void {
    const cs = new Container();
    const g = new Graphics();
    const color = o.resolved ? this.theme.color('--text-faint') : parseInt((o.entries[0]?.color || '#3b82f6').replace('#', ''), 16) || 0x3b82f6;
    g.moveTo(0, 0).lineTo(0, -16).arc(16, -16, 16, Math.PI, Math.PI * 2.5).closePath().fill(color);
    g.stroke({ width: 2, color: 0xffffff });
    const label = new Text({ text: String(o.entries.length || ''), resolution: 2, style: { fontFamily: this.theme.font('--font-ui'), fontSize: 12, fontWeight: '700', fill: 0xffffff } });
    label.anchor.set(0.5);
    label.position.set(16, -16);
    cs.addChild(g, label);
    cs.scale.set(1 / this.cam.z);
    n.c.addChild(cs);
    n.counterScale = cs;
  }

  private drawStamp(n: Node, o: Stamp): void {
    const t = new Text({ text: o.emoji, resolution: this.textRes, style: { fontSize: Math.round(o.h * 0.82), fontFamily: 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif' } });
    t.anchor.set(0.5);
    t.position.set(o.w / 2, o.h / 2);
    n.c.addChild(t);
    n.text = t;
    n.fontSize = o.h;
  }

  // ---------- Steuerung von außen ----------

  /** Blendet ein Objekt aus (z. B. während es bearbeitet wird). `id:text` blendet nur den Text aus. */
  setHidden(key: string, hidden: boolean): void {
    if (key.endsWith(':text')) {
      const node = this.nodes.get(key.slice(0, -5));
      if (node?.type === 'frame' && node.counterScale) node.counterScale.visible = !hidden;
    }
    if (hidden) this.hidden.add(key);
    else this.hidden.delete(key);
    this.requestRender(true);
  }

  setLifted(ids: Iterable<string>, lifted: boolean): void {
    for (const id of ids) {
      if (lifted) this.lifted.add(id);
      else this.lifted.delete(id);
      const o = this.board.get(id);
      if (o) this.upsert(o);
    }
    this.requestRender();
  }

  boundsOf(id: string): Rect | undefined {
    return this.nodes.get(id)?.bounds;
  }

  /** Frames sind Hintergrund. Linien und Stiftzüge haben keine geschlossene Fläche. */
  guideObstacles(): Rect[] {
    const boxes: Rect[] = [];
    for (const n of this.nodes.values()) {
      if (!n.c.visible || n.type === 'frame' || n.type === 'line' || n.type === 'pen') continue;
      const obj = this.board.get(n.id);
      if (obj) boxes.push(n.type === 'comment' ? n.bounds : obj);
    }
    return boxes;
  }

  visibleCount(): number {
    let n = 0;
    for (const node of this.nodes.values()) if (node.c.visible) n++;
    return n;
  }

  nodeCount(): number {
    return this.nodes.size;
  }

  /** Rendert einen Weltausschnitt in ein Canvas (für PNG-Export). `onlyIds` begrenzt auf diese Objekte (Auswahl-Export); `cropToArea` erzwingt die Bereichsgrenzen. */
  exportCanvas(area: Rect, scale: number, background: string | null, onlyIds?: Set<string> | null, cropToArea = false, clips?: Map<string, Rect[]> | null): HTMLCanvasElement {
    const prev = { ...this.cam };
    const prevGrid = this.grid.visible;
    this.grid.visible = false;
    this.overlay.clear();
    this.world.position.set(-area.x * scale, -area.y * scale);
    this.world.scale.set(scale);
    const saveHidden = new Set(this.hidden);
    this.hidden.clear();
    for (const n of this.nodes.values()) {
      n.c.visible = intersects(n.bounds, area) && (!onlyIds || onlyIds.has(n.id));
      if (n.hint) n.hint.visible = false;
      if (n.counterScale) n.counterScale.scale.set(Math.min(1 / scale, n.titleMetrics?.limit ?? Infinity));
      if (n.text) {
        n.text.visible = true;
        n.textShown = true;
        n.text.resolution = Math.min(4, Math.max(1, scale * 1.5));
      }
    }
    // Über den Frame hinausragende Export-Objekte an der Frame-Kante abschneiden.
    const masks: Array<{ n: Node; mask: Graphics; prev: unknown }> = [];
    if (clips) for (const [id, clip] of clips) {
      const n = this.nodes.get(id);
      if (!n) continue;
      const mask = new Graphics();
      for (const r of clip) mask.rect(r.x - n.c.x, r.y - n.c.y, r.w, r.h).fill(0xffffff);
      n.c.addChild(mask);
      masks.push({ n, mask, prev: n.c.mask });
      n.c.mask = mask;
    }
    const container = new Container();
    const bg = new Graphics().rect(0, 0, area.w * scale, area.h * scale);
    if (background) bg.fill(this.theme.rgba(background));
    container.addChild(bg, this.world);
    const frame = cropToArea ? new Rectangle(0, 0, area.w * scale, area.h * scale) : undefined;
    const canvas = this.app.renderer.extract.canvas({ target: container, frame, antialias: true, resolution: 1, clearColor: [0, 0, 0, 0] }) as HTMLCanvasElement;
    for (const { n, mask, prev } of masks) {
      n.c.mask = prev as typeof n.c.mask;
      n.c.removeChild(mask);
      mask.destroy();
    }
    container.removeChild(this.world);
    container.destroy({ children: true });
    this.app.stage.addChildAt(this.world, 1);
    this.grid.visible = prevGrid;
    for (const id of saveHidden) this.hidden.add(id);
    for (const n of this.nodes.values()) if (n.hint) n.hint.visible = !saveHidden.has(n.id + ':text');
    this.cam = { x: NaN, y: NaN, z: NaN };
    this.setCam(prev);
    this.applyTextRes();
    this.requestRender(true);
    return canvas;
  }

  destroy(): void {
    document.removeEventListener('visibilitychange', this.onGifVisibility);
    this.gifMotion?.removeEventListener('change', this.onGifMotion);
    for (const ch of this.gifChannels.values()) this.disarmGif(ch);
    this.gifChannels.clear();
    this.gifSlots.clear();
    this.app.destroy(true, { children: true, texture: true });
  }
}

// ---------- Hilfen für Linien ----------

export function trimEnds(p: number[], start: number, end: number): number[] {
  const out = p.slice();
  const cut = (remaining: number, atEnd: boolean) => {
    while (remaining > 0 && out.length >= 4) {
      const i = atEnd ? out.length - 2 : 0;
      const j = atEnd ? i - 2 : 2;
      const dx = out[j] - out[i], dy = out[j + 1] - out[i + 1];
      const len = Math.hypot(dx, dy);
      if (len > remaining) {
        out[i] += dx * remaining / len;
        out[i + 1] += dy * remaining / len;
        break;
      }
      out.splice(i, 2);
      remaining -= len;
    }
  };
  cut(start, false);
  cut(end, true);
  return out;
}

function dashPoly(g: Graphics, p: number[], dash: number, gap: number): void {
  let on = true, left = dash;
  for (let i = 0; i + 3 < p.length; i += 2) {
    let x = p[i], y = p[i + 1];
    const x1 = p[i + 2], y1 = p[i + 3];
    let seg = Math.hypot(x1 - x, y1 - y);
    const ux = (x1 - x) / (seg || 1), uy = (y1 - y) / (seg || 1);
    while (seg > 0) {
      const step = Math.min(left, seg);
      const nx = x + ux * step, ny = y + uy * step;
      if (on) g.moveTo(x, y).lineTo(nx, ny);
      x = nx;
      y = ny;
      seg -= step;
      left -= step;
      if (left <= 0) {
        on = !on;
        left = on ? dash : gap;
      }
    }
  }
}

export function drawCap(g: Graphics, p: number[], atEnd: boolean, cap: Cap, width: number, color: number): void {
  if (cap === 'none' || p.length < 4) return;
  const n = p.length;
  const tip = atEnd ? n - 2 : 0;
  const tx = p[tip], ty = p[tip + 1];
  if (cap === 'dot') {
    g.circle(tx, ty, width * 1.8).fill(color);
    return;
  }
  const step = atEnd ? -2 : 2;
  let i = tip + step;
  while (i >= 0 && i < n && Math.hypot(p[i] - tx, p[i + 1] - ty) < 1e-8) i += step;
  if (i < 0 || i >= n) return;
  const ang = Math.atan2(ty - p[i + 1], tx - p[i]);
  const len = 7 + width * 2.6, spread = 0.46;
  g.moveTo(tx - Math.cos(ang - spread) * len, ty - Math.sin(ang - spread) * len)
    .lineTo(tx, ty)
    .lineTo(tx - Math.cos(ang + spread) * len, ty - Math.sin(ang + spread) * len)
    .stroke({ width, color, cap: 'round', join: 'round' });
}

export { polyBounds };
