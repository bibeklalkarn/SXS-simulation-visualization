"use client";
import { useEffect, useRef, useState } from "react";
import { SimulationCanvas } from "./scene/SimulationCanvas";
import { PlaybackBar } from "./ui/PlaybackBar";
import { TelemetryHUD } from "./ui/TelemetryHUD";
import { SheetControls } from "./ui/SheetControls";
import { ViewControls } from "./ui/ViewControls";
import { ShareTools } from "./ui/ShareTools";
import { CatalogBrowser, ProcessingBanner } from "./ui/CatalogBrowser";
import { PlotDock } from "./plots/PlotDock";
import { AudioSync } from "./AudioSync";
import { useSimStore } from "@/store/useSimStore";
import { useViewStore } from "@/store/useViewStore";
import { realTimeSpeed } from "@/lib/physicsUnits";
import { parseUrlState, serializeUrlState } from "@/lib/urlState";

interface Preset { id: string; label: string; blurb: string }

export function Studio() {
  const [presets, setPresets] = useState<Preset[]>([]);
  const current = useViewStore((s) => s.simId);
  const ready = useViewStore((s) => s.ready);
  const initialT = useRef<number | undefined>(undefined);
  const reduceMotion = useRef(false);
  const { loading, error, sim, load } = useSimStore();
  const mass = useViewStore((s) => s.mass);
  const rt = useSimStore((s) => s.rt);

  // read URL state / device hints once, on the client
  useEffect(() => {
    const u = parseUrlState(window.location.search);
    initialT.current = u.t;
    reduceMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lowEnd = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 700;
    useViewStore.getState().set({
      ...(u.mass !== undefined && { mass: u.mass }), ...(u.cam && { cam: u.cam }),
      ...(u.sim && { simId: u.sim }), lowPower: lowEnd, ready: true,
    });
    fetch("/data/presets/presets.json").then((r) => r.json()).then(setPresets).catch(() => {});
  }, []);

  useEffect(() => {
    if (!ready) return;
    const tRel = initialT.current;
    initialT.current = undefined; // only the first load honours ?t=
    void load(current, { tRel, play: tRel === undefined && !reduceMotion.current });
  }, [ready, current, load]);

  // real-time playback follows the total mass
  useEffect(() => {
    if (rt !== null) useSimStore.setState({ speed: rt * realTimeSpeed(mass) });
  }, [rt, mass]);

  // shareable URL: reflects sim / mass / camera, and the time while paused
  useEffect(() => {
    if (!sim) return;
    const id = setInterval(() => {
      const st = useSimStore.getState(), v = useViewStore.getState();
      const q = serializeUrlState({ sim: sim.meta.id, t: st.playing ? undefined : st.time - sim.meta.tPeak, mass: v.mass, cam: v.cam });
      if (q !== window.location.search) window.history.replaceState(null, "", q || window.location.pathname);
    }, 800);
    return () => clearInterval(id);
  }, [sim]);

  // keyboard: space play/pause, arrows step (shift = 10x), Home/End, m = merger
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName)) return;
      const st = useSimStore.getState();
      if (!st.sim) return;
      const step = e.shiftKey ? 50 : 5;
      if (e.key === " " && el.tagName !== "BUTTON") { e.preventDefault(); st.setPlaying(!st.playing); }
      else if (e.key === "ArrowRight") { e.preventDefault(); st.setTime(st.time + step); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); st.setTime(st.time - step); }
      else if (e.key === "Home") { e.preventDefault(); st.setTime(st.sim.t0); }
      else if (e.key === "End") { e.preventDefault(); st.setTime(st.sim.tEnd); }
      else if (e.key === "m") { st.setTime(st.sim.meta.tPeak - 120); st.setPlaying(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const blurb = presets.find((p) => p.id === current)?.blurb;
  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black text-zinc-100">
      <SimulationCanvas />
      <AudioSync />
      <ProcessingBanner />
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="pointer-events-auto max-h-[calc(100vh-14rem)] max-w-sm overflow-y-auto rounded-xl border border-white/10 bg-black/60 p-4 backdrop-blur">
            <h1 className="text-lg font-semibold">SXS Binary Black Hole Studio</h1>
            <select
              aria-label="Preset simulation"
              value={current}
              onChange={(e) => useViewStore.getState().set({ simId: e.target.value })}
              className="mt-2 w-full rounded-md bg-white/10 px-2 py-1 text-sm"
            >
              {!presets.some((p) => p.id === current) && <option value={current} className="bg-zinc-900">{current}</option>}
              {presets.map((p) => <option key={p.id} value={p.id} className="bg-zinc-900">{p.label} — {p.id.slice(4)}</option>)}
            </select>
            {blurb && <p className="mt-2 text-xs text-zinc-400">{blurb}</p>}
            {loading && <p className="mt-2 text-xs text-cyan-300">Loading simulation…</p>}
            {error && <p className="mt-2 text-xs text-red-400" role="alert">{error}</p>}
            <CatalogBrowser />
            <ViewControls />
            <SheetControls />
            <ShareTools />
          </div>
          <TelemetryHUD />
        </div>
        <div className="flex flex-col gap-2">
          <PlotDock />
          <PlaybackBar />
          <p className="pointer-events-auto text-center text-[11px] text-zinc-500">
            Data: <a className="underline" href="https://data.black-holes.org">SXS Collaboration</a> (CC-BY-4.0
            {sim ? <>, <a className="underline" href={`https://doi.org/10.26138/${sim.meta.id}`}>{sim.meta.id}</a></> : null}), processed for display ·{" "}
            <a className="underline" href="/THIRD_PARTY_NOTICES.md">citations &amp; licenses</a>
            {sim ? " · geometric units unless marked SI · drag to orbit, scroll to zoom · Space play/pause, ←/→ step, Home/End, M merger" : ""}
          </p>
        </div>
      </div>
    </div>
  );
}
