import { fetchUpdates, IndexeddbPersistence } from 'y-indexeddb';
import * as cmd from '../commands';
import { applyImported, exportHtml, insertImages, parseJsonFile, pickFiles, validateImport, type ImportData } from '../io/files';
import { formatHash, FROM_FILE_KEY, newSession, resolveKey, validBoardId } from '../collab/session';
import { hasManualRouting, MAX_ZOOM, MIN_ZOOM } from '../model/geom';
import { extractEmbedded } from '../collab/persist';
import * as Y from 'yjs';
import { Board, newId } from '../model/board';
import type { Tool } from '../state';
import type { ShapeKind } from '../model/types';
import { toast } from './dom';
import type { Action, Ctx } from './ctx';
import { openExport, openForeignBoard } from './files-ui';
import { openFramesPanel, openPalette, openShortcuts, openTimer, startPresentation } from './panels';
import { openShare } from './share';
import { setThemeMode, type ThemeMode } from './themeMode';

const TOOLS: Array<[Tool, string, string, string]> = [
  ['select', 'Auswählen', 'V', 'select'],
  ['note', 'Notiz', 'N', 'note'],
  ['text', 'Text', 'T', 'text'],
  ['shape', 'Form', 'S', 'shape'],
  ['line', 'Verbindungslinie', 'L', 'line'],
  ['pen', 'Stift', 'P', 'pen'],
  ['highlighter', 'Textmarker', 'Shift+P', 'highlighter'],
  ['eraser', 'Radierer', 'E', 'eraser'],
  ['frame', 'Frame', 'F', 'frame'],
  ['comment', 'Kommentar', 'C', 'comment'],
  ['stamp', 'Sticker', 'K', 'stamp'],
];

/** Führt geprüfte Daten ins offene Board ein und zählt neue und geänderte Objekte. */
function mergeInto(ctx: Ctx, data: ImportData): number {
  const changed = new Set<string>();
  const off = ctx.app.board.onChange((c, removed) => [...c, ...removed].forEach(id => changed.add(id)));
  try {
    ctx.app.board.action(() => applyImported(ctx.app.board, data));
  } finally {
    off();
  }
  return changed.size;
}

function mergeToast(n: number): void {
  toast(n > 0 ? `${n} Objekte zusammengeführt` : 'Board ist bereits auf diesem Stand');
}

/** Erst nach dem Commit darf das aktuelle Board verlassen werden. */
function appendImport(dest: IndexeddbPersistence, update: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    // y-indexeddb stellt den Store innerhalb einer aktiven Schreibtransaktion bereit.
    // Ein erfolgreiches add allein reicht nicht, die Transaktion kann noch abbrechen.
    fetchUpdates(dest, store => {
      const tx = store.transaction;
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Speichern wurde abgebrochen'));
      store.add(update);
    }).catch(reject);
  });
}

async function openAsOwnBoard(data: ImportData): Promise<void> {
  const boardId = data.boardId ?? newId();
  const key = resolveKey(boardId);
  const source = new Y.Doc();
  // Beim Öffnen schreibt y-indexeddb automatisch den Dokumentstand. Den Import
  // erst in der separaten, überwachten Transaktion hinzufügen.
  const destination = new Y.Doc();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    if (typeof indexedDB === 'undefined') throw new Error('IndexedDB nicht verfügbar');
    applyImported(new Board(source), data);
    const dest = new IndexeddbPersistence(`tafel-${boardId}`, destination);
    try {
      await Promise.race([
        dest._db.then(() => dest.whenSynced),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Öffnen dauert zu lang')), 5000);
        }),
      ]);
      await appendImport(dest, Y.encodeStateAsUpdate(source));
    } finally {
      clearTimeout(timeout);
      // Bei blockiertem Öffnen darf das Schließen die Fehlermeldung nicht verzögern.
      void dest.destroy().catch(() => {});
    }
  } catch (e) {
    toast(`Eigenes Board konnte nicht geöffnet werden: ${(e as Error).message}. Das offene Board bleibt unverändert.`);
    return;
  } finally {
    source.destroy();
    destination.destroy();
  }
  try {
    sessionStorage.setItem(FROM_FILE_KEY, '1');
  } catch {
    /* privates Fenster: egal */
  }
  location.hash = formatHash({ boardId, key });
}

