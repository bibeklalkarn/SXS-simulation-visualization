import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseBundle, type BundleMeta } from "../src/lib/sxsLoader";
import { sheetWave, strainAt, strainDir, volumeWave, ylmAmp, ylmEquatorial } from "../src/lib/gwSheet";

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

describe("spin-weighted harmonics at general theta", () => {
  const ref = JSON.parse(readFileSync(new URL("./fixtures/ylm_theta.json", import.meta.url), "utf8")) as [number, number, number, number][];
  it("matches the `spherical` package for l = 2..5, all m, five polar angles", () => {
    expect(ref.length).toBe(160);
    for (const [l, m, th, v] of ref) expect(ylmAmp(l, m, th), `l=${l} m=${m} theta=${th}`).toBeCloseTo(v, 9);
  });
  it("is finite at the poles and normalised (integral of |Y|^2 over the sphere = 1)", () => {
    for (const [l, m] of [[2, 2], [2, -2], [3, 1], [5, -5]]) {
      expect(Number.isFinite(ylmAmp(l, m, 0))).toBe(true);
      expect(Number.isFinite(ylmAmp(l, m, Math.PI))).toBe(true);
      let sum = 0; const N = 4000;
      for (let i = 0; i < N; i++) { const th = ((i + 0.5) / N) * Math.PI; sum += ylmAmp(l, m, th) ** 2 * Math.sin(th); }
      expect(sum * (Math.PI / N) * 2 * Math.PI).toBeCloseTo(1, 4);
    }
  });
  it("face-on vs edge-on: (1+cos^2 i)/2 pattern for the m = +-2 pair, (1+cos i)^2 for the single mode", () => {
    expect(ylmAmp(2, 2, 0) / ylmAmp(2, 2, Math.PI / 2)).toBeCloseTo(4, 9);
    const pair = (th: number) => ylmAmp(2, 2, th) + ylmAmp(2, -2, th);
    expect(pair(0) / pair(Math.PI / 2)).toBeCloseTo(2, 9);
    // and only m = 2 survives on the +z pole for spin weight -2
    expect(Math.abs(ylmAmp(2, 1, 0))).toBeLessThan(1e-12);
    expect(Math.abs(ylmAmp(2, -2, 0))).toBeLessThan(1e-12);
  });
});

describe("3D radiation pattern of a circular binary", () => {
  it("h+ ∝ (1+cos^2 i)/2 and hx ∝ cos i: face-on is twice the edge-on h+, hx vanishes in the plane", () => {
    const tRet = 80, phi = 0.4;
    const peakOver = (th: number) => {
      // amplitude of the rotating pattern: max over a full GW cycle of h+ / hx at fixed retarded time shift
      let hp = 0, hx = 0;
      for (let k = 0; k < 64; k++) {
        const [a, b] = strainDir(sim, tRet + (k / 64) * (Math.PI / meta.omega), th, phi);
        hp = Math.max(hp, Math.abs(a)); hx = Math.max(hx, Math.abs(b));
      }
      return [hp, hx];
    };
    const [hpPole, hxPole] = peakOver(0), [hpEq, hxEq] = peakOver(Math.PI / 2), [hp60, hx60] = peakOver(Math.PI / 3);
    expect(hpPole / hpEq).toBeCloseTo(2, 2);
    expect(hxEq).toBeCloseTo(0, 3);
    expect(hxPole / hpPole).toBeCloseTo(1, 2);            // circular polarisation face-on
    expect(hp60 / hpEq).toBeCloseTo((1 + Math.cos(Math.PI / 3) ** 2), 2);
    expect(hx60 / hpEq).toBeCloseTo(2 * Math.cos(Math.PI / 3), 2);
  });
  it("is symmetric under reflection through the orbital plane for planar systems (plus polarisation)", () => {
    const a = strainDir(sim, 90, 0.7, 1.1), b = strainDir(sim, 90, Math.PI - 0.7, 1.1);
    expect(a[0]).toBeCloseTo(b[0], 6);
    expect(a[1]).toBeCloseTo(-b[1], 6); // hx flips sign below the plane
  });
  it("volumeWave on the equator equals the sheet", () => {
    const p = { amp: 3, speed: 1, pol: 0 as const, inner: 10 };
    expect(volumeWave(sim, 120, 35, Math.PI / 2, 0.8, p)).toBeCloseTo(sheetWave(sim, 120, 35 * Math.cos(0.8), 35 * Math.sin(0.8), p), 12);
  });
});
