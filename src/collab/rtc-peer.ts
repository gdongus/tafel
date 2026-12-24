/**
 * Data connection between two browsers for y-webrtc. The build puts this class in place of `simple-peer`
 * (alias in vite.config.ts), whose bundle carries Node streams and media support that tafel never uses.
 * It speaks the same signaling messages, so boards with either version can work together.
 */
type Signal = { type?: string; sdp?: string; candidate?: RTCIceCandidateInit; tafelChunks?: number };
interface Events {
  signal: (s: Signal) => void;
  connect: () => void;
  data: (d: Uint8Array) => void;
  error: (e: unknown) => void;
  close: () => void;
}

const CHUNK = 16 * 1024;
const PENDING_MAX = 128 * 1024 * 1024;
const PARTS_MAX = 32768;
export const LEGACY_WARNING = 'Ältere tafel-Datei verbunden: große Boards können nicht vollständig übertragen werden. Bitte aktuelle Version öffnen.';
export function rtcWarning(message: string): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('tafel-rtc-warning', { detail: message }));
}

/** Ordered messages, fragmented only when both peers advertise support. Each channel has its own queue. */
export class DataPipe {
  private queue: Array<{ data: Uint8Array; at: number }> = [];
  private queued = 0;
  private parts: Uint8Array[] = [];
  private received = 0;
  private stopped = false;

  constructor(private ch: RTCDataChannel, private limit: () => number | undefined, private chunked: () => boolean,
              private deliver: (data: Uint8Array) => void, private failed: (e: Error) => void) {
    ch.bufferedAmountLowThreshold = 0;
    ch.onbufferedamountlow = () => this.pump();
  }

  stop(): void {
    this.stopped = true;
    this.queue = [];
    this.parts = [];
    this.queued = 0;
    this.received = 0;
    this.ch.onbufferedamountlow = null;
  }

  private fail(message: string): void {
    if (this.stopped) return;
    this.stop();
    this.failed(new Error(message));
  }

  send(data: Uint8Array): void {
    if (this.stopped) return;
    if (this.queued + data.length > PENDING_MAX || this.queue.length >= PARTS_MAX) {
      this.fail('Live-Verbindung: zu viele wartende Daten. Stand bleibt lokal erhalten.');
      return;
    }
    this.queue.push({ data, at: 0 });
    this.queued += data.length;
    this.pump();
  }

  pump(): void {
    const ch = this.ch;
    if (this.stopped || ch.readyState !== 'open') return;
    const cap = this.limit() || 65536; // conservative while SCTP size unavailable
    const framed = this.chunked();
    if (framed && cap < 2) { this.fail('Live-Verbindung: Nachrichtenlimit zu klein.'); return; }
    const size = framed ? Math.min(CHUNK, Math.floor(cap) - 1) : cap;
    while (this.queue.length && !this.stopped) {
      const item = this.queue[0], left = item.data.length - item.at;
      if (!framed && left > size) {
        this.fail('Ältere tafel-Datei kann das große Update nicht übernehmen. Bitte aktuelle Version öffnen. Stand bleibt lokal erhalten.');
        return;
      }
      if (framed && item.at === 0 && Math.ceil(item.data.length / size) > PARTS_MAX) {
        this.fail('Live-Verbindung: zu viele Nachrichtenteile. Stand bleibt lokal erhalten.');
        return;
      }
      const n = Math.min(left, size), last = n === left;
      const bytes = n + (framed ? 1 : 0);
      if (ch.bufferedAmount > 0 && ch.bufferedAmount + bytes > 4 * CHUNK) return;
      let packet: Uint8Array;
      if (framed) {
        packet = new Uint8Array(bytes);
        packet[0] = last ? 1 : 0;
        packet.set(item.data.subarray(item.at, item.at + n), 1);
      } else packet = item.data;
      try { ch.send(packet as Uint8Array<ArrayBuffer>); }
      catch {
        if (ch.bufferedAmount > 0) return;
        this.fail('Live-Übertragung fehlgeschlagen. Stand bleibt lokal erhalten; bitte erneut verbinden.');
        return;
      }
      item.at += n;
      if (last) { this.queued -= item.data.length; this.queue.shift(); }
    }
  }

  receive(data: Uint8Array): void {
    if (this.stopped) return;
    if (!this.chunked()) { this.deliver(data); return; }
    if (!data.length || data.length > CHUNK + 1 || data[0] > 1 || (data[0] === 0 && data.length === 1) ||
        this.received + data.length - 1 > PENDING_MAX || this.parts.length >= PARTS_MAX) {
      this.fail('Live-Verbindung: ungültige oder zu große Nachricht.');
      return;
    }
    const part = data.subarray(1);
    this.parts.push(part);
    this.received += part.length;
    if (data[0] === 1) {
      const result = new Uint8Array(this.received);
      let at = 0;
      for (const p of this.parts) { result.set(p, at); at += p.length; }
      this.parts = [];
      this.received = 0;
      this.deliver(result);
    }
  }
}

