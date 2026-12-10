import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CubicSpline } from "../../src/lib/sxs/spline";

const cases = JSON.parse(readFileSync(new URL("../../contract/fixtures/spline.json", import.meta.url), "utf8")) as
  { x: number[]; y: number[]; xq: number[]; v: number[] }[];

describe("CubicSpline (not-a-knot) vs SciPy", () => {
  cases.forEach((c, i) => it(`case ${i} (n=${c.x.length})`, () => {
    const sp = new CubicSpline(c.x, c.y);
    c.xq.forEach((q, k) => expect(Math.abs(sp.at(q) - c.v[k])).toBeLessThan(1e-10));
  }));
});
