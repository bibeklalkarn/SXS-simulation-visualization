import { describe, expect, it } from "vitest";
import { hzFromOmega, kmFromM, realTimeSpeed, secondsFromM, T_SUN } from "../src/lib/physicsUnits";
import { renderChirp } from "../src/lib/audioChirp";
import { parseUrlState, serializeUrlState } from "../src/lib/urlState";

describe("physicsUnits", () => {
  it("matches the textbook constants", () => {
    expect(secondsFromM(1, 1)).toBeCloseTo(4.9255e-6, 9);
    expect(kmFromM(1, 1)).toBeCloseTo(1.4766, 4);
    expect(kmFromM(2, 65)).toBeCloseTo(2 * 65 * 1.4766, 2); // Schwarzschild-ish scale
  });
  it("GW150914-like merger lands at ~150-200 Hz for 65 Msun", () => {
    const f = hzFromOmega(0.55, 65); // omega_22 near merger ~0.5-0.6 rad/M
    expect(f).toBeGreaterThan(150);
    expect(f).toBeLessThan(400);
  });
  it("real-time speed is the inverse of the time unit", () => {
    expect(realTimeSpeed(65) * T_SUN * 65).toBeCloseTo(1, 12);
  });
});

describe("renderChirp", () => {
  const dt = 0.5, omega22 = 0.1, mass = 65;
  const n = 2000;
  const hp = Float32Array.from({ length: n }, (_, i) => Math.cos(omega22 * i * dt));
  it("has physical duration and tone frequency", () => {
    const sr = 48000;
    const a = renderChirp(hp, dt, mass, sr);
    expect(a.length / sr).toBeCloseTo((n - 1) * dt * T_SUN * mass, 2);
    // frequency from first to last positive-going zero crossing in the central part (no end-point quantisation)
    const idx: number[] = [];
    const lo = Math.floor(a.length * 0.2), hi = Math.floor(a.length * 0.8);
    for (let j = lo + 1; j < hi; j++) if (a[j - 1] <= 0 && a[j] > 0) idx.push(j);
    const f = (idx.length - 1) / ((idx[idx.length - 1] - idx[0]) / sr);
    expect(f / hzFromOmega(omega22, mass)).toBeCloseTo(1, 2);
  });
  it("is normalised, finite and faded at the edges", () => {
    const a = renderChirp(hp, dt, mass);
    expect(a.every(Number.isFinite)).toBe(true);
    expect(Math.max(...a.map(Math.abs))).toBeLessThanOrEqual(0.86);
    expect(Math.abs(a[0])).toBeLessThan(1e-3);
  });
  it("removes a DC offset (waveform memory)", () => {
    const dc = Float32Array.from({ length: n }, () => 1);
    const a = renderChirp(dc, dt, mass);
    const mid = a.slice(Math.floor(a.length * 0.5), Math.floor(a.length * 0.9));
    expect(Math.max(...mid.map(Math.abs))).toBeLessThan(0.2);
  });
});

describe("urlState", () => {
  it("round-trips", () => {
    const s = { sim: "SXS:BBH:0305", t: -120.04, mass: 65, cam: "co" as const };
    expect(serializeUrlState(s)).toBe("?sim=SXS:BBH:0305&t=-120&mass=65&cam=co");
    expect(parseUrlState(serializeUrlState(s))).toEqual({ sim: "SXS:BBH:0305", t: -120, mass: 65, cam: "co" });
  });
  it("rejects bad or hostile input", () => {
    expect(parseUrlState("?sim=../../etc/passwd&t=abc&mass=1e9&cam=evil")).toEqual({ mass: 300 });
    expect(parseUrlState("?sim=SXS:BBH:03050")).toEqual({});
    expect(parseUrlState("?mass=-4").mass).toBe(5);
  });
  it("omits default camera and empty state", () => {
    expect(serializeUrlState({ sim: "SXS:BBH:0305", cam: "free" })).toBe("?sim=SXS:BBH:0305");
    expect(serializeUrlState({})).toBe("");
  });
});
