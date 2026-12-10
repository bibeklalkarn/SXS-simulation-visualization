/*
 * Derived from the conventions of the `spherical` and `quaternionic` packages
 * (https://github.com/moble/spherical, https://github.com/moble/quaternionic); verified numerically against them
 * Copyright (c) Michael Boyle and contributors, MIT License. Re-implemented in TypeScript for this project;
 * the original copyright and permission notice is reproduced in THIRD_PARTY_NOTICES.md.
 */
/**
 * Wigner D-matrices for the spin-weighted mode rotations in SXS "rotating" waveform files.
 *
 * Conventions follow the `spherical` / `quaternionic` Python packages (verified numerically against
 * them in tests/sxs/wigner.test.ts):
 *
 *   D^l_{m',m}(R) = d^l_{m',m}(beta) * exp(i*gamma*m) * exp(i*alpha*m')
 *
 * with the Euler phases taken algebraically from the unit quaternion R = (w, x, y, z):
 *   a = w^2 + z^2 = cos^2(beta/2),   b = x^2 + y^2 = sin^2(beta/2)
 *   zp = (w + i z)/sqrt(a) = exp(i(alpha+gamma)/2),   zm = (y - i x)/sqrt(b) = exp(i(alpha-gamma)/2)
 *   exp(i alpha) = zp*zm,   exp(i gamma) = zp*conj(zm)
 * Closed-form sums are accurate for the l <= ~20 needed here (SXS waveforms stop at l = 8).
 */

const MAX_L = 12;
const FACT: number[] = [1];
for (let i = 1; i <= 2 * MAX_L + 2; i++) FACT.push(FACT[i - 1] * i);

interface DTerm { s: number; coef: number; pc: number; ps: number }
/** terms[l][(mp+l)*(2l+1) + (m+l)] = list of (coef, cos-power, sin-power) of the closed-form sum. */
const TERMS: DTerm[][][] = [];

function buildTerms(l: number) {
  if (TERMS[l]) return TERMS[l];
  const n = 2 * l + 1;
  const table: DTerm[][] = new Array(n * n);
  for (let mp = -l; mp <= l; mp++) {
    for (let m = -l; m <= l; m++) {
      const norm = Math.sqrt(FACT[l + mp] * FACT[l - mp] * FACT[l + m] * FACT[l - m]);
      const terms: DTerm[] = [];
      for (let s = Math.max(0, m - mp); s <= Math.min(l + m, l - mp); s++) {
        const sign = (mp - m + s) % 2 === 0 ? 1 : -1;
        const denom = FACT[l + m - s] * FACT[s] * FACT[mp - m + s] * FACT[l - mp - s];
        terms.push({ s, coef: (sign * norm) / denom, pc: 2 * l + m - mp - 2 * s, ps: mp - m + 2 * s });
      }
      table[(mp + l) * n + (m + l)] = terms;
    }
  }
  return (TERMS[l] = table);
}

/** Euler phases of a unit quaternion: returns [zalpha, zgamma] as (re, im) pairs plus cos/sin of beta/2. */
export function eulerPhases(w: number, x: number, y: number, z: number) {
  const a = w * w + z * z;
  const b = x * x + y * y;
  const sa = Math.sqrt(a), sb = Math.sqrt(b);
  let zpr = 1, zpi = 0, zmr = 1, zmi = 0;
  if (sa > 0) { zpr = w / sa; zpi = z / sa; }
  if (sb > 0) { zmr = y / sb; zmi = -x / sb; }
  return {
    // exp(i alpha) = zp * zm
    ar: zpr * zmr - zpi * zmi, ai: zpr * zmi + zpi * zmr,
    // exp(i gamma) = zp * conj(zm)
    gr: zpr * zmr + zpi * zmi, gi: zpi * zmr - zpr * zmi,
    c: sa, s: sb, // cos(beta/2), sin(beta/2) for a unit quaternion
  };
}

/** Real small-d matrix d^l_{m',m}(beta) from cos(beta/2), sin(beta/2); row-major [mp][m]. */
export function smallD(l: number, c: number, s: number, out: Float64Array) {
  const n = 2 * l + 1;
  const table = buildTerms(l);
  // powers of c and s up to 2l
  const cp = new Float64Array(2 * l + 1), sp = new Float64Array(2 * l + 1);
  cp[0] = sp[0] = 1;
  for (let i = 1; i <= 2 * l; i++) { cp[i] = cp[i - 1] * c; sp[i] = sp[i - 1] * s; }
  for (let i = 0; i < n * n; i++) {
    let sum = 0;
    for (const t of table[i]) sum += t.coef * cp[t.pc] * sp[t.ps];
    out[i] = sum;
  }
}

