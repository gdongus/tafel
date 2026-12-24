import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { WebrtcProvider } from 'y-webrtc';
import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import type { Rect } from '../model/types';
import type { Session, User } from './session';
import { DataPipe, LEGACY_WARNING, rtcWarning } from './rtc-peer';

export interface Peer {
  clientId: number;
  name: string;
  color: string;
  cursor?: { x: number; y: number } | null;
  selection?: string[];
  viewport?: Rect;
  editing?: string | null;
}

export type Status = 'offline' | 'connecting' | 'connected' | 'unreachable';

/** Zeit ohne Peer- und ohne Signaling-Verbindung, ab der Live als `unreachable` gilt. */
const SIGNALING_TIMEOUT_MS = 10_000;

const SIGNALING_KEY = 'tafel.signaling';
/** Eigener Vermittlungsdienst (Cloudflare Worker, Quelle in server/signaling). */
export const DEFAULT_SIGNALING = ['wss://tafel-signaling.tafel.workers.dev'];
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }];

export function loadSignaling(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SIGNALING_KEY) || 'null') as string[] | null;
    if (Array.isArray(v)) return v.filter(s => /^wss?:\/\//.test(s));
  } catch {
    /* Standard */
  }
  return DEFAULT_SIGNALING;
}

export function saveSignaling(list: string[]): void {
  localStorage.setItem(SIGNALING_KEY, JSON.stringify(list));
}

const liveKey = (boardId: string) => `tafel.live.${boardId}`;

/** Ob Live-Zusammenarbeit für dieses Board eingeschaltet (und gespeichert) ist. */
export function isLive(boardId: string): boolean {
  try {
    return localStorage.getItem(liveKey(boardId)) === '1';
  } catch {
    return false;
  }
}

/**
 * Live-Zusammenarbeit ohne eigenen Server:
 * - y-webrtc verbindet Browser direkt (Peer-to-Peer); der Signaling-Dienst vermittelt nur den
 *   Verbindungsaufbau und sieht dank Raum-Schlüssel nur verschlüsselte Daten.
 * - Tabs im selben Browser synchronisieren sich zusätzlich über BroadcastChannel.
 * - Ohne Signaling-Dienst geht die Verbindung per Copy-Paste (ManualPeer).
 */
export class Collab {
  readonly awareness: Awareness;
  provider: WebrtcProvider | null = null;
  readonly manual = new Set<ManualPeer>();
  /** Schlüssel des abgebauten Providers: sein Raum wird erst nach dessen Abklingen gelöscht. */
  private roomKey: PromiseLike<CryptoKey | null> | null = null;
  private connectGen = 0;
  private readonly listeners = new Set<() => void>();
  /** Beginn der laufenden Zeit ohne Peer- und ohne Signaling-Verbindung. */
  private noSignalSince: number | null = null;
  /** Ob der Wechsel nach `unreachable` schon gemeldet wurde (für offene Ansichten). */
  private unreachableShown = false;
  private cursorTimer = 0;
  private pendingCursor: { x: number; y: number } | null | undefined;

  live: boolean;

  constructor(readonly doc: Y.Doc, readonly session: Session, user: User, private signaling = loadSignaling(), live = false) {
    this.live = live;
    this.awareness = new Awareness(doc);
    this.awareness.setLocalState({ name: user.name, color: user.color, cursor: null, selection: [], viewport: null, editing: null });
    this.awareness.on('change', () => this.emit());
    addEventListener('beforeunload', () => removeAwarenessStates(this.awareness, [doc.clientID], 'window unload'));
  }

  connect(): void {
    if (this.provider) return;
    this.noSignalSince = Date.now();
    const gen = ++this.connectGen;
    const create = () => {
      if (this.provider || gen !== this.connectGen) return;
      try {
        this.provider = new WebrtcProvider(`tafel-${this.session.boardId}`, this.doc, {
          signaling: this.live ? this.signaling : [],
          password: this.session.key,
          awareness: this.awareness,
          maxConns: 24,
          peerOpts: { config: { iceServers: ICE } },
        });
        this.provider.on('status', () => this.emit());
        this.provider.on('peers', () => this.emit());
      } catch (e) {
        console.warn('WebRTC nicht verfügbar', e);
      }
      this.emit();
    };
    // y-webrtc löscht den Raum erst, wenn der alte Schlüssel abgeklungen ist;
    // der neue Provider darf denselben Raum erst danach öffnen.
    if (this.roomKey) this.roomKey.then(create, create);
    else create();
  }

  disconnect(): void {
    this.connectGen++;
    this.noSignalSince = null;
    const p = this.provider;
    this.provider = null;
    if (p) {
      // disconnect() entfernt den Provider erst aus der Signaling-Verbindung und
      // schließt sie; destroy() allein ließe die Websocket mit Wiederholungen offen.
      try {
        p.disconnect();
      } catch {
        /* schon abgebaut */
      }
      try {
        p.destroy();
      } catch {
        /* schon abgebaut */
      }
      this.roomKey = p.key;
    }
    this.emit();
  }

