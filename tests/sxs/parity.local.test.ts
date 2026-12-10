/**
 * Stage-by-stage parity of the TypeScript RPDMB decoder against the Python `sxs` package on a REAL file.
 * Skipped unless both env vars are set (the reference arrays are ~17 MB each, so they are not in the repo):
 *
 *   PYTHONPATH=worker/.pydeps python3 worker/dump_rpdmb_stages.py <Strain_N2.h5> <dir>
 *   SXS_PARITY_H5=<Strain_N2.h5> SXS_PARITY_DIR=<dir> npx vitest run tests/sxs/parity.local.test.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import Bunzip from "seek-bzip";
import { decodeRpdmb, toInertialFrame, type RpdmbRaw } from "../../src/lib/sxs/rpdmb";

const H5 = process.env.SXS_PARITY_H5, DIR = process.env.SXS_PARITY_DIR;
const enabled = !!H5 && !!DIR && existsSync(H5) && existsSync(`${DIR}/info.json`);

const f64 = (name: string) => {
  const b = readFileSync(`${DIR}/${name}.f64`);
  return new Float64Array(b.buffer, b.byteOffset, b.byteLength / 8);
};
const maxAbsDiff = (a: Float64Array, b: Float64Array) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

describe.skipIf(!enabled)("RPDMB decode vs Python sxs (real file)", () => {
  let info: { n: number; nModes: number; ellMin: number; ellMax: number };
  let attrs: { nTimes: number; ellMin: number; ellMax: number; shuffleWidths: number[] };
  let blob: Uint8Array;
  let raw: RpdmbRaw;

  beforeAll(async () => {
    const h5wasm = (await import("h5wasm/node")).default;
    await h5wasm.ready;
    info = JSON.parse(readFileSync(`${DIR}/info.json`, "utf8"));
    const file = new h5wasm.File(H5!, "r");
    attrs = {
      nTimes: Number(file.attrs.n_times.value), ellMin: Number(file.attrs.ell_min.value), ellMax: Number(file.attrs.ell_max.value),
      shuffleWidths: Array.from(file.attrs.shuffle_widths.value as ArrayLike<number>),
    };
    blob = (file.get("data") as { value: Uint8Array }).value;
  });

  it("bzip2 + unshuffle + un-XOR + un-diff reproduce Python's arrays exactly (bitwise)", () => {
    const t0 = performance.now();
    raw = decodeRpdmb(Bunzip.decode(blob), attrs);
    console.log(`decode: ${(performance.now() - t0).toFixed(0)} ms for ${attrs.nTimes} times x ${raw.nModes} modes`);
    expect(attrs.nTimes).toBe(info.n);
    expect(raw.nModes).toBe(info.nModes);
    expect(maxAbsDiff(raw.t, f64("t"))).toBe(0);
    const pairs = f64("pairs"), n = attrs.nTimes;
    let worst = 0;
    for (let j = 0; j < 2 * raw.nModes; j++) for (let i = 0; i < n; i++) worst = Math.max(worst, Math.abs(raw.cols[j * n + i] - pairs[i * 2 * raw.nModes + j]));
    expect(worst).toBe(0);
    const lf = f64("logframe");
    let wl = 0;
    for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) wl = Math.max(wl, Math.abs(raw.logFrame[c * n + i] - lf[i * 3 + c]));
    expect(wl).toBe(0);
  });

  const compare = (name: string, got: Float64Array, n: number, nModes: number) => {
    const ref = f64(name);
    let worst = 0, peak = 0;
    for (let j = 0; j < 2 * nModes; j++) for (let i = 0; i < n; i++) {
      const r = ref[i * 2 * nModes + j];
      worst = Math.max(worst, Math.abs(got[j * n + i] - r));
      peak = Math.max(peak, Math.abs(r));
    }
    console.log(`${name}: max |diff| = ${worst.toExponential(2)} (peak |value| = ${peak.toExponential(2)})`);
    return { worst, peak };
  };

  it("conjugate-pair conversion matches", () => {
    const w = toInertialFrame(raw, { rotate: false });
    const { worst, peak } = compare("corot", w.cols, w.nTimes, w.nModes);
    expect(worst / peak).toBeLessThan(1e-13);
  });

  it("rotation to the inertial frame matches", () => {
    const w = toInertialFrame(raw);
    const { worst, peak } = compare("inertial", w.cols, w.nTimes, w.nModes);
    expect(worst / peak).toBeLessThan(1e-11);
  });
});
