"use client";
import { useViewStore } from "@/store/useViewStore";
import { L_SUN_KM, T_SUN } from "@/lib/physicsUnits";
import { CAM_MODES, type CamMode } from "@/lib/urlState";

const CAM_LABEL: Record<CamMode, string> = { free: "Inertial", co: "Co-rotating", top: "Top-down", edge: "Edge-on" };

export function ViewControls() {
  const v = useViewStore();
  return (
    <div className="pointer-events-auto mt-3 flex flex-col gap-2 border-t border-white/10 pt-3">
      <div role="group" aria-label="Camera mode" className="grid grid-cols-4 gap-1">
        {CAM_MODES.map((c) => (
          <button key={c} aria-pressed={v.cam === c} onClick={() => v.set({ cam: c })}
            className={`rounded-md px-1 py-1 text-[11px] ${v.cam === c ? "bg-cyan-400/25 text-cyan-100" : "bg-white/10 text-zinc-300 hover:bg-white/20"}`}>
            {CAM_LABEL[c]}
          </button>
        ))}
      </div>
      <label className="grid grid-cols-[88px_1fr_58px] items-center gap-2 text-xs text-zinc-300">
        <span>Total mass</span>
        <input type="range" min={5} max={300} step={1} value={v.mass} aria-label="Total mass in solar masses"
          onChange={(e) => v.set({ mass: parseFloat(e.target.value) })} className="accent-cyan-300" />
        <span className="text-right tabular-nums text-zinc-400">{v.mass} M☉</span>
      </label>
      <p className="text-[10px] text-zinc-500">
        1 M = {(T_SUN * v.mass * 1e3).toFixed(2)} ms = {(L_SUN_KM * v.mass).toFixed(0)} km
      </p>
      <label className="flex items-center gap-2 text-xs text-zinc-300">
        <input type="checkbox" checked={v.lowPower} onChange={(e) => v.set({ lowPower: e.target.checked })} className="accent-cyan-300" />
        Low-power mode (lighter sheet &amp; resolution)
      </label>
    </div>
  );
}
