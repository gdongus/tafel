import * as cmd from '../commands';
import { exportHtml, importJson, insertImages, pickFiles } from '../io/files';
import { formatHash, newSession } from '../collab/session';
import { fromBase64 } from '../collab/persist';
import * as Y from 'yjs';
import type { Tool } from '../state';
import type { App } from '../app';
import type { ShapeKind } from '../model/types';
import { toast } from './dom';
import type { Action, Ctx } from './ctx';
import { openExport, openFramesPanel, openPalette, openShare, openShortcuts, openTimer, startPresentation } from './panels';
import { setThemeMode, type ThemeMode } from './themeMode';

const TOOLS: Array<[Tool, string, string, string]> = [
  ['select', 'Auswählen', 'V', 'select'],
  ['hand', 'Hand', 'H', 'hand'],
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

/** Öffnet eine Datei: Bilder werden eingefügt, tafel-Dateien (HTML/JSON) verlustfrei zusammengeführt. */
export async function importFile(app: App, f: File): Promise<void> {
  if (f.type.startsWith('image/')) {
    await insertImages(app, [f], app.viewCenter());
    return;
  }
  try {
    const text = await f.text();
    let n: number;
    if (/\.html?$/i.test(f.name) || text.trimStart().startsWith('<')) {
      const m = /<script type="application\/json" id="tafel-state">([\s\S]*?)<\/script>/.exec(text);
      if (!m) throw new Error('keine tafel-Datei');
      const before = app.board.size;
      Y.applyUpdate(app.board.doc, fromBase64((JSON.parse(m[1]) as { update: string }).update), 'import');
      n = app.board.size - before;
    } else n = importJson(app, text);
    toast(n > 0 ? `${n} Objekte zusammengeführt` : 'Board ist bereits auf diesem Stand');
    app.fitAll();
  } catch (e) {
    toast(`Datei konnte nicht gelesen werden: ${(e as Error).message}`);
  }
}

export function registerActions(ctx: Ctx): void {
  const { app } = ctx;
  const add = (a: Action) => ctx.actions.set(a.id, a);
  const hasSel = () => app.state.selection.size > 0;
  const multi = () => app.state.selection.size > 1;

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
  add({ id: 'edit.cut', label: 'Ausschneiden', group: 'Bearbeiten', kbd: 'Mod+X', run: () => void cmd.copySelection(app, true), enabled: hasSel });
  add({
    id: 'edit.paste', label: 'Einfügen', group: 'Bearbeiten', kbd: 'Mod+V',
    run: async () => {
      let text: string | null = null;
      try {
        text = await navigator.clipboard.readText();
      } catch {
        /* interne Zwischenablage */
      }
      if (!cmd.pasteText(app, text, app.pointerWorld ?? app.viewCenter())) cmd.pasteText(app, null, app.viewCenter());
    },
  });
  add({ id: 'edit.duplicate', label: 'Duplizieren', group: 'Bearbeiten', kbd: 'Mod+D', icon: 'copy', run: () => cmd.duplicateSelection(app), enabled: hasSel });
  add({ id: 'edit.delete', label: 'Löschen', group: 'Bearbeiten', kbd: 'Delete', alt: ['Backspace'], icon: 'trash', run: () => cmd.deleteSelection(app), enabled: hasSel });
  add({ id: 'edit.selectAll', label: 'Alles auswählen', group: 'Bearbeiten', kbd: 'Mod+A', run: () => cmd.selectAll(app) });
  add({
    id: 'edit.text', label: 'Text bearbeiten', group: 'Bearbeiten', kbd: 'Enter', hidden: true,
    run: () => {
      const [o] = app.selected();
      if (o && app.state.selection.size === 1 && !o.locked && ['note', 'text', 'shape', 'frame'].includes(o.type)) app.startEdit(o.id, false);
      else if (o?.type === 'comment') app.openComment(o.id);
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

  // ---------- Anordnen ----------
  add({ id: 'arrange.front', label: 'Nach vorne', group: 'Anordnen', kbd: 'Mod+]', alt: ['PageUp'], icon: 'front', run: () => cmd.bringToFront(app), enabled: hasSel });
  add({ id: 'arrange.back', label: 'Nach hinten', group: 'Anordnen', kbd: 'Mod+[', alt: ['PageDown'], icon: 'back', run: () => cmd.sendToBack(app), enabled: hasSel });
  add({ id: 'arrange.group', label: 'Gruppieren', group: 'Anordnen', kbd: 'Mod+G', icon: 'group', run: () => cmd.group(app), enabled: multi });
  add({ id: 'arrange.ungroup', label: 'Gruppierung aufheben', group: 'Anordnen', kbd: 'Shift+Mod+G', icon: 'ungroup', run: () => cmd.ungroup(app), enabled: () => app.selected().some(o => o.group) });
  add({ id: 'arrange.lock', label: 'Sperren / Entsperren', group: 'Anordnen', kbd: 'Shift+Mod+L', icon: 'lock', run: () => cmd.toggleLock(app), enabled: hasSel });
  const aligns: Array<[cmd.AlignKind, string, string, string]> = [
    ['left', 'Links ausrichten', 'Alt+A', 'alignLeft'],
    ['hcenter', 'Horizontal zentrieren', 'Alt+H', 'alignCenter'],
    ['right', 'Rechts ausrichten', 'Alt+D', 'alignRight'],
    ['top', 'Oben ausrichten', 'Alt+W', 'alignTop'],
    ['vcenter', 'Vertikal zentrieren', 'Alt+V', 'alignMiddle'],
    ['bottom', 'Unten ausrichten', 'Alt+S', 'alignBottom'],
  ];
  for (const [kind, label, kbd, ic] of aligns) add({ id: `align.${kind}`, label, group: 'Anordnen', kbd, icon: ic, run: () => cmd.align(app, kind), enabled: multi });
  add({ id: 'distribute.h', label: 'Horizontal verteilen', group: 'Anordnen', kbd: 'Shift+Alt+H', icon: 'distH', run: () => cmd.distribute(app, 'h'), enabled: () => app.state.selection.size > 2 });
  add({ id: 'distribute.v', label: 'Vertikal verteilen', group: 'Anordnen', kbd: 'Shift+Alt+V', icon: 'distV', run: () => cmd.distribute(app, 'v'), enabled: () => app.state.selection.size > 2 });

  // ---------- Ansicht ----------
  const zoomBy = (f: number) => app.animateCam({ ...zoomCenter(f) }, 160);
  const zoomCenter = (f: number) => {
    const c = app.cam;
    const z = Math.min(8, Math.max(0.05, c.z * f));
    const cx = app.viewW / 2, cy = app.viewH / 2;
    return { x: cx - ((cx - c.x) / c.z) * z, y: cy - ((cy - c.y) / c.z) * z, z };
  };
  add({ id: 'view.zoomIn', label: 'Vergrößern', group: 'Ansicht', kbd: 'Mod+=', alt: ['Mod++', '+', '='], icon: 'plus', run: () => zoomBy(1.25) });
  add({ id: 'view.zoomOut', label: 'Verkleinern', group: 'Ansicht', kbd: 'Mod+-', alt: ['-'], icon: 'minus', run: () => zoomBy(0.8) });
  add({ id: 'view.fit', label: 'Alles zeigen', group: 'Ansicht', kbd: 'Shift+1', icon: 'fit', run: () => app.fitAll() });
  add({
    id: 'view.zoom100', label: 'Zoom auf 100 %', group: 'Ansicht', kbd: 'Shift+0',
    run: () => app.animateCam(zoomCenter(1 / app.cam.z), 200),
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
      if (f) await importFile(app, f);
    },
  });

  // ---------- Zusammenarbeit ----------
  add({ id: 'collab.share', label: 'Teilen …', group: 'Zusammenarbeit', icon: 'share', run: () => openShare(ctx) });
  add({ id: 'collab.timer', label: 'Timer', group: 'Zusammenarbeit', icon: 'timer', run: () => openTimer(ctx) });
  add({ id: 'collab.vote', label: 'Stimme für Notiz', group: 'Zusammenarbeit', icon: 'vote', run: () => cmd.toggleVote(app, ctx.user.id), enabled: () => app.selected().some(o => o.type === 'note') });

  // ---------- Hilfe ----------
  add({ id: 'help.palette', label: 'Befehle', group: 'Hilfe', kbd: 'Mod+K', icon: 'search', run: () => openPalette(ctx, ''), hidden: true });
  add({ id: 'help.search', label: 'Auf dem Board suchen', group: 'Hilfe', kbd: 'Mod+F', icon: 'search', run: () => openPalette(ctx, 'find') });
  add({ id: 'help.shortcuts', label: 'Tastenkürzel', group: 'Hilfe', kbd: '?', icon: 'keyboard', run: () => openShortcuts(ctx) });
}
