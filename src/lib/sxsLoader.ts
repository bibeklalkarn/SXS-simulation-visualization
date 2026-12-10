/** Parser + O(1) interpolated sampler for SXS bundles (schema v2, see master_plan.md §3). */

export interface BundleMeta {
  schemaVersion: 2;
  id: string;
  t0: number;
  dt: number;
  numSamples: number;
  tRelax: number;
  tPeak: number;
  tCommonHorizon: number;
  idxCommonHorizon: number;
  peakMinusCommonHorizon?: number;
  truncatedStart?: boolean;
  referenceMassRatio?: number;
  referenceEccentricity?: number;
  remnantMass?: number;
  remnantSpin?: number[];
  modeSymmetry: "planar" | "full";
  modes: [number, number][];
  channels: string[];
  binBytes?: number;
}

export type BH = 0 | 1 | 2; // A, B, C
const AXES = ["x", "y", "z"] as const;
const NAMES = ["A", "B", "C"] as const;

export interface Sim {
  meta: BundleMeta;
  n: number;
  t0: number;
  dt: number;
  tEnd: number;
  ch: Record<string, Float32Array>;
  pos: Float32Array[][]; // [bh][axis]
  mass: Float32Array[];
  chi: Float32Array[][];
  h22: [Float32Array, Float32Array];
  /** |d(arg h22)/dt| in rad/M (= GW angular frequency), precomputed. */
  omegaGW: Float32Array;
  abHi: number; // last valid index of A/B horizons
  cLo: number; // first valid index of C horizon
}

export interface Sample {
  t: number;
  merged: boolean;
  /** 0..1 visibility of each horizon (cross-fade at merger). */
  fade: [number, number, number];
  pos: Float64Array; // 9
  mass: Float64Array; // 3
  chi: Float64Array; // 9
  sep: number;
  omegaGW: number;
  h22re: number;
  h22im: number;
}

export function createSample(): Sample {
  return {
    t: 0, merged: false, fade: [1, 1, 0],
    pos: new Float64Array(9), mass: new Float64Array(3), chi: new Float64Array(9),
    sep: 0, omegaGW: 0, h22re: 0, h22im: 0,
  };
}

export function parseBundle(meta: BundleMeta, buf: ArrayBuffer): Sim {
  if (meta.schemaVersion !== 2) throw new Error(`Unsupported bundle schema ${meta.schemaVersion}`);
  const n = meta.numSamples;
  if (buf.byteLength !== meta.channels.length * n * 4) {
    throw new Error(`Bundle size mismatch: ${buf.byteLength} bytes for ${meta.channels.length}×${n} floats`);
  }
  const ch: Record<string, Float32Array> = {};
  meta.channels.forEach((name, i) => (ch[name] = new Float32Array(buf, i * n * 4, n)));
  const need = (k: string) => {
    if (!ch[k]) throw new Error(`Bundle is missing channel ${k}`);
    return ch[k];
  };
  const pos = NAMES.map((h) => AXES.map((a) => need(`pos${h}_${a}`)));
  const chi = NAMES.map((h) => AXES.map((a) => need(`chi${h}_${a}`)));
  const mass = NAMES.map((h) => need(`mass${h}`));
  const re = need("h22_re"), im = need("h22_im");

  const omegaGW = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(i - 1, 0), b = Math.min(i + 1, n - 1);
    const dre = (re[b] - re[a]) / ((b - a) * meta.dt);
    const dim = (im[b] - im[a]) / ((b - a) * meta.dt);
    const r2 = re[i] * re[i] + im[i] * im[i];
    omegaGW[i] = r2 > 1e-20 ? Math.abs((re[i] * dim - im[i] * dre) / r2) : 0;
  }
  const idx = Math.min(Math.max(meta.idxCommonHorizon, 0), n);
  return {
    meta, n, t0: meta.t0, dt: meta.dt, tEnd: meta.t0 + meta.dt * (n - 1),
    ch, pos, mass, chi, h22: [re, im], omegaGW, abHi: idx - 1, cLo: idx,
  };
}

/** Catmull–Rom cubic through a[lo..hi] at fractional index f (clamped, never reads outside lo..hi). */
export function cubic(a: Float32Array, f: number, lo: number, hi: number): number {
  if (hi < lo) return 0;
  const fc = f < lo ? lo : f > hi ? hi : f;
  const i = Math.floor(fc);
  const u = fc - i;
  if (u === 0) return a[i];
  const p0 = a[Math.max(i - 1, lo)], p1 = a[i];
  const p2 = a[Math.min(i + 1, hi)], p3 = a[Math.min(i + 2, hi)];
  return p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
}

const smooth = (e0: number, e1: number, x: number) => {
  const s = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return s * s * (3 - 2 * s);
};

/** Fills `out` with the state at simulation time t (no allocation). */
export function sampleAt(sim: Sim, t: number, out: Sample): Sample {
  const { n, abHi, cLo } = sim;
  const tCH = sim.meta.tCommonHorizon;
  const f = (t - sim.t0) / sim.dt;
  out.t = t;
  out.merged = t >= tCH && cLo < n;
  out.fade[0] = out.fade[1] = abHi >= 0 ? 1 - smooth(tCH - 2, tCH, t) : 0;
  out.fade[2] = cLo < n ? smooth(tCH - 1.5, tCH + 2, t) : 0;
  for (let k = 0; k < 3; k++) {
    const lo = k < 2 ? 0 : cLo, hi = k < 2 ? abHi : n - 1;
    for (let a = 0; a < 3; a++) {
      out.pos[3 * k + a] = cubic(sim.pos[k][a], f, lo, hi);
      out.chi[3 * k + a] = cubic(sim.chi[k][a], f, lo, hi);
    }
    out.mass[k] = cubic(sim.mass[k], f, lo, hi);
  }
  const dx = out.pos[0] - out.pos[3], dy = out.pos[1] - out.pos[4], dz = out.pos[2] - out.pos[5];
  out.sep = Math.hypot(dx, dy, dz);
  out.omegaGW = cubic(sim.omegaGW, f, 0, n - 1);
  out.h22re = cubic(sim.h22[0], f, 0, n - 1);
  out.h22im = cubic(sim.h22[1], f, 0, n - 1);
  return out;
}

export const bundleKey = (id: string) => id.replace(/:/g, "_");

export async function loadSim(id: string, signal?: AbortSignal): Promise<Sim> {
  const base = `/data/presets/${bundleKey(id)}`;
  const metaRes = await fetch(`${base}.meta.json`, { signal });
  if (metaRes.ok && (metaRes.headers.get("content-type") ?? "").includes("json")) {
    const meta = (await metaRes.json()) as BundleMeta;
    const binRes = await fetch(`${base}.bin`, { signal });
    if (!binRes.ok) throw new Error(`Bundle for ${id} failed to download (${binRes.status})`);
    return parseBundle(meta, await binRes.arrayBuffer());
  }
  // Not a bundled preset: download from the SXS data host and process it on this device.
  const { loadRemoteBundle } = await import("./sxs/remote");
  const { meta, bin } = await loadRemoteBundle(id, signal);
  return parseBundle(meta as unknown as BundleMeta, bin);
}
