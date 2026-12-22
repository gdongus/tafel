// GIF87a/89a-Decoder: entpackt einen Frame nach dem anderen auf eine
// Komposit-Fläche (RGBA). Defekte Bytes werfen nie; der letzte gute Frame bleibt.

export const MAX_GIF_PIXELS = 4_000_000;
const MAX_FRAMES = 1000;
const MAX_FRAME_BYTES = 16_000_000;

export interface GifInfo { width: number; height: number; frames: number }
export interface GifFrame { rgba: Uint8ClampedArray; delayMs: number }

const u16 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8)) >>> 0;
const sigOk = (b: Uint8Array) => b.length >= 6 && b[0] === 71 && b[1] === 73 && b[2] === 70 && b[3] === 56 && (b[4] === 55 || b[4] === 57) && b[5] === 97;

/** Überspringt Subblöcke ab `pos`; -1 heißt abgeschnitten. */
function skipBlocks(b: Uint8Array, pos: number): number {
  while (pos < b.length) {
    const n = b[pos++];
    if (!n) return pos;
    pos += n;
    if (pos > b.length) return -1;
  }
  return -1;
}

/** Kopf + Blockzählung ohne Entpacken; null bei defekter oder abgeschnittener Datei. */
export function gifInfo(bytes: Uint8Array): GifInfo | null {
  if (!sigOk(bytes) || bytes.length < 13) return null;
  const width = u16(bytes, 6), height = u16(bytes, 8);
  if (!width || !height) return null;
  let pos = 13;
  if (bytes[10] & 0x80) {
    pos += 3 * 2 ** ((bytes[10] & 7) + 1);
    if (pos > bytes.length) return null;
  }
  let frames = 0;
  while (pos < bytes.length) {
    const id = bytes[pos++];
    if (id === 0x3b) return { width, height, frames };
    if (id === 0x21) {
      if (pos >= bytes.length) return null;
      pos = skipBlocks(bytes, pos + 1);
      if (pos < 0) return null;
    } else if (id === 0x2c) {
      if (pos + 9 > bytes.length) return null;
      const packed = bytes[pos + 8];
      pos += 9;
      if (packed & 0x80) {
        pos += 3 * 2 ** ((packed & 7) + 1);
        if (pos > bytes.length) return null;
      }
      frames++;
      if (pos >= bytes.length) return null;
      pos = skipBlocks(bytes, pos + 1);
      if (pos < 0) return null;
    } else return null;
  }
  return null;
}

function lzw(data: Uint8Array, minCode: number, expected: number): Uint8Array | null {
  const clear = 1 << minCode, eoi = clear + 1;
  const prefix = new Int16Array(4096).fill(-1), suffix = new Uint8Array(4096);
  for (let i = 0; i < clear; i++) suffix[i] = i;
  const out = new Uint8Array(expected);
  const stack = new Uint8Array(4100);
  let outLen = 0, codeSize = minCode + 1, next = eoi + 1, prev = -1;
  let bitBuf = 0, bitCnt = 0, bytePos = 0;
  for (;;) {
    if (outLen >= expected) return out;
    while (bitCnt < codeSize && bytePos < data.length) { bitBuf |= data[bytePos++] << bitCnt; bitCnt += 8; }
    if (bitCnt < codeSize) return null;
    const code = bitBuf & ((1 << codeSize) - 1);
    bitBuf >>>= codeSize; bitCnt -= codeSize;
    if (code === clear) { codeSize = minCode + 1; next = eoi + 1; prev = -1; continue; }
    if (code === eoi) break;
    if (code > next) return null;
    if (prev < 0) {
      if (code >= clear || outLen >= expected) return null;
      out[outLen++] = code; prev = code; continue;
    }
    let sp = 0, c = code;
    if (code === next) { stack[sp++] = suffix[prev]; c = prev; }
    while (c >= 0) { if (sp >= stack.length) return null; stack[sp++] = suffix[c]; c = prefix[c]; }
    const first = stack[sp - 1];
    if (next < 4096) {
      prefix[next] = prev; suffix[next] = first; next++;
      if (next >= (1 << codeSize) && codeSize < 12) codeSize++;
    }
    while (sp > 0) {
      if (outLen >= expected) return out;
      out[outLen++] = stack[--sp];
    }
    prev = code;
  }
  return outLen === expected ? out : null;
}

export class GifDecoder {
  width = 0;
  height = 0;
  frames = 0;
  broken = true;
  private pos = 0;
  private start = 0;
  private gct: Uint8Array | null = null;
  private composite: Uint8ClampedArray | null = null;
  private snapshot: Uint8ClampedArray | null = null;
  private prev: { x: number; y: number; w: number; h: number; disposal: number } | null = null;
  private gce = { delay: 0, disposal: 0, trans: -1 };
  private count = 0;
  private any = false;

  constructor(private readonly bytes: Uint8Array) {
    this.frames = gifInfo(bytes)?.frames ?? 0;
    if (!sigOk(bytes) || bytes.length < 13) return;
    this.width = u16(bytes, 6); this.height = u16(bytes, 8);
    if (!this.width || !this.height || this.width * this.height > MAX_GIF_PIXELS) return;
    let pos = 13;
    if (bytes[10] & 0x80) {
      const n = 3 * 2 ** ((bytes[10] & 7) + 1);
      if (pos + n > bytes.length) return;
      this.gct = bytes.slice(pos, pos + n); pos += n;
    }
    this.start = pos; this.pos = pos;
    this.composite = new Uint8ClampedArray(this.width * this.height * 4);
    this.broken = false;
  }

