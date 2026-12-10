import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createSample, cubic, parseBundle, sampleAt, type BundleMeta } from "../src/lib/sxsLoader";

const fx = (f: string) => readFileSync(new URL(`../contract/fixtures/${f}`, import.meta.url));
const meta = JSON.parse(fx("circular.meta.json").toString()) as BundleMeta & { omega: number };
const bin = fx("circular.bin");
const sim = parseBundle(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

describe("sxsLoader", () => {
  it("rejects a truncated bundle", () => {
    expect(() => parseBundle(meta, new ArrayBuffer(16))).toThrow(/size mismatch/);
  });

  it("reproduces samples exactly and interpolates between them", () => {
    const s = createSample();
    sampleAt(sim, 10, s);
    expect(s.pos[0]).toBeCloseTo(5 * Math.cos(0.05 * 10), 5);
    sampleAt(sim, 10.23, s); // between grid points
    expect(s.pos[0]).toBeCloseTo(5 * Math.cos(0.05 * 10.23), 4);
    expect(s.pos[1]).toBeCloseTo(5 * Math.sin(0.05 * 10.23), 4);
    expect(s.sep).toBeCloseTo(10, 3);
  });

  it("recovers omega_GW = 2*Omega from h22", () => {
    const s = createSample();
    sampleAt(sim, 60.3, s);
    expect(s.omegaGW).toBeCloseTo(2 * meta.omega, 3);
  });

  it("flips from A/B to C at the common-horizon time", () => {
    const s = createSample();
    sampleAt(sim, meta.tCommonHorizon - 10, s);
    expect(s.merged).toBe(false);
    expect(s.fade[0]).toBe(1);
    expect(s.fade[2]).toBe(0);
    sampleAt(sim, meta.tCommonHorizon + 10, s);
    expect(s.merged).toBe(true);
    expect(s.fade[0]).toBe(0);
    expect(s.fade[2]).toBe(1);
  });

  it("never reads outside the valid index range", () => {
    const a = new Float32Array([1, 2, 3, 4, 5, 6]);
    a[0] = 999; // out-of-domain sentinel
    expect(cubic(a, 1.5, 1, 4)).toBeLessThan(10);
    expect(cubic(a, -3, 1, 4)).toBe(2);
    expect(cubic(a, 100, 1, 4)).toBe(5);
  });

  it("clamps to the sampled time range", () => {
    const s = createSample();
    sampleAt(sim, -50, s);
    expect(s.pos[0]).toBeCloseTo(5, 5);
  });
});