/**
 * Öffnet eine Datei: Bilder werden eingefügt, tafel-Dateien (HTML/JSON) werden erst geprüft.
 * Gleiches Board: zusammenführen. Fremdes Board: fragen, ob es ein eigenes Board wird.
 */
export async function importFile(ctx: Ctx, f: File): Promise<void> {
  const { app } = ctx;
  if (f.type.startsWith('image/')) {
    await insertImages(app, [f], app.viewCenter());
    return;
  }
  try {
    const text = await f.text();
    let data: ImportData;
    if (/\.html?$/i.test(f.name) || text.trimStart().startsWith('<')) {
      const embedded = extractEmbedded(text);
      if (!embedded) throw new Error('keine tafel-Datei');
      data = { boardId: embedded.session?.boardId, name: embedded.name, state: embedded.update };
    } else data = parseJsonFile(text);
    data.boardId = validBoardId(data.boardId);
    validateImport(data, f.size);
    if (data.boardId && data.boardId === ctx.session.boardId) {
      mergeToast(mergeInto(ctx, data));
      app.fitAll();
      return;
    }
    const choice = await openForeignBoard(ctx);
    if (choice === 'insert') {
      mergeToast(mergeInto(ctx, data));
      app.fitAll();
    } else if (choice === 'own') await openAsOwnBoard(data);
  } catch (e) {
    toast(`Datei konnte nicht gelesen werden: ${(e as Error).message}`);
  }
}

