# SXS Binary Black Hole 3D Studio — Master Project Plan (Option B: On-Demand ETL) — v2

A real-time, interactive 3D Binary Black Hole (BBH) simulator powered by authentic numerical relativity data from the **SXS (Simulating eXtreme Spacetimes) Gravitational Waveform Catalog** (`https://data.black-holes.org/simulations/index.html`).

This blueprint is engineered for **Claude Code**, hosted on **Vercel**, backed by **GitHub**, and uses **Option B (Live On-Demand Conversion + Edge Blob Caching)** so users can load *any* of the 3,750+ SXS simulations on demand without pre-processing terabytes of HDF5 data upfront.

---

## 0. v2 Review: Decisions & Corrections to v1

v1 was a sound skeleton. An audit against the real SXS data layout, Vercel Blob / Modal behaviour and WebGL limits found the issues below; each is fixed in place in the sections that follow.

| # | Issue in v1 | Severity | Resolution (v2) |
| :-- | :--- | :--- | :--- |
| 1 | Only $m>0$ modes stored. $h_{\ell,-m} = (-1)^\ell \bar h_{\ell m}$ holds **only for planar-symmetric (non-precessing) systems**; evaluating $\sum h_{\ell m}\,{}_{-2}Y_{\ell m}$ off-axis (the $xy$-plane sheet) is wrong for precessing sims (e.g. the "strong precession" preset). | **Physics bug** | Contract stores $\pm m$ for precessing sims (`modeSymmetry: "full"`), $m>0$ only when `"planar"`. Shader reconstructs negative $m$ from symmetry when planar. |
| 2 | Fixed 4,000 uniform samples. A 3,700 $M$ run gives $\Delta t \approx 0.9M$ (marginal at merger); a 20,000 $M$ run gives $5M$ (merger is destroyed). | **Physics/quality bug** | Fixed $\Delta t = 0.5M$, variable `numSamples`, capped by an *inspiral window* (last 6,000 $M$ before peak + ringdown). Size is bounded (~2 MB worst case). |
| 3 | Horizons and waveform have different time origins/frames; v1 just says "peak strain aligns with AhC". Horizons live in the (possibly co-moving) simulation frame, waveform is at null infinity in the CoM-corrected inertial frame, and `AhA/AhB` only exist before and `AhC` only after the common-horizon time. | **Physics bug** | Explicit alignment step (§4.4), use *inertial* horizon quantities only, per-horizon validity ranges in meta (`tCommonHorizon`), no extrapolation of horizons outside their domain. |
| 4 | Worker is sent `blobUploadToken` in the request body **and** holds `BLOB_READ_WRITE_TOKEN` (inconsistent, and leaks a write token on the wire). | Security | Worker uses its own Modal secret only; request body carries just `{simId, jobId}`. |
| 5 | Vercel Blob has no TTL; v1 "lock with 5-min TTL" cannot work as written. Modal `fastapi_endpoint` also has a hard HTTP timeout, so the "async POST" must be fire-and-forget. | Correctness | Lock = JSON blob with `startedAt`; stale after 15 min, checked by the API route. Modal endpoint only calls `process_sim.spawn()` and returns. Failures write `.error.json`. |
| 6 | Any well-formed ID triggers paid compute; no error states (unknown ID, non-BBH, download fail); no abuse control. | Cost/abuse | IDs validated against `catalog-index.json`; per-IP rate limit (Vercel Firewall / Runtime Cache); explicit `failed` state surfaced in UI; global concurrency cap on the worker. |
| 7 | Float `DataTexture` + linear filtering needs `OES_texture_float_linear` (missing on some mobile GPUs); 1D textures are limited to ~4096–16384 texels. | Compat | `NearestFilter` + manual lerp in GLSL; pack samples into a 2D texture (4096-wide rows). WebGL2 only; sheet resolution tier (256² / 128²) by GPU. |
| 8 | Phase order delivered the cloud worker *before* anything visible. | Process | Re-sliced into vertical milestones: playable local preset first, on-demand cloud ETL later (§7). |
| 9 | Preset IDs (0180, 1108, 0165, 1355) were written from memory. | Risk | Presets are **selected by querying the catalog** (`q`, $\chi$, $e$ criteria) in Phase 1, then pinned. Only `SXS:BBH:0305` (GW150914-like) is assumed. |
| 10 | Misc: plan referenced `master_plan.md` (file is `master_plan.md`); no attribution (SXS data is CC-BY-4.0); no tests/perf budgets; audio synthesised live (can't scrub/seek). | Hygiene | Fixed; added §10 testing, §11 non-functional budgets, attribution in UI footer, audio pre-rendered offline in a Web Worker. |

### Scope decisions (confirmed with project owner)
- **Purpose:** portfolio / learning project → keep infrastructure cheap and simple; guardrails against surprise cost are mandatory (§5 step 6, §11).
- **Cloud ETL (Option B) stays in v1** (milestone M5), but only after the preset-only MVP (M0–M4) is demoable, so there is always a working product.
- **Long runs:** crop the early inspiral (last ~6,000 $M$ + ringdown, flagged in meta/UI) instead of an adaptive time grid.

---

## 1. System Architecture (Option B: On-Demand ETL + Edge Cache)

Raw SXS simulations are stored as large HDF5 files (`Horizons.h5` and asymptotic strain `rhOverM_*.h5`) on Zenodo. Browsers cannot efficiently download or parse multi-hundred-megabyte HDF5 files, and Vercel Serverless Functions have strict memory/timeout limits.

**Option B** solves this with a split architecture:
1. **Vercel (Next.js App Router):** Serves the 3D WebGL UI, catalog search, and the `/api/simulation/[id]` orchestrator.
2. **Vercel Blob (Permanent Cache):** Stores compact, browser-ready binary bundles (`~300 KB – 1.5 MB` each). Once any user requests a simulation, it is cached forever at the edge.
3. **Python Conversion Worker (Modal / Cloud Run / Fly.io):** A scale-to-zero Python microservice running the official `sxs` package. On a cache miss, Vercel triggers the worker, which downloads the raw SXS HDF5 files, trims junk radiation, resamples onto a uniform grid, packs the binary bundle, and uploads it directly to Vercel Blob.

```text
┌──────────────────────────────────────────────────────────────────────────┐
│                        USER BROWSER (Next.js + R3F)                      │
│  • 3D WebGL Scene (Three.js + GLSL xy-plane GW Shader + Lensing)         │
│  • Synchronized uPlot Charts (h+, hx, separation, mass, chi)             │
│  • Web Audio API Gravitational Wave Chirp Synthesizer                    │
└───────────────────────────────┬──────────────────────────────────────────┘
                                │ GET /api/simulation/SXS:BBH:0305
                                ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                     VERCEL (Next.js API Routes)                          │
│  1. Check Vercel Blob for `sims/SXS_BBH_0305.bin` + `.meta.json`         │
│  2. CACHE HIT  ──► Return signed/public CDN URL immediately (<50ms)      │
│  3. CACHE MISS ──► Trigger Python Worker (with shared secret)            │
│                    Return `{ status: "processing", jobId }`              │
└──────────────┬───────────────────────────────────────┬───────────────────┘
               │ (Cache Hit: Direct Edge Stream)       │ (Cache Miss: Async POST)
               ▼                                       ▼
┌──────────────────────────────┐        ┌──────────────────────────────────┐
│         VERCEL BLOB          │◄───────│   PYTHON WORKER (Modal/Fly.io)   │
│  • sims/<id>.meta.json       │ Upload │  • `sxs` + `h5py` + `scipy`      │
│  • sims/<id>.bin (Float32)   │        │  • Downloads from SXS/Zenodo     │
│  • catalog-index.json        │        │  • Trims junk radiation          │
└──────────────────────────────┘        │  • Resamples & packs Float32     │
                                        └──────────────────────────────────┘
```

---

## 2. Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend Framework** | Next.js 15+ (App Router), TypeScript, Tailwind CSS | UI, routing, API orchestrator, Vercel deployment |
| **3D Engine & Shaders** | Three.js, React Three Fiber (R3F), Drei, GLSL | 60 FPS black holes, spin vectors, trails, spacetime GW sheet |
| **State Management** | Zustand (with transient `getState()` refs) | Shared simulation clock & parameters without React re-renders |
| **Data Plots** | `uPlot` (Canvas-based) | High-FPS synchronized charts with bi-directional playhead scrubbing |
| **Audio** | Web Audio API | Real-time gravitational-wave chirp synthesis from $h_+(t)$ |
| **Storage / Cache** | Vercel Blob (`@vercel/blob`) | Permanent edge-cached storage for processed `.bin` bundles |
| **Python ETL Worker** | Python 3.11+, FastAPI (or Modal Web Endpoint), `sxs`, `numpy`, `scipy`, `h5py` | On-demand HDF5 ingestion, physics resampling, and binary packing |
| **CI/CD & Hosting** | GitHub + Vercel + Modal (or Fly.io / Cloud Run) | Automated deploys, preview URLs, scale-to-zero Python compute |

---

## 3. Binary Data Contract (`.meta.json` + `.bin`) — schemaVersion 2

The Python worker and TypeScript loader share one strict contract. It is defined once in `contract/schema.json` (JSON Schema) and enforced on both sides by a shared golden fixture (§10).

### A. Metadata File (`SXS_BBH_XXXX.meta.json`)
```json
{
  "schemaVersion": 2,
  "id": "SXS:BBH:0305",
  "sxsVersion": "v2.0",
  "units": "geometric, total initial Christodoulou mass M = 1",
  "t0": 0.0,
  "dt": 0.5,
  "numSamples": 8192,
  "truncatedStart": false,
  "tRelax": 340.0,
  "tPeak": 3625.2,
  "tCommonHorizon": 3618.9,
  "idxCommonHorizon": 7238,
  "referenceMassRatio": 1.221,
  "referenceEccentricity": 0.00012,
  "remnantMass": 0.952,
  "remnantSpin": [0.0, 0.0, 0.692],
  "remnantKick": [0.0001, -0.0002, 0.0],
  "modeSymmetry": "planar",
  "modes": [[2,2],[2,1],[3,3],[4,4]],
  "channels": ["posA_x","...","h44_re","h44_im"],
  "license": "CC-BY-4.0",
  "citation": "SXS Collaboration, https://data.black-holes.org"
}
```
- **Uniform grid:** `t_i = t0 + i·dt`, so there is **no `t` channel** (saves 1 channel and makes GPU lookup O(1)). `t0` is simulation time after junk trimming (`tRelax`).
- **Modes:** `modes` lists $(\ell,m)$ pairs actually stored. If `modeSymmetry == "planar"`, only $m>0$ is stored and $h_{\ell,-m}=(-1)^\ell\,\overline{h_{\ell m}}$ is applied at runtime. If `"full"` (any $|\chi_\perp|$ above threshold, i.e. precessing), both $\pm m$ are stored. Default mode set: $(2,\pm2),(2,\pm1),(3,\pm3),(4,\pm4)$.
- **Horizon validity:** `A`/`B` channels are valid for `i < idxCommonHorizon`; `C` channels for `i ≥ idxCommonHorizon`. Out-of-domain samples are written as `NaN`-free zeros and **must be ignored via the index**, never interpreted.
- **Channel list is the source of truth** for ordering; the loader builds an `offsets` map from `channels`, never hard-codes indices.

### B. Binary Payload (`SXS_BBH_XXXX.bin`)
- **Format:** little-endian IEEE-754 `Float32`, **Structure-of-Arrays** (each channel = contiguous block of `numSamples` floats, offset = `channelIndex × numSamples × 4`).
- **Channels (planar default):** pos A/B/C (9) + mass A/B/C (3) + chi A/B/C (9) + 4 modes × (re, im) (8) = **29** → `29 × 8192 × 4 B ≈ 0.95 MB` raw (~0.5 MB brotli). Precessing (8 modes) = 37 channels ≈ 1.2 MB.
- **Hard cap:** `numSamples ≤ 12,800` (≈ 6,000 $M$ inspiral window + ringdown at $\Delta t = 0.5M$) → worst case ≈ 1.9 MB. Longer runs are cropped at the *start* and flagged `truncatedStart: true` (UI shows a notice).
- **Integrity:** worker writes `.bin` first, then `.meta.json` (meta presence == bundle complete); meta includes `binBytes` and `binSha256`.
- **Why SoA?** Zero-copy views for `uPlot` series and for texture upload: `new Float32Array(buf, offset, numSamples)`.

---


## 4. Physics & Visual Engineering Specification

### 4.1 Black Hole Dynamics (`Horizons.h5`)
- **Units:** Geometric units ($G = c = 1$) normalized to total Christodoulou mass $M = 1$.
- **Junk Radiation Removal:** Discard all data before `relaxation_time`; shift time so $t = 0$ at relaxation (or $t = 0$ at merger, toggleable in UI).
- **Horizons:**
  - Pre-merger ($t < t_{\text{merger}}$): Render `AhA` and `AhB` at `posA(t)` and `posB(t)` with radii scaled to $2M_A(t)$ and $2M_B(t)$.
  - Post-merger ($t \ge t_{\text{merger}}$): Smoothly cross-fade into the common remnant horizon `AhC` at `posC(t)` with a damped ringdown visual pulse.
- **Spin Vectors ($\vec{\chi}$):** Render 3D arrows anchored at each black hole center oriented along `chiA(t)`, `chiB(t)`, and `chiC(t)` with length proportional to $|\vec{\chi}| \in [0, 1]$.

### 4.2 $xy$-Plane Gravitational Wave Spacetime Sheet (GLSL)
- Upload all stored $h_{\ell m}(t)$ (re, im) into a **2D** float `THREE.DataTexture` (4096-wide rows, `NearestFilter`, manual lerp in GLSL; no reliance on `OES_texture_float_linear`). Negative-$m$ modes are reconstructed from symmetry when `modeSymmetry == "planar"`.
- Subdivided plane mesh ($256 \times 256$ vertices) centered on the binary's center of mass.
- **Vertex Shader (`gwSheet.vert.glsl`):**
  1. Compute polar coordinates $(r, \phi)$ of each vertex on the $xy$-plane.
  2. Compute retarded time:
     $$t_{\text{ret}} = t_{\text{sim}} - \frac{r}{v_{\text{wave}}}$$
     where $v_{\text{wave}} = 1$ (speed of light $c=1$, with a user visual-speed multiplier).
  3. Sample $h_{\ell m}(t_{\text{ret}})$ from the `DataTexture`.
  4. Evaluate the equatorial spin-weighted spherical harmonics ${}_{-2}Y_{\ell m}(\pi/2, \phi)$ to obtain the physical spiral wave pattern:
     $$h(t_{\text{ret}}, \phi) = \sum_{\ell, m} h_{\ell m}(t_{\text{ret}}) \, {}_{-2}Y_{\ell m}\!\left(\frac{\pi}{2}, \phi\right)$$
  5. Displace vertex height $z(r, \phi, t)$ by the wave amplitude (with $1/r$ falloff and an inner radial mask) **plus** smooth gravity-well depressions under the instantaneous $(x_A, y_A)$ and $(x_B, y_B)$ black hole coordinates.
- **Fragment Shader (`gwSheet.frag.glsl`):**
  - Renders a crisp glowing coordinate grid, color-mapped by strain polarization ($+h_+$ in cyan, $-h_+$ in magenta/amber), fading smoothly to transparent at the outer radius.

### 4.3 Synchronized Data Plots & Physical Unit Scaling
- **uPlot Panels:**
  1. **Waveform:** $h_+(t)$ and $h_\times(t)$ with mode selector (`(2,2)`, `(3,3)`, `(2,1)`, or Total).
  2. **Orbital Dynamics:** Binary separation $d(t) = |\vec{r}_A - \vec{r}_B|$ and orbital frequency $\Omega(t)$.
  3. **Spins & Masses:** $\chi_{Az}, \chi_{Bz}, |\vec{\chi}_{\perp}|$, and Christodoulou masses.
- **Bi-Directional Scrubbing:** Dragging the vertical playhead on any plot immediately updates `useSimStore.getState().setTime(t)`, seeking the 3D scene and retarded-time GW sheet in real time.
- **Total Mass ($M_\odot$) Scaler:** Converts geometric units to SI units on the fly:
  - Time: $t_{\text{SI}} = t_{\text{geom}} \cdot \frac{G M_\odot}{c^3} \cdot M_{\text{total}} \approx t_{\text{geom}} \cdot 4.9255 \times 10^{-6}\,\text{s} \cdot M_{\text{total}}$
  - Distance: $r_{\text{SI}} = r_{\text{geom}} \cdot \frac{G M_\odot}{c^2} \cdot M_{\text{total}} \approx r_{\text{geom}} \cdot 1.4766\,\text{km} \cdot M_{\text{total}}$
  - Audio Chirp: Scales $h_+(t)$ into audible frequencies (e.g., $30\text{–}500\,\text{Hz}$ for stellar-mass BBHs like GW150914 at $65\,M_\odot$).

---
### 4.4 Time & Frame Alignment (worker responsibility)
1. **Frames:** use only *inertial-frame* horizon quantities (`CoordCenterInertial`, `ChiInertial`, Christodoulou mass). Apply the simulation's CoM correction to positions so the binary's centre of mass is at the origin (matches the CoM-corrected waveform).
2. **Time origin:** horizons and waveform share the simulation clock; the waveform peak lags common-horizon formation by a few $M$ (measured: +7.25 $M$ for `SXS:BBH:0305`), which is physical light-travel delay. **Do not shift** — record `peakMinusCommonHorizon` in meta and let the sheet's retarded-time lookup handle it. CoM drift is removed via a linear fit of the pre-merger mass-weighted centre.
3. **Domains:** `AhA`/`AhB` exist only for $t < t_{\text{CH}}$, `AhC` only for $t \ge t_{\text{CH}}$. Resample each on its own domain; never extrapolate.
4. **Junk & crop:** drop $t < t_{\text{relax}}$; if more than 6,000 $M$ of inspiral remain, crop the *start* so the window is [`tPeak − 6000`, `tPeak + ringdown`] and set `truncatedStart`.
5. **Horizon visuals** use $r = 2M_{\text{Christodoulou}}(t)$ spheres in v1 (coordinate shapes are only approximately spherical); true shapes are post-v1.

---

## 5. Option B On-Demand Workflow (Detailed)

### Request Lifecycle for `GET /api/simulation/[id]`
1. **Validate:** match `^SXS:BBH:\d{4}$` **and** confirm the ID exists in `catalog-index.json` (bundled with the function). Unknown → `404 {status:"unknown"}`. Safe key: `SXS_BBH_0305`.
2. **Preset:** if in `public/data/presets/`, return its static URLs.
3. **Blob check:** `head("sims/SXS_BBH_0305.meta.json")` (meta is written *last*, so its presence means the bundle is complete) → `200 {status:"ready", metaUrl, binUrl}`.
4. **Error check:** `sims/<key>.error.json` exists and is < 10 min old → `200 {status:"failed", reason}` (UI offers retry after cooldown).
5. **Lock check:** `sims/<key>.lock` is a small JSON blob `{jobId, startedAt}` written with `allowOverwrite:false, addRandomSuffix:false`. If present and `now - startedAt < 15 min` → `202 {status:"processing", jobId, stage}`; if stale → treat as dead, take over.
6. **Rate limit & concurrency:** per-IP limit (e.g. 5 new jobs/hour) and global cap (e.g. ≤ 3 concurrent jobs, tracked by counting live locks). Exceeded → `429`.
7. **Trigger:** write the lock, then `POST WORKER_URL/enqueue` with `Authorization: Bearer ${WORKER_SECRET}` and body `{simId, jobId}` **only** (no tokens). The Modal endpoint immediately calls `process_sim.spawn(simId, jobId)` and returns `202` — it never holds the HTTP request open. Return `202 {status:"processing"}`.
8. **Progress:** the worker periodically overwrites the lock with `{stage: "download"|"resample"|"pack"|"upload", pct}` so the UI can show real progress; polling interval 2.5 s, back off to 5 s after 1 min, give up after 15 min.
9. **Completion:** worker uploads `.bin` → `.meta.json`, then deletes the lock. **On any exception** it writes `.error.json` and deletes the lock (`try/finally`).
10. **Client:** on `ready`, stream `.bin` straight from Blob CDN (public, immutable, `cacheControlMaxAge` 1 year; version the key with `schemaVersion` so contract changes invalidate cleanly: `sims/v2/<key>.*`).

> Caveat: Blob overwrites are CDN-cached for up to ~60 s. Lock/progress files are therefore *advisory*; they are read via `head()`/authenticated fetch with cache bypass, and correctness never depends on them (worst case = one duplicate job, which is idempotent).

---


## 6. Repository Structure

```text
sxs-bbh-studio/
├── CLAUDE.md                           # Rules & conventions for Claude Code
├── master_plan.md                      # This master blueprint
├── contract/                           # schema.json + golden fixtures shared by Python & TS
├── worker/                             # Option B Python Microservice (Modal / Fly.io)
│   ├── Dockerfile                      # For Fly.io / Cloud Run (optional if using Modal)
│   ├── modal_app.py                    # Scale-to-zero Modal web endpoint (recommended)
│   ├── processor.py                    # Core SXS HDF5 -> Float32 .bin + .meta.json logic
│   ├── build_catalog_index.py          # Generates compact catalog-index.json
│   └── requirements.txt                # sxs, h5py, numpy, scipy, requests, fastapi
├── public/
│   └── data/
│       ├── catalog-index.json          # Searchable metadata for all 3,750+ SXS BBH sims
│       └── presets/                    # 5-8 iconic simulations pre-bundled for instant load
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx                    # Main 3D Studio + Plot Dock + Catalog Drawer
│   │   └── api/
│   │       └── simulation/[id]/route.ts # Option B orchestrator (Blob cache + Worker trigger)
│   ├── store/
│   │   └── useSimStore.ts              # Zustand store (clock, sim data, camera, overlays)
│   ├── lib/
│   │   ├── sxsLoader.ts                # Binary Float32Array parser + cubic interpolation
│   │   ├── physicsUnits.ts             # Geometric <-> SI unit converter
│   │   └── audioChirp.ts               # Web Audio API strain synthesizer
│   ├── components/
│   │   ├── scene/
│   │   │   ├── SimulationCanvas.tsx    # R3F Canvas, camera rig, post-processing
│   │   │   ├── BlackHolePair.tsx       # AhA, AhB, AhC horizons + 3D spin arrows
│   │   │   ├── OrbitalTrails.tsx       # Dynamic fading 3D trajectory ribbons
│   │   │   ├── SpacetimeSheet.tsx      # xy-plane mesh + DataTexture GW shader
│   │   │   └── shaders/
│   │   │       ├── gwSheet.vert.glsl
│   │   │       └── gwSheet.frag.glsl
│   │   ├── plots/
│   │   │   ├── PlotDock.tsx            # Collapsible bottom/side plot container
│   │   │   └── SyncedUPlot.tsx         # 60 FPS uPlot wrapper with playhead scrubber
│   │   └── ui/
│   │       ├── CatalogBrowser.tsx      # Filterable SXS table + (q vs chi_eff) scatter plot
│   │       ├── PlaybackBar.tsx         # Timeline, play/pause, speed, M_solar slider
│   │       ├── ProcessingBanner.tsx    # Option B live status indicator during on-demand ETL
│   │       └── TelemetryHUD.tsx        # Live t/M, r, v/c, f_GW, M1, M2, chi1, chi2
├── package.json
├── next.config.ts
└── vercel.json
```

---

## 7. Step-by-Step Build Plan for Claude Code (vertical milestones)

Each milestone ends in something runnable and demoable, with its own exit criteria. Do not start the next until the exit criteria pass.

### M0 — Repo, tooling & contract (½ day)
1. `npx create-next-app@latest sxs-bbh-studio --typescript --tailwind --eslint --app --src-dir` (latest stable Next.js; pin React/R3F versions that agree — R3F v9 ↔ React 19). Current folder is **not** a git repo: `git init`, `gh repo create`, link Vercel, add Vercel Blob (adds `BLOB_READ_WRITE_TOKEN`).
2. `CLAUDE.md` rules: no React `setState` in `useFrame` (read `useSimStore.getState()`, mutate refs/uniforms); all arrays follow the SoA contract in `master_plan.md` §3; run `npm run typecheck && npm run lint && npm test && npm run build` before finishing any task; never commit raw HDF5 or tokens.
3. Write `contract/schema.json` + `contract/fixtures/` (tiny synthetic bundle with analytically known values, e.g. circular orbit + $h_{22}\propto e^{-2i\Omega t}$). Both Python and TS tests read it.
- **Exit:** CI (GitHub Actions: typecheck, lint, vitest, pytest) green on an empty app + contract fixture.

### M1 — Python processor + presets (local only) (1–2 days)
- `worker/processor.py`: `sxs.load(id)` → inertial `horizons` (A, B, C: `coord_center_inertial`, `christodoulou_mass`, `chi_inertial`) and `h` (extrapolated, CoM-corrected, **N=2 or highest available**, noting CCE if present).
- Implement §4.4 alignment, junk trim, CoM drift handling, $\Delta t=0.5M$ resampling (`TimeSeries.interpolate`, cubic), inspiral-window cap, planar/full mode detection, packing, checksums.
- `worker/build_catalog_index.py` → `public/data/catalog-index.json` (id, $q$, $\chi_{\text{eff}}$, $\chi_p$, $e$, orbits, remnant mass/spin, `precessing`, `truncated` flag).
- **Select presets from the catalog**, then pin IDs in `presets.json`: GW150914-like (`SXS:BBH:0305`), equal-mass non-spinning, high-$q$, strongly precessing, eccentric, and one aligned-spin. Verify each against catalog metadata before committing.
- **Exit:** pytest passes (round-trip vs fixture; $f_{GW}\approx 2f_{orb}$; mass/spin conservation sanity); 6 presets in `public/data/presets/`, each ≤ 2 MB.

### M2 — Playable 3D scene on presets (2–3 days)
- `sxsLoader.ts` (parse meta, SoA views, O(1) cubic `sampleAt(t)`), `useSimStore`, `BlackHolePair` (Fresnel horizons, spin arrows, AhA+AhB→AhC cross-fade keyed on `idxCommonHorizon`), `OrbitalTrails`, `PlaybackBar`, `TelemetryHUD`, preset picker.
- **Exit:** GW150914-like preset plays/scrubs at 60 FPS (mid-range laptop iGPU), horizons merge exactly at `tCommonHorizon`.

### M3 — Gravitational-wave sheet (GLSL) (2–3 days)
- `SpacetimeSheet` + shaders per §4.2: 2D-packed float texture, manual lerp, retarded-time lookup (zero before `t0` with smooth ramp), equatorial ${}_{-2}Y_{\ell m}(\pi/2,\phi)$ coefficients precomputed in JS as uniforms, gravity wells, `fwidth` grid lines, polarization/amplitude/speed/opacity controls, 256²→128² quality tier.
- **Exit:** physics checks 3–4 in §9 pass visually and numerically (shader result for a sampled vertex == CPU reference computed in a vitest).

### M4 — Synchronized plots (1–2 days)
- `PlotDock` + `SyncedUPlot` (strain with mode selector, separation/$\Omega$, spins/masses), rAF playhead from store, drag-to-scrub, physical-unit toggle.
- **Exit:** scrubbing any plot moves the scene ≤ 1 frame latency; no React re-render per frame (verify with Profiler).

### M5 — On-demand cloud ETL (Option B) (2–3 days)
- `worker/modal_app.py`: `@modal.fastapi_endpoint(method="POST")` `enqueue` (bearer check, `spawn`) + `process_sim` function (own Blob token via Modal secret, progress, `try/finally` cleanup, `.error.json`), image with pinned `sxs`, `numpy`, `scipy`, `h5py`; memory sized to the largest SXS files (start 4 GB; measure).
- `route.ts` per §5; `CatalogBrowser` (filters + $q$–$\chi_{\text{eff}}$ scatter), `ProcessingBanner` with real stages and failure/retry.
- Env: `WORKER_URL`, `WORKER_SECRET` (Vercel), `BLOB_READ_WRITE_TOKEN`, `WORKER_SECRET` (Modal secret).
- **Exit:** an uncached ID → processing → ready in ≲ 3 min cold; second load < 1 s from CDN; killed worker leaves no permanent lock; unknown ID → clean 404.

### M6 — Polish & sharing (2–3 days)
- Camera modes (Inertial, Co-Rotating, Top-Down, Edge-On), $M_\odot$ scaler with SI readouts, **pre-rendered** audio chirp (Web Worker renders `AudioBuffer` at 48 kHz from $h_+$ for the current mass; scrub/seek via buffer offset), URL state (`?sim=&t=&mass=&cam=`), PNG capture, WebM capture (`MediaRecorder` on the canvas), SXS/CC-BY attribution footer, mobile quality tier, accessibility (keyboard playback, reduced-motion default paused, captions for HUD).
- **Exit:** full §9 checklist, §11 budgets met, Lighthouse perf ≥ 80 on desktop.

**Suggested order if time-boxed:** M0 → M1 → M2 → M3 is the "wow" MVP (no cloud at all, static presets). M5 can ship after.

---

## 8. Environment Variables Checklist

Configure these in **Vercel Project Settings** and **Modal Secrets**:

| Variable | Where Needed | Description |
| :--- | :--- | :--- |
| `BLOB_READ_WRITE_TOKEN` | Vercel + Python Worker | Read/write access to Vercel Blob storage |
| `WORKER_URL` | Vercel | Deployed Modal / Fly.io endpoint URL (`https://...modal.run`) |
| `WORKER_SECRET` | Vercel + Python Worker | Shared random 32-byte secret for authenticating worker calls |

---

## 9. Physics Verification Checklist

Validate against **`SXS:BBH:0305`** (and one precessing + one eccentric preset) before v1.0:
- [ ] Junk radiation before `relaxation_time` is trimmed; no visible transient in $h$ or separation at $t_0$.
- [ ] $f_{\text{GW}} \approx 2 f_{\text{orb}}$ during inspiral (automated, tolerance 2%).
- [ ] $|h_{22}|$ peak time `tPeak` lies within a few $M$ of `tCommonHorizon` after alignment (§4.4), and the visual AhA+AhB → AhC transition coincides.
- [ ] Remnant mass/spin in the meta match catalog metadata; $M_A+M_B-M_{\text{remnant}}$ is positive (radiated energy $\approx$ few % of $M$).
- [ ] Outgoing spiral arms propagate at $v_{\text{wave}}$ and reverse cleanly when scrubbing backward; wave is zero for $t_{\text{ret}} < t_0$.
- [ ] Precessing preset: sheet pattern is **not** mirror-symmetric (confirms $\pm m$ modes are used); planar preset: $h_{\ell,-m}$ reconstruction equals stored full-mode result on a test sim.
- [ ] Unit scaler: GW150914-like at $65\,M_\odot$ gives peak $f_{\text{GW}}\approx 150$–$200$ Hz and merger duration ~ tens of ms.
- [ ] Uncached ID → worker → `processing` → `ready` → instant on reload; killed worker → lock expires, retry works; unknown ID → 404.

---

## 10. Testing Strategy
- **Contract tests:** shared golden fixture decoded by both pytest and vitest; any schema change bumps `schemaVersion` and the Blob key prefix.
- **Physics tests (pytest):** circular-orbit analytic fixture ($\Omega$, $f_{GW}=2f_{orb}$), resampling error bound vs. original data, alignment offset, mode-symmetry reconstruction.
- **Shader tests:** CPU reference implementation of the sheet height function in TS; vitest compares it to GPU readback (render-to-target) at sampled vertices.
- **API route tests:** mock Blob + Worker; cover ready / processing / stale lock / failed / unknown / 429.
- **E2E (Playwright):** preset loads, play/scrub, plot-scrub, catalog click → processing banner (worker mocked), URL-state round trip. Visual snapshot of the scene at fixed `t` with software GL.

## 11. Non-Functional Budgets
- **Perf:** 60 FPS desktop iGPU, 30 FPS mobile (128² sheet); ≤ 1 draw-call-heavy pass beyond sheet + horizons; no per-frame allocations in `useFrame`.
- **Payload:** JS ≤ 350 KB gz first load (lazy-load uPlot and the catalog); bundle ≤ 2 MB (brotli ≈ 1 MB).
- **Latency:** cache hit API < 100 ms; cold ETL ≲ 3 min (stage-level progress shown).
- **Cost guardrails:** Modal concurrency cap, per-IP rate limit, Blob storage bound (max 3,700 × ~2 MB ≈ 7 GB worst case; evict none in v1, revisit with LRU if needed).
- **Compliance:** SXS data is CC-BY-4.0 — keep attribution + citation link visible in-app; do not redistribute raw HDF5.

## 12. Implementation Status
- **M0 done:** Next.js 16 / React 19 scaffold, R3F/drei/zustand/uplot/@vercel/blob/vitest installed, `CLAUDE.md`, contract schema + analytic fixture, CI workflow. Typecheck, lint and tests pass.
- **M1 done:** `worker/processor.py` verified on real data; `build_catalog_index.py` (3,754 non-deprecated BBH sims, 278 KB). Presets (selected from the catalog, all pass physics tests): 0305, 0327 (equal-mass non-spinning; 0180 is *deprecated* and cannot be loaded), 1422, 4044 (precessing), 0324 (e≈0.31), 0178. Catalog index excludes deprecated sims.
- Worker dev env: no `python3-venv` on this machine, so deps are installed with `pip --target worker/.pydeps` (gitignored); use `PYTHONPATH=worker/.pydeps`.
- **M2 done:** `sxsLoader` (Catmull–Rom sampler that never reads outside a horizon's valid range), zustand store, `SimDriver` (one clock tick + one sample per frame into a shared `liveSample`), `BlackHolePair` (Fresnel horizons, spin arrows, A+B→C cross-fade, ringdown pulse), `OrbitalTrails`, `PlaybackBar`, `TelemetryHUD`, preset picker. 8 vitest tests; typecheck/lint/build pass; verified in headless Chromium (inspiral, merger, remnant with spin arrow).
- Note: per-frame mutation of Three objects lives in plain module-level functions (the React Compiler lint rejects mutating memoized objects inside `useFrame`).
- Known/minor: HUD ω_GW reads ≈0 late in ringdown once $h_{22}$ has decayed to its memory offset; faint placeholder grid is replaced by the GW sheet in M3.
- **M3 done:** `src/lib/gwSheet.ts` (CPU reference + texture/mode packing; $A_{\ell m}$ at $\theta=\pi/2$ verified against the `spherical` package for 9 modes), shaders in `components/scene/shaders/gwSheet.ts`, `SpacetimeSheet` (polar `RingGeometry` 384×180, 2D float textures with `texelFetch` + manual lerp, retarded-time lookup, near-zone mask, gravity wells), `SheetControls` (amplitude, speed, opacity, wells, polarization). 12 vitest tests pass. Verified in headless Chromium: quadrupole lobes in the inspiral, spiral at merger, outgoing ringdown ring.
- Not yet done from M3's exit criteria: automated GPU-readback-vs-CPU comparison of sheet heights (needs a Playwright test with a debug probe); the 128² low-end quality tier.
- **M4 done:** `lib/plotData.ts` (strain at the sheet's equatorial φ=0 observer with a mode selector, separation, Ω, spins, masses; NaN gaps outside each horizon's domain), `SyncedUPlot` (DOM playhead overlay driven by rAF — no chart redraw per frame — and pointer-capture drag-to-scrub that pauses while dragging and restores after), collapsible `PlotDock`. 17 vitest tests pass; Playwright check: dragging the strain plot moved the scene to −1083 M at 50% and −21.5 M at 93%, no console errors.
- Gotchas: uPlot needs `null` (not `NaN`) for gaps, otherwise a series that *starts* with a gap breaks auto-range. The physical-unit ($M_\odot$) toggle for the plots is deferred to M6 with the unit scaler.
- **M6 done (cloud-independent parts):** camera modes (Inertial / Co-rotating / Top-down / Edge-on; co-rotating rotates the camera by the change in the A→B angle), total-mass scaler with SI readouts (`physicsUnits.ts`), chirp audio (`audioChirp.ts`: pure `renderChirp` → 20 Hz DC-block, fades, normalisation; `ChirpPlayer` kept in sync with the sim clock by `AudioSync`; "Real time" and "1/10 real time" speed options), URL state (`?sim=&t=&mass=&cam=`, validated; `t` only while paused), PNG + WebM capture, keyboard controls (Space, ←/→ ±5 M, Shift ±50 M, Home/End, M), `prefers-reduced-motion` starts paused, low-power tier (coarse pointer / narrow screen: 4× lighter sheet, lower DPR). 26 vitest tests. Browser-verified with Playwright: URL load + write-back, keyboard, SI readouts, valid PNG (~800 KB) and WebM (EBML header) downloads, audio toggle runs the 65 M☉ event in real time, camera modes visually checked, no console errors.
- **Preset correction:** `0327` was labelled "non-spinning" but has equal and opposite spins of 0.8 (χ_eff = 0 hid this), and `1422` carries large anti-aligned spins. Replaced by `0389` (q=1, χ≈5e-5) and `3622` (q=8, χ≈5e-5). `worker/test_presets.py` now fails if a "non-spinning" preset has |χ| > 0.01. Lesson: filter on spin *magnitudes*, not χ_eff.
- Gotchas: browser-capability checks (MediaRecorder) must go through `useSyncExternalStore`, not be read during render (hydration keeps the server's value); headless software-GL renders slowly, so tests must poll the HUD (updated per rendered frame).
- **Remaining / deferred:** **M5** (on-demand cloud ETL — needs a Vercel Blob store and a Modal account); plot panels in SI units; Lighthouse pass; GPU-vs-CPU sheet readback test; Playwright specs committed to the repo (the verification scripts currently live outside it).

## 13. Open Questions (decide before/at M1)
1. ~~Long runs~~ **Decided:** crop early inspiral (see §0). Revisit an adaptive grid only post-v1.
2. **Waveform source:** extrapolated ($N=2$) vs. CCE (higher fidelity, only for a subset). Default: CCE when available, else extrapolated; record in meta.
3. **Horizon rendering:** spheres of radius $2M_{\text{Christodoulou}}$ (simple, v2 default) vs. true apparent-horizon shapes (`AhA.dir` spherical-harmonic coefficients) — an upgrade for post-v1.
4. **Hosting of worker:** Modal (default) vs Fly/Cloud Run if cold-start or image size is a problem.


## Addendum: on-device pipeline (replaces the cloud ETL of M5)

Decided: instead of Vercel Blob + Modal, the browser downloads Horizons/Strain/metadata directly from the SXS data host
(only a redirect lookup runs server-side, `/api/sxs-url`), decodes and converts them in a Web Worker, and caches the
finished ~1 MB bundle in IndexedDB. Implemented in `src/lib/sxs/`; format notes in `docs/sxs-format.md`; parity with the
Python worker verified on SXS:BBH:0305. Catalog browser: `CatalogBrowser`. The 87 older single-resolution sims (no `LevN:` prefix) are supported too (all 3754). TS-vs-Python bundle parity now also verified on precessing (4044), eccentric (0324), 3622, 0389 and 0178 (`tests/sxs/process.local.test.ts`, env-gated). Not supported: CCE waveforms (extrapolated N=2 only).

Plots can be switched between geometric (M) and SI units (ms, km, Hz, M☉; strain quoted at 100 Mpc) with the toggle above the plot dock; the scale follows the total-mass slider.

## Final status (v1 complete)
- **GPU-vs-CPU sheet test:** `?probe=1` registers `window.__probeSheet` (`SheetProbe.tsx`), which runs the real sheet vertex shader into a float render target and compares it with `sheetWave`. Two Playwright specs (planar 0305, precessing 4044; all three polarizations, inspiral → ringdown) agree to 1e-3 of the peak amplitude (float32 noise).
- **Quality tier:** the low-power tier uses a 192×90 sheet (4× fewer vertices than 384×180), which stands in for the plan's 128² tier.
- **Payload:** first-load JS is ~276 KB gzipped (budget 350 KB) after replacing `@react-three/drei` (`Stars`, `OrbitControls`) with three's own `OrbitControls` and a small starfield. h5wasm (~1.1 MB gz) loads only when a non-preset simulation is requested.
- **Not measured:** Lighthouse (no automated run available in the dev environment); run it against the deployed URL.
- **Out of scope (post-v1):** CCE waveforms, true apparent-horizon shapes (§13.3), adaptive grid for long runs.

## Addendum: 3D wave field
- **Data:** SXS `Strain_N2.h5` holds every (l, m) mode up to l = 8, so the full-sky strain is real data: h(t, θ, φ) = Σ h_lm(t) ₋₂Y_lm(θ, φ) (θ from the +z orbital-angular-momentum axis, retarded time t − r/c). Planar sims now store 8 modes with m > 0 — (2,2) (2,1) (3,3) (3,2) (4,4) (4,3) (5,5) (3,1) — and rebuild −m by equatorial symmetry (16 effective modes); precessing sims keep (2,±2) (2,±1) (3,±3) (4,±4). Bundles stay ≤ 1.83 MB; schemaVersion unchanged (only the `modes` list differs), IndexedDB cache key bumped to `|m8`.
- **Render:** `WaveVolume` + `shaders/gwVolume.ts`: instanced concentric spheres (28 shells, r = 12…112 M; 14 in low-power) coloured by h₊/h×/|h| with additive blending, or "lobes" — one sphere of radius 14 M bent by r·h (the instantaneous radiation pattern). {}₋₂Y_lm/e^{imφ} is precomputed per vertex (`packAngular`), the rest reuses the sheet's mode textures. Shells fade out near the camera.
- **Limits:** far-field (1/r) only, so nothing is drawn inside r = 10 M; truncated at l ≤ 5 (or l ≤ 4 for precessing sims); extrapolated N=2 waveforms; wave speed = c by default.
- **Tests:** `ylmAmp` vs `spherical` (160 values, l = 2..5, 5 polar angles), normalisation, pole behaviour, (1+cos²ι)/2 and cos ι patterns, planar reflection symmetry (vitest); GPU shader vs `volumeWave` at poles, mid-latitudes and both hemispheres for planar 0305 and precessing 4044 (Playwright).