  private fail(): null { this.broken = true; return null; }

  private reset(): void {
    this.pos = this.start;
    this.composite?.fill(0);
    this.snapshot = null; this.prev = null;
    this.gce = { delay: 0, disposal: 0, trans: -1 };
    this.count = 0; this.any = false;
  }

  /** Nächster Frame als Komposit; `rgba` wird vom folgenden Aufruf überschrieben. */
  next(): GifFrame | null {
    if (this.broken || !this.composite) return null;
    if (this.count >= MAX_FRAMES) this.reset();
    const b = this.bytes;
    for (;;) {
      if (this.pos >= b.length) return this.fail();
      const id = b[this.pos++];
      if (id === 0x3b) {
        if (!this.any) return this.fail();
        this.reset();
        continue;
      }
      if (id === 0x21) {
        if (this.pos >= b.length) return this.fail();
        const label = b[this.pos++];
        if (label === 0xf9) {
          if (this.pos + 5 > b.length || b[this.pos] !== 4) return this.fail();
          const packed = b[this.pos + 1];
          this.gce = { disposal: (packed >> 2) & 7, delay: u16(b, this.pos + 2), trans: packed & 1 ? b[this.pos + 4] : -1 };
          this.pos += 5;
          if (this.pos >= b.length || b[this.pos++] !== 0) return this.fail();
        } else {
          const p = skipBlocks(b, this.pos);
          if (p < 0) return this.fail();
          this.pos = p;
        }
        continue;
      }
      if (id !== 0x2c) return this.fail();
      return this.frame();
    }
  }

  private applyPrev(): void {
    const p = this.prev, c = this.composite;
    if (!p || !c) return;
    if (p.disposal === 2) {
      for (let y = p.y; y < p.y + p.h && y < this.height; y++)
        for (let x = p.x; x < p.x + p.w && x < this.width; x++)
          if (x >= 0 && y >= 0) c.fill(0, (y * this.width + x) * 4, (y * this.width + x) * 4 + 4);
    } else if (p.disposal === 3 && this.snapshot) c.set(this.snapshot);
  }

  private frame(): GifFrame | null {
    const b = this.bytes, c = this.composite!;
    if (this.pos + 9 > b.length) return this.fail();
    const x = u16(b, this.pos), y = u16(b, this.pos + 2), w = u16(b, this.pos + 4), h = u16(b, this.pos + 6), packed = b[this.pos + 8];
    this.pos += 9;
    let pal = this.gct;
    if (packed & 0x80) {
      const n = 3 * 2 ** ((packed & 7) + 1);
      if (this.pos + n > b.length) return this.fail();
      pal = b.subarray(this.pos, this.pos + n); this.pos += n;
    }
    if (this.pos >= b.length) return this.fail();
    const minCode = b[this.pos++];
    if (minCode < 2 || minCode > 8 || !w || !h || w * h > MAX_GIF_PIXELS) return this.fail();
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      if (this.pos >= b.length) return this.fail();
      const n = b[this.pos++];
      if (!n) break;
      if (this.pos + n > b.length) return this.fail();
      parts.push(b.subarray(this.pos, this.pos + n));
      total += n;
      if (total > MAX_FRAME_BYTES) return this.fail();
      this.pos += n;
    }
    let data = parts[0] ?? new Uint8Array(0);
    if (parts.length > 1) {
      data = new Uint8Array(total);
      let o = 0;
      for (const p of parts) { data.set(p, o); o += p.length; }
    }
    const indices = lzw(data, minCode, w * h);
    if (!indices) return this.fail();
    this.applyPrev();
    const { disposal, trans, delay } = this.gce;
    this.snapshot = disposal === 3 ? c.slice() : null;
    const order = packed & 0x40 ? interlaceOrder(h) : null;
    for (let fy = 0; fy < h; fy++) {
      const yy = y + (order ? order[fy] : fy);
      if (yy < 0 || yy >= this.height) continue;
      for (let fx = 0; fx < w; fx++) {
        const xx = x + fx;
        if (xx < 0 || xx >= this.width) continue;
        const idx = indices[fy * w + fx];
        if (idx === trans || !pal) continue;
        const pi = idx * 3;
        if (pi + 2 >= pal.length) continue;
        const o = (yy * this.width + xx) * 4;
        c[o] = pal[pi]; c[o + 1] = pal[pi + 1]; c[o + 2] = pal[pi + 2]; c[o + 3] = 255;
      }
    }
    this.prev = { x, y, w, h, disposal };
    this.gce = { delay: 0, disposal: 0, trans: -1 };
    this.count++; this.any = true;
    return { rgba: c, delayMs: delay * 10 < 20 ? 100 : delay * 10 };
  }
}

function interlaceOrder(h: number): number[] {
  const rows: number[] = [];
  for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]] as const)
    for (let r = start; r < h; r += step) rows.push(r);
  return rows;
}
