/*
 * Derived from scipy.interpolate.CubicSpline (default 'not-a-knot' boundary conditions), BSD-3-Clause,
 * Copyright (c) 2001-2002 Enthought, Inc. 2003, SciPy Developers. See THIRD_PARTY_NOTICES.md.
 */

/** Cubic Hermite spline through (x, y) with SciPy-compatible not-a-knot end conditions. x strictly increasing, n >= 4. */
export class CubicSpline {
  private s: Float64Array; // slopes at the knots
  private last = 0;
  constructor(readonly x: ArrayLike<number>, readonly y: ArrayLike<number>) {
    const n = x.length;
    if (n < 4) throw new Error("CubicSpline needs at least 4 points");
    const dx = new Float64Array(n - 1), sl = new Float64Array(n - 1);
    for (let i = 0; i < n - 1; i++) {
      dx[i] = x[i + 1] - x[i];
      if (!(dx[i] > 0)) throw new Error("x must be strictly increasing");
      sl[i] = (y[i + 1] - y[i]) / dx[i];
    }
    // tridiagonal system  lo[i] s[i-1] + di[i] s[i] + up[i] s[i+1] = b[i]
    const lo = new Float64Array(n), di = new Float64Array(n), up = new Float64Array(n), b = new Float64Array(n);
    for (let i = 1; i < n - 1; i++) {
      lo[i] = dx[i]; di[i] = 2 * (dx[i - 1] + dx[i]); up[i] = dx[i - 1];
      b[i] = 3 * (dx[i] * sl[i - 1] + dx[i - 1] * sl[i]);
    }
    let d = x[2] - x[0];
    di[0] = dx[1]; up[0] = d;
    b[0] = ((dx[0] + 2 * d) * dx[1] * sl[0] + dx[0] * dx[0] * sl[1]) / d;
    d = x[n - 1] - x[n - 3];
    lo[n - 1] = d; di[n - 1] = dx[n - 3];
    b[n - 1] = (dx[n - 2] * dx[n - 2] * sl[n - 3] + (2 * d + dx[n - 2]) * dx[n - 3] * sl[n - 2]) / d;
    // Thomas algorithm with partial pivoting is unnecessary here; use plain elimination.
    const c = new Float64Array(n), r = new Float64Array(n);
    c[0] = up[0] / di[0]; r[0] = b[0] / di[0];
    for (let i = 1; i < n; i++) {
      const m = di[i] - lo[i] * c[i - 1];
      c[i] = up[i] / m;
      r[i] = (b[i] - lo[i] * r[i - 1]) / m;
    }
    const s = new Float64Array(n);
    s[n - 1] = r[n - 1];
    for (let i = n - 2; i >= 0; i--) s[i] = r[i] - c[i] * s[i + 1];
    this.s = s;
  }

  at(xq: number): number {
    const { x, y, s } = this;
    const n = x.length;
    let i = this.last;
    if (!(xq >= x[i] && xq <= x[i + 1])) {
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (x[mid] <= xq) lo = mid; else hi = mid; }
      i = lo;
      this.last = i;
    }
    const h = x[i + 1] - x[i], t = (xq - x[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * s[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * s[i + 1];
  }
}

/** Resamples y(t) onto tn; outputs 0 outside [lo, hi] (never extrapolates). Mirrors worker/processor.py::_spline. */
export function resample(t: ArrayLike<number>, y: ArrayLike<number>, tn: Float64Array, lo: number, hi: number): Float64Array {
  const out = new Float64Array(tn.length);
  let sp: CubicSpline | null = null;
  for (let i = 0; i < tn.length; i++) {
    if (tn[i] >= lo && tn[i] <= hi) { sp ??= new CubicSpline(t, y); out[i] = sp.at(tn[i]); }
  }
  return out;
}
