import { describe, expect, it, vi } from 'vitest';
import * as E from 'lib0/encoding';
import * as D from 'lib0/decoding';
import * as S from 'y-protocols/sync';
import { Awareness } from 'y-protocols/awareness';
import { ManualPeer } from '../../src/collab/collab';
import { Board } from '../../src/model/board';
import Peer, { DataPipe } from '../../src/collab/rtc-peer';
import { buildGif, fullFrame } from '../gif-fixture';

const LIMIT = 262144;
class Channel {
  readyState = 'open';
  bufferedAmount = 0;
  bufferedAmountLowThreshold = 0;
  onbufferedamountlow: (() => void) | null = null;
  onopen?: () => void;
  onmessage?: (e: { data: ArrayBuffer }) => void;
  packets: Uint8Array[] = [];
  send(data: Uint8Array) {
    if (data.length > LIMIT) throw Error('too large');
    this.packets.push(data.slice());
    this.bufferedAmount += data.length;
  }
  drain(to: DataPipe) {
    const packets = this.packets.splice(0);
    this.bufferedAmount = 0;
    for (const p of packets) to.receive(p);
    this.onbufferedamountlow?.();
  }
}
const pipe = (ch: Channel, chunked: boolean, deliver: (d: Uint8Array) => void, failed: (e: Error) => void = () => { throw Error('unexpected close'); }) =>
  new DataPipe(ch as unknown as RTCDataChannel, () => LIMIT, () => chunked, deliver, failed);
const drain = (ch: Channel, to: DataPipe) => {
  for (let i = 0; ch.packets.length; i++) {
    expect(i).toBeLessThan(100);
    expect(ch.bufferedAmount).toBeLessThanOrEqual(65536);
    expect(ch.packets.every(p => p.length <= 16385)).toBe(true);
    ch.drain(to);
  }
};
function boardPair() {
  const a = new Board(), b = new Board();
  return { a, b, receive: (data: Uint8Array) => {
    const d = D.createDecoder(data);
    expect(D.readVarUint(d)).toBe(0);
    S.readSyncMessage(d, E.createEncoder(), b.doc, 'remote');
  }, message: (u: Uint8Array) => {
    const e = E.createEncoder();
    E.writeVarUint(e, 0);
    S.writeUpdate(e, u);
    return E.toUint8Array(e);
  } };
}
const note = { type: 'note', x: 0, y: 0, w: 100, h: 100, color: 'pink', text: 'Hi', fontSize: 12, align: 'left', author: 'A' } as const;
function image() {
  const b = buildGif({ width: 8, height: 8, palette: [[0, 0, 0], [255, 0, 0], [0, 200, 0]], frames: [fullFrame(8, 8, 1), fullFrame(8, 8, 2)], comment: new Uint8Array(300000).fill(65) });
  return { type: 'image' as const, x: 0, y: 0, w: 8, h: 8, src: 'data:image/gif;base64,' + btoa(Array.from(b, n => String.fromCharCode(n)).join('')) };
}

