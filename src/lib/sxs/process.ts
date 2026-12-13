/**
 * Port of worker/processor.py: SXS Horizons + Strain + metadata -> browser bundle (schema v2, master_plan.md §3/§4.4).
 */
import { modeView, type WaveformModes } from "./rpdmb";
import type { Horizon, Horizons } from "./horizons";
import { resample } from "./spline";

export const DT = 0.5;
export const WINDOW = 6000;
export const MAX_SAMPLES = 12800;
export const PRECESSION_CHI_PERP = 1e-3;
// Planar sims store m>0 only (h_{l,-m} is rebuilt at render time), so these 8 act as 16 for the 3D radiation pattern.
const MODES_PLANAR: [number, number][] = [[2, 2], [2, 1], [3, 3], [3, 2], [4, 4], [4, 3], [5, 5], [3, 1]];
// Precessing sims need both signs of m: 4 (l,|m|) pairs fit the 8-slot GPU limit and the 2 MB bundle budget.
const MODES_FULL: [number, number][] = ([[2, 2], [2, 1], [3, 3], [4, 4]] as [number, number][]).flatMap(([l, m]) => [[l, m], [l, -m]] as [number, number][]);

export interface SxsMetadata {
  common_horizon_time: number; relaxation_time: number;
  reference_mass1: number; reference_mass2: number; reference_eccentricity: number;
  remnant_mass: number; remnant_dimensionless_spin: number[]; remnant_velocity?: number[];
}

export const channelNames = (modes: [number, number][]) => {
  const ch: string[] = [];
  for (const h of "ABC") for (const a of "xyz") ch.push(`pos${h}_${a}`);
  for (const h of "ABC") ch.push(`mass${h}`);
  for (const h of "ABC") for (const a of "xyz") ch.push(`chi${h}_${a}`);
  for (const [l, m] of modes) { const s = `${l}${m < 0 ? "m" : ""}${Math.abs(m)}`; ch.push(`h${s}_re`, `h${s}_im`); }
  return ch;
};

/** Drops samples whose time does not strictly increase (SciPy would raise; real files should not have any). */
function strictlyIncreasing(h: Horizon): Horizon {
  const t = h.time, keep: number[] = [];
  for (let i = 0; i < t.length; i++) if (i === 0 || t[i] > t[keep[keep.length - 1]]) keep.push(i);
  if (keep.length === t.length) return h;
  const pick = (a: Float64Array, w: number) => { const o = new Float64Array(keep.length * w); keep.forEach((i, j) => { for (let k = 0; k < w; k++) o[j * w + k] = a[i * w + k]; }); return o; };
  return { time: pick(t, 1), christodoulouMass: pick(h.christodoulouMass, 1), coordCenterInertial: pick(h.coordCenterInertial, 3), chiInertial: pick(h.chiInertial, 3) };
}

const comp = (a: Float64Array, k: number) => { const n = a.length / 3, o = new Float64Array(n); for (let i = 0; i < n; i++) o[i] = a[3 * i + k]; return o; };

/** Least-squares line y = a t + b. */
function polyfit1(t: number[], y: number[]) {
  const n = t.length; let st = 0, sy = 0;
  for (let i = 0; i < n; i++) { st += t[i]; sy += y[i]; }
  const mt = st / n, my = sy / n; let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sxx += (t[i] - mt) ** 2; sxy += (t[i] - mt) * (y[i] - my); }
  const a = sxy / sxx; return [a, my - a * mt] as const;
}

export interface Bundle { bin: Uint8Array; meta: Record<string, unknown> }

