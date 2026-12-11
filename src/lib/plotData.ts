/** Series derived from a bundle for the synchronized plots (master_plan.md §4.3). Pure + testable. */
import type { Sim } from "./sxsLoader";
import { modeContribution, modeUniforms } from "./gwSheet";
import { L_SUN_KM, T_SUN } from "./physicsUnits";

/** Distance at which the SI strain is quoted (r·h/M is distance-free; h itself is not). */
export const STRAIN_DISTANCE_MPC = 100;
const KM_PER_MPC = 3.0856775814913673e19;

/** Scale factors + axis labels for the plots in geometric (M) or physical (SI) units for a given total mass. */
export interface PlotUnits {
  si: boolean;
  t: number; tLabel: string;       // multiplies t - t_peak (in M)
  len: number; lenLabel: string;   // multiplies separations (in M)
  freq: number; freqLabel: string; // multiplies Omega (rad/M)
  mass: number; massLabel: string; // multiplies masses (fractions of the total mass M)
  strain: number; strainLabel: string; // multiplies r·h/M
}
export function plotUnits(si: boolean, massSolar: number): PlotUnits {
  if (!si) return { si, t: 1, tLabel: "t − t_peak (M)", len: 1, lenLabel: "M", freq: 1, freqLabel: "rad/M", mass: 1, massLabel: "M", strain: 1, strainLabel: "r·h/M" };
  return {
    si,
    t: T_SUN * massSolar * 1e3, tLabel: "t − t_peak (ms)",
    len: L_SUN_KM * massSolar, lenLabel: "km",
    freq: 1 / (2 * Math.PI * T_SUN * massSolar), freqLabel: "Hz",
    mass: massSolar, massLabel: "M☉",
    strain: ((L_SUN_KM * massSolar) / (STRAIN_DISTANCE_MPC * KM_PER_MPC)) * 1e21, strainLabel: `h @ ${STRAIN_DISTANCE_MPC} Mpc (×10⁻²¹)`,
  };
}
const scaled = (a: Float64Array, k: number) => (k === 1 ? a : a.map((v) => v * k));

export interface Series {
  label: string;
  color: string;
  data: Float64Array; // NaN = gap
  axis: "y" | "y2";
  dash?: boolean;
}

export const timeAxis = (sim: Sim, u?: PlotUnits): Float64Array => {
  const x = new Float64Array(sim.n), k = u?.t ?? 1;
  for (let i = 0; i < sim.n; i++) x[i] = (sim.t0 + i * sim.dt - sim.meta.tPeak) * k;
  return x;
};

