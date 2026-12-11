"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { useSimStore } from "@/store/useSimStore";
import { SyncedUPlot } from "./SyncedUPlot";
import { useViewStore } from "@/store/useViewStore";
import { modeChoices, orbitSeries, plotUnits, spinMassSeries, STRAIN_DISTANCE_MPC, strainPanel, timeAxis } from "@/lib/plotData";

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

  const si = useViewStore((s) => s.plotSI);
  const massNow = useViewStore((s) => s.mass);
  const mass = useDeferredValue(massNow); // don't rebuild the charts on every slider tick
  const u = useMemo(() => plotUnits(si, mass), [si, mass]);

  const x = useMemo(() => (sim ? timeAxis(sim, u) : null), [sim, u]);
  const choices = useMemo(() => (sim ? modeChoices(sim) : []), [sim]);
  const strain = useMemo(() => (sim ? strainPanel(sim, choices.find((m) => m.key === mode) ?? choices[0], u) : []), [sim, choices, mode, u]);
  const orbit = useMemo(() => (sim ? orbitSeries(sim, u) : []), [sim, u]);
  const spins = useMemo(() => (sim ? spinMassSeries(sim, u) : []), [sim, u]);

  if (!sim || !x) return null;
  return (
    <div className="pointer-events-auto flex flex-col gap-1">
      <div className="flex items-center gap-2 self-end">
        {open && (
          <div role="group" aria-label="Plot units" className="flex overflow-hidden rounded-md bg-black/60 text-xs backdrop-blur">
            {([false, true] as const).map((v) => (
              <button
                key={String(v)} aria-pressed={si === v}
                onClick={() => useViewStore.getState().set({ plotSI: v })}
                className={`px-3 py-1 ${si === v ? "bg-cyan-700/60 text-white" : "text-zinc-300 hover:bg-white/10"}`}
              >{v ? `SI (${mass} M☉)` : "Geometric (M)"}</button>
            ))}
          </div>
        )}
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="rounded-md bg-black/60 px-3 py-1 text-xs text-zinc-300 backdrop-blur hover:bg-white/10"
        >
          {open ? "Hide plots ▾" : "Show plots ▴"}
        </button>
      </div>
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
            <SyncedUPlot x={x} series={strain} tPeak={sim.meta.tPeak} tScale={u.t} xLabel={u.tLabel} yLabel={u.si ? u.strainLabel : undefined} />
            <Legend items={strain} />
          </Panel>
          <Panel title="Orbital dynamics">
            <SyncedUPlot x={x} series={orbit} tPeak={sim.meta.tPeak} tScale={u.t} xLabel={u.tLabel} />
            <Legend items={orbit} />
          </Panel>
          <Panel title="Spins & masses">
            <SyncedUPlot x={x} series={spins} tPeak={sim.meta.tPeak} tScale={u.t} xLabel={u.tLabel} />
            <Legend items={spins} />
          </Panel>
        </div>
      )}
      <p className="text-right text-[10px] text-zinc-500">{si ? `Physical units for a ${mass} M☉ total mass; strain at ${STRAIN_DISTANCE_MPC} Mpc.` : "Geometric units (G = c = 1, M = total mass)."} Drag on any plot to scrub. Waveform: equatorial observer, φ = 0.</p>
    </div>
  );
}
