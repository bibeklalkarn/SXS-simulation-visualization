# SXS Simulation Visualization

An interactive 3D visualizer for binary black hole mergers, driven by real numerical-relativity data from the [SXS Collaboration catalog](https://data.black-holes.org/simulations/index.html).

Status: early development (milestones M0–M1 complete: data pipeline and presets). See [`master_plan.md`](master_plan.md) for the architecture and roadmap.

## Layout
- `worker/` — Python pipeline (`sxs` → compact Float32 bundles), catalog index builder, physics tests
- `contract/` — shared binary data contract (schema + golden fixture)
- `public/data/` — catalog index and preset bundles
- `src/` — Next.js app (3D scene coming in M2)

## Development
```bash
npm install
npm run typecheck && npm run lint && npm test
# worker
pip install numpy scipy h5py sxs pytest && cd worker && python -m pytest
```

## Attribution
Simulation data © the SXS Collaboration, licensed [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/). Please cite the SXS catalog and the papers listed with each simulation at https://data.black-holes.org.

## Attribution and licenses

- **Data:** [SXS Collaboration](https://data.black-holes.org) catalog, CC BY 4.0. Bundles in `public/data/` are derived from it; the SXS Collaboration does not endorse this project. Citations (catalog paper, data release, per-simulation DOIs) are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- **Ported code:** parts of `src/lib/sxs/` are TypeScript re-implementations of the MIT-licensed `sxs`, `spherical` and `quaternionic` Python packages by Michael Boyle et al. Their notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- **Libraries:** h5wasm (NIST) and HDF5 (The HDF Group), seek-bzip, and others, also listed there.