export function registerActions(ctx: Ctx): void {
  const { app } = ctx;
  const add = (a: Action) => ctx.actions.set(a.id, a);
  const hasSel = () => app.state.selection.size > 0;
  const movable = () => app.selected().filter(o => o.type !== 'line' && !o.locked).length;
  const unlocked = () => app.selected().some(o => !o.locked);

  // ---------- Werkzeuge ----------
  for (const [tool, label, kbd, ic] of TOOLS) {
    add({ id: `tool.${tool}`, label, group: 'Werkzeuge', kbd, icon: ic, run: () => app.state.setTool(tool) });
  }
  const shapeTool = (kind: ShapeKind) => () => {
    app.state.shapeKind = kind;
    app.state.emit('prefs');
    app.state.setTool('shape');
  };
  add({ id: 'tool.rect', label: 'Rechteck', group: 'Werkzeuge', kbd: 'R', icon: 'rect', run: shapeTool('rect') });
  add({ id: 'tool.ellipse', label: 'Ellipse', group: 'Werkzeuge', kbd: 'O', icon: 'ellipse', run: shapeTool('ellipse') });
  // Kein eigenes Kürzel: N bleibt das Werkzeug (tool.note) und wird nicht verändert.
  const insertCenter = (type: cmd.CreateType) => () => {
    const id = cmd.createAt(app, type, app.viewCenter(), true);
    app.state.select([id]);
    if (type === 'note' || type === 'text' || type === 'shape') app.startEdit(id, true);
    else if (type === 'comment') app.openComment(id);
  };
  add({ id: 'insert.note', label: 'Notiz einfügen', group: 'Einfügen', icon: 'note', run: insertCenter('note') });
  add({ id: 'insert.shape', label: 'Form einfügen', group: 'Einfügen', icon: 'shape', run: insertCenter('shape') });
  add({ id: 'insert.text', label: 'Text einfügen', group: 'Einfügen', icon: 'text', run: insertCenter('text') });
  add({ id: 'insert.frame', label: 'Frame einfügen', group: 'Einfügen', icon: 'frame', run: insertCenter('frame') });
  add({ id: 'insert.stamp', label: 'Sticker einfügen', group: 'Einfügen', icon: 'stamp', run: insertCenter('stamp') });
  add({ id: 'insert.comment', label: 'Kommentar einfügen', group: 'Einfügen', icon: 'comment', run: insertCenter('comment') });
  add({
    id: 'insert.image', label: 'Bild einfügen …', group: 'Einfügen', kbd: 'Shift+Mod+U', icon: 'image',
    run: async () => {
      const files = await pickFiles('image/*');
      if (files.length) await insertImages(app, files, app.viewCenter());
    },
  });

  // ---------- Bearbeiten ----------
  add({ id: 'edit.undo', label: 'Rückgängig', group: 'Bearbeiten', kbd: 'Mod+Z', icon: 'undo', run: () => app.board.undo.undo(), enabled: () => app.board.undo.canUndo() });
  add({ id: 'edit.redo', label: 'Wiederholen', group: 'Bearbeiten', kbd: 'Shift+Mod+Z', alt: ['Mod+Y'], icon: 'redo', run: () => app.board.undo.redo(), enabled: () => app.board.undo.canRedo() });
  add({ id: 'edit.copy', label: 'Kopieren', group: 'Bearbeiten', kbd: 'Mod+C', icon: 'copy', run: () => void cmd.copySelection(app), enabled: hasSel });
  add({ id: 'edit.cut', label: 'Ausschneiden', group: 'Bearbeiten', kbd: 'Mod+X', run: () => void cmd.copySelection(app, true), enabled: unlocked });
  add({
    id: 'edit.paste', label: 'Einfügen', group: 'Bearbeiten', kbd: 'Mod+V',
    run: async () => {
      let text: string | null = null;
      try {
        text = await navigator.clipboard.readText();
      } catch {
        /* interne Zwischenablage */
      }
      app.board.action(() => cmd.pasteText(app, text, app.pointerWorld ?? app.viewCenter()) || cmd.pasteText(app, null, app.viewCenter()));
    },
  });
  add({ id: 'edit.duplicate', label: 'Duplizieren', group: 'Bearbeiten', kbd: 'Mod+D', icon: 'copy', run: () => cmd.duplicateSelection(app), enabled: hasSel });
  add({ id: 'edit.delete', label: 'Löschen', group: 'Bearbeiten', kbd: 'Delete', alt: ['Backspace'], icon: 'trash', run: () => cmd.deleteSelection(app), enabled: unlocked });
  add({ id: 'edit.selectAll', label: 'Alles auswählen', group: 'Bearbeiten', kbd: 'Mod+A', run: () => cmd.selectAll(app) });
  add({
    id: 'edit.text', label: 'Text bearbeiten', group: 'Bearbeiten', kbd: 'Enter', hidden: true,
    run: () => {
      const [o] = app.selected();
      if (o && app.state.selection.size === 1 && !o.locked && ['note', 'text', 'shape', 'frame', 'line'].includes(o.type)) app.startEdit(o.id, false);
      else if (o?.type === 'comment' && !o.locked) app.openComment(o.id);
    },
  });

  add({
    id: 'format.bold', label: 'Fett', group: 'Bearbeiten', kbd: 'Mod+B', icon: 'bold', hidden: true,
    run: () => {
      const texts = app.selected().filter(o => o.type === 'text' && !o.locked);
      if (!texts.length) return;
      const bold = !texts.every(o => o.type === 'text' && o.bold);
      app.board.transact(() => texts.forEach(o => app.board.update(o.id, { bold } as never)));
    },
  });

  add({
    id: 'line.resetRoute', label: 'Linienführung automatisch', group: 'Bearbeiten', icon: 'straight',
    run: () => cmd.resetRouting(app),
    enabled: () => app.selected().some(o => o.type === 'line' && !o.locked && hasManualRouting(o)),
  });
  add({
    id: 'line.connect', label: 'Verbinden mit …', group: 'Bearbeiten', icon: 'line',
    run: () => {
      const [o] = app.selected();
      if (o) openPalette(ctx, 'connect', o.id);
    },
    enabled: () => {
      const s = app.selected();
      return s.length === 1 && cmd.isConnectable(s[0]) && !s[0].locked;
    },
  });
  add({
    id: 'line.connectSelection', label: 'Auswahl verbinden', group: 'Bearbeiten', icon: 'arrowBoth',
    run: () => {
      const [a, b] = app.selected();
      if (a && b) cmd.connectObjects(app, a.id, b.id);
    },
    enabled: () => {
      const s = app.selected();
      return s.length === 2 && s.every(o => cmd.isConnectable(o) && !o.locked);
    },
  });

  // ---------- Anordnen ----------
  add({ id: 'arrange.front', label: 'Nach vorne', group: 'Anordnen', kbd: 'Mod+]', alt: ['PageUp'], icon: 'front', run: () => cmd.bringToFront(app), enabled: unlocked });
  add({ id: 'arrange.back', label: 'Nach hinten', group: 'Anordnen', kbd: 'Mod+[', alt: ['PageDown'], icon: 'back', run: () => cmd.sendToBack(app), enabled: unlocked });
  add({ id: 'arrange.group', label: 'Gruppieren', group: 'Anordnen', kbd: 'Mod+G', icon: 'group', run: () => cmd.group(app), enabled: () => app.selected().filter(o => !o.locked).length >= 2 });
  add({ id: 'arrange.ungroup', label: 'Gruppierung aufheben', group: 'Anordnen', kbd: 'Shift+Mod+G', icon: 'ungroup', run: () => cmd.ungroup(app), enabled: () => app.selected().some(o => o.group && !o.locked) });
  add({ id: 'arrange.lock', label: 'Sperren / Entsperren', group: 'Anordnen', kbd: 'Shift+Mod+L', icon: 'lock', run: () => cmd.toggleLock(app), enabled: hasSel });
  const aligns: Array<[cmd.AlignKind, string, string, string]> = [
    ['left', 'Links ausrichten', 'Alt+A', 'alignLeft'],
    ['hcenter', 'Horizontal zentrieren', 'Alt+H', 'alignCenter'],
    ['right', 'Rechts ausrichten', 'Alt+D', 'alignRight'],
    ['top', 'Oben ausrichten', 'Alt+W', 'alignTop'],
    ['vcenter', 'Vertikal zentrieren', 'Alt+V', 'alignMiddle'],
    ['bottom', 'Unten ausrichten', 'Alt+S', 'alignBottom'],
  ];
  for (const [kind, label, kbd, ic] of aligns) add({ id: `align.${kind}`, label, group: 'Anordnen', kbd, icon: ic, run: () => cmd.align(app, kind), enabled: () => movable() > 1 });
  add({ id: 'distribute.h', label: 'Horizontal verteilen', group: 'Anordnen', kbd: 'Shift+Alt+H', icon: 'distH', run: () => cmd.distribute(app, 'h'), enabled: () => movable() > 2 });
  add({ id: 'distribute.v', label: 'Vertikal verteilen', group: 'Anordnen', kbd: 'Shift+Alt+V', icon: 'distV', run: () => cmd.distribute(app, 'v'), enabled: () => movable() > 2 });

  // ---------- Ansicht ----------
  const zoomBy = (f: number) => app.animateCam({ ...zoomCenter(f) }, 160);
  const zoomCenter = (f: number) => {
    const c = app.goal ?? app.cam;
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.z * f));
    const cx = app.viewW / 2, cy = app.viewH / 2;
    return { x: cx - ((cx - c.x) / c.z) * z, y: cy - ((cy - c.y) / c.z) * z, z };
  };
  add({ id: 'view.zoomIn', label: 'Vergrößern', group: 'Ansicht', kbd: 'Mod+=', alt: ['Mod++', '+', '='], icon: 'plus', run: () => zoomBy(1.25) });
  add({ id: 'view.zoomOut', label: 'Verkleinern', group: 'Ansicht', kbd: 'Mod+-', alt: ['-'], icon: 'minus', run: () => zoomBy(0.8) });
  add({ id: 'view.fit', label: 'Alles zeigen', group: 'Ansicht', kbd: 'Shift+1', icon: 'fit', run: () => app.fitAll() });
  add({
    id: 'view.zoom100', label: 'Zoom auf 100 %', group: 'Ansicht', kbd: 'Shift+0',
    run: () => app.animateCam(zoomCenter(1 / (app.goal ?? app.cam).z), 200),
  });
  add({
    id: 'view.zoomSelection', label: 'Auf Auswahl zoomen', group: 'Ansicht', kbd: 'Shift+2',
    run: () => {
      const b = app.selectionBounds();
      if (b) app.zoomToRect(b, true, 2);
    },
    enabled: hasSel,
  });
  add({ id: 'view.minimap', label: 'Minikarte ein/aus', group: 'Ansicht', kbd: 'M', icon: 'minimap', run: () => app.root.dispatchEvent(new CustomEvent('tafel:minimap')) });
  add({ id: 'view.frames', label: 'Frames', group: 'Ansicht', kbd: 'Shift+F', icon: 'frame', run: () => openFramesPanel(ctx) });
  add({ id: 'view.present', label: 'Präsentieren', group: 'Ansicht', icon: 'present', run: () => startPresentation(ctx, 0) });
  const themes: Array<[ThemeMode, string, string]> = [['system', 'Design: wie System', 'monitor'], ['light', 'Design: hell', 'sun'], ['dark', 'Design: dunkel', 'moon']];
  for (const [mode, label, ic] of themes) add({ id: `view.theme.${mode}`, label, group: 'Ansicht', icon: ic, run: () => setThemeMode(mode) });

  // ---------- Board und Dateien ----------
  add({
    id: 'board.new', label: 'Neues Board', group: 'Board', icon: 'board',
    run: () => {
      const url = location.href.split('#')[0] + formatHash(newSession());
      window.open(url, '_blank', 'noopener');
    },
  });
  add({ id: 'file.save', label: 'Als Datei speichern', group: 'Board', kbd: 'Mod+S', icon: 'download', run: () => exportHtml(app, ctx.session) });
  add({ id: 'file.export', label: 'Exportieren (Bild, PDF) …', group: 'Board', kbd: 'Shift+Mod+E', icon: 'upload', run: () => openExport(ctx) });
  add({
    id: 'file.open', label: 'Datei öffnen …', group: 'Board', kbd: 'Mod+O', icon: 'file',
    run: async () => {
      const [f] = await pickFiles('.json,.html,.htm,application/json,text/html,image/*', false);
      if (f) await importFile(ctx, f);
    },
  });

  // ---------- Zusammenarbeit ----------
  add({ id: 'collab.share', label: 'Teilen …', group: 'Zusammenarbeit', icon: 'share', run: () => openShare(ctx) });
  add({ id: 'collab.timer', label: 'Timer', group: 'Zusammenarbeit', icon: 'timer', run: () => openTimer(ctx) });
  add({ id: 'collab.vote', label: 'Stimme für Notiz', group: 'Zusammenarbeit', icon: 'vote', run: () => cmd.toggleVote(app, ctx.user.id), enabled: () => app.selected().some(o => o.type === 'note' && !o.locked) });

  // ---------- Hilfe ----------
  add({ id: 'help.palette', label: 'Befehle', group: 'Hilfe', kbd: 'Mod+K', icon: 'search', run: () => openPalette(ctx, ''), hidden: true });
  add({ id: 'help.search', label: 'Auf dem Board suchen', group: 'Hilfe', kbd: 'Mod+F', icon: 'search', run: () => openPalette(ctx, 'find') });
  add({ id: 'help.shortcuts', label: 'Keyboard shortcuts', group: 'Hilfe', kbd: '?', icon: 'keyboard', run: () => openShortcuts(ctx) });
}
