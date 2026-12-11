# SXS data formats and how this project decodes them

Sources: the SXS Python package ([sxs-collaboration/sxs](https://github.com/sxs-collaboration/sxs), MIT), the
[SXS catalog paper](https://arxiv.org/abs/2505.13378), and the CaltechDATA records. Code derived from `sxs`,
`spherical`, `quaternionic` is credited in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

## 1. Where the data lives

Each simulation (e.g. `SXS:BBH:0305`) is one CaltechDATA record (`zggft-s0306`, DOI 10.26138/SXS:BBH:0305v3.0) holding files
per numerical resolution ("Lev3" = coarse … "Lev6" = fine):

| File | What it is | Used here |
|---|---|---|
| `LevN:metadata.json` | parameters: masses, spins, eccentricity, times, remnant properties | yes |
| `LevN:Horizons.h5` | apparent horizons of the two holes (A, B) and the merged hole (C) vs. time | yes |
| `LevN:Strain_N2.h5` (+ `.json` sidecar) | gravitational-wave strain h(t), extrapolated to infinity (order N=2), as spin-weighted spherical-harmonic modes | yes |
| `LevN:ExtraWaveforms.json`, others | extra extrapolation orders, Psi4, CCE waveforms | no |

A download link redirects (HTTP 302) to a signed, 60-second object-store URL. CaltechDATA's own response has no CORS
headers but the object store does, so `/api/sxs-url` only resolves the redirect and the browser downloads directly.
About 87 older single-resolution entries store the same files without the `LevN:` prefix (`Strain_N2.h5`, `Horizons.h5`, `metadata.json`); the catalog index marks them `lev: 0`.

## 2. Horizons.h5 (plain HDF5)

Groups `AhA.dir`, `AhB.dir`, `AhC.dir`; each has `[N, k]` datasets whose first column is coordinate time (code units, G=c=1):
`ArealMass.dat` (t, M_irr), `ChristodoulouMass.dat` (t, M), `CoordCenterInertial.dat` (t, x, y, z),
`chiInertial.dat` (t, χx, χy, χz), `DimensionfulInertialSpin.dat`. A and B end when the common horizon C forms.

## 3. Strain_N2.h5: "rotating paired diff multishuffle bzip2" (RPDMB)

Root attributes: `sxs_format`, `n_times`, `ell_min`, `ell_max` (2..8), `shuffle_widths`. One dataset, `data`: a single byte
blob that is a **bzip2** stream. Decompressed it is three consecutive chunks of little-endian 64-bit words,
each **shuffled** separately:

1. `n_times` words: time `t` (float64 bit patterns, **XOR-differenced**)
2. `n_times × 2·n_modes` doubles: the waveform, column-major, **differenced along time**; modes ordered (ℓ, m = −ℓ…ℓ),
   `n_modes = ℓmax(ℓmax+2) − ℓmin² + 1 = 77`; each mode is (re, im)
3. `n_times × 3` doubles: the vector part of log(frame quaternion), also differenced

Decoding (`src/lib/sxs/rpdmb.ts`, `bitwise.ts`):

* **Unshuffle**: widths such as `(16,4,2,2,2,1×22,4×4)` sum to 64 bits. The file stores, lowest piece first, that piece of
  every word back to back as a bit stream, so similar bits compress together. Unshuffling reads them back.
* **Un-XOR** (time): `out[i] = out[i-1] ^ in[i]` on the 64-bit patterns; **un-diff** (data): `x[i] = x[i-1] − d[i]`.
* **Conjugate pairs**: for m>0 the file stores (f[ℓ,m] + conj f[ℓ,−m])/√2 and for m<0 (f[ℓ,m] − conj f[ℓ,−m])/√2,
  which are smoother in the rotating frame. Inverse: f(ℓ,+m) = (P+M)/√2, f(ℓ,−m) = conj(P−M)/√2.
* **Rotating → inertial frame**: the modes are given in a frame co-rotating with the binary. Each time step is rotated by the inverse
  of `frame = exp(log_frame)` with Wigner D-matrices `D^ℓ_{m'm} = d^ℓ_{m'm}(β) e^{iγm} e^{iαm'}`; the Euler phases
  come algebraically from the quaternion (`wigner.ts`).

Verified bit-for-bit (decode) and to 1e-15 (rotation) against Python on `SXS:BBH:0305`:
`tests/sxs/parity.local.test.ts`; Wigner-D vs `spherical` in `tests/sxs/wigner.test.ts`.

## 4. From files to the app's bundle

`src/lib/sxs/process.ts` (port of `worker/processor.py`): peak of the ℓ=2–4 power → window (≤ 6000 M before the peak, from the
relaxation time) → resample at ΔT = 0.5 M with a not-a-knot cubic spline (`spline.ts`, matches SciPy) → remove the centre-of-mass
drift (linear fit before merger) → A/B valid before the common-horizon time, C after → ±m modes kept only for precessing systems →
pack as float32 channels (schema v2). Output for `SXS:BBH:0305` is identical to the Python worker's (`tests/sxs/process.local.test.ts`).
