/** CPU reference + packing helpers for the xy-plane GW sheet (master_plan.md §4.2). */
import type { Sim } from "./sxsLoader";

const fact = (n: number) => { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; };
const binom = (n: number, k: number) => (k < 0 || k > n ? 0 : fact(n) / (fact(k) * fact(n - k)));

/**
 * Real amplitude A_lm such that  {}_{-2}Y_lm(pi/2, phi) = A_lm * exp(i m phi)
 * (Goldberg et al. convention, as used by sxs / spherical_functions).
 * At theta = pi/2: sin^{2l}(theta/2) = 2^-l and cot(theta/2) = 1.
 */
export function ylmEquatorial(l: number, m: number): number {
  const s = -2;
  const pre = Math.sqrt((fact(l + m) * fact(l - m) * (2 * l + 1)) / (4 * Math.PI * fact(l + s) * fact(l - s)));
  let sum = 0;
  for (let r = Math.max(0, m - s); r <= Math.min(l - s, l + m); r++) {
    sum += binom(l - s, r) * binom(l + s, r + s - m) * ((l - r - s) % 2 === 0 ? 1 : -1);
  }
  return (m % 2 === 0 ? 1 : -1) * pre * Math.pow(2, -l) * sum;
}

export const SHEET_TEX_WIDTH = 4096;
export const MAX_SLOTS = 8;

const modeKey = (l: number, m: number) => `h${l}${m < 0 ? "m" : ""}${Math.abs(m)}`;

/** Per-slot uniform (m, A_pos, A_neg*(-1)^l, active). Planar sims reconstruct -m from symmetry. */
export function modeUniforms(sim: Sim): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const planar = sim.meta.modeSymmetry === "planar";
  for (const [l, m] of sim.meta.modes) {
    const neg = planar && m > 0 ? ylmEquatorial(l, -m) * (l % 2 === 0 ? 1 : -1) : 0;
    out.push([m, ylmEquatorial(l, m), neg, 1]);
  }
  if (out.length > MAX_SLOTS) throw new Error("too many modes for the GW sheet");
  while (out.length < MAX_SLOTS) out.push([0, 0, 0, 0]);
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

/** Strain h = h+ - i hx at retarded time tRet and azimuth phi (equatorial plane), linear time interpolation. */
export function strainAt(sim: Sim, tRet: number, phi: number): [number, number] {
  const f = Math.min(Math.max((tRet - sim.t0) / sim.dt, 0), sim.n - 1);
  const i = Math.min(Math.floor(f), sim.n - 2), u = f - i;
  let hr = 0, hi = 0;
  const uni = modeUniforms(sim);
  sim.meta.modes.forEach(([l, m], s) => {
    const key = modeKey(l, m);
    const re = sim.ch[`${key}_re`], im = sim.ch[`${key}_im`];
    const a = re[i] + u * (re[i + 1] - re[i]), b = im[i] + u * (im[i + 1] - im[i]);
    const [cr, ci] = modeContribution(a, b, uni[s], phi);
    hr += cr; hi += ci;
  });
  return [hr, -hi]; // (h+, hx) with h = h+ - i hx
}

export interface SheetParams { amp: number; speed: number; pol: Polarization; inner: number }

/** Wave part of the sheet height at (x, y) at simulation time t (no gravity wells). */
export function sheetWave(sim: Sim, t: number, x: number, y: number, p: SheetParams): number {
  const r = Math.hypot(x, y), phi = Math.atan2(y, x);
  const tRet = t - r / p.speed;
  if (tRet < sim.t0) return 0;
  const ss = (a: number, b: number, v: number) => { const s = Math.min(Math.max((v - a) / (b - a), 0), 1); return s * s * (3 - 2 * s); };
  const [hp, hx] = strainAt(sim, tRet, phi);
  const val = p.pol === 0 ? hp : p.pol === 1 ? hx : Math.hypot(hp, hx);
  return p.amp * val * ss(sim.t0, sim.t0 + 60, tRet) * (ss(p.inner * 0.5, p.inner * 1.5, r) / Math.max(r, p.inner));
}
