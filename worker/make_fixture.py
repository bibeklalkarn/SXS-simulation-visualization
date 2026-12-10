"""Generate the analytic golden fixture: circular orbit, h22 ~ exp(-2i*Omega*t)."""
import json, sys, pathlib
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from contract import channel_names, pack

def build():
    n, dt, om = 400, 0.5, 0.05
    t = np.arange(n) * dt
    modes = [[2, 2]]
    r = 10.0
    d = {c: np.zeros(n) for c in channel_names(modes)}
    d["posA_x"], d["posA_y"] = 0.5 * r * np.cos(om * t), 0.5 * r * np.sin(om * t)
    d["posB_x"], d["posB_y"] = -d["posA_x"], -d["posA_y"]
    d["massA"][:] = 0.5; d["massB"][:] = 0.5
    d["h22_re"], d["h22_im"] = np.cos(2 * om * t), -np.sin(2 * om * t)
    meta = dict(schemaVersion=2, id="SXS:BBH:0000", t0=0.0, dt=dt, numSamples=n, tPeak=150.0,
                tCommonHorizon=149.0, idxCommonHorizon=298, modeSymmetry="planar", modes=modes,
                channels=channel_names(modes), truncatedStart=False, omega=om)
    return pack(meta, d)

if __name__ == "__main__":
    out = pathlib.Path(__file__).parent.parent / "contract" / "fixtures"
    blob, meta = build()
    (out / "circular.bin").write_bytes(blob)
    (out / "circular.meta.json").write_text(json.dumps(meta, indent=2))
    print("wrote", len(blob), "bytes")
