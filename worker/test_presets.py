"""Physics checks on processed presets (skipped if a preset has not been generated)."""
import json, pathlib, pytest, numpy as np
from contract import unpack

DIR = pathlib.Path(__file__).parent.parent / "public" / "data" / "presets"
metas = sorted(DIR.glob("*.meta.json"))

@pytest.mark.parametrize("mp", metas, ids=[m.name for m in metas])
def test_preset(mp):
    meta = json.loads(mp.read_text())
    d = unpack(meta, mp.with_name(mp.name.replace(".meta.json", ".bin")).read_bytes())
    n, dt, i = meta["numSamples"], meta["dt"], meta["idxCommonHorizon"]
    t = meta["t0"] + dt * np.arange(n)
    assert all(np.isfinite(v).all() for v in d.values())
    # f_GW = 2 f_orb over the middle of the inspiral
    lo, hi = int(0.3 * i), int(0.8 * i)
    ph_gw = np.unwrap(np.arctan2(d["h22_im"], d["h22_re"]))
    f_gw = -np.gradient(ph_gw, t)[lo:hi]
    rx, ry = d["posA_x"] - d["posB_x"], d["posA_y"] - d["posB_y"]
    f_orb = np.gradient(np.unwrap(np.arctan2(ry, rx)), t)[lo:hi]
    assert np.median(np.abs(f_gw / f_orb)) == pytest.approx(2, rel=0.02)
    # binary is centred, masses positive, remnant lighter than the initial binary
    assert d["massA"][0] > 0 and d["massB"][0] > 0 and d["massC"][i] > 0
    assert d["massA"][0] + d["massB"][0] == pytest.approx(1.0, abs=1e-3)
    assert meta["remnantMass"] < 1.0
    # horizon validity rule
    assert not d["massC"][:i].any() and not d["massA"][i:].any()
    # peak strain close to common horizon formation
    assert abs(meta["peakMinusCommonHorizon"]) < 30
    # remnant spin in the last C sample matches the catalog value
    assert d["chiC_z"][-1] == pytest.approx(meta["remnantSpin"][2], abs=2e-3)


def test_manifest_matches_bundles_and_labels():
    manifest = json.loads((DIR / "presets.json").read_text())
    ids = {m["id"] for m in manifest}
    have = {json.loads(p.read_text())["id"] for p in metas}
    assert ids == have, f"manifest/bundle mismatch: {ids ^ have}"
    for m in manifest:
        if "non-spinning" in m["label"].lower():
            meta = json.loads((DIR / (m["id"].replace(":", "_") + ".meta.json")).read_text())
            d = unpack(meta, (DIR / (m["id"].replace(":", "_") + ".bin")).read_bytes())
            for h in "AB":
                chi = np.sqrt(sum(d[f"chi{h}_{a}"][0] ** 2 for a in "xyz"))
                assert chi < 0.01, f"{m['id']} is labelled non-spinning but |chi_{h}| = {chi:.3f}"
