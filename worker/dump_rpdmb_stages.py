"""Dump the stages of the RPDMB decode for one real file, as raw little-endian float64, so the TypeScript
port can be compared stage by stage:  python dump_rpdmb_stages.py <Strain_N2.h5> <outdir>"""
import sys, pathlib, json
import numpy as np
from sxs.waveforms.format_handlers import rotating_paired_diff_multishuffle_bzip2 as rp

h5, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
kw = dict(ignore_validation=True, check_md5=False)
w0 = rp.load(h5, transform_to_inertial=False, convert_from_conjugate_pairs=False, **kw)   # as stored
w1 = rp.load(h5, transform_to_inertial=False, convert_from_conjugate_pairs=True, **kw)    # plain modes, co-rotating
w2 = rp.load(h5, transform_to_inertial=True, convert_from_conjugate_pairs=True, **kw)     # inertial (what sxs.load gives)
n = w0.n_times
def dump(name, a): np.ascontiguousarray(a, dtype="<f8").tofile(out / f"{name}.f64")
dump("t", w0.t)
dump("pairs", w0.ndarray.view(float).reshape(n, -1))            # (n, 2*nModes): re, im interleaved per mode
dump("logframe", w0.log_frame)                                  # (n, 3)
dump("corot", w1.ndarray.view(float).reshape(n, -1))
dump("inertial", w2.ndarray.view(float).reshape(n, -1))
json.dump({"n": int(n), "nModes": int(w0.ndarray.shape[1]), "ellMin": int(w0.ell_min), "ellMax": int(w0.ell_max)}, open(out / "info.json", "w"))
print("dumped", n, "times,", w0.ndarray.shape[1], "modes ->", out)
