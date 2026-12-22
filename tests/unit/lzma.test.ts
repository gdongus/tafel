import { compress } from 'lzma1';
import { describe, expect, it } from 'vitest';
import { lzma } from '../../src/boot/lzma';

function unpack(fn: typeof lzma, data: Uint8Array, [lc, lp, pb]: number[]): Uint8Array {
  return fn(compress(data, { level: 9, lc, lp, pb }).subarray(13), data.length, lc, lp, pb);
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Mix of text, long repeats and noise, so that literals, all match kinds and far distances occur. */
function sample(length: number): Uint8Array {
  const out = new Uint8Array(length);
  let s = 1;
  const next = () => (s = Math.imul(s, 1103515245) + 12345 >>> 0) >>> 16;
  for (let i = 0; i < length;) {
    const kind = next() % 4, n = Math.min(length - i, 1 + next() % 400);
    const back = 1 + (next() * 65536 + next()) % Math.max(i, 1);
    for (let k = 0; k < n; k++, i++) out[i] = kind === 0 ? next() : kind === 1 ? 97 + next() % 6 : kind === 2 && i ? out[i - Math.min(back, i)] : 32;
  }
  return out;
}

describe('Lzma_When_unpacking_what_the_build_packed', () => {
  for (const params of [[3, 0, 0], [3, 0, 2], [0, 2, 1], [4, 0, 4]]) {
    it(`then_the_bytes_are_the_same_with_parameters_${params.join('_')}`, () => {
      for (const n of [0, 1, 2, 300, 5000, 300_000]) {
        const data = sample(n);
        expect(same(unpack(lzma, data, params), data), `length ${n}`).toBe(true);
      }
    });
  }

  it('then_the_decoder_survives_toString_inlining_without_outer_state', () => {
    // The bootstrap in vite.config.ts embeds the function through toString().
    const revived = eval(`(${lzma.toString()})`) as typeof lzma;
    const data = sample(20_000);
    expect(same(unpack(revived, data, [3, 0, 0]), data)).toBe(true);
  });
});
