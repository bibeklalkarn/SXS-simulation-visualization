/**
 * End-to-end: real Horizons.h5 + Strain_N2.h5 + metadata.json -> TS bundle, compared with the bundle the Python worker
 * produced (public/data/presets). Skipped unless SXS_E2E_DIR / SXS_E2E_META point at the three real files:
 *   SXS_E2E_DIR=~/.cache/sxs/SXS:BBH:0305v3.0 SXS_E2E_META=<Lev6:metadata.json> npx vitest run tests/sxs/process.local.test.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readHorizons } from "../../src/lib/sxs/horizons";
import { readStrain } from "../../src/lib/sxs/strain";
import { processSim } from "../../src/lib/sxs/process";

const DIR = process.env.SXS_E2E_DIR, META = process.env.SXS_E2E_META;
const ID = process.env.SXS_E2E_ID ?? "SXS:BBH:0305", LEV = process.env.SXS_E2E_LEV ?? "6";
const KEY = ID.replace(/:/g, "_");
const PRE = LEV === "0" ? "" : `Lev${LEV}:`; // single-resolution (older) simulations have no prefix
const REF = process.env.SXS_E2E_REF ?? "public/data/presets";
const enabled = !!DIR && !!META && existsSync(`${DIR}/${PRE}Horizons.h5`) && existsSync(META);
const u8 = (p: string) => new Uint8Array(readFileSync(p));

describe.skipIf(!enabled)(`TS pipeline vs Python worker bundle (${ID})`, () => {
  it("reproduces the preset bundle", async () => {
    const t0 = performance.now();
    const H = await readHorizons(u8(`${DIR}/${PRE}Horizons.h5`));
    const h = await readStrain(u8(`${DIR}/${PRE}Strain_N2.h5`));
    const { bin, meta } = await processSim(ID, "v3.0", JSON.parse(readFileSync(META!, "utf8")), H, h);
    console.log(`pipeline: ${(performance.now() - t0).toFixed(0)} ms`);
    const ref = JSON.parse(readFileSync(`${REF}/${KEY}.meta.json`, "utf8"));
    const rb = readFileSync(`${REF}/${KEY}.bin`);
    const rf = new Float32Array(rb.buffer, rb.byteOffset, rb.byteLength / 4);
    const f = new Float32Array(bin.buffer, bin.byteOffset, bin.byteLength / 4);
    for (const k of ["numSamples", "t0", "dt", "idxCommonHorizon", "modeSymmetry", "truncatedStart"]) expect(meta[k], k).toEqual(ref[k]);
    for (const k of ["tPeak", "tCommonHorizon", "massScale", "referenceMassRatio", "maxChiPerp", "remnantMass"]) expect(meta[k] as number, k).toBeCloseTo(ref[k], 9);
    expect(meta.channels).toEqual(ref.channels);
    expect(f.length).toBe(rf.length);
    const n = ref.numSamples as number;
    (ref.channels as string[]).forEach((c, ci) => {
      let worst = 0, peak = 0;
      for (let i = 0; i < n; i++) { worst = Math.max(worst, Math.abs(f[ci * n + i] - rf[ci * n + i])); peak = Math.max(peak, Math.abs(rf[ci * n + i])); }
      console.log(`${c.padEnd(10)} max|diff| ${worst.toExponential(1)}  (peak ${peak.toExponential(1)})`);
      expect(worst, c).toBeLessThan(2e-6 + 1e-5 * peak);
    });
  }, 60000);
});