/** Mode choices for the strain panel: "total" or a unique (l, |m|) pair. */
export interface ModeChoice { key: string; label: string; l?: number; m?: number }
export function modeChoices(sim: Sim): ModeChoice[] {
  const seen = new Set<string>();
  const out: ModeChoice[] = [{ key: "total", label: "Total" }];
  for (const [l, m] of sim.meta.modes) {
    const k = `${l},${Math.abs(m)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ key: k, label: `(${l},${Math.abs(m)})`, l, m: Math.abs(m) });
  }
  return out;
}

/** h+ and hx at phi = 0 in the orbital plane (the same observer as the GW sheet), r·h/M. */
export function strainSeries(sim: Sim, choice: ModeChoice): { hp: Float64Array; hx: Float64Array } {
  const uni = modeUniforms(sim);
  const hp = new Float64Array(sim.n), hx = new Float64Array(sim.n);
  sim.meta.modes.forEach(([l, m], s) => {
    if (choice.l !== undefined && !(l === choice.l && Math.abs(m) === choice.m)) return;
    const key = `h${l}${m < 0 ? "m" : ""}${Math.abs(m)}`;
    const re = sim.ch[`${key}_re`], im = sim.ch[`${key}_im`];
    for (let i = 0; i < sim.n; i++) {
      const [cr, ci] = modeContribution(re[i], im[i], uni[s], 0);
      hp[i] += cr;
      hx[i] -= ci; // h = h+ - i hx
    }
  });
  return { hp, hx };
}

export function orbitSeries(sim: Sim, u: PlotUnits = plotUnits(false, 1)): Series[] {
  const n = sim.n, hi = sim.abHi;
  const sep = new Float64Array(n).fill(NaN), om = new Float64Array(n).fill(NaN);
  const [px, py, pz] = [0, 1, 2].map((a) => (i: number) => sim.pos[0][a][i] - sim.pos[1][a][i]);
  for (let i = 0; i <= hi; i++) sep[i] = Math.hypot(px(i), py(i), pz(i));
  for (let i = 0; i <= hi; i++) {
    const a = Math.max(i - 1, 0), b = Math.min(i + 1, hi);
    if (b === a) continue;
    const dt = (b - a) * sim.dt;
    const vx = (px(b) - px(a)) / dt, vy = (py(b) - py(a)) / dt;
    const d2 = px(i) ** 2 + py(i) ** 2;
    om[i] = d2 > 0 ? Math.abs((px(i) * vy - py(i) * vx) / d2) : NaN;
  }
  return [
    { label: `separation d (${u.lenLabel})`, color: "#4dd0ff", data: scaled(sep, u.len), axis: "y" },
    { label: u.si ? "f_orb (Hz)" : "Ω (rad/M, xy)", color: "#ffb347", data: scaled(om, u.freq), axis: "y2" },
  ];
}

export function spinMassSeries(sim: Sim, u: PlotUnits = plotUnits(false, 1)): Series[] {
  const n = sim.n, hi = sim.abHi, lo = sim.cLo;
  const mk = (f: (i: number) => number, from: number, to: number) => {
    const d = new Float64Array(n).fill(NaN);
    for (let i = from; i <= to; i++) d[i] = f(i);
    return d;
  };
  const perp = (k: number) => (i: number) => Math.hypot(sim.chi[k][0][i], sim.chi[k][1][i]);
  return [
    { label: "χ_A,z", color: "#4dd0ff", data: mk((i) => sim.chi[0][2][i], 0, hi), axis: "y" },
    { label: "χ_B,z", color: "#ffb347", data: mk((i) => sim.chi[1][2][i], 0, hi), axis: "y" },
    { label: "|χ_A⊥|", color: "#4dd0ff", data: mk(perp(0), 0, hi), axis: "y", dash: true },
    { label: "|χ_B⊥|", color: "#ffb347", data: mk(perp(1), 0, hi), axis: "y", dash: true },
    { label: "χ_C,z", color: "#ffe9a8", data: mk((i) => sim.chi[2][2][i], lo, n - 1), axis: "y" },
    { label: `M_A${u.si ? " (M☉)" : ""}`, color: "#4dd0ff", data: scaled(mk((i) => sim.mass[0][i], 0, hi), u.mass), axis: "y2", dash: true },
    { label: `M_B${u.si ? " (M☉)" : ""}`, color: "#ffb347", data: scaled(mk((i) => sim.mass[1][i], 0, hi), u.mass), axis: "y2", dash: true },
    { label: `M_C${u.si ? " (M☉)" : ""}`, color: "#ffe9a8", data: scaled(mk((i) => sim.mass[2][i], lo, n - 1), u.mass), axis: "y2", dash: true },
  ];
}

/** Strain panel series with unit-dependent scaling and labels. */
export function strainPanel(sim: Sim, choice: ModeChoice, u: PlotUnits = plotUnits(false, 1)): Series[] {
  const { hp, hx } = strainSeries(sim, choice);
  const lab = u.si ? ["h₊", "h×"] : ["r·h₊ / M", "r·h× / M"];
  return [
    { label: lab[0], color: "#4dd0ff", data: scaled(hp, u.strain), axis: "y" },
    { label: lab[1], color: "#ff5cb8", data: scaled(hx, u.strain), axis: "y" },
  ];
}
