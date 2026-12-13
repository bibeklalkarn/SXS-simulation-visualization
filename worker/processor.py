"""SXS simulation -> browser bundle (schema v2). See master_plan.md §3 and §4.4."""
import json, pathlib, sys
import numpy as np
from scipy.interpolate import CubicSpline

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from contract import channel_names, pack

DT = 0.5
WINDOW = 6000.0          # max inspiral (M) kept before the waveform peak
MAX_SAMPLES = 12800
PRECESSION_CHI_PERP = 1e-3
# Planar (equatorially symmetric) sims store m>0 only; h_{l,-m} = (-1)^l conj(h_lm) is rebuilt at render time, so these
# 8 stored modes act as 16. More modes = more faithful out-of-plane (3D) radiation pattern.
MODES_PLANAR = [(2, 2), (2, 1), (3, 3), (3, 2), (4, 4), (4, 3), (5, 5), (3, 1)]
# Precessing sims need both signs of m stored; the 8-slot GPU limit and the 2 MB bundle budget keep this at 4 (l,|m|) pairs.
MODES_FULL = [(l, s * m) for l, m in [(2, 2), (2, 1), (3, 3), (4, 4)] for s in (1, -1)]


def _arr(ts):
    return np.asarray(ts, dtype=float)


def _spline(t, y, tn, lo, hi):
    """Cubic-resample y(t) onto tn; zeros outside [lo, hi] (never extrapolate)."""
    out = np.zeros((len(tn),) + y.shape[1:], dtype=y.dtype)
    ok = (tn >= lo) & (tn <= hi)
    out[ok] = CubicSpline(t, y, axis=0)(tn[ok])
    return out


def process(sim_id, sim=None):
    import sxs
    sim = sim or sxs.load(sim_id)
    md, H, h = sim.metadata, sim.horizons, sim.h
    tCH = float(md["common_horizon_time"])
    tRelax = float(md["relaxation_time"])

    # --- peak of the waveform and sampling window
    mode_pairs = [(l, m) for l in range(2, 5) for m in range(-l, l + 1)]
    power = sum(np.abs(h.data[:, h.index(l, m)]) ** 2 for l, m in mode_pairs)
    tPeak = float(h.t[np.argmax(power)])
    tEnd = min(float(h.t[-1]), float(H.C.time[-1]))
    # keep the whole post-peak tail; shrink the pre-peak window if both together would exceed the sample cap
    window = min(WINDOW, (MAX_SAMPLES - 3) * DT - max(tEnd - tPeak, 0.0))
    start = max(tRelax, tPeak - window)
    truncated = tPeak - window > tRelax
    t0 = float(np.ceil(start / DT) * DT)
    n = int(np.floor((tEnd - t0) / DT)) + 1
    assert n <= MAX_SAMPLES, f"{n} samples exceeds cap"
    t = t0 + DT * np.arange(n)

    tA, tB, tC = _arr(H.A.time), _arr(H.B.time), _arr(H.C.time)
    pa, pb, pc = (_arr(x.coord_center_inertial) for x in (H.A, H.B, H.C))
    ma, mb, mc = (_arr(x.christodoulou_mass) for x in (H.A, H.B, H.C))
    xa, xb, xc = (_arr(x.chi_inertial) for x in (H.A, H.B, H.C))

    # --- units: total initial Christodoulou mass
    M = ma[0] + mb[0]

    # --- centre-of-mass drift: linear fit over the pre-merger window, removed everywhere
    sel = (tA >= t0) & (tA < tCH)
    com = (pa[sel] * ma[sel, None] + pb[sel] * mb[sel, None]) / (ma[sel] + mb[sel])[:, None]
    tt = tA[sel]
    coef = np.array([np.polyfit(tt, com[:, k], 1) for k in range(3)])  # (3,2)
    drift = lambda tq: np.stack([coef[k, 0] * tq + coef[k, 1] for k in range(3)], axis=-1)

    # --- planar vs precessing
    chi_perp = max(np.hypot(xa[sel, 0], xa[sel, 1]).max(), np.hypot(xb[sel, 0], xb[sel, 1]).max())
    planar = chi_perp < PRECESSION_CHI_PERP
    modes = MODES_PLANAR if planar else MODES_FULL

    idxCH = int(np.searchsorted(t, tCH))
    idxCH = min(idxCH, n)
    d = {}
    for name, (tq, p, m, x) in {"A": (tA, pa, ma, xa), "B": (tB, pb, mb, xb), "C": (tC, pc, mc, xc)}.items():
        lo, hi = (t[0], tCH) if name != "C" else (tCH, t[-1])
        # horizons are valid on their own domain; A/B stop at common-horizon formation
        lo, hi = max(lo, tq[0]), min(hi, tq[-1])
        P = _spline(tq, p - drift(tq), t, lo, hi) / M
        for k, a in enumerate("xyz"):
            d[f"pos{name}_{a}"] = P[:, k]
        d[f"mass{name}"] = _spline(tq, m, t, lo, hi) / M
        X = _spline(tq, x, t, lo, hi)
        for k, a in enumerate("xyz"):
            d[f"chi{name}_{a}"] = X[:, k]
    # zero A/B at/after idxCH and C before it (domain edges already zero; enforce index rule)
    for k in list(d):
        if k.endswith(("A_x", "A_y", "A_z")) or k in ("massA", "massB") or "B_" in k:
            d[k][idxCH:] = 0.0
        if "C_" in k or k == "massC":
            d[k][:idxCH] = 0.0

    # --- waveform modes (resampled; unit-free h = r*h/M already)
    for (l, m) in modes:
        y = h.data[:, h.index(l, m)]
        z = _spline(_arr(h.t), y, t, h.t[0], h.t[-1])
        s = f"{l}{'m' if m < 0 else ''}{abs(m)}"
        d[f"h{s}_re"], d[f"h{s}_im"] = z.real, z.imag

    meta = dict(
        schemaVersion=2, id=sim_id, sxsVersion=str(getattr(sim, "version", "")),
        units="geometric, total initial Christodoulou mass M = 1",
        t0=t0, dt=DT, numSamples=n, truncatedStart=bool(truncated),
        tRelax=tRelax, tPeak=tPeak, tCommonHorizon=tCH, idxCommonHorizon=idxCH,
        peakMinusCommonHorizon=tPeak - tCH,
        referenceMassRatio=float(md["reference_mass_ratio"]),
        referenceEccentricity=float(md["reference_eccentricity"]),
        remnantMass=float(md["remnant_mass"]),
        remnantSpin=[float(v) for v in md["remnant_dimensionless_spin"]],
        remnantKick=[float(v) for v in md.get("remnant_velocity", [0, 0, 0])],
        massScale=float(M), maxChiPerp=float(chi_perp),
        modeSymmetry="planar" if planar else "full",
        modes=[list(x) for x in modes], channels=channel_names(modes),
        license="CC-BY-4.0", citation="SXS Collaboration, https://data.black-holes.org",
    )
    return pack(meta, d)


def write(sim_id, outdir):
    blob, meta = process(sim_id)
    out = pathlib.Path(outdir); out.mkdir(parents=True, exist_ok=True)
    key = sim_id.replace(":", "_")
    (out / f"{key}.bin").write_bytes(blob)               # bin first, meta last
    (out / f"{key}.meta.json").write_text(json.dumps(meta, indent=1))
    return meta


if __name__ == "__main__":
    m = write(sys.argv[1], sys.argv[2])
    print(m["id"], m["numSamples"], "samples", m["modeSymmetry"], m["binBytes"] / 1e6, "MB")
