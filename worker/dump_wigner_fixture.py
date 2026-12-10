"""Reference Wigner-D values from the `spherical` package, for testing the TypeScript port.

Layout per ell: row-major [mp][m] (mp, m = -ell..ell), real and imaginary parts separate.
"""
import json, pathlib
import numpy as np
import quaternionic, spherical

ELL_MIN, ELL_MAX = 2, 8
rng = np.random.default_rng(12345)
qs = [
    [1.0, 0.0, 0.0, 0.0],                       # identity (beta = 0, b = 0)
    [0.0, 1.0, 0.0, 0.0],                       # beta = pi (a = 0)
    [np.cos(0.3), 0.0, 0.0, np.sin(0.3)],       # pure z rotation (b = 0)
    [np.cos(0.4), np.sin(0.4), 0.0, 0.0],       # rotation about x
    [0.2, -0.5, 0.7, 0.4],
]
qs += [list(rng.normal(size=4)) for _ in range(5)]
qs = [list(np.array(q) / np.linalg.norm(q)) for q in qs]

w = spherical.Wigner(ELL_MAX, ell_min=ELL_MIN)
out = []
for q in qs:
    D = w.D(quaternionic.array(q))
    per_ell = {}
    for ell in range(ELL_MIN, ELL_MAX + 1):
        i0 = w.Dindex(ell, -ell, -ell)
        n = (2 * ell + 1) ** 2
        blk = D[i0:i0 + n]
        per_ell[str(ell)] = {"re": [float(x) for x in blk.real], "im": [float(x) for x in blk.imag]}
    out.append({"q": [float(x) for x in q], "D": per_ell})
path = pathlib.Path(__file__).parent.parent / "contract" / "fixtures" / "wigner.json"
path.write_text(json.dumps({"ell_min": ELL_MIN, "ell_max": ELL_MAX, "cases": out}))
print("wrote", path.stat().st_size / 1e3, "KB,", len(out), "rotations")
