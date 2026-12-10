"use client";
import { useEffect, useMemo, useState } from "react";
import { loadCatalogIndex, useRemoteProgress, type CatalogIndex } from "@/lib/sxs/remote";
import { useViewStore } from "@/store/useViewStore";

type Kind = "any" | "aligned" | "precessing" | "eccentric";

export function CatalogBrowser() {
  const [idx, setIdx] = useState<CatalogIndex | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Kind>("any");
  const [qMax, setQMax] = useState(10);
  const current = useViewStore((s) => s.simId);
  const busy = useRemoteProgress((s) => s.id);
  const lowPower = useViewStore((s) => s.lowPower);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  // Big downloads (up to ~46 MB; decoding peaks around 350 MB of memory) ask first, sooner on phones.
  const warnKb = lowPower ? 12_000 : 25_000;

  useEffect(() => { loadCatalogIndex().then(setIdx).catch((e) => setErr(String(e))); }, []);

  const rows = useMemo(() => {
    if (!idx) return [];
    const out: number[] = [];
    for (let i = 0; i < idx.count && out.length < 40; i++) {
      if (!idx.rec[i]) continue; // legacy file format, unsupported
      if (query && !idx.ids[i].includes(query.trim())) continue;
      const q = idx.q[i] ?? 1;
      if (q > qMax) continue;
      if (kind === "precessing" && !idx.precessing[i]) continue;
      if (kind === "aligned" && idx.precessing[i]) continue;
      if (kind === "eccentric" && (idx.e[i] ?? 0) < 0.05) continue;
      out.push(i);
    }
    return out;
  }, [idx, query, kind, qMax]);

  return (
    <details className="mt-3 text-xs">
      <summary className="cursor-pointer text-zinc-300">Browse all SXS simulations {idx ? `(${idx.rec.filter(Boolean).length.toLocaleString()} supported)` : ""}</summary>
      <p className="mt-1 text-zinc-500">
        Downloads the waveform and horizon files (a few MB) straight from the SXS data host and converts them in your browser. Cached afterwards.
      </p>
      {err && <p className="text-red-400">{err}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          aria-label="Search by SXS number" placeholder="e.g. 0305" value={query} onChange={(e) => setQuery(e.target.value)}
          className="w-24 rounded bg-white/10 px-2 py-1" inputMode="numeric"
        />
        <select aria-label="Spin type" value={kind} onChange={(e) => setKind(e.target.value as Kind)} className="rounded bg-white/10 px-1 py-1">
          {(["any", "aligned", "precessing", "eccentric"] as Kind[]).map((k) => <option key={k} value={k} className="bg-zinc-900">{k}</option>)}
        </select>
        <label className="flex items-center gap-1">q ≤ {qMax}
          <input aria-label="Maximum mass ratio" type="range" min={1} max={10} step={1} value={qMax} onChange={(e) => setQMax(+e.target.value)} />
        </label>
      </div>
      <ul className="mt-2 max-h-56 overflow-y-auto rounded border border-white/10">
        {rows.map((i) => {
          const id = `SXS:BBH:${idx!.ids[i]}`;
          return (
            <li key={id} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 px-2 py-1">
              <span>
                <span className="font-mono">{idx!.ids[i]}</span>{" "}
                <span className="text-zinc-400">q={idx!.q[i]?.toFixed(2)} e={idx!.e[i]?.toFixed(3)} {idx!.precessing[i] ? "precessing" : ""} · {((idx!.kb[i] ?? 0) / 1000).toFixed(1)} MB</span>
              </span>
              {confirmId === id ? (
                <span className="flex items-center gap-1">
                  <button onClick={() => { setConfirmId(null); useViewStore.getState().set({ simId: id }); }} className="rounded bg-amber-600/80 px-2 py-0.5">Download</button>
                  <button onClick={() => setConfirmId(null)} className="rounded bg-white/10 px-2 py-0.5">Cancel</button>
                </span>
              ) : (
                <button
                  disabled={!!busy || id === current}
                  onClick={() => ((idx!.kb[i] ?? 0) > warnKb ? setConfirmId(id) : useViewStore.getState().set({ simId: id }))}
                  className="rounded bg-cyan-600/70 px-2 py-0.5 disabled:opacity-40"
                >{id === current ? "Loaded" : "Load"}</button>
              )}
              {confirmId === id && (
                <p className="basis-full text-amber-300">
                  Large download ({((idx!.kb[i] ?? 0) / 1000).toFixed(0)} MB). Converting it can use several hundred MB of memory{lowPower ? ", which may be too much for this device" : ""}.
                </p>
              )}
            </li>
          );
        })}
        {idx && rows.length === 0 && <li className="px-2 py-2 text-zinc-500">No matches.</li>}
      </ul>
    </details>
  );
}

export function ProcessingBanner() {
  const { id, stage, frac } = useRemoteProgress();
  if (!id) return null;
  return (
    <div role="status" aria-live="polite" className="pointer-events-auto absolute left-1/2 top-4 z-10 w-[min(28rem,90vw)] -translate-x-1/2 rounded-xl border border-cyan-400/30 bg-black/80 p-3 text-xs backdrop-blur">
      <div className="mb-1 flex justify-between"><span>Preparing {id} on this device</span><span>{Math.round(frac * 100)}%</span></div>
      <div className="h-1.5 overflow-hidden rounded bg-white/10"><div className="h-full bg-cyan-400 transition-all" style={{ width: `${frac * 100}%` }} /></div>
      <p className="mt-1 text-zinc-400">{stage}</p>
    </div>
  );
}
