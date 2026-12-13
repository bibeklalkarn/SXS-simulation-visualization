"use client";
import { create } from "zustand";
import type { WorkerMessage, WorkerRequest } from "./pipeline.worker";
import { SXS_ID_RE } from "./files";

export interface CatalogIndex {
  count: number; ids: string[]; q: (number | null)[]; chiEff: (number | null)[]; chi1: (number | null)[]; chi2: (number | null)[];
  e: (number | null)[]; orbits: (number | null)[]; mf: (number | null)[]; chif: (number | null)[]; precessing: boolean[];
  rec: (string | null)[]; lev: (number | null)[]; kb: (number | null)[];
}

let indexP: Promise<CatalogIndex> | null = null;
export const loadCatalogIndex = () => (indexP ??= fetch("/data/catalog-index.json").then((r) => {
  if (!r.ok) throw new Error(`catalog index unavailable (${r.status})`);
  return r.json() as Promise<CatalogIndex>;
}));

/** Progress of the on-device pipeline, for the UI (not used by the render loop). */
export const useRemoteProgress = create<{ id: string | null; stage: string; frac: number }>(() => ({ id: null, stage: "", frac: 0 }));

// ---- IndexedDB cache of finished bundles (they are small: ~1-2 MB) ----
const DB = "sxs-bundles", STORE = "bundles", SCHEMA = 2;
const key = (id: string) => `${id}|v${SCHEMA}|m8`; // m8: 8 stored modes for planar sims (3D pattern)
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function cacheGet(id: string): Promise<{ bin: ArrayBuffer; meta: Record<string, unknown> } | null> {
  try {
    const db = await idb();
    return await new Promise((res) => { const q = db.transaction(STORE).objectStore(STORE).get(key(id)); q.onsuccess = () => res(q.result ?? null); q.onerror = () => res(null); });
  } catch { return null; }
}
async function cachePut(id: string, v: { bin: ArrayBuffer; meta: Record<string, unknown> }) {
  try { const db = await idb(); db.transaction(STORE, "readwrite").objectStore(STORE).put(v, key(id)); } catch { /* cache is best-effort */ }
}

export async function loadRemoteBundle(id: string, signal?: AbortSignal): Promise<{ bin: ArrayBuffer; meta: Record<string, unknown> }> {
  if (!SXS_ID_RE.test(id)) throw new Error(`"${id}" is not an SXS:BBH id`);
  const set = useRemoteProgress.setState;
  const cached = await cacheGet(id);
  if (cached) return cached;
  const idx = await loadCatalogIndex();
  const i = idx.ids.indexOf(id.split(":")[2]);
  if (i < 0) throw new Error(`${id} is not in the catalog index`);
  const rec = idx.rec[i], lev = idx.lev[i];
  if (!rec || lev == null) throw new Error(`${id} does not have the Horizons, Strain_N2 and metadata files the browser pipeline needs`);

  set({ id, stage: "Starting", frac: 0 });
  const worker = new Worker(new URL("./pipeline.worker.ts", import.meta.url), { type: "module" });
  try {
    const out = await new Promise<{ bin: ArrayBuffer; meta: Record<string, unknown> }>((resolve, reject) => {
      const abort = () => reject(new DOMException("Aborted", "AbortError"));
      if (signal?.aborted) return abort();
      signal?.addEventListener("abort", abort, { once: true });
      worker.onmessage = (ev: MessageEvent<WorkerMessage>) => {
        const m = ev.data;
        if (m.type === "progress") set({ id, stage: m.stage, frac: m.frac });
        else if (m.type === "error") reject(new Error(m.message));
        else resolve({ bin: m.bin.buffer.slice(m.bin.byteOffset, m.bin.byteOffset + m.bin.byteLength) as ArrayBuffer, meta: m.meta });
      };
      worker.onerror = (e) => reject(new Error(e.message || "worker failed"));
      worker.postMessage({ id, version: "v3.0", rec, lev, origin: location.origin } satisfies WorkerRequest);
    });
    await cachePut(id, out);
    return out;
  } finally {
    worker.terminate();
    set({ id: null, stage: "", frac: 0 });
  }
}