export async function processSim(id: string, version: string, md: SxsMetadata, H: Horizons, h: WaveformModes): Promise<Bundle> {
  if (!H.A || !H.B || !H.C) throw new Error("Horizons file is missing AhA/AhB/AhC");
  const A = strictlyIncreasing(H.A), B = strictlyIncreasing(H.B), C = strictlyIncreasing(H.C);
  const tCH = md.common_horizon_time, tRelax = md.relaxation_time;

  // peak of the waveform (l = 2..4 power) and sampling window
  const views: { re: Float64Array; im: Float64Array }[] = [];
  for (let l = 2; l <= 4; l++) for (let m = -l; m <= l; m++) views.push(modeView(h, l, m));
  let tPeak = h.t[0], best = -1;
  for (let i = 0; i < h.nTimes; i++) {
    let p = 0;
    for (const v of views) p += v.re[i] * v.re[i] + v.im[i] * v.im[i];
    if (p > best) { best = p; tPeak = h.t[i]; }
  }
  const tEnd = Math.min(h.t[h.nTimes - 1], C.time[C.time.length - 1]);
  // keep the whole post-peak tail; shrink the pre-peak window if both together would exceed the sample cap
  const window = Math.min(WINDOW, (MAX_SAMPLES - 3) * DT - Math.max(tEnd - tPeak, 0));
  const start = Math.max(tRelax, tPeak - window);
  const truncated = tPeak - window > tRelax;
  const t0 = Math.ceil(start / DT) * DT;
  const n = Math.floor((tEnd - t0) / DT) + 1;
  if (n > MAX_SAMPLES) throw new Error(`${n} samples exceeds cap ${MAX_SAMPLES}`);
  const t = new Float64Array(n).map((_, i) => t0 + DT * i);

  const M = A.christodoulouMass[0] + B.christodoulouMass[0];

  // centre-of-mass drift: linear fit over the pre-merger window, removed everywhere
  const sel: number[] = [];
  for (let i = 0; i < A.time.length; i++) if (A.time[i] >= t0 && A.time[i] < tCH) sel.push(i);
  if (sel.length < 2) throw new Error("Too few pre-merger horizon samples for the centre-of-mass fit");
  const tt = sel.map((i) => A.time[i]);
  const coef = [0, 1, 2].map((k) => polyfit1(tt, sel.map((i) =>
    (A.coordCenterInertial[3 * i + k] * A.christodoulouMass[i] + B.coordCenterInertial[3 * i + k] * B.christodoulouMass[i]) /
    (A.christodoulouMass[i] + B.christodoulouMass[i]))));

  let chiPerp = 0;
  for (const i of sel) chiPerp = Math.max(chiPerp, Math.hypot(A.chiInertial[3 * i], A.chiInertial[3 * i + 1]), Math.hypot(B.chiInertial[3 * i], B.chiInertial[3 * i + 1]));
  const planar = chiPerp < PRECESSION_CHI_PERP;
  const modes = planar ? MODES_PLANAR : MODES_FULL;

  let idxCH = 0; while (idxCH < n && t[idxCH] < tCH) idxCH++;
  const d: Record<string, Float64Array> = {};
  const hz = { A, B, C };
  for (const name of ["A", "B", "C"] as const) {
    const q = hz[name];
    let lo = name !== "C" ? t[0] : tCH, hi = name !== "C" ? tCH : t[n - 1];
    lo = Math.max(lo, q.time[0]); hi = Math.min(hi, q.time[q.time.length - 1]);
    for (let k = 0; k < 3; k++) {
      const [a, b] = coef[k];
      const p = comp(q.coordCenterInertial, k).map((v, i) => v - (a * q.time[i] + b));
      d[`pos${name}_${"xyz"[k]}`] = resample(q.time, p, t, lo, hi).map((v) => v / M);
      d[`chi${name}_${"xyz"[k]}`] = resample(q.time, comp(q.chiInertial, k), t, lo, hi);
    }
    d[`mass${name}`] = resample(q.time, q.christodoulouMass, t, lo, hi).map((v) => v / M);
  }
  for (const k of Object.keys(d)) { // same index rule as the Python worker
    if (/A_[xyz]$/.test(k) || k === "massA" || k === "massB" || k.includes("B_")) d[k].fill(0, idxCH);
    if (k.includes("C_") || k === "massC") d[k].fill(0, 0, idxCH);
  }
  for (const [l, m] of modes) {
    const v = modeView(h, l, m), s = `${l}${m < 0 ? "m" : ""}${Math.abs(m)}`;
    d[`h${s}_re`] = resample(h.t, v.re, t, h.t[0], h.t[h.nTimes - 1]);
    d[`h${s}_im`] = resample(h.t, v.im, t, h.t[0], h.t[h.nTimes - 1]);
  }

  const channels = channelNames(modes);
  const f32 = new Float32Array(channels.length * n);
  channels.forEach((c, i) => f32.set(d[c], i * n));
  const bin = new Uint8Array(f32.buffer);
  const sha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bin))).map((x) => x.toString(16).padStart(2, "0")).join("");

  const meta = {
    schemaVersion: 2, id, sxsVersion: version,
    units: "geometric, total initial Christodoulou mass M = 1",
    t0, dt: DT, numSamples: n, truncatedStart: truncated,
    tRelax, tPeak, tCommonHorizon: tCH, idxCommonHorizon: idxCH, peakMinusCommonHorizon: tPeak - tCH,
    referenceMassRatio: md.reference_mass1 / md.reference_mass2,
    referenceEccentricity: md.reference_eccentricity,
    remnantMass: md.remnant_mass, remnantSpin: md.remnant_dimensionless_spin, remnantKick: md.remnant_velocity ?? [0, 0, 0],
    massScale: M, maxChiPerp: chiPerp, modeSymmetry: planar ? "planar" : "full",
    modes, channels, license: "CC-BY-4.0", citation: "SXS Collaboration, https://data.black-holes.org",
    binBytes: bin.length, binSha256: sha,
  };
  return { bin, meta };
}
