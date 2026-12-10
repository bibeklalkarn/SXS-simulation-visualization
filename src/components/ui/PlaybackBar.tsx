"use client";
import { useEffect, useRef } from "react";
import { useSimStore } from "@/store/useSimStore";

const SPEEDS = [10, 25, 50, 80, 160, 320];
const RT = [{ v: 1, label: "Real time" }, { v: 0.1, label: "1/10 real time" }];

export function PlaybackBar() {
  const sim = useSimStore((s) => s.sim);
  const playing = useSimStore((s) => s.playing);
  const speed = useSimStore((s) => s.speed);
  const rt = useSimStore((s) => s.rt);
  const range = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const { time } = useSimStore.getState();
      if (range.current && document.activeElement !== range.current) range.current.value = String(time);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!sim) return null;
  const st = useSimStore.getState;
  return (
    <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-white/10 bg-black/60 px-4 py-3 backdrop-blur">
      <button
        aria-label={playing ? "Pause" : "Play"}
        onClick={() => st().setPlaying(!playing)}
        className="w-16 rounded-md bg-white/10 px-3 py-1 text-sm hover:bg-white/20"
      >
        {playing ? "Pause" : "Play"}
      </button>
      <input
        ref={range}
        type="range"
        aria-label="Simulation time"
        min={sim.t0}
        max={sim.tEnd}
        step={sim.dt / 4}
        defaultValue={sim.t0}
        onChange={(e) => st().setTime(parseFloat(e.target.value))}
        className="h-1 flex-1 accent-cyan-300"
      />
      <button
        onClick={() => { st().setTime(sim.meta.tPeak - 120); st().setPlaying(true); }}
        className="rounded-md bg-white/10 px-3 py-1 text-sm hover:bg-white/20"
      >
        Merger
      </button>
      <select
        aria-label="Playback speed"
        value={rt !== null ? `rt:${rt}` : String(speed)}
        onChange={(e) => {
          const v = e.target.value;
          if (v.startsWith("rt:")) st().setRt(parseFloat(v.slice(3)));
          else st().setSpeed(parseFloat(v));
        }}
        className="rounded-md bg-white/10 px-2 py-1 text-sm"
      >
        {SPEEDS.map((v) => <option key={v} value={String(v)} className="bg-zinc-900">{v} M/s</option>)}
        {RT.map((r) => <option key={r.v} value={`rt:${r.v}`} className="bg-zinc-900">{r.label}</option>)}
      </select>
    </div>
  );
}
