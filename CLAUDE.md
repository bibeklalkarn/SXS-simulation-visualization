# SXS BBH Studio — rules for Claude Code

Source of truth: `master_plan.md` (v2). Follow its milestones (M0–M6) in order.

- Next.js here is a new major version: read `node_modules/next/dist/docs/` before using Next APIs (see AGENTS.md).
- Never call React `setState` inside R3F `useFrame`; read `useSimStore.getState()` and mutate refs/uniforms.
- Data bundles follow the SoA Float32 contract in `master_plan.md` §3 and `contract/schema.json`. Any contract change bumps `schemaVersion` and the Blob key prefix.
- Before finishing a task: `npm run typecheck && npm run lint && npm test && npm run build` (and `pytest worker` for worker changes).
- Never commit raw HDF5, `.env*`, or tokens. SXS data is CC-BY-4.0: keep attribution visible.
