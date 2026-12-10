"use client";
import { useEffect, useRef } from "react";
import { useSimStore } from "@/store/useSimStore";

const SPEEDS = [10, 25, 50, 80, 160, 320];

export function PlaybackBar() {
  const sim = useSimStore((s) => s.sim);
  const playing = useSimStore((s) => s.playing);
  const speed = useSimStore((s) => s.speed);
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
        value={speed}
        onChange={(e) => st().setSpeed(parseFloat(e.target.value))}
        className="rounded-md bg-white/10 px-2 py-1 text-sm"
      >
        {SPEEDS.map((v) => <option key={v} value={v} className="bg-zinc-900">{v} M/s</option>)}
      </select>
    </div>
  );
}
