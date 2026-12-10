/** Strain_N2.h5 (RPDMB format) -> inertial-frame modes, as `sxs.load(...).h` with drop_times_before=0. */
import Bunzip from "seek-bzip";
import { openH5 } from "./h5io";
import { decodeRpdmb, dropTimesBefore, toInertialFrame, type WaveformModes } from "./rpdmb";

export async function readStrain(bytes: Uint8Array): Promise<WaveformModes> {
  const f = await openH5(bytes);
  try {
    const fmt = f.attr("sxs_format");
    if (fmt !== "rotating_paired_diff_multishuffle_bzip2") throw new Error(`Unsupported strain format: ${String(fmt)}`);
    const attrs = {
      nTimes: Number(f.attr("n_times")), ellMin: Number(f.attr("ell_min")), ellMax: Number(f.attr("ell_max")),
      shuffleWidths: Array.from(f.attr("shuffle_widths") as ArrayLike<number>),
    };
    const blob = f.dataset("data").value as Uint8Array;
    const raw = decodeRpdmb(Bunzip.decode(blob), attrs);
    return dropTimesBefore(toInertialFrame(raw), 0);
  } finally { f.close(); }
}
