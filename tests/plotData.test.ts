import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseBundle, type BundleMeta } from "../src/lib/sxsLoader";
import { modeChoices, orbitSeries, spinMassSeries, strainSeries, timeAxis } from "../src/lib/plotData";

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
