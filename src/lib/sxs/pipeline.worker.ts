/// <reference lib="webworker" />
/** Downloads one simulation's files straight from the SXS data host and builds the bundle off the main thread. */
import { readHorizons } from "./horizons";
import { readStrain } from "./strain";
import { processSim, type SxsMetadata } from "./process";

export interface WorkerRequest { id: string; version: string; rec: string; lev: number; origin: string }
export type WorkerMessage =
  | { type: "progress"; stage: string; frac: number }
  | { type: "done"; bin: Uint8Array; meta: Record<string, unknown> }
  | { type: "error"; message: string };

const post = (m: WorkerMessage, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

async function download(origin: string, rec: string, file: string, onBytes: (got: number) => void): Promise<Uint8Array> {
  const r = await fetch(`${origin}/api/sxs-url?rec=${encodeURIComponent(rec)}&file=${encodeURIComponent(file)}`);
  if (!r.ok) throw new Error(`Could not locate ${file} (${r.status})`);
  const { url } = (await r.json()) as { url: string };
  const res = await fetch(url); // signed object-store URL; sends CORS headers
  if (!res.ok || !res.body) throw new Error(`Download of ${file} failed (${res.status})`);
  const chunks: Uint8Array[] = []; let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length; onBytes(got);
  }
  const out = new Uint8Array(got); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const { id, version, rec, lev, origin } = ev.data;
  try {
    const pre = lev > 0 ? `Lev${lev}:` : ""; // lev 0 = single-resolution simulation without a prefix
    post({ type: "progress", stage: "Downloading metadata", frac: 0.02 });
    const md = JSON.parse(new TextDecoder().decode(await download(origin, rec, `${pre}metadata.json`, () => {}))) as SxsMetadata;
    const hor = await download(origin, rec, `${pre}Horizons.h5`, (g) => post({ type: "progress", stage: `Downloading horizons (${(g / 1e6).toFixed(1)} MB)`, frac: 0.05 }));
    const str = await download(origin, rec, `${pre}Strain_N2.h5`, (g) => post({ type: "progress", stage: `Downloading waveform (${(g / 1e6).toFixed(1)} MB)`, frac: 0.2 }));
    post({ type: "progress", stage: "Reading horizons", frac: 0.45 });
    const H = await readHorizons(hor);
    post({ type: "progress", stage: "Decoding waveform (bzip2, unshuffle, rotate to inertial frame)", frac: 0.55 });
    const h = await readStrain(str);
    post({ type: "progress", stage: "Resampling and packing", frac: 0.9 });
    const { bin, meta } = await processSim(id, version, md, H, h);
    post({ type: "done", bin, meta }, [bin.buffer]);
  } catch (e) {
    post({ type: "error", message: e instanceof Error ? e.message : String(e) });
  }
};