describe('RtcPipe_When_large_updates_are_sent', () => {
  it('then_the_gif_and_following_note_arrive_in_order_after_backpressure', () => {
    const { a, b, receive, message } = boardPair();
    const ch = new Channel(), rx = pipe(new Channel(), true, receive), tx = pipe(ch, true, () => {});
    let largest = 0;
    a.doc.on('update', u => { const data = message(u); largest = Math.max(largest, data.length); tx.send(data); });
    const gif = a.create(image()), later = a.create(note);
    expect(largest).toBeGreaterThan(LIMIT);
    expect(b.size).toBe(0);
    expect(ch.packets.length).toBeGreaterThan(1);
    drain(ch, rx);
    expect(b.get(gif)).toEqual(a.get(gif));
    expect(b.get(later)).toEqual(a.get(later));
    expect(b.size).toBe(2);
    expect(b.doc.store.pendingStructs).toBeNull();
  });

  it('then_a_new_peer_receives_a_large_existing_board_in_sync_step_two', () => {
    const { a, b, receive } = boardPair();
    const gif = a.create(image()), later = a.create(note);
    const ch = new Channel(), rx = pipe(new Channel(), true, receive), tx = pipe(ch, true, () => {});
    const e = E.createEncoder();
    E.writeVarUint(e, 0);
    S.writeSyncStep2(e, a.doc);
    const data = E.toUint8Array(e);
    expect(data.length).toBeGreaterThan(LIMIT);
    tx.send(data);
    drain(ch, rx);
    expect(b.get(gif)).toEqual(a.get(gif));
    expect(b.get(later)).toEqual(a.get(later));
    expect(b.doc.store.pendingStructs).toBeNull();
  });

  it('then_independent_channels_can_finish_in_reverse_order_without_mixing_fragments', () => {
    const { a, b, receive, message } = boardPair();
    const c1 = new Channel(), c2 = new Channel(), r1 = pipe(new Channel(), true, receive), r2 = pipe(new Channel(), true, receive);
    const p1 = pipe(c1, true, () => {}), p2 = pipe(c2, true, () => {});
    let i = 0;
    a.doc.on('update', u => (i++ === 0 ? p1 : p2).send(message(u)));
    const gif = a.create(image()), later = a.create(note);
    drain(c2, r2);
    expect(b.has(later)).toBe(false);
    drain(c1, r1);
    expect(b.get(gif)).toEqual(a.get(gif));
    expect(b.get(later)).toEqual(a.get(later));
  });

  it('then_a_legacy_message_stays_raw_and_an_oversize_update_reports_failure', () => {
    const ch = new Channel(), received: Uint8Array[] = [], fails: string[] = [];
    const tx = pipe(ch, false, () => {}, e => fails.push(e.message)), rx = pipe(new Channel(), false, d => received.push(d));
    const small = new Uint8Array([0, 1, 2, 255]);
    tx.send(small);
    expect(ch.packets).toEqual([small]);
    ch.drain(rx);
    expect(received).toEqual([small]);
    tx.send(new Uint8Array(LIMIT + 1));
    expect(fails).toHaveLength(1);
    expect(fails[0]).toContain('Ältere tafel-Datei');
    expect(ch.packets).toHaveLength(0);
  });

  it('then_invalid_and_excessively_fragmented_messages_close_visibly', () => {
    const fails: string[] = [], received: Uint8Array[] = [];
    const rx = pipe(new Channel(), true, d => received.push(d), e => fails.push(e.message));
    rx.receive(new Uint8Array([2]));
    expect(fails).toHaveLength(1);
    expect(received).toHaveLength(0);
    const rx2 = pipe(new Channel(), true, d => received.push(d), e => fails.push(e.message));
    for (let i = 0; i < 32769; i++) rx2.receive(new Uint8Array([0, 1]));
    expect(fails).toHaveLength(2);
    expect(received).toHaveLength(0);
  });

  it('then_small_binary_messages_and_exact_chunks_keep_their_bytes', () => {
    const ch = new Channel(), received: Uint8Array[] = [];
    const tx = pipe(ch, true, () => {}), rx = pipe(new Channel(), true, d => received.push(d));
    const data = [new Uint8Array([0, 1, 255]), new Uint8Array(16384).fill(123), new Uint8Array(16385).fill(199), new Uint8Array(0)];
    for (const d of data) tx.send(d);
    drain(ch, rx);
    expect(received).toEqual(data);
  });
});

class FakePeerConnection {
  static last: FakePeerConnection;
  connectionState = 'new';
  iceConnectionState = 'new';
  iceGatheringState = 'complete';
  channel?: Channel;
  createDataChannel() { return this.channel = new Channel(); }
  async createOffer() { return { type: 'offer', sdp: 'offer' }; }
  localDescription?: { type: string; sdp: string };
  ondatachannel?: (e: { channel: Channel }) => void;
  sctp = { maxMessageSize: LIMIT };
  constructor() { FakePeerConnection.last = this; }
  async setRemoteDescription(_d: unknown) {}
  async createAnswer() { return { type: 'answer', sdp: 'answer' }; }
  async setLocalDescription(d: { type: string; sdp: string }) { this.localDescription = d; }
  close() {}
}

