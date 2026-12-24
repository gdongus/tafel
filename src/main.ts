import './styles/ui.css';
import { roboto } from './fonts/roboto';
import * as Y from 'yjs';
import { captureOriginalHtml } from './io/files';

// Zuerst die unveränderte Seite merken: sie wird beim HTML-Export samt Board-Stand wieder ausgegeben.
captureOriginalHtml();

import { App } from './app';
import { layoutObject } from './board/text';
import { Editor } from './board/editor';
import { Interaction } from './board/interaction';
import { Renderer } from './board/renderer';
import { Theme } from './board/theme';
import { Collab, isLive, loadSignaling } from './collab/collab';
import { applyEmbedded, deleteBoardDatabase, persist, readEmbedded } from './collab/persist';
import { DELETED_KEY, formatHash, FROM_FILE_KEY, loadUser, newSession, parseHash, recentBoards, rememberBoard, resolveKey, validBoardId, type Session } from './collab/session';
import { Board } from './model/board';
import { routedPoints, viewRect } from './model/geom';
import { registerActions } from './ui/actions';
import { buildChrome } from './ui/chrome';
import { ContextBar } from './ui/contextbar';
import type { Ctx } from './ui/ctx';
import { initToasts, initTooltips, toast } from './ui/dom';
import { initKeyboard } from './ui/keyboard';
import { initOverlays } from './ui/overlays';
import { openCanvasMenu } from './ui/panels';
import { openCommentPopover } from './ui/comments';
import { openSharedBoard } from './ui/share';
import { initScheme, defaultPaper } from './ui/schemes';
import { initThemeMode, onThemeChange } from './ui/themeMode';
import { generateDemo } from './perf';

