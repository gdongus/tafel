/**
 * Raw LZMA1 decoder (format: 7-Zip LZMA SDK specification, public domain). `src` holds only the range coder
 * stream, without a header; `size` is the unpacked length and lc, lp, pb are the encoder's parameters.
 * The build embeds this function through lzma.toString() (vite.config.ts), so it must not refer to anything
 * outside. It runs once at startup on a payload of about 1 MB, hence the typed arrays and local state.
 */
export function lzma(src: Uint8Array, size: number, lc: number, lp: number, pb: number): Uint8Array<ArrayBuffer> {
  var out = new Uint8Array(size);
  // One probability table; offsets below. 1024 of 2048 means "both bits equally likely".
  var probs = new Uint16Array(1984 + (768 << (lc + lp))).fill(1024);
  // isMatch 0, isRep 192, isRepG0 204, isRepG1 216, isRepG2 228, isRep0Long 240, posSlot 432, posSpecial 688,
  // align 816, lenCoder 832, repLenCoder 1346 (each: choice, choice2, low 2+128, mid 130+128, high 258+256), literal 1984
  var range = -1 >>> 0, code = 0, at = 1, pos = 0, state = 0, r0 = 0, r1 = 0, r2 = 0, r3 = 0;
  var bit = function (i: number): number {
    var p = probs[i], bound = (range >>> 11) * p, b = 0;
    if (code < bound) {
      range = bound;
      probs[i] = p + ((2048 - p) >> 5);
    } else {
      range -= bound;
      code -= bound;
      probs[i] = p - (p >> 5);
      b = 1;
    }
    if (range < 16777216) {
      range = (range << 8) >>> 0;
      code = ((code << 8) | src[at++]) >>> 0;
    }
    return b;
  };
  var tree = function (base: number, bits: number): number {
    var m = 1;
    for (var i = 0; i < bits; i++) m = (m << 1) | bit(base + m);
    return m - (1 << bits);
  };
  var reverse = function (base: number, bits: number): number {
    var m = 1, v = 0;
    for (var i = 0; i < bits; i++) {
      var b = bit(base + m);
      m = (m << 1) | b;
      v |= b << i;
    }
    return v;
  };
  var length = function (base: number, ps: number): number {
    if (!bit(base)) return 2 + tree(base + 2 + (ps << 3), 3);
    if (!bit(base + 1)) return 10 + tree(base + 130 + (ps << 3), 3);
    return 18 + tree(base + 258, 8);
  };
  for (; at < 5; at++) code = ((code << 8) | src[at]) >>> 0;
  while (pos < size) {
    var ps = pos & ((1 << pb) - 1), len = 0;
    if (!bit((state << 4) + ps)) {
      var prev = pos ? out[pos - 1] : 0, m = 1;
      var lit = 1984 + 768 * (((pos & ((1 << lp) - 1)) << lc) + (prev >> (8 - lc)));
      if (state > 6) {
        var match = out[pos - r0 - 1], same = 1;
        while (m < 256 && same) {
          var mb = (match >> 7) & 1, b = bit(lit + ((1 + mb) << 8) + m);
          match <<= 1;
          m = (m << 1) | b;
          same = mb === b ? 1 : 0;
        }
      }
      while (m < 256) m = (m << 1) | bit(lit + m);
      out[pos++] = m;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
      continue;
    }
    if (bit(192 + state)) {
      if (!bit(204 + state)) {
        if (!bit(240 + (state << 4) + ps)) {
          state = state < 7 ? 9 : 11;
          out[pos] = out[pos - r0 - 1];
          pos++;
          continue;
        }
      } else {
        var d = r1;
        if (bit(216 + state)) {
          d = r2;
          if (bit(228 + state)) {
            d = r3;
            r3 = r2;
          }
          r2 = r1;
        }
        r1 = r0;
        r0 = d;
      }
      len = length(1346, ps);
      state = state < 7 ? 8 : 11;
    } else {
      r3 = r2;
      r2 = r1;
      r1 = r0;
      len = length(832, ps);
      state = state < 7 ? 7 : 10;
      r0 = tree(432 + (Math.min(len - 2, 3) << 6), 6);
      if (r0 > 3) {
        var slot = r0, n = (slot >> 1) - 1;
        r0 = (2 | (slot & 1)) << n;
        if (slot < 14) r0 += reverse(688 + r0 - slot - 1, n);
        else {
          var direct = 0;
          for (var i = n - 4; i > 0; i--) {
            range >>>= 1;
            var t = code >= range ? 1 : 0;
            if (t) code -= range;
            direct = (direct << 1) | t;
            if (range < 16777216) {
              range = (range << 8) >>> 0;
              code = ((code << 8) | src[at++]) >>> 0;
            }
          }
          r0 += (direct << 4) + reverse(816, 4);
        }
      }
    }
    for (var from = pos - r0 - 1, end = Math.min(pos + len, size); pos < end;) out[pos++] = out[from++];
  }
  return out;
}
