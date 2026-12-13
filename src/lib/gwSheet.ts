/** CPU reference + packing helpers for the xy-plane GW sheet (master_plan.md §4.2). */
import type { Sim } from "./sxsLoader";

const fact = (n: number) => { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; };
const binom = (n: number, k: number) => (k < 0 || k > n ? 0 : fact(n) / (fact(k) * fact(n - k)));

/**
 * Real amplitude A_lm(theta) such that  {}_{-2}Y_lm(theta, phi) = A_lm(theta) * exp(i m phi)
 * (Goldberg et al. convention, as used by sxs / spherical_functions; theta from the +z axis).
 * Writing sin^{2l}(t/2) cot^{e}(t/2) = sin^{2l-e} cos^{e} (e = 2r+s-m >= 0 for s = -2) keeps it finite at the poles.
 */
export function ylmAmp(l: number, m: number, theta: number): number {
  const s = -2;
  const pre = Math.sqrt((fact(l + m) * fact(l - m) * (2 * l + 1)) / (4 * Math.PI * fact(l + s) * fact(l - s)));
  const sn = Math.sin(theta / 2), cs = Math.cos(theta / 2);
  let sum = 0;
  for (let r = Math.max(0, m - s); r <= Math.min(l - s, l + m); r++) {
    const e = 2 * r + s - m;
    const sinPow = 2 * l - e;
    // 0^0 = 1 in JS, which is what we want at the poles
    sum += binom(l - s, r) * binom(l + s, r + s - m) * ((l - r - s) % 2 === 0 ? 1 : -1) * Math.pow(sn, sinPow) * Math.pow(cs, e);
  }
  return (m % 2 === 0 ? 1 : -1) * pre * sum;
}

/** {}_{-2}Y_lm on the orbital-plane equator (theta = pi/2). */
export const ylmEquatorial = (l: number, m: number) => ylmAmp(l, m, Math.PI / 2);

export const SHEET_TEX_WIDTH = 4096;
export const MAX_SLOTS = 8;

const modeKey = (l: number, m: number) => `h${l}${m < 0 ? "m" : ""}${Math.abs(m)}`;

/** Per-slot (m, A_pos, A_neg*(-1)^l, active) at polar angle theta. Planar sims reconstruct -m from symmetry. */
export function modeAmps(sim: Sim, theta: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const planar = sim.meta.modeSymmetry === "planar";
  for (const [l, m] of sim.meta.modes) {
    const neg = planar && m > 0 ? ylmAmp(l, -m, theta) * (l % 2 === 0 ? 1 : -1) : 0;
    out.push([m, ylmAmp(l, m, theta), neg, 1]);
  }
  if (out.length > MAX_SLOTS) throw new Error("too many modes for the GW sheet");
  while (out.length < MAX_SLOTS) out.push([0, 0, 0, 0]);
  return out;
}

/** Equatorial (theta = pi/2) slots: the sheet's uniforms. */
export const modeUniforms = (sim: Sim) => modeAmps(sim, Math.PI / 2);

/**
 * Per-vertex angular factors for the 3D wave field: 4 vec4 per vertex, vec4 k = (Ap, An) of slot 2k and of slot 2k+1,
 * with the `active` flag folded in (inactive slots are zero). Rings of equal theta share one evaluation.
 */
export function packAngular(sim: Sim, thetas: ArrayLike<number>): Float32Array[] {
  const out = [0, 1, 2, 3].map(() => new Float32Array(thetas.length * 4));
  const cache = new Map<number, [number, number, number, number][]>();
  for (let v = 0; v < thetas.length; v++) {
    let a = cache.get(thetas[v]);
    if (!a) { a = modeAmps(sim, thetas[v]); cache.set(thetas[v], a); }
    for (let k = 0; k < 4; k++) {
      const p = a[2 * k], q = a[2 * k + 1];
      out[k].set([p[1] * p[3], p[2] * p[3], q[1] * q[3], q[2] * q[3]], 4 * v);
    }
  }
  return out;
}