async function main(): Promise<void> {
  initScheme();
  initThemeMode();
  // Vor der ersten Textmessung laden, auch offline und ohne zusätzliche CSP-Freigaben.
  try {
    const face = new FontFace('Tafel Roboto', await roboto(), { weight: '350' });
    document.fonts.add(await face.load());
  } catch {
    // Ohne Unterstützung bleibt die Systemschrift verfügbar.
  }
  const params = new URLSearchParams(location.search);
  const perfN = Number(params.get('perf') || 0);
  // Nur das leere ?sig= (Tests und Messungen) schaltet den Vermittlungsdienst ab; jeder
  // andere Wert wird ignoriert, damit ein fremder Link keinen Dienst setzen kann. ?local = ohne Speicherung
  const sigEmpty = params.get('sig') === '';
  const signaling = sigEmpty ? [] : loadSignaling();
  const ephemeral = perfN > 0 || params.has('local');

  const embedded = readEmbedded();
  let session: Session | null = parseHash(location.hash);
  const hashSession = session;
  // Datei ohne Live-Schlüssel: bekannten Schlüssel dieses Boards übernehmen oder einen neuen erzeugen.
  // Die Board-Id bleibt, damit dieselbe Datei später als gleiches Board erkannt wird.
  const fileBoardId = !session ? validBoardId(embedded?.session?.boardId) : undefined;
  const fromFile: Session | null = fileBoardId
    ? { boardId: fileBoardId, key: (embedded!.session!.key?.length ?? 0) >= 8 ? embedded!.session!.key! : resolveKey(fileBoardId) }
    : null;
  if (!session) session = fromFile ?? newSession();
  // Fremder Link auf ein hier unbekanntes Board? Vor rememberBoard() feststellen.
  const askShared = !!hashSession && !fromFile && !sigEmpty && !ephemeral && !isLive(session.boardId) && !recentBoards().some(r => r.boardId === session.boardId);
  history.replaceState(null, '', location.pathname + location.search + formatHash(session));

  const doc = new Y.Doc();
  const theme = new Theme();
  const board = new Board(doc, o => layoutObject(o, theme));
  const store = ephemeral ? null : persist(doc, session);
  await store?.ready;
  if (embedded && (fromFile || embedded.session?.boardId === session.boardId || !embedded.session)) applyEmbedded(doc, embedded);
  if (embedded?.name && !board.getMeta('name')) board.setMeta('name', embedded.name);
  board.undo.clear();

  const root = document.getElementById('app')!;
  root.innerHTML = '';
  const boardEl = document.createElement('div');
  boardEl.className = 'board';
  boardEl.tabIndex = -1;
  boardEl.setAttribute('aria-label', 'Board');
  root.append(boardEl);
  const layer = document.createElement('div');
  layer.className = 'layer';
  boardEl.append(layer);

  onThemeChange(() => theme.refresh());
  const renderer = await Renderer.create(boardEl, board, theme);
  // Die Zeichenfläche liegt unter der DOM-Ebene.
  boardEl.insertBefore(renderer.app.canvas, layer);
  const app = new App(board, renderer, theme, root);
  app.state.noteColor = defaultPaper();
  const user = loadUser();
  app.me = { id: user.id, name: user.name, color: user.color };
  new Interaction(app, boardEl);
  new Editor(app, layer);

  const collab = new Collab(doc, session, user, signaling, sigEmpty || isLive(session.boardId));
  const ctx: Ctx = {
    app, collab, session, user, root, layer,
    actions: new Map(),
    run: id => {
      const a = ctx.actions.get(id);
      // Jeder Befehl ist eine Benutzeraktion = ein Undo-Schritt, auch bei schnellen Folgen (< 500 ms).
      // Nur der synchrone Teil: Ein asynchroner Befehl (z. B. eine abgebrochene Dateiauswahl) darf die
      // Aktion nicht offen halten, sonst verschmölzen alle späteren Änderungen zu einem Schritt.
      if (a && (!a.enabled || a.enabled())) board.action(() => void a.run());
    },
    // Ohne Persistenz (`?local`/Leistung) ist das Board nur für diese Sitzung gespeichert.
    persistState: () => store?.state() ?? 'session',
    onPersistChange: l => (store ? store.onChange(l) : () => {}),
    deletePersisted: async () => {
      if (store) await store.clear();
      else await deleteBoardDatabase(session.boardId);
    },
  };
  app.openComment = id => openCommentPopover(ctx, id);
  app.openContextMenu = (at, w) => openCanvasMenu(ctx, at, w);
  registerActions(ctx);
  initTooltips(root);
  initToasts(root);
  const rtcWarnings = new Map<string, number>();
  addEventListener('tafel-rtc-warning', e => {
    const message = (e as CustomEvent<string>).detail;
    if (Date.now() - (rtcWarnings.get(message) ?? -Infinity) < 30_000) return;
    rtcWarnings.set(message, Date.now());
    toast(message, undefined, 9000);
  });
  buildChrome(ctx);
  new ContextBar(ctx);
  initOverlays(ctx);
  initKeyboard(ctx, boardEl);
  // Einmal melden, wenn das Board nicht im Browser gespeichert werden kann
  // (außer bei `?local`/Leistung, wo `session` gewollt ist).
  if (!ephemeral && store) {
    let hintShown = false;
    const hint = () => {
      if (!hintShown && store.state() === 'session') {
        hintShown = true;
        toast('Speichern im Browser nicht möglich', { label: 'Als Datei speichern', run: () => ctx.run('file.save') });
      }
    };
    store.onChange(hint);
    hint();
  }

  // Anwesenheit: Zeiger, Auswahl, Ansicht und Bearbeitung an die anderen melden.
  app.onPointer = w => collab.setCursor(w);
  boardEl.addEventListener('pointerleave', () => collab.setCursor(null));
  app.state.on('selection', () => collab.setSelection([...app.state.selection]));
  // Auswahländerungen für Screenreader melden (gedrosselt; bei leerer Auswahl nichts).
  const live = document.createElement('div');
  live.className = 'sr-only';
  live.setAttribute('aria-live', 'polite');
  root.append(live);
  let liveTimer = 0;
  app.state.on('selection', () => {
    if (liveTimer) return;
    liveTimer = window.setTimeout(() => {
      liveTimer = 0;
      const sel = app.selected();
      if (!sel.length) {
        live.textContent = '';
        return;
      }
      if (sel.length > 1) {
        live.textContent = `${sel.length} Objekte ausgewählt`;
        return;
      }
      const o = sel[0];
      const kind = { note: 'Notiz', text: 'Text', shape: 'Form', frame: 'Frame', comment: 'Kommentar', line: 'Linie', pen: 'Stift', image: 'Bild', stamp: 'Sticker' }[o.type];
      const text = (o.type === 'frame' ? o.title : o.type === 'comment' ? o.entries.map(e => e.text).join(' ') : 'text' in o ? o.text : '').replace(/\s+/g, ' ').trim();
      live.textContent = text ? `${kind} ausgewählt: ${text.slice(0, 80)}` : `${kind} ausgewählt`;
    }, 250);
  });
  let vpTimer = 0;
  app.onCam(() => {
    if (vpTimer) return;
    vpTimer = window.setTimeout(() => {
      vpTimer = 0;
      collab.setViewport(viewRect(app.cam, app.viewW, app.viewH));
    }, 120);
  });
  let lastEditing: string | null = null;
  renderer.onAfterRender(() => {
    if (app.editingId !== lastEditing) {
      lastEditing = app.editingId;
      collab.setEditing(lastEditing);
    }
  });

  // Board merken (Liste „Zuletzt geöffnet“) und Name aktuell halten.
  const remember = () => rememberBoard(session!, board.getMeta<string>('name') || 'Unbenanntes Board');
  if (!ephemeral) {
    remember();
    board.onMeta(remember);
  }
  // Anderes Board über den Link geöffnet: neu laden, damit alles sauber getrennt bleibt.
  addEventListener('hashchange', () => {
    const s = parseHash(location.hash);
    if (s && (s.boardId !== session!.boardId || s.key !== session!.key)) location.reload();
  });

  if (perfN > 0) generateDemo(app, perfN);
  // Letzte Ansicht dieses Boards wiederherstellen (sonst alles zeigen).
  const camKey = `tafel.cam.${session.boardId}`;
  type SavedCam = { x: number; y: number; z: number };
  let saved: SavedCam | null = null;
  try {
    saved = ephemeral ? null : (JSON.parse(localStorage.getItem(camKey) || 'null') as SavedCam | null);
  } catch {
    /* keine gespeicherte Ansicht */
  }
  if (saved && board.size && Number.isFinite(saved.z) && saved.z > 0) app.setCam(saved);
  else if (board.size) app.fitAll(false);
  else app.setCam({ x: app.viewW / 2, y: app.viewH / 2, z: 1 });
  if (!ephemeral) {
    let camTimer = 0;
    app.onCam(() => {
      clearTimeout(camTimer);
      camTimer = window.setTimeout(() => {
        try {
          const c = app.cam;
          localStorage.setItem(camKey, JSON.stringify({ x: Math.round(c.x), y: Math.round(c.y), z: +c.z.toFixed(4) }));
        } catch {
          /* egal */
        }
      }, 400);
    });
  }
  renderer.renderNow();

  if (!ephemeral || sigEmpty) collab.connect();
  if (askShared) openSharedBoard(ctx);
  if (fromFile)
    toast(
      ctx.persistState() === 'session'
        ? 'Board aus der Datei geöffnet – nicht im Browser gespeichert'
        : 'Board aus der Datei geöffnet – Änderungen werden im Browser gespeichert',
    );
  try {
    if (sessionStorage.getItem(FROM_FILE_KEY)) {
      sessionStorage.removeItem(FROM_FILE_KEY);
      toast('Board aus der Datei geöffnet');
    }
    if (sessionStorage.getItem(DELETED_KEY)) {
      sessionStorage.removeItem(DELETED_KEY);
      toast('Board gelöscht');
    }
  } catch {
    /* Merker ist freiwillig */
  }

  // Zugriff für Tests und Leistungsmessungen
  (window as unknown as { tafel: unknown }).tafel = { app, board, renderer, collab, ctx, linePoints: (id: string) => { const l = board.get(id); return l?.type === 'line' ? routedPoints(l, i => board.get(i)) : null; } };
}

main().catch(e => {
  console.error(e);
  const msg = document.createElement('div');
  msg.className = 'fatal';
  msg.textContent = `tafel konnte nicht starten: ${(e as Error).message}. WebGL wird benötigt.`;
  document.body.append(msg);
});
