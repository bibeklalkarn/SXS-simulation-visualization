"use client";
import { useEffect, useState } from "react";
import { SimulationCanvas } from "./scene/SimulationCanvas";
import { PlaybackBar } from "./ui/PlaybackBar";
import { TelemetryHUD } from "./ui/TelemetryHUD";
import { SheetControls } from "./ui/SheetControls";
import { PlotDock } from "./plots/PlotDock";
import { useSimStore } from "@/store/useSimStore";

interface Preset { id: string; label: string; blurb: string }

export function Studio() {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [current, setCurrent] = useState("SXS:BBH:0305");
  const { loading, error, sim, load } = useSimStore();

  useEffect(() => {
    fetch("/data/presets/presets.json").then((r) => r.json()).then(setPresets).catch(() => {});
  }, []);
  useEffect(() => { void load(current); }, [current, load]);

  const blurb = presets.find((p) => p.id === current)?.blurb;
  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black text-zinc-100">
      <SimulationCanvas />
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="pointer-events-auto max-w-sm rounded-xl border border-white/10 bg-black/60 p-4 backdrop-blur">
            <h1 className="text-lg font-semibold">SXS Binary Black Hole Studio</h1>
            <select
              aria-label="Preset simulation"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className="mt-2 w-full rounded-md bg-white/10 px-2 py-1 text-sm"
            >
              {presets.map((p) => <option key={p.id} value={p.id} className="bg-zinc-900">{p.label} — {p.id.slice(4)}</option>)}
            </select>
            {blurb && <p className="mt-2 text-xs text-zinc-400">{blurb}</p>}
            {loading && <p className="mt-2 text-xs text-cyan-300">Loading simulation…</p>}
            {error && <p className="mt-2 text-xs text-red-400" role="alert">{error}</p>}
            <SheetControls />
          </div>
          <TelemetryHUD />
        </div>
        <div className="flex flex-col gap-2">
          <PlotDock />
          <PlaybackBar />
          <p className="pointer-events-auto text-center text-[11px] text-zinc-500">
            Data: <a className="underline" href="https://data.black-holes.org">SXS Collaboration</a> (CC-BY-4.0)
            {sim ? ` · geometric units, M = total mass · drag to orbit, scroll to zoom` : ""}
          </p>
        </div>
      </div>
    </div>
  );
}