/**
 * Full D^l(R) for one l, row-major [mp][m], interleaved (re, im). Used for testing; the hot path is `rotateModes`.
 */
export function wignerD(l: number, w: number, x: number, y: number, z: number): Float64Array {
  const n = 2 * l + 1;
  const { ar, ai, gr, gi, c, s } = eulerPhases(w, x, y, z);
  const d = new Float64Array(n * n);
  smallD(l, c, s, d);
  const out = new Float64Array(2 * n * n);
  const pa = powers(ar, ai, l), pg = powers(gr, gi, l);
  for (let mp = -l; mp <= l; mp++) {
    for (let m = -l; m <= l; m++) {
      const v = d[(mp + l) * n + (m + l)];
      // exp(i alpha mp) * exp(i gamma m)
      const [r1, i1] = phase(pa, mp), [r2, i2] = phase(pg, m);
      const re = r1 * r2 - i1 * i2, im = r1 * i2 + i1 * r2;
      const k = 2 * ((mp + l) * n + (m + l));
      out[k] = v * re; out[k + 1] = v * im;
    }
  }
  return out;
}

/** exp(i k theta) for k = 0..l from exp(i theta) by repeated multiplication (same approach as the Python code). */
function powers(zr: number, zi: number, l: number) {
  const re = new Float64Array(l + 1), im = new Float64Array(l + 1);
  re[0] = 1;
  for (let k = 1; k <= l; k++) {
    re[k] = re[k - 1] * zr - im[k - 1] * zi;
    im[k] = re[k - 1] * zi + im[k - 1] * zr;
  }
  return { re, im };
}
const phase = (p: { re: Float64Array; im: Float64Array }, k: number): [number, number] =>
  k >= 0 ? [p.re[k], p.im[k]] : [p.re[-k], -p.im[-k]];

/** Scratch space for rotateModes so the per-time-step loop does not allocate. */
export class ModeRotator {
  private d: Float64Array[] = [];
  constructor(readonly ellMin: number, readonly ellMax: number) {
    for (let l = 0; l <= ellMax; l++) this.d[l] = l < ellMin ? new Float64Array(0) : new Float64Array((2 * l + 1) ** 2);
    for (let l = ellMin; l <= ellMax; l++) buildTerms(l);
  }

  /**
   * In place: for one time step, replace f[l, n] by  e^{i gamma n} * sum_{m'} f[l, m'] e^{i alpha m'} d^l_{m' n}(beta)
   * for every l, i.e. f_out[n] = sum_{m'} f[m'] D^l_{m', n}(R).  `re`/`im` hold the modes of this time step
   * in standard (l, m) order starting at l = ellMin.
   */
  rotate(re: Float64Array, im: Float64Array, w: number, x: number, y: number, z: number) {
    const { ar, ai, gr, gi, c, s } = eulerPhases(w, x, y, z);
    const maxL = this.ellMax;
    const pa = powers(ar, ai, maxL), pg = powers(gr, gi, maxL);
    let base = 0;
    const tr = new Float64Array(2 * maxL + 1), ti = new Float64Array(2 * maxL + 1);
    for (let l = this.ellMin; l <= maxL; l++) {
      const n = 2 * l + 1;
      const d = this.d[l];
      smallD(l, c, s, d);
      // g[m'] = f[m'] * exp(i alpha m')
      for (let mp = -l; mp <= l; mp++) {
        const [pr, pi] = phase(pa, mp);
        const fr = re[base + mp + l], fi = im[base + mp + l];
        tr[mp + l] = fr * pr - fi * pi;
        ti[mp + l] = fr * pi + fi * pr;
      }
      for (let m = -l; m <= l; m++) {
        let sr = 0, si = 0;
        for (let mp = 0; mp < n; mp++) {
          const dv = d[mp * n + (m + l)];
          sr += tr[mp] * dv;
          si += ti[mp] * dv;
        }
        const [qr, qi] = phase(pg, m);
        re[base + m + l] = sr * qr - si * qi;
        im[base + m + l] = sr * qi + si * qr;
      }
      base += n;
    }
  }
}