/** Texture k holds slots (2k, 2k+1) as RGBA = (re1, im1, re2, im2); sample i lives at texel (i % W, i / W). */
export function packSheetTextures(sim: Sim): { data: Float32Array; width: number; rows: number }[] {
  const rows = Math.ceil(sim.n / SHEET_TEX_WIDTH);
  const texs: { data: Float32Array; width: number; rows: number }[] = [];
  for (let k = 0; k < MAX_SLOTS / 2; k++) {
    const data = new Float32Array(SHEET_TEX_WIDTH * rows * 4);
    for (let j = 0; j < 2; j++) {
      const mode = sim.meta.modes[2 * k + j];
      if (!mode) continue;
      const re = sim.ch[`${modeKey(mode[0], mode[1])}_re`], im = sim.ch[`${modeKey(mode[0], mode[1])}_im`];
      for (let i = 0; i < sim.n; i++) { data[4 * i + 2 * j] = re[i]; data[4 * i + 2 * j + 1] = im[i]; }
    }
    texs.push({ data, width: SHEET_TEX_WIDTH, rows });
  }
  return texs;
}

export type Polarization = 0 | 1 | 2; // h+, hx, |h|

/** Contribution of one stored mode h = a + ib to the strain at azimuth phi (negative-m part included if planar). */
export function modeContribution(
  a: number, b: number, [m, Ap, An]: [number, number, number, number], phi: number,
): [number, number] {
  const c = Math.cos(m * phi), sn = Math.sin(m * phi);
  // A_pos * h * e^{i m phi}
  let re = Ap * (a * c - b * sn), im = Ap * (a * sn + b * c);
  if (An !== 0) {
    // A_neg (-1)^l * conj(h) * e^{-i m phi} = (a - ib)(c - i sn)
    re += An * (a * c - b * sn);
    im += An * -(a * sn + b * c);
  }
  return [re, im];
}

/** Strain h = h+ - i hx at retarded time tRet in direction (theta, phi), linear time interpolation. */
export function strainDir(sim: Sim, tRet: number, theta: number, phi: number): [number, number] {
  const f = Math.min(Math.max((tRet - sim.t0) / sim.dt, 0), sim.n - 1);
  const i = Math.min(Math.floor(f), sim.n - 2), u = f - i;
  let hr = 0, hi = 0;
  const uni = modeAmps(sim, theta);
  sim.meta.modes.forEach(([l, m], s) => {
    const key = modeKey(l, m);
    const re = sim.ch[`${key}_re`], im = sim.ch[`${key}_im`];
    const a = re[i] + u * (re[i + 1] - re[i]), b = im[i] + u * (im[i + 1] - im[i]);
    const [cr, ci] = modeContribution(a, b, uni[s], phi);
    hr += cr; hi += ci;
  });
  return [hr, -hi]; // (h+, hx) with h = h+ - i hx
}

/** Equatorial-plane strain (the sheet's observer). */
export const strainAt = (sim: Sim, tRet: number, phi: number) => strainDir(sim, tRet, Math.PI / 2, phi);

export interface SheetParams { amp: number; speed: number; pol: Polarization; inner: number }

const smooth = (a: number, b: number, v: number) => { const s = Math.min(Math.max((v - a) / (b - a), 0), 1); return s * s * (3 - 2 * s); };

/** Wave amplitude at radius r in direction (theta, phi) at simulation time t (CPU reference for the 3D shells). */
export function volumeWave(sim: Sim, t: number, r: number, theta: number, phi: number, p: SheetParams): number {
  const tRet = t - r / p.speed;
  if (tRet < sim.t0) return 0;
  const [hp, hx] = strainDir(sim, tRet, theta, phi);
  const val = p.pol === 0 ? hp : p.pol === 1 ? hx : Math.hypot(hp, hx);
  return p.amp * val * smooth(sim.t0, sim.t0 + 60, tRet) * (smooth(p.inner * 0.5, p.inner * 1.5, r) / Math.max(r, p.inner));
}

/** Wave part of the sheet height at (x, y) at simulation time t (no gravity wells). */
export function sheetWave(sim: Sim, t: number, x: number, y: number, p: SheetParams): number {
  return volumeWave(sim, t, Math.hypot(x, y), Math.PI / 2, Math.atan2(y, x), p);
}