/** Chrome can leave a channel in "closing" for good; two checks this far apart count as closed. */
const CLOSING_CHECK_MS = 5000;

export default class Peer {
  private readonly on_: Partial<Events> = {};
  private pc: RTCPeerConnection | null = null;
  /** Channel used for sending. */
  private channel: DataPipe | null = null;
  private chunked = false;
  private readonly pipes = new Set<DataPipe>();
  private pending: RTCIceCandidateInit[] = [];
  private timer: ReturnType<typeof setInterval> | undefined;
  private destroyed = false;

  constructor({ initiator = false, config }: { initiator?: boolean; config?: RTCConfiguration }) {
    try {
      this.pc = new RTCPeerConnection(config);
    } catch (e) {
      this.destroy(e);
      return;
    }
    const pc = this.pc;
    pc.onconnectionstatechange = pc.oniceconnectionstatechange = () => {
      if ([pc.connectionState, pc.iceConnectionState].some(s => s === 'failed' || s === 'closed')) this.destroy(new Error('Connection failed'));
    };
    pc.onicecandidate = ({ candidate: c }) => {
      if (c) this.emit('signal', { type: 'candidate', candidate: { candidate: c.candidate, sdpMLineIndex: c.sdpMLineIndex, sdpMid: c.sdpMid } });
    };
    // Both sides may have called at the same time. Then each has a channel of its own and also gets the other's.
    pc.ondatachannel = e => this.attach(e.channel, true);
    if (initiator) {
      this.attach(pc.createDataChannel('tafel'), false);
      setTimeout(() => void this.describe('offer'));
    }
  }

  on<K extends keyof Events>(event: K, fn: Events[K]): void {
    this.on_[event] = fn;
  }

  /** Take over a message from the other side. */
  signal(s: Signal): void {
    if (this.destroyed) return;
    const pc = this.pc!;
    if (s.candidate) {
      if (pc.remoteDescription) this.addCandidate(s.candidate);
      else this.pending.push(s.candidate);
    }
    if (s.sdp) {
      this.chunked = s.tafelChunks === 1;
      // An offer that meets an own open offer replaces it (implicit rollback).
      pc.setRemoteDescription({ type: s.type as RTCSdpType, sdp: s.sdp }).then(() => {
        for (const c of this.pending.splice(0)) this.addCandidate(c);
        if (s.type === 'offer') return this.describe('answer');
      }).catch(e => this.destroy(e));
    }
  }

  /** Queued while the channel drains. On connect, y-webrtc sends the current state. */
  send(data: Uint8Array): void {
    if (!this.destroyed) this.channel?.send(data);
  }

  destroy(error?: unknown): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const pipe of this.pipes) pipe.stop();
    this.pipes.clear();
    clearInterval(this.timer);
    // Later, so that whoever is calling can finish and the constructor's caller can listen first.
    queueMicrotask(() => {
      this.pc?.close();
      if (error) this.on_.error?.(error);
      this.on_.close?.();
    });
  }

  private emit<K extends 'signal' | 'connect' | 'data'>(event: K, ...args: Parameters<Events[K]>): void {
    if (!this.destroyed) (this.on_[event] as ((...a: unknown[]) => void) | undefined)?.(...args);
  }

  private async describe(type: 'offer' | 'answer'): Promise<void> {
    if (this.destroyed) return;
    const pc = this.pc!;
    try {
      await pc.setLocalDescription(type === 'offer' ? await pc.createOffer() : await pc.createAnswer());
      const d = pc.localDescription!;
      this.emit('signal', { type: d.type, sdp: d.sdp, tafelChunks: 1 });
    } catch (e) {
      this.destroy(e);
    }
  }

  private addCandidate(c: RTCIceCandidateInit): void {
    // One unusable address is no reason to give up; without any usable one the connection state turns "failed".
    this.pc!.addIceCandidate(c).catch(() => {});
  }

  private attach(ch: RTCDataChannel, incoming: boolean): void {
    ch.binaryType = 'arraybuffer';
    const pipe = new DataPipe(ch, () => this.pc?.sctp?.maxMessageSize, () => this.chunked,
      d => this.emit('data', d), e => { rtcWarning(e.message); this.destroy(e); });
    this.pipes.add(pipe);
    ch.onmessage = e => pipe.receive(new Uint8Array(e.data as ArrayBuffer));
    ch.onopen = () => {
      // simple-peer listens only on the channel it created itself, so the other side's channel is the safe one.
      // Every opened channel counts as "connect": y-webrtc then sends its state again.
      if (incoming || !this.channel) this.channel = pipe;
      if (!this.chunked) rtcWarning(LEGACY_WARNING);
      pipe.pump();
      this.emit('connect');
    };
    ch.onclose = () => this.destroy();
    ch.onerror = e => this.destroy((e as RTCErrorEvent).error);
    let closing = false;
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (ch.readyState === 'closing' && closing) this.destroy();
      closing = ch.readyState === 'closing';
    }, CLOSING_CHECK_MS);
  }
}
