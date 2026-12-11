import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseBundle, type BundleMeta } from "../src/lib/sxsLoader";
import { modeChoices, orbitSeries, plotUnits, spinMassSeries, strainSeries, timeAxis } from "../src/lib/plotData";
import { L_SUN_KM, T_SUN } from "../src/lib/physicsUnits";

const fx = (f: string) => readFileSync(new URL(`../contract/fixtures/${f}`, import.meta.url));
const meta = JSON.parse(fx("circular.meta.json").toString()) as BundleMeta & { omega: number };
const bin = fx("circular.bin");
const sim = parseBundle(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const A = Math.sqrt(5 / (64 * Math.PI));

describe("plotData", () => {
  it("time axis is centred on the peak", () => {
    const x = timeAxis(sim);
    expect(x[0]).toBeCloseTo(meta.t0 - meta.tPeak);
    expect(x[sim.n - 1] - x[0]).toBeCloseTo((sim.n - 1) * sim.dt);
  });

  it("strain panel equals the analytic equatorial strain at phi = 0", () => {
    const { hp, hx } = strainSeries(sim, modeChoices(sim)[0]);
    for (const i of [0, 37, 120, 250]) {
      expect(hp[i]).toBeCloseTo(2 * A * Math.cos(2 * meta.omega * (i * sim.dt)), 4);
      expect(hx[i]).toBeCloseTo(0, 4);
    }
  });

  it("offers Total plus each (l,|m|) once", () => {
    expect(modeChoices(sim).map((c) => c.label)).toEqual(["Total", "(2,2)"]);
  });

  it("orbit panel: separation and Omega, with gaps after the common horizon forms", () => {
    const [sep, om] = orbitSeries(sim);
    expect(sep.data[50]).toBeCloseTo(10, 3);
    expect(om.data[50]).toBeCloseTo(meta.omega, 3);
    expect(Number.isNaN(sep.data[sim.abHi + 1])).toBe(true);
  });

  it("spin/mass panel keeps A/B and C on their own domains", () => {
    const s = spinMassSeries(sim);
    const mA = s.find((x) => x.label === "M_A")!.data;
    const mC = s.find((x) => x.label === "M_C")!.data;
    expect(mA[0]).toBeCloseTo(0.5);
    expect(Number.isNaN(mA[sim.cLo])).toBe(true);
    expect(Number.isNaN(mC[0])).toBe(true);
  });
});

describe("plot units (SI toggle)", () => {
  const M = 65;
  it("geometric units leave the data untouched", () => {
    const u = plotUnits(false, M);
    expect([u.t, u.len, u.freq, u.mass, u.strain]).toEqual([1, 1, 1, 1, 1]);
    expect(orbitSeries(sim, u)[0].data[50]).toBeCloseTo(10, 3);
  });
  it("separation in km, frequency in Hz, masses in solar masses, time in ms", () => {
    const u = plotUnits(true, M);
    const [sep, f] = orbitSeries(sim, u);
    expect(sep.data[50]).toBeCloseTo(10 * L_SUN_KM * M, 3);
    expect(f.data[50]).toBeCloseTo(meta.omega / (2 * Math.PI * T_SUN * M), 1);
    expect(sep.label).toContain("km");
    expect(spinMassSeries(sim, u).find((s) => s.label.startsWith("M_A"))!.data[0]).toBeCloseTo(0.5 * M, 6);
    expect(timeAxis(sim, u)[1] - timeAxis(sim, u)[0]).toBeCloseTo(sim.dt * T_SUN * M * 1e3, 9);
  });
  it("spin magnitudes are dimensionless and unchanged; gaps stay gaps", () => {
    const g = spinMassSeries(sim), s = spinMassSeries(sim, plotUnits(true, M));
    expect(s.find((x) => x.label === "χ_A,z")!.data[10]).toBe(g.find((x) => x.label === "χ_A,z")!.data[10]);
    expect(Number.isNaN(s.find((x) => x.label.startsWith("M_A"))!.data[sim.cLo])).toBe(true);
  });
  it("strain at 100 Mpc for a 65 Msun binary is ~1e-21 scale (GW150914 ballpark)", () => {
    const u = plotUnits(true, M);
    // r h / M ~ 0.3 at merger  ->  h ~ 0.3 * (G M / c^2) / D
    const hPeak = 0.3 * u.strain * 1e-21;
    expect(hPeak).toBeGreaterThan(1e-22);
    expect(hPeak).toBeLessThan(1e-20);
  });
});
