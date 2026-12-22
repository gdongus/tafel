import type { Board } from './model/board';
import { fitRect, MAX_ZOOM, MIN_ZOOM, objBounds, union, zoomAt as zoomCam, type Cam } from './model/geom';
import type { Obj, Rect } from './model/types';
import type { Graphics } from 'pixi.js';
import type { Renderer } from './board/renderer';
import type { Theme } from './board/theme';
import { AppState } from './state';

type Listener = () => void;

/** Verbindet Board, Renderer und lokalen Zustand; Werkzeuge und Oberfläche arbeiten über die App. */
export class App {
  readonly state = new AppState();
  private readonly camListeners = new Set<Listener>();
  private anim = 0;
  /** Ziel eines laufenden Kameraflugs, sonst die Kamera: Grundlage für weitere Zoomschritte. */
  goal?: Cam;
  /** Id des Objekts, dessen Text gerade bearbeitet wird. */
  editingId: string | null = null;
  /** Läuft gerade eine Zeigeraktion (Ziehen, Rahmen, Zeichnen)? */
  interacting = false;
  following: number | null = null;
  /** Zusätzliche Zeichnungen im Overlay (z. B. Auswahl anderer Teilnehmer). */
  readonly overlayHooks: Array<(g: Graphics, cam: Cam) => void> = [];
  /** Wird von der Texteingabe gesetzt. */
  startEdit: (id: string, selectAll?: boolean) => void = () => {};
  /** Wird vom Kommentar-Panel gesetzt. */
  openComment: (id: string) => void = () => {};
  /** Kontextmenü an einer Bildschirmposition (Fenster-Koordinaten); `w` = Weltpunkt. */
  openContextMenu: (at: { x: number; y: number }, w: { x: number; y: number }) => void = () => {};
  /** Erzeugt mit aktivem Werkzeug in der Bildschirmmitte wie ein Antippen dort; false ohne Werkzeug. */
  placeAtCenter: () => boolean = () => false;
  /** Gefitteter Zoom der aktuellen Präsentationsfolie (0 außerhalb der Präsentation). */
  presentFitZ = 0;
  /** Folienwechsel nach einem Wisch: 1 weiter, -1 zurück, 0 an Ort und Stelle zurückkehren. */
  presentSwipe: ((dir: number) => void) | null = null;
  /** Name und Farbe der lokalen Person (von der Zusammenarbeit gesetzt). */
  me = { id: 'local', name: 'Ich', color: '#3b82f6' };
  /** Weltposition des Zeigers (für Einfügen an der Mausposition). */
  pointerWorld: { x: number; y: number } | null = null;
  /** Zeigerbewegung in Weltkoordinaten (für Live-Cursor). */
  onPointer?: (w: { x: number; y: number }) => void;

  constructor(
    readonly board: Board,
    readonly renderer: Renderer,
    readonly theme: Theme,
    readonly root: HTMLElement,
  ) {
    // Ausgewählte Objekte, die jemand anderes löscht, fallen aus der Auswahl.
    board.onChange((_c, removed) => {
      let hit = false;
      removed.forEach(id => {
        if (this.state.selection.delete(id)) hit = true;
      });
      if (hit) this.state.emit('selection');
    });
  }

  get cam(): Cam {
    return this.renderer.cam;
  }

  get viewW(): number {
    return this.renderer.width;
  }

  get viewH(): number {
    return this.renderer.height;
  }

  onCam(l: Listener): () => void {
    this.camListeners.add(l);
    return () => this.camListeners.delete(l);
  }

  setCam(cam: Cam, fromAnim = false): void {
    if (!fromAnim) cancelAnimationFrame(this.anim);
    // Zoomgrenzen gelten für jeden Weg (Kürzel, Menü, Pinch, Animation); Bildschirmmitte bleibt stehen.
    if (cam.z > MAX_ZOOM || cam.z < MIN_ZOOM) {
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, cam.z));
      const cx = this.viewW / 2, cy = this.viewH / 2;
      cam = { x: cx - ((cx - cam.x) / cam.z) * z, y: cy - ((cy - cam.y) / cam.z) * z, z };
    }
    if (!fromAnim) this.goal = cam;
    this.renderer.setCam(cam);
    this.camListeners.forEach(l => l());
  }

  zoomAt(sx: number, sy: number, factor: number): void {
    this.setCam(zoomCam(this.cam, sx, sy, factor));
  }

  /** Weicher Kameraflug, z. B. zu einem Frame oder „Alles zeigen“. */
  animateCam(target: Cam, ms = 320): void {
    cancelAnimationFrame(this.anim);
    const from = { ...this.cam };
    this.goal = target;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 1;
    const t0 = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / ms);
      const e = 1 - Math.pow(1 - t, 3);
      // Zoom logarithmisch interpolieren, damit es sich gleichmäßig anfühlt.
      const z = Math.exp(Math.log(from.z) + (Math.log(target.z) - Math.log(from.z)) * e);
      const lerp = target.z === from.z ? e : (z - from.z) / (target.z - from.z);
      this.setCam({ x: from.x + (target.x - from.x) * lerp, y: from.y + (target.y - from.y) * lerp, z }, true);
      if (t < 1) this.anim = requestAnimationFrame(step);
    };
    this.anim = requestAnimationFrame(step);
  }

  contentBounds(): Rect | null {
    return union(this.board.all().map(o => objBounds(o, id => this.board.get(id))));
  }

  /** Linke Kante der freien Zeichenfläche in Bildschirm-Pixeln. */
  get railInset(): number {
    const rail = this.root.querySelector('.rail');
    return (rail?.getBoundingClientRect().right ?? 0) + 8;
  }

  fitAll(animate = true): void {
    const b = this.contentBounds();
    if (b) return this.zoomToRect(b, animate, 1, 80);
    const target = { x: this.viewW / 2, y: this.viewH / 2, z: 1 };
    if (animate) this.animateCam(target);
    else this.setCam(target);
  }

  zoomToRect(r: Rect, animate = true, maxZ = 2, pad = 60): void {
    // Nur den Teil der Leiste ergänzen, den der normale Rand nicht schon freihält.
    const inset = Math.max(0, this.railInset - pad);
    const target = fitRect(r, this.viewW - inset, this.viewH, pad, maxZ);
    target.x += inset;
    if (animate) this.animateCam(target);
    else this.setCam(target);
  }

  /** Bildschirmmitte in Weltkoordinaten. */
  viewCenter(): { x: number; y: number } {
    const c = this.cam;
    return { x: (this.viewW / 2 - c.x) / c.z, y: (this.viewH / 2 - c.y) / c.z };
  }

  selected(): Obj[] {
    const out: Obj[] = [];
    for (const id of this.state.selection) {
      const o = this.board.get(id);
      if (o) out.push(o);
    }
    return out;
  }

  selectionBounds(): Rect | null {
    return union(this.selected().map(o => objBounds(o, id => this.board.get(id))));
  }

  /** Erweitert eine Auswahl um alle Mitglieder derselben Gruppen. */
  withGroups(ids: Iterable<string>): string[] {
    const set = new Set(ids);
    const groups = new Set<string>();
    for (const id of set) {
      const g = this.board.get(id)?.group;
      if (g) groups.add(g);
    }
    if (groups.size) for (const o of this.board.all()) if (o.group && groups.has(o.group)) set.add(o.id);
    return [...set];
  }
}
