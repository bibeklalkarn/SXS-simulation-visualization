import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { wignerD } from "../../src/lib/sxs/wigner";

const fx = JSON.parse(readFileSync(new URL("../../contract/fixtures/wigner.json", import.meta.url), "utf8")) as {
  ell_min: number; ell_max: number;
  cases: { q: number[]; D: Record<string, { re: number[]; im: number[] }> }[];
};

describe("Wigner D vs the `spherical` package", () => {
  fx.cases.forEach((c, i) => {
    it(`rotation #${i} (q = ${c.q.map((v) => v.toFixed(3)).join(", ")})`, () => {
      let worst = 0;
      for (let l = fx.ell_min; l <= fx.ell_max; l++) {
        const got = wignerD(l, c.q[0], c.q[1], c.q[2], c.q[3]);
        const ref = c.D[String(l)];
        ref.re.forEach((v, k) => {
          worst = Math.max(worst, Math.abs(got[2 * k] - v), Math.abs(got[2 * k + 1] - ref.im[k]));
        });
      }
      expect(worst).toBeLessThan(1e-12);
    });
  });
});