  reconnect(signaling: string[]): void {
    this.signaling = signaling;
    this.disconnect();
    this.connect();
  }

  /** Live-Zusammenarbeit für dieses Board ein- oder ausschalten (gemerkt im Browser). */
  setLive(on: boolean): void {
    this.live = on;
    try {
      if (on) localStorage.setItem(liveKey(this.session.boardId), '1');
      else localStorage.removeItem(liveKey(this.session.boardId));
    } catch {
      /* privates Fenster: gilt nur für diese Sitzung */
    }
    if (!on) {
      for (const p of [...this.manual]) p.close();
      this.manual.clear();
    }
    this.disconnect();
    this.connect();
  }

  get signalingUrls(): string[] {
    return this.signaling;
  }

  onChange(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private emit(): void {
    this.listeners.forEach(l => l());
  }

  status(): Status {
    const peers = this.peers().length;
    if (peers > 0) {
      this.noSignalSince = null;
      this.unreachableShown = false;
      return 'connected';
    }
    if (!this.live && !this.manual.size) {
      this.noSignalSince = null;
      this.unreachableShown = false;
      return 'offline';
    }
    const signalingUp = this.provider?.signalingConns.some(c => c.connected) ?? false;
    if (signalingUp || this.manual.size) {
      this.noSignalSince = null;
      this.unreachableShown = false;
      return 'connecting';
    }
    // Live ist an, aber weder Peer- noch Signaling-Verbindung: Ab 10 s gilt der
    // Vermittlungsdienst als nicht erreichbar statt nur als wartend.
    const now = Date.now();
    if (this.noSignalSince === null) this.noSignalSince = now;
    if (this.live && now - this.noSignalSince > SIGNALING_TIMEOUT_MS) {
      // Einmal melden, damit auch schon offene Ansichten (Teilen-Menü) umschalten,
      // ohne dass hier ein eigenes Polling nötig wird (der Chip pollt ohnehin).
      if (!this.unreachableShown) {
        this.unreachableShown = true;
        this.emit();
      }
      return 'unreachable';
    }
    return this.provider ? 'connecting' : 'offline';
  }

  signalingConnected(): boolean {
    return this.provider?.signalingConns.some(c => c.connected) ?? false;
  }

  peers(): Peer[] {
    const out: Peer[] = [];
    this.awareness.getStates().forEach((s, clientId) => {
      if (clientId === this.doc.clientID || !s || !s.name) return;
      out.push({ clientId, ...(s as Omit<Peer, 'clientId'>) });
    });
    return out.sort((a, b) => a.clientId - b.clientId);
  }

  setUser(u: User): void {
    this.awareness.setLocalStateField('name', u.name);
    this.awareness.setLocalStateField('color', u.color);
  }

  /** Zeigerposition, höchstens etwa 25-mal pro Sekunde gesendet. */
  setCursor(p: { x: number; y: number } | null): void {
    this.pendingCursor = p ? { x: Math.round(p.x), y: Math.round(p.y) } : null;
    if (this.cursorTimer) return;
    this.cursorTimer = window.setTimeout(() => {
      this.cursorTimer = 0;
      if (this.pendingCursor !== undefined) this.awareness.setLocalStateField('cursor', this.pendingCursor);
      this.pendingCursor = undefined;
    }, 40);
  }

  setSelection(ids: string[]): void {
    this.awareness.setLocalStateField('selection', ids.slice(0, 200));
  }

  setViewport(r: Rect): void {
    this.awareness.setLocalStateField('viewport', { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });
  }

  setEditing(id: string | null): void {
    this.awareness.setLocalStateField('editing', id);
  }

  createManual(): ManualPeer {
    const p = new ManualPeer(this.doc, this.awareness, () => {
      this.manual.delete(p);
      this.emit();
    });
    this.manual.add(p);
    p.onOpen = () => this.emit();
    return p;
  }
}

// ---------- Verbindung per Copy-Paste ----------

const MSG_SYNC = 0;
const MSG_AWARENESS = 1;

async function pack(obj: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let out = bytes;
  if (typeof CompressionStream !== 'undefined') {
    const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    out = new Uint8Array(await new Response(cs).arrayBuffer());
  }
  let s = '';
  for (const b of out) s += String.fromCharCode(b);
  return 'T1' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function unpack<T>(code: string): Promise<T> {
  const t = code.trim().replace(/\s+/g, '');
  if (!t.startsWith('T1')) throw new Error('Kein tafel-Verbindungscode');
  const b64 = t.slice(2).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
  let bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    bytes = new Uint8Array(await new Response(ds).arrayBuffer());
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

function waitIce(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(resolve => {
    const done = () => {
      if (pc.iceGatheringState === 'complete') {
        pc.removeEventListener('icegatheringstatechange', done);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', done);
    // Nicht ewig warten: nach 3 s reichen die bisher gefundenen Kandidaten.
    setTimeout(resolve, 3000);
  });
}

/** Direkte WebRTC-Verbindung, deren Aufbau zwei Codes per Copy-Paste austauscht. */
export class ManualPeer {
  readonly pc: RTCPeerConnection;
  private pipe: DataPipe | null = null;
  private chunked = false;
  onOpen: () => void = () => {};
  open = false;
  private readonly onDocUpdate: (u: Uint8Array, origin: unknown) => void;
  private readonly onAwareness: (c: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => void;

  constructor(private readonly doc: Y.Doc, private readonly awareness: Awareness, private readonly onClose: () => void) {
    this.pc = new RTCPeerConnection({ iceServers: ICE });
    this.pc.ondatachannel = e => this.attach(e.channel);
    this.pc.onconnectionstatechange = () => {
      if (['failed', 'closed', 'disconnected'].includes(this.pc.connectionState)) this.close();
    };
    this.onDocUpdate = (u, origin) => {
      if (origin === this || !this.open) return;
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      syncProtocol.writeUpdate(enc, u);
      this.send(encoding.toUint8Array(enc));
    };
    this.onAwareness = ({ added, updated, removed }) => {
      if (!this.open) return;
      const changed = added.concat(updated, removed);
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_AWARENESS);
      encoding.writeVarUint8Array(enc, encodeAwarenessUpdate(this.awareness, changed));
      this.send(encoding.toUint8Array(enc));
    };
  }

  /** Schritt 1 (wer einlädt): Einladungscode erzeugen. */
  async createOffer(): Promise<string> {
    this.attach(this.pc.createDataChannel('tafel', { ordered: true }));
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await waitIce(this.pc);
    return pack({ t: 'o', sdp: this.pc.localDescription!.sdp, tafelChunks: 1 });
  }

  /** Schritt 2 (wer beitritt): Einladung annehmen, Antwortcode erzeugen. */
  async acceptOffer(code: string): Promise<string> {
    const { t, sdp, tafelChunks } = await unpack<{ t: string; sdp: string; tafelChunks?: number }>(code);
    if (t !== 'o') throw new Error('Das ist kein Einladungscode');
    this.chunked = tafelChunks === 1;
    await this.pc.setRemoteDescription({ type: 'offer', sdp });
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    await waitIce(this.pc);
    return pack({ t: 'a', sdp: this.pc.localDescription!.sdp, tafelChunks: 1 });
  }

  /** Schritt 3 (wer eingeladen hat): Antwort übernehmen. */
  async acceptAnswer(code: string): Promise<void> {
    const { t, sdp, tafelChunks } = await unpack<{ t: string; sdp: string; tafelChunks?: number }>(code);
    if (t !== 'a') throw new Error('Das ist kein Antwortcode');
    this.chunked = tafelChunks === 1;
    await this.pc.setRemoteDescription({ type: 'answer', sdp });
  }

  private attach(ch: RTCDataChannel): void {
    const pipe = new DataPipe(ch, () => this.pc.sctp?.maxMessageSize, () => this.chunked,
      d => this.receive(d), e => { rtcWarning(e.message); this.close(); });
    this.pipe = pipe;
    ch.binaryType = 'arraybuffer';
    ch.onopen = () => {
      this.open = true;
      if (!this.chunked) rtcWarning(LEGACY_WARNING);
      pipe.pump();
      this.doc.on('update', this.onDocUpdate);
      this.awareness.on('update', this.onAwareness);
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      syncProtocol.writeSyncStep1(enc, this.doc);
      this.send(encoding.toUint8Array(enc));
      const aw = encoding.createEncoder();
      encoding.writeVarUint(aw, MSG_AWARENESS);
      encoding.writeVarUint8Array(aw, encodeAwarenessUpdate(this.awareness, [...this.awareness.getStates().keys()]));
      this.send(encoding.toUint8Array(aw));
      this.onOpen();
    };
    ch.onmessage = e => pipe.receive(new Uint8Array(e.data as ArrayBuffer));
    ch.onclose = () => this.close();
    ch.onerror = () => { rtcWarning('Direkte Live-Übertragung fehlgeschlagen. Stand bleibt lokal erhalten.'); this.close(); };
  }

  private receive(data: Uint8Array): void {
    const dec = decoding.createDecoder(data);
    const type = decoding.readVarUint(dec);
    if (type === MSG_SYNC) {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      syncProtocol.readSyncMessage(dec, enc, this.doc, this);
      if (encoding.length(enc) > 1) this.send(encoding.toUint8Array(enc));
    } else if (type === MSG_AWARENESS) {
      applyAwarenessUpdate(this.awareness, decoding.readVarUint8Array(dec), this);
    }
  }

  private send(data: Uint8Array): void {
    this.pipe?.send(data);
  }

  close(): void {
    if (!this.pc) return;
    this.doc.off('update', this.onDocUpdate);
    this.awareness.off('update', this.onAwareness);
    const wasOpen = this.open;
    this.open = false;
    this.pipe?.stop();
    this.pipe = null;
    try {
      this.pc.close();
    } catch {
      /* schon zu */
    }
    if (wasOpen || this.pc.connectionState === 'closed') this.onClose();
  }
}
