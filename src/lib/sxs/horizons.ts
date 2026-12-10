/** Reader for SXS `Horizons.h5` (format horizons.spec_horizons_h5). See docs/sxs-format.md. */
import { openH5 } from "./h5io";

export interface Horizon {
  time: Float64Array;
  christodoulouMass: Float64Array;
  /** interleaved (x, y, z) per sample */
  coordCenterInertial: Float64Array;
  chiInertial: Float64Array;
}
export type Horizons = Partial<Record<"A" | "B" | "C", Horizon>>;

const col = (v: ArrayLike<number>, ncols: number, c: number) => {
  const n = v.length / ncols, out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = v[i * ncols + c];
  return out;
};
const cols3 = (v: ArrayLike<number>) => {
  const n = v.length / 4, out = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[3 * i + k] = v[i * 4 + 1 + k];
  return out;
};

export async function readHorizons(bytes: Uint8Array): Promise<Horizons> {
  const f = await openH5(bytes);
  try {
    const out: Horizons = {};
    for (const h of ["A", "B", "C"] as const) {
      const dir = `Ah${h}.dir`;
      if (!f.has(dir)) continue;
      out[h] = {
        time: col(f.dataset(`${dir}/ArealMass.dat`).value as ArrayLike<number>, 2, 0),
        christodoulouMass: col(f.dataset(`${dir}/ChristodoulouMass.dat`).value as ArrayLike<number>, 2, 1),
        coordCenterInertial: cols3(f.dataset(`${dir}/CoordCenterInertial.dat`).value as ArrayLike<number>),
        chiInertial: cols3(f.dataset(`${dir}/chiInertial.dat`).value as ArrayLike<number>),
      };
    }
    return out;
  } finally { f.close(); }
}
