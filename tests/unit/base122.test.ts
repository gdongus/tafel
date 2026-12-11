import { describe, expect, it } from 'vitest';
import { decode, encode } from '../../src/boot/base122';

/** Deterministische Pseudozufallsbytes (MULBERRY-artig), damit Fehler reproduzierbar sind. */
function randomBytes(length: number, seed = 1): Uint8Array {
  const out = new Uint8Array(length);
  let s = seed >>> 0;
  for (let i = 0; i < length; i++) {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    out[i] = ((t ^ (t >>> 14)) >>> 0) & 0xff;
  }
  return out;
}

describe('Base122_When_encoding_and_decoding', () => {
  it('then_round_trips_for_lengths_0_to_64', () => {
    for (let len = 0; len <= 64; len++) {
      for (const data of [randomBytes(len, len + 1), Uint8Array.from({ length: len }, (_, i) => (i * 37 + len) & 0xff)]) {
        expect(decode(encode(data))).toEqual(data);
      }
    }
  });

  it('then_round_trips_100000_random_bytes_and_all_256_byte_values', () => {
    const big = randomBytes(100_000, 42);
    expect(decode(encode(big))).toEqual(big);
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(decode(encode(all))).toEqual(all);
    for (let v = 0; v < 256; v++) expect(decode(encode(Uint8Array.of(v)))).toEqual(Uint8Array.of(v));
  });

  it('then_encoded_text_contains_no_forbidden_chars_and_stays_below_0x800', () => {
    const text = encode(randomBytes(100_000, 7));
    const forbidden = ['\0', '\n', '\r', '"', '&', '\\', '<'];
    for (const ch of forbidden) expect(text).not.toContain(ch);
    for (let i = 0; i < text.length; i++) expect(text.charCodeAt(i)).toBeLessThan(0x800);
  });

  it('then_decode_survives_toString_inlining_without_outer_state', () => {
    // Der Bootstrap in vite.config.ts bettet decode per decode.toString() ein:
    // Die Funktion muss ohne Verweise auf Modul-Konstanten auskommen.
    // eslint-disable-next-line no-eval
    const revived = eval(`(${decode.toString()})`) as typeof decode;
    const data = randomBytes(4096, 99);
    expect(revived(encode(data))).toEqual(data);
    expect(revived('')).toEqual(new Uint8Array(0));
  });
});
