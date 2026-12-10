/*
 * Derived from sxs/utilities/bitwise.py (https://github.com/moble/sxs)
 * Copyright (c) Michael Boyle and contributors, MIT License. Re-implemented in TypeScript for this project;
 * the original copyright and permission notice is reproduced in THIRD_PARTY_NOTICES.md.
 */
/**
 * Bit-level helpers for the SXS "rotating paired diff multishuffle bzip2" (RPDMB) format.
 * Direct ports of sxs/utilities/bitwise.py. 64-bit words are handled as little-endian pairs of
 * 32-bit halves (lo = index 2i, hi = index 2i+1) so no BigInt is needed.
 */

const lowMask = (w: number) => (w >= 32 ? 0xffffffff : (1 << w) - 1) >>> 0;

/**
 * Reverse of `multishuffle(widths)`: the file stores, for each piece width (starting from the LEAST
 * significant piece), that piece of every word, packed back to back as one bit stream.
 * `words` is a flat array of N uint64 values as 2N uint32s. Returns the original N words.
 * Piece widths must be <= 32 and sum to 64.
 */
export function unshuffle64(words: Uint32Array, widths: readonly number[]): Uint32Array {
  if (widths.reduce((a, b) => a + b, 0) !== 64) throw new Error("shuffle widths must sum to 64");
  if (widths.some((w) => w < 1 || w > 32)) throw new Error("shuffle width out of range");
  const n = words.length >> 1;
  const out = new Uint32Array(words.length);
  let bit = 0; // position in the shuffled bit stream
  let shift = 0; // bit position of the current piece inside each original word
  for (let wi = widths.length - 1; wi >= 0; wi--) {
    const w = widths[wi];
    const mask = lowMask(w);
    for (let a = 0; a < n; a++) {
      const wordIdx = bit >>> 6; // bit / 64   (bit < 2^31 for any realistic file)
      const off = bit & 63;
      const lo = words[2 * wordIdx], hi = words[2 * wordIdx + 1];
      let v: number;
      if (off < 32) {
        v = lo >>> off;
        if (off + w > 32) v |= hi << (32 - off); // piece straddles lo/hi
      } else {
        v = hi >>> (off - 32);
        if (off + w > 64) v |= words[2 * wordIdx + 2] << (64 - off); // straddles into the next word
      }
      v = (v & mask) >>> 0;
      if (shift < 32) {
        out[2 * a] |= v << shift;
        if (shift + w > 32) out[2 * a + 1] |= v >>> (32 - shift);
      } else {
        out[2 * a + 1] |= v << (shift - 32);
      }
      bit += w;
    }
    shift += w;
  }
  return out;
}

/** Inverse of progressive XOR on uint64 words (as 32-bit halves), in place: out[i] = out[i-1] ^ in[i]. */
export function xorReverse64(words: Uint32Array): void {
  for (let i = 1; i < words.length >> 1; i++) {
    words[2 * i] ^= words[2 * i - 2];
    words[2 * i + 1] ^= words[2 * i - 1];
  }
}

/** Inverse of progressive differencing, in place: x[0] = d[0]; x[i] = x[i-1] - d[i] (IEEE doubles, like numpy). */
export function diffReverse(a: Float64Array): void {
  for (let i = 1; i < a.length; i++) a[i] = a[i - 1] - a[i];
}
