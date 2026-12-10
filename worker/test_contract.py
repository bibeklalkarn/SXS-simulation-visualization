import json, pathlib, numpy as np
from contract import unpack

FX = pathlib.Path(__file__).parent.parent / "contract" / "fixtures"

def test_fixture_roundtrip_and_freq():
    meta = json.loads((FX / "circular.meta.json").read_text())
    d = unpack(meta, (FX / "circular.bin").read_bytes())
    t = meta["t0"] + meta["dt"] * np.arange(meta["numSamples"])
    phase = np.unwrap(np.arctan2(d["h22_im"], d["h22_re"]))
    f_gw = -np.gradient(phase, t).mean()
    pa = np.unwrap(np.arctan2(d["posA_y"], d["posA_x"]))
    f_orb = np.gradient(pa, t).mean()
    assert abs(f_gw / f_orb - 2) < 0.02
