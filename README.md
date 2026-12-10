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
