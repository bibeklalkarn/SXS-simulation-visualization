/*
 * Derived from sxs/waveforms/format_handlers/rotating_paired_diff_multishuffle_bzip2.py and
 * sxs/waveforms/waveform_modes.py (https://github.com/moble/sxs)
 * Copyright (c) Michael Boyle and contributors, MIT License. Re-implemented in TypeScript for this project;
 * the original copyright and permission notice is reproduced in THIRD_PARTY_NOTICES.md.
 */
/**
 * Decoder for SXS waveform files in "rotating paired diff multishuffle bzip2" format (the Strain_N2.h5
 * files of the v3 catalog). Port of sxs/waveforms/format_handlers/rotating_paired_diff_multishuffle_bzip2.py
 * and the relevant parts of sxs.waveforms.WaveformModes. See docs/sxs-format.md.
 */
import { diffReverse, unshuffle64, xorReverse64 } from "./bitwise";
import { ModeRotator } from "./wigner";

export interface RpdmbAttrs {
  nTimes: number;
  ellMin: number;
  ellMax: number;
  shuffleWidths: number[];
}

/** Decoded but still in the file's representation: co-rotating frame, conjugate-pair modes. */
export interface RpdmbRaw {
  attrs: RpdmbAttrs;
  nModes: number;
  t: Float64Array;
  /** Column-major: column j (j = 2k real, 2k+1 imag of stored mode k) occupies [j*nTimes, (j+1)*nTimes). */
  cols: Float64Array;
  /** Column-major 3 x nTimes: vector part of log(frame quaternion). */
  logFrame: Float64Array;
}

export const nModesFor = (ellMin: number, ellMax: number) => ellMax * (ellMax + 2) - ellMin * ellMin + 1;
/** Index of mode (l, m) in the standard ordering used by SXS files. */
export const modeIndex = (l: number, m: number, ellMin: number) => l * (l + 1) - ellMin * ellMin + m;

const copyBytes = (src: Uint8Array, a: number, b: number) => Uint8Array.prototype.slice.call(src, a, b) as Uint8Array;
const asWords = (u8: Uint8Array) => new Uint32Array(u8.buffer, u8.byteOffset, u8.byteLength >> 2);

/**
 * @param decompressed  the bzip2-DEcompressed contents of the file's `data` dataset
 */
export function decodeRpdmb(decompressed: Uint8Array, attrs: RpdmbAttrs): RpdmbRaw {
  const { nTimes: n, ellMin, ellMax, shuffleWidths } = attrs;
  const nModes = nModesFor(ellMin, ellMax);
  const i1 = n * 8;
  const i2 = i1 + n * 16 * nModes;
  if (decompressed.length !== i2 + n * 3 * 8) {
    throw new Error(`Unexpected decompressed size ${decompressed.length}; expected ${i2 + n * 24}`);
  }
  // unshuffle each of the three chunks separately (they were shuffled separately)
  const tw = unshuffle64(asWords(copyBytes(decompressed, 0, i1)), shuffleWidths);
  const dw = unshuffle64(asWords(copyBytes(decompressed, i1, i2)), shuffleWidths);
  const lw = unshuffle64(asWords(copyBytes(decompressed, i2, decompressed.length)), shuffleWidths);

  xorReverse64(tw); // time was stored XOR-differenced on its bit pattern
  const t = new Float64Array(tw.buffer, tw.byteOffset, n);
  const cols = new Float64Array(dw.buffer, dw.byteOffset, 2 * nModes * n);
  const logFrame = new Float64Array(lw.buffer, lw.byteOffset, 3 * n);
  for (let j = 0; j < 2 * nModes; j++) diffReverse(cols.subarray(j * n, (j + 1) * n)); // per column, along time
  for (let j = 0; j < 3; j++) diffReverse(logFrame.subarray(j * n, (j + 1) * n));
  return { attrs, nModes, t, cols, logFrame };
}

export interface WaveformModes {
  t: Float64Array;
  ellMin: number;
  ellMax: number;
  nModes: number;
  /** Same column-major layout as RpdmbRaw.cols, but now ordinary inertial-frame (l, m) modes. */
  cols: Float64Array;
  nTimes: number;
}

/**
 * Converts from conjugate pairs and rotates every mode into the inertial frame, in place on a copy of the raw data.
 *  - pairs -> modes:  f[l, m]  = (P + M)/sqrt2 ;  f[l, -m] = conj(P - M)/sqrt2   (P, M = stored plus / minus slots)
 *  - inertial:        rotate by the INVERSE of frame = exp(log_frame vector part) at each time.
 */
export function toInertialFrame(raw: RpdmbRaw, opts: { rotate?: boolean } = {}): WaveformModes {
  const { nTimes: n, ellMin, ellMax } = raw.attrs;
  const nModes = raw.nModes;
  const cols = Float64Array.from(raw.cols);
  const rot = new ModeRotator(ellMin, ellMax);
  const re = new Float64Array(nModes), im = new Float64Array(nModes);
  const R2 = Math.SQRT1_2;
  const lf = raw.logFrame;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < nModes; k++) { re[k] = cols[2 * k * n + i]; im[k] = cols[(2 * k + 1) * n + i]; }
    for (let l = ellMin; l <= ellMax; l++) {
      for (let m = 1; m <= l; m++) {
        const ip = modeIndex(l, m, ellMin), iq = modeIndex(l, -m, ellMin);
        const pr = re[ip], pi = im[ip], mr = re[iq], mi = im[iq];
        re[ip] = (pr + mr) * R2; im[ip] = (pi + mi) * R2;
        re[iq] = (pr - mr) * R2; im[iq] = -(pi - mi) * R2; // conj(P - M)/sqrt2
      }
    }
    if (opts.rotate !== false) {
      // frame = exp(0 + v): w = cos|v|, vec = sin|v| v/|v| ; rotate by the inverse = conj/|q|^2
      const vx = lf[i], vy = lf[n + i], vz = lf[2 * n + i];
      const vn = Math.hypot(vx, vy, vz);
      let w = 1, x = 0, y = 0, z = 0;
      if (vn > 0) { const s = Math.sin(vn) / vn; w = Math.cos(vn); x = s * vx; y = s * vy; z = s * vz; }
      const n2 = w * w + x * x + y * y + z * z;
      rot.rotate(re, im, w / n2, -x / n2, -y / n2, -z / n2);
    }
    for (let k = 0; k < nModes; k++) { cols[2 * k * n + i] = re[k]; cols[(2 * k + 1) * n + i] = im[k]; }
  }
  return { t: raw.t, ellMin, ellMax, nModes, cols, nTimes: n };
}

/** Mode (l, m) as views onto the column-major storage. */
export function modeView(w: WaveformModes, l: number, m: number) {
  const k = modeIndex(l, m, w.ellMin);
  return { re: w.cols.subarray(2 * k * w.nTimes, (2 * k + 1) * w.nTimes), im: w.cols.subarray((2 * k + 1) * w.nTimes, (2 * k + 2) * w.nTimes) };
}

/** Drops all samples with t < t0 (sxs loads these files with drop_times_before=0). Returns new arrays. */
export function dropTimesBefore(w: WaveformModes, t0: number): WaveformModes {
  const i0 = w.t.findIndex((t) => t >= t0);
  if (i0 <= 0) return w;
  const n = w.nTimes - i0;
  const cols = new Float64Array(2 * w.nModes * n);
  for (let j = 0; j < 2 * w.nModes; j++) cols.set(w.cols.subarray(j * w.nTimes + i0, (j + 1) * w.nTimes), j * n);
  return { ...w, t: w.t.slice(i0), cols, nTimes: n };
}