describe('RtcPipe_When_negotiating_capabilities', () => {
  it.each([true, false])('then_framing_is_used_only_by_supporting_peers (%s)', async supported => {
    vi.stubGlobal('RTCPeerConnection', FakePeerConnection);
    const p = new Peer({});
    try {
      let answer: { tafelChunks?: number } | undefined;
      p.on('signal', s => { answer = s; });
      p.signal({ type: 'offer', sdp: 'offer', ...(supported ? { tafelChunks: 1 } : {}) });
      await vi.waitFor(() => expect(answer?.tafelChunks).toBe(1));
      const ch = new Channel();
      FakePeerConnection.last.ondatachannel!({ channel: ch });
      ch.onopen!();
      p.send(new Uint8Array([0, 2, 255]));
      expect(ch.packets).toEqual([new Uint8Array(supported ? [1, 0, 2, 255] : [0, 2, 255])]);
    } finally { p.destroy(); vi.unstubAllGlobals(); }
  });
});

it.each([true, false])('ManualPeer T1 capability and wire compatibility (%s)', async supported => {
  vi.stubGlobal('RTCPeerConnection', FakePeerConnection);
  const a = new Board(), b = new Board(), aa = new Awareness(a.doc), ab = new Awareness(b.doc);
  const ma = new ManualPeer(a.doc, aa, () => {}), mb = new ManualPeer(b.doc, ab, () => {});
  const codeObject = async (code: string) => {
    const base64 = code.slice(2).replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(base64 + '==='.slice((base64.length + 3) % 4)), c => c.charCodeAt(0));
    const plain = typeof DecompressionStream !== 'undefined'
      ? new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : bytes;
    return JSON.parse(new TextDecoder().decode(plain));
  };
  const codeFor = async (obj: unknown) => {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    const packed = typeof CompressionStream !== 'undefined'
      ? new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()) : bytes;
    return 'T1' + btoa(Array.from(packed, n => String.fromCharCode(n)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  try {
    const offer = await ma.createOffer();
    expect(await codeObject(offer)).toMatchObject({ t: 'o', sdp: 'offer', tafelChunks: 1 });
    const answer = await mb.acceptOffer(supported ? offer : await codeFor({ t: 'o', sdp: 'offer' }));
    expect(await codeObject(answer)).toMatchObject({ t: 'a', sdp: 'answer', tafelChunks: 1 });
    await ma.acceptAnswer(supported ? answer : await codeFor({ t: 'a', sdp: 'answer' }));
    const ca = (ma.pc as unknown as FakePeerConnection).channel!, cb = new Channel();
    (mb.pc as unknown as FakePeerConnection).ondatachannel!({ channel: cb });
    ca.onopen!(); cb.onopen!();
    expect(ca.packets[0][0]).toBe(supported ? 1 : 0);
    expect(cb.packets[0][0]).toBe(supported ? 1 : 0);
    const drainTo = (from: Channel, to: Channel) => {
      const packets = from.packets.splice(0); from.bufferedAmount = 0;
      for (const p of packets) to.onmessage!({ data: p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength) as ArrayBuffer });
      from.onbufferedamountlow?.();
    };
    const flush = () => {
      for (let i = 0; ca.packets.length || cb.packets.length; i++) {
        expect(i).toBeLessThan(100); drainTo(ca, cb); drainTo(cb, ca);
      }
    };
    flush();
    const id = a.create(supported ? image() : note), next = a.create(note);
    flush();
    expect(b.get(id)).toEqual(a.get(id));
    expect(b.get(next)).toEqual(a.get(next));
    expect(b.doc.store.pendingStructs).toBeNull();
  } finally { ma.close(); mb.close(); aa.destroy(); ab.destroy(); a.doc.destroy(); b.doc.destroy(); vi.unstubAllGlobals(); }
});
