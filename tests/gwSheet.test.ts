import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseBundle, type BundleMeta } from "../src/lib/sxsLoader";
import { sheetWave, strainAt, ylmEquatorial } from "../src/lib/gwSheet";

const fx = (f: string) => readFileSync(new URL(`../contract/fixtures/${f}`, import.meta.url));
const meta = JSON.parse(fx("circular.meta.json").toString()) as BundleMeta & { omega: number };
const bin = fx("circular.bin");
const sim = parseBundle(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

describe("spin-weighted harmonics at theta = pi/2", () => {
  it("matches closed forms", () => {
    expect(ylmEquatorial(2, 2)).toBeCloseTo(Math.sqrt(5 / (64 * Math.PI)), 12);
    expect(ylmEquatorial(2, -2)).toBeCloseTo(Math.sqrt(5 / (64 * Math.PI)), 12);
    expect(ylmEquatorial(2, 0)).toBeCloseTo(Math.sqrt(15 / (32 * Math.PI)), 12);
    // Reference values from the `spherical` package (what sxs uses), evaluated at theta = pi/2.
    const ref: [number, number, number][] = [
      [2, 1, 0.315392], [2, -1, 0.315392], [3, 3, -0.228523], [3, -3, 0.228523],
      [4, 4, 0.279882], [4, -4, 0.279882], [3, 2, -0.373176],
    ];
    for (const [l, m, v] of ref) expect(ylmEquatorial(l, m)).toBeCloseTo(v, 5);
  });
});

describe("sheet reference", () => {
  const A = Math.sqrt(5 / (64 * Math.PI));
  it("circular orbit gives h+ = 2A cos(2(phi - Omega t_ret)), hx = 0", () => {
    for (const [tRet, phi] of [[40, 0.3], [75.3, -2.1], [120, 1.7]]) {
      const [hp, hx] = strainAt(sim, tRet, phi);
      expect(hp).toBeCloseTo(2 * A * Math.cos(2 * (phi - meta.omega * tRet)), 3);
      expect(hx).toBeCloseTo(0, 3);
    }
  });

  it("is retarded: the pattern at radius r lags by r/c, and is zero before the data starts", () => {
    const p = { amp: 1, speed: 1, pol: 0 as const, inner: 1e-3 };
    const t = 100, r = 30, phi = 0.9;
    const got = sheetWave(sim, t, r * Math.cos(phi), r * Math.sin(phi), p);
    expect(got * r).toBeCloseTo(2 * A * Math.cos(2 * (phi - meta.omega * (t - r))), 3);
    expect(sheetWave(sim, 10, 50, 0, p)).toBe(0); // t_ret < t0
  });

  it("speed multiplier changes the lag", () => {
    const p1 = { amp: 1, speed: 1, pol: 0 as const, inner: 1e-3 };
    const p2 = { ...p1, speed: 2 };
    const a = sheetWave(sim, 150, 40, 0, p1), b = sheetWave(sim, 150, 40, 0, p2);
    expect(a * 40).toBeCloseTo(2 * A * Math.cos(-2 * meta.omega * (150 - 40)), 3);
    expect(b * 40).toBeCloseTo(2 * A * Math.cos(-2 * meta.omega * (150 - 20)), 3);
  });
});
