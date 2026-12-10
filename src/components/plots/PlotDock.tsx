"use client";
import { useMemo, useState } from "react";
import { useSimStore } from "@/store/useSimStore";
import { SyncedUPlot } from "./SyncedUPlot";
import { modeChoices, orbitSeries, spinMassSeries, strainSeries, timeAxis, type Series } from "@/lib/plotData";

function Legend({ items }: { items: { label: string; color: string; dash?: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-zinc-400">
      {items.map((s) => (
        <span key={s.label} className="inline-flex items-center gap-1">
          <i className="inline-block h-0 w-3 border-t-2" style={{ borderColor: s.color, borderStyle: s.dash ? "dashed" : "solid" }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

function Panel({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg border border-white/10 bg-black/50 p-2">
      <header className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-zinc-200">{title}</h2>
        {right}
      </header>
      {children}
    </section>
  );
}

export function PlotDock() {
  const sim = useSimStore((s) => s.sim);
  const [open, setOpen] = useState(true);
  const [mode, setMode] = useState("total");

  const x = useMemo(() => (sim ? timeAxis(sim) : null), [sim]);
  const choices = useMemo(() => (sim ? modeChoices(sim) : []), [sim]);
  const strain = useMemo<Series[]>(() => {
    if (!sim) return [];
    const c = choices.find((m) => m.key === mode) ?? choices[0];
    const { hp, hx } = strainSeries(sim, c);
    return [
      { label: "r·h₊ / M", color: "#4dd0ff", data: hp, axis: "y" },
      { label: "r·h× / M", color: "#ff5cb8", data: hx, axis: "y" },
    ];
  }, [sim, choices, mode]);
  const orbit = useMemo(() => (sim ? orbitSeries(sim) : []), [sim]);
  const spins = useMemo(() => (sim ? spinMassSeries(sim) : []), [sim]);

  if (!sim || !x) return null;
  return (
    <div className="pointer-events-auto flex flex-col gap-1">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="self-end rounded-md bg-black/60 px-3 py-1 text-xs text-zinc-300 backdrop-blur hover:bg-white/10"
      >
        {open ? "Hide plots ▾" : "Show plots ▴"}
      </button>
      {open && (
        <div className="grid grid-cols-1 gap-2 rounded-xl bg-black/30 backdrop-blur md:grid-cols-3">
          <Panel
            title="Gravitational waveform"
            right={
              <select aria-label="Waveform mode" value={mode} onChange={(e) => setMode(e.target.value)}
                className="rounded bg-white/10 px-1 py-0.5 text-[11px]">
                {choices.map((c) => <option key={c.key} value={c.key} className="bg-zinc-900">{c.label}</option>)}
              </select>
            }
          >
            <SyncedUPlot x={x} series={strain} tPeak={sim.meta.tPeak} />
            <Legend items={strain} />
          </Panel>
          <Panel title="Orbital dynamics">
            <SyncedUPlot x={x} series={orbit} tPeak={sim.meta.tPeak} />
            <Legend items={orbit} />
          </Panel>
          <Panel title="Spins & masses">
            <SyncedUPlot x={x} series={spins} tPeak={sim.meta.tPeak} />
            <Legend items={spins} />
          </Panel>
        </div>
      )}
      <p className="text-right text-[10px] text-zinc-500">Horizontal axis: t − t_peak (M). Drag on any plot to scrub. Waveform: equatorial observer, φ = 0.</p>
    </div>
  );
}
