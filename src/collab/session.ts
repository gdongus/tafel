// Board-Identität: Raum-Id und Schlüssel stehen im URL-Fragment (#…) und werden nie an einen Server gesendet.

export interface Session {
  boardId: string;
  key: string;
}

const RECENT_KEY = 'tafel.recent';
const USER_KEY = 'tafel.user';

function randomId(bytes: number): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, Math.ceil(bytes * 1.6));
}

export function parseHash(hash: string): Session | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const boardId = p.get('b');
  const key = p.get('k');
  if (validBoardId(boardId) && key && key.length >= 8) return { boardId: boardId!, key };
  return null;
}

export function formatHash(s: Session): string {
  if (!s.boardId || !s.key || s.key.length < 8) throw new Error('Kein Schlüssel');
  return `#b=${encodeURIComponent(s.boardId)}&k=${encodeURIComponent(s.key)}`;
}

/** Neuer Live-Schlüssel (z. B. für eine Datei ohne Schlüssel im selben Board). */
export function newKey(): string {
  return randomId(16);
}

export function newSession(): Session {
  return { boardId: randomId(8), key: newKey() };
}

/** Merker in der Sitzung: Dieses Board wurde gerade aus einer Datei geöffnet (nie der Inhalt). */
export const FROM_FILE_KEY = 'tafel.file';

/** Merker in der Sitzung: Das vorige Board wurde von diesem Gerät gelöscht (für die Meldung nach dem Wechsel). */
export const DELETED_KEY = 'tafel.deleted';

/** Gültige Board-Id aus einer Datei, sonst `undefined`. */
export function validBoardId(id: unknown): string | undefined {
  return typeof id === 'string' && /^[a-z0-9-]{4,64}$/i.test(id) ? id : undefined;
}

/** Bekannter Schlüssel dieses Boards aus „Zuletzt geöffnet“, sonst ein neuer. */
export function resolveKey(boardId: string): string {
  return recentBoards().find(r => r.boardId === boardId)?.key ?? newKey();
}

/** Raum-Code zum Weitergeben, wenn kein Link möglich ist (z. B. bei lokal geöffneter Datei). */
export function roomCode(s: Session): string {
  return `${s.boardId}.${s.key}`;
}

export function parseRoomCode(code: string): Session | null {
  const t = code.trim();
  const fromLink = t.includes('#') ? parseHash(t.slice(t.indexOf('#'))) : null;
  if (fromLink) return fromLink;
  const m = /^([a-z0-9-]{4,64})\.([a-z0-9-]{8,})$/i.exec(t);
  return m ? { boardId: m[1], key: m[2] } : null;
}

export interface Recent {
  boardId: string;
  key: string;
  name: string;
  opened: number;
}

export function recentBoards(): Recent[] {
  try {
    return (JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') as Recent[]).sort((a, b) => b.opened - a.opened);
  } catch {
    return [];
  }
}

export function rememberBoard(s: Session, name: string): void {
  try {
    const list = recentBoards().filter(r => r.boardId !== s.boardId);
    list.unshift({ ...s, name, opened: Date.now() });
    // Nur die Liste selbst ist auf 100 begrenzt; herausfallende Boards werden nicht
    // automatisch gelöscht (ihre Daten bleiben im Browser, sonst droht Datenverlust).
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 100)));
  } catch {
    /* privates Fenster: egal */
  }
}

export function forgetBoard(boardId: string): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(recentBoards().filter(r => r.boardId !== boardId)));
  } catch {
    /* egal */
  }
}

export interface User {
  /** Stabile Kennung dieses Browsers (z. B. für Stimmen). */
  id: string;
  name: string;
  color: string;
}

const NAMES = ['Fuchs', 'Eule', 'Dachs', 'Biber', 'Luchs', 'Otter', 'Igel', 'Falke', 'Reh', 'Wal', 'Kranich', 'Hase'];
export const PEER_COLORS = ['#e5484d', '#8e4ec6', '#0091ff', '#f76b15', '#30a46c', '#d6409f', '#12a594', '#3e63dd'];

export function loadUser(): User {
  try {
    const u = JSON.parse(localStorage.getItem(USER_KEY) || 'null') as User | null;
    if (u?.name && u.color) {
      if (!u.id) {
        u.id = randomId(6);
        saveUser(u);
      }
      return u;
    }
  } catch {
    /* neu anlegen */
  }
  const u = { id: randomId(6), name: NAMES[Math.floor(Math.random() * NAMES.length)], color: PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)] };
  saveUser(u);
  return u;
}

export function saveUser(u: User): void {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(u));
  } catch {
    /* egal */
  }
}
