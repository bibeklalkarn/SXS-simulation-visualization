export type CamMode = "free" | "co" | "top" | "edge";
export const CAM_MODES: CamMode[] = ["free", "co", "top", "edge"];

export interface UrlState { sim?: string; t?: number; mass?: number; cam?: CamMode }

const ID_RE = /^SXS:BBH:\d{4}$/;
export const MASS_RANGE: [number, number] = [5, 300];

export function parseUrlState(search: string): UrlState {
  const p = new URLSearchParams(search);
  const out: UrlState = {};
  const sim = p.get("sim");
  if (sim && ID_RE.test(sim)) out.sim = sim;
  const t = p.get("t");
  if (t !== null && t !== "" && Number.isFinite(Number(t))) out.t = Number(t);
  const m = p.get("mass");
  if (m !== null && m !== "" && Number.isFinite(Number(m))) out.mass = Math.min(Math.max(Number(m), MASS_RANGE[0]), MASS_RANGE[1]);
  const cam = p.get("cam");
  if (cam && (CAM_MODES as string[]).includes(cam)) out.cam = cam as CamMode;
  return out;
}

/** `t` is time relative to the waveform peak, in M. Keeps ':' readable in the ID. */
export function serializeUrlState(s: UrlState): string {
  const parts: string[] = [];
  if (s.sim) parts.push(`sim=${s.sim}`);
  if (s.t !== undefined) parts.push(`t=${Math.round(s.t * 10) / 10}`);
  if (s.mass !== undefined) parts.push(`mass=${Math.round(s.mass)}`);
  if (s.cam && s.cam !== "free") parts.push(`cam=${s.cam}`);
  return parts.length ? `?${parts.join("&")}` : "";
}
