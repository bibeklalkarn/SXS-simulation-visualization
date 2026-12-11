"""Build public/data/catalog-index.json (compact, column-oriented) from the SXS catalog."""
import json, pathlib
import numpy as np
import sxs

COLS = {
    "q": lambda d: d["reference_mass_ratio"],
    "chiEff": lambda d: d["reference_chi_eff"],
    "chi1": lambda d: d["reference_chi1_perp"],   # in-plane spin magnitudes -> precession
    "chi2": lambda d: d["reference_chi2_perp"],
    "e": lambda d: d["reference_eccentricity"],
    "orbits": lambda d: d["number_of_orbits"],
    "mf": lambda d: d["remnant_mass"],
    "chif": lambda d: np.linalg.norm(np.stack(d["remnant_dimensionless_spin"].map(np.asarray).to_list()), axis=1),
}

NEEDED = ("Horizons.h5", "Strain_N2.h5", "metadata.json")


def file_info(files):
    """-> (CaltechDATA record id, highest Lev having every file the browser pipeline needs, download size in kB).
    Older single-resolution simulations store their files without a "LevN:" prefix; those get lev 0.
    (None, None, None) if a needed file is missing."""
    levs = {}
    for name, f in (files or {}).items():
        lev, sep, base = name.partition(":")
        if not sep:
            lev, base = "Lev0", name
        if lev.startswith("Lev") and lev[3:].isdigit() and base in NEEDED:
            levs.setdefault(int(lev[3:]), {})[base] = f
    ok = [l for l, d in levs.items() if len(d) == len(NEEDED)]
    if not ok:
        return None, None, None
    lev = max(ok)
    d = levs[lev]
    rec = d["Strain_N2.h5"]["link"].split("/records/")[1].split("/")[0]
    kb = round((d["Strain_N2.h5"]["size"] + d["Horizons.h5"]["size"]) / 1e3)
    return rec, lev, kb


def build():
    sims = sxs.load("simulations")
    df = sims.dataframe
    df = df[df.index.str.startswith("SXS:BBH") & df["common_horizon_time"].notna() & ~df["deprecated"].astype(bool)]
    df = df[df["reference_mass_ratio"].notna()]
    out = {"count": len(df), "ids": [i.split(":")[-1] for i in df.index]}
    for k, f in COLS.items():
        v = np.asarray(f(df), dtype=float)
        out[k] = [None if not np.isfinite(x) else round(float(x), 5) for x in v]
    info = [file_info(sims[i].get("files")) for i in df.index]
    out["rec"], out["lev"], out["kb"] = ([x[j] for x in info] for j in range(3))
    out["precessing"] = [bool((a or 0) > 1e-3 or (b or 0) > 1e-3) for a, b in zip(out["chi1"], out["chi2"])]
    return out

if __name__ == "__main__":
    p = pathlib.Path(__file__).parent.parent / "public" / "data"
    p.mkdir(parents=True, exist_ok=True)
    o = build()
    (p / "catalog-index.json").write_text(json.dumps(o, separators=(",", ":")))
    print(o["count"], "sims,", (p / "catalog-index.json").stat().st_size / 1e3, "KB")
