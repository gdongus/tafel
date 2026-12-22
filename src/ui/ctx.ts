import type { App } from '../app';
import type { Collab } from '../collab/collab';
import type { PersistState } from '../collab/persist';
import type { Session, User } from '../collab/session';
import type { AlignKind } from '../commands';
import type { Tool } from '../state';
import type { ThemeMode } from './themeMode';

/** Alle registrierten Befehls-IDs (siehe registerActions in actions.ts); Tippfehler sind so ein Typfehler. */
export type ActionId =
  | `tool.${Tool}`
  | `align.${AlignKind}`
  | `view.theme.${ThemeMode}`
  | 'tool.rect' | 'tool.ellipse'
  | 'insert.note' | 'insert.image' | 'insert.shape' | 'insert.text' | 'insert.frame' | 'insert.stamp' | 'insert.comment'
  | 'line.connect' | 'line.connectSelection'
  | 'edit.undo' | 'edit.redo' | 'edit.copy' | 'edit.cut' | 'edit.paste'
  | 'edit.duplicate' | 'edit.delete' | 'edit.selectAll' | 'edit.text'
  | 'format.bold'
  | 'arrange.front' | 'arrange.back' | 'arrange.group' | 'arrange.ungroup' | 'arrange.lock'
  | 'distribute.h' | 'distribute.v'
  | 'view.zoomIn' | 'view.zoomOut' | 'view.fit' | 'view.zoom100'
  | 'view.zoomSelection' | 'view.minimap' | 'view.frames' | 'view.present'
  | 'board.new'
  | 'file.save' | 'file.export' | 'file.open'
  | 'line.resetRoute'
  | 'collab.share' | 'collab.timer' | 'collab.vote'
  | 'help.palette' | 'help.search' | 'help.shortcuts';

export interface Action {
  id: ActionId;
  label: string;
  group: string;
  /** Tastenkürzel, z. B. "Mod+Z", "Shift+Mod+Z", "N", "Delete". */
  kbd?: string;
  /** Weitere Kürzel, die nur auslösen, aber nicht angezeigt werden. */
  alt?: string[];
  icon?: string;
  run: () => void;
  enabled?: () => boolean;
  /** Nicht in der Befehlspalette zeigen. */
  hidden?: boolean;
}

export interface Ctx {
  app: App;
  collab: Collab;
  session: Session;
  user: User;
  /** Wurzel für schwebende Oberfläche (Popover, Dialoge, Toasts). */
  root: HTMLElement;
  /** DOM-Ebene über der Fläche (Cursor, Plus-Griffe, Kontextleiste). */
  layer: HTMLElement;
  actions: Map<ActionId, Action>;
  /** Führt einen registrierten Befehl als eine Benutzeraktion aus; unbekannte IDs (nur über window möglich) bleiben wirkungslos. */
  run: (id: ActionId) => void;
  /** Speicherzustand dieses Boards (`session`, wenn nicht im Browser gespeichert wird). */
  persistState: () => PersistState;
  onPersistChange: (listener: () => void) => () => void;
  /** Löscht die Board-Datenbank aus diesem Browser (Persistenz schließen, dann Datenbank löschen). */
  deletePersisted: () => Promise<void>;
}
