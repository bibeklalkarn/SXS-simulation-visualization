import { createSample } from "./sxsLoader";
/** Shared, mutable per-frame sample. Written once per frame by SimDriver; read (never copied) by scene/HUD. */
export const liveSample = createSample();
