// Baut GIF89a-Bytes für Tests (LZW mit korrekter Codegrößen-Progression).
export interface GifFrameSpec {
  x: number; y: number; w: number; h: number;
  /** Sichtbare Reihenfolge (Zeile für Zeile), Länge w*h. */
  indices: number[];
  delayCs?: number;
  disposal?: number;
  transIndex?: number;
  interlace?: boolean;
  palette?: Array<[number, number, number]>;
  minCode?: number;
}

export interface GifSpec {
  width: number; height: number;
  palette: Array<[number, number, number]>;
  frames: GifFrameSpec[];
  /** Kommentar-Erweiterung (z. B. zum Aufblähen einer Datei). */
  comment?: Uint8Array;
}

function u16(v: number): [number, number] { return [v & 255, (v >> 8) & 255]; }

function padPalette(p: Array<[number, number, number]>): { bytes: number[]; bits: number } {
  let size = 2;
  while (size < p.length) size *= 2;
  const bytes: number[] = [];
  for (let i = 0; i < size; i++) bytes.push(...(p[i] ?? [0, 0, 0]));
  return { bytes, bits: Math.log2(size) };
}

function rowOrder(h: number, interlace: boolean): number[] {
  if (!interlace) return Array.from({ length: h }, (_, i) => i);
  const rows: number[] = [];
  for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]] as const)
    for (let r = start; r < h; r += step) rows.push(r);
  return rows;
}

function lzwPack(indices: number[], minCode: number): number[] {
  const clear = 1 << minCode, eoi = clear + 1;
  let dict = new Map<string, number>();
  let nextCode = eoi + 1;
  const reset = () => { dict = new Map(); nextCode = eoi + 1; for (let i = 0; i < clear; i++) dict.set(String(i), i); };
  reset();
  const codes: number[] = [clear];
  let w = [indices[0] ?? 0];
  for (const k of indices.slice(1)) {
    const wk = [...w, k], key = wk.join(',');
    if (dict.has(key)) w = wk;
    else {
      codes.push(dict.get(w.join(','))!);
      dict.set(key, nextCode++);
      if (nextCode > 4096) { codes.push(clear); reset(); }
      w = [k];
    }
  }
  codes.push(dict.get(w.join(',')) ?? codes.at(-1)!);
  codes.push(eoi);
  // Packen wie ein Decoder (Codegröße wächst, sobald der nächste freie Code nicht mehr passt).
  const bytes: number[] = [];
  let buf = 0, bits = 0, size = minCode + 1, avail = eoi + 1, prev = false;
  const emit = (code: number) => {
    buf |= code << bits; bits += size;
    while (bits >= 8) { bytes.push(buf & 255); buf >>= 8; bits -= 8; }
  };
  for (const code of codes) {
    emit(code);
    if (code === clear) { size = minCode + 1; avail = eoi + 1; prev = false; }
    else if (code === eoi) { /* Ende */ }
    else if (!prev) prev = true;
    else { avail++; if (avail >= (1 << size) && size < 12) size++; }
  }
  if (bits) bytes.push(buf & 255);
  return bytes;
}

export function buildGif(spec: GifSpec): Uint8Array {
  const out: number[] = [];
  const push = (...b: number[]) => out.push(...b);
  push(...[...'GIF89a'].map(c => c.charCodeAt(0)));
  const gct = padPalette(spec.palette);
  push(...u16(spec.width), ...u16(spec.height), 0x80 | 0x70 | (gct.bits - 1), 0, 0);
  push(...gct.bytes);
  const sub = (data: Uint8Array | number[]) => {
    for (let i = 0; i < data.length; i += 255) {
      const chunk = data.slice(i, i + 255);
      push(chunk.length, ...chunk);
    }
    push(0);
  };
  if (spec.comment) { push(0x21, 0xfe); sub(spec.comment); }
  // NETSCAPE2.0: unendlich wiederholen.
  push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map(c => c.charCodeAt(0)), 3, 1, 0, 0, 0);
  for (const f of spec.frames) {
    const trans = f.transIndex ?? -1;
    push(0x21, 0xf9, 4, ((f.disposal ?? 0) << 2) | (trans >= 0 ? 1 : 0), ...u16(f.delayCs ?? 10), trans >= 0 ? trans : 0, 0);
    push(0x2c, ...u16(f.x), ...u16(f.y), ...u16(f.w), ...u16(f.h));
    let packed = f.interlace ? 0x40 : 0;
    let paletteBytes: number[] = [];
    if (f.palette) {
      const lp = padPalette(f.palette);
      paletteBytes = lp.bytes;
      packed |= 0x80 | (lp.bits - 1);
    }
    push(packed, ...paletteBytes);
    const ordered = rowOrder(f.h, !!f.interlace).flatMap(r => f.indices.slice(r * f.w, (r + 1) * f.w));
    const maxIdx = Math.max(0, ...ordered, trans);
    const minCode = f.minCode ?? Math.max(2, Math.ceil(Math.log2(maxIdx + 1)) || 2);
    push(minCode);
    sub(lzwPack(ordered, minCode));
  }
  push(0x3b);
  return Uint8Array.from(out);
}

/** Einfarbiges Bild als Indices. */
export const solid = (w: number, h: number, index: number) => Array.from({ length: w * h }, () => index);

/** Voller Rahmen über das ganze Bild. */
export const fullFrame = (w: number, h: number, index: number, extra: Partial<GifFrameSpec> = {}): GifFrameSpec => ({ x: 0, y: 0, w, h, indices: solid(w, h, index), ...extra });
