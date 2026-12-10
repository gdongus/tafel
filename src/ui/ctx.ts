import type { App } from '../app';
import type { Collab } from '../collab/collab';
import type { Session, User } from '../collab/session';

export interface Action {
  id: string;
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
  actions: Map<string, Action>;
  run: (id: string) => void;
}
