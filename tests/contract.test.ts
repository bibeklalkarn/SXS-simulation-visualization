import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const fx = (f: string) => readFileSync(new URL(`../contract/fixtures/${f}`, import.meta.url));

describe("contract fixture", () => {
  const meta = JSON.parse(fx("circular.meta.json").toString());
  const bin = fx("circular.bin");
  const buf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
  const n: number = meta.numSamples;
  const ch = (name: string) =>
    new Float32Array(buf, meta.channels.indexOf(name) * n * 4, n);

  it("has the declared size", () => {
    expect(bin.byteLength).toBe(meta.channels.length * n * 4);
    expect(meta.binBytes).toBe(bin.byteLength);
  });
  it("decodes SoA channels", () => {
    expect(ch("massA")[0]).toBeCloseTo(0.5);
    expect(ch("h22_re")[0]).toBeCloseTo(1);
    expect(ch("posA_x")[0]).toBeCloseTo(5);
  });
});
