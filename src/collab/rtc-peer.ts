/**
 * Data connection between two browsers for y-webrtc. The build puts this class in place of `simple-peer`
 * (alias in vite.config.ts), whose bundle carries Node streams and media support that tafel never uses.
 * It speaks the same signaling messages, so boards with either version can work together.
 */
type Signal = { type?: string; sdp?: string; candidate?: RTCIceCandidateInit };
interface Events {
  signal: (s: Signal) => void;
  connect: () => void;
  data: (d: Uint8Array) => void;
  error: (e: unknown) => void;
  close: () => void;
}

/** Chrome can leave a channel in "closing" for good; two checks this far apart count as closed. */
const CLOSING_CHECK_MS = 5000;

export default class Peer {
  private readonly on_: Partial<Events> = {};
  private pc: RTCPeerConnection | null = null;
  /** Channel used for sending. */
  private channel: RTCDataChannel | null = null;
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
      // An offer that meets an own open offer replaces it (implicit rollback).
      pc.setRemoteDescription({ type: s.type as RTCSdpType, sdp: s.sdp }).then(() => {
        for (const c of this.pending.splice(0)) this.addCandidate(c);
        if (s.type === 'offer') return this.describe('answer');
      }).catch(e => this.destroy(e));
    }
  }

  /** Throws while the channel is not open; y-webrtc catches that. */
  send(data: Uint8Array): void {
    if (!this.destroyed) this.channel!.send(data as Uint8Array<ArrayBuffer>);
  }

  destroy(error?: unknown): void {
    if (this.destroyed) return;
    this.destroyed = true;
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
      this.emit('signal', { type: d.type, sdp: d.sdp });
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
    ch.onmessage = e => this.emit('data', new Uint8Array(e.data as ArrayBuffer));
    ch.onopen = () => {
      // simple-peer listens only on the channel it created itself, so the other side's channel is the safe one.
      // Every opened channel counts as "connect": y-webrtc then sends its state again.
      if (incoming || !this.channel) this.channel = ch;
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
