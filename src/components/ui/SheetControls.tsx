"use client";
import { useViewStore } from "@/store/useViewStore";
import type { Polarization } from "@/lib/gwSheet";
import type { VolMode } from "@/store/useViewStore";

function Slider({ label, value, min, max, step, onChange, fmt }: {
  label: string; value: number; min: number; max: number; step: number;
  onChange: (v: number) => void; fmt?: (v: number) => string;
}) {
  return (
    <label className="grid grid-cols-[88px_1fr_44px] items-center gap-2 text-xs text-zinc-300">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label}
        onChange={(e) => onChange(parseFloat(e.target.value))} className="accent-cyan-300" />
      <span className="text-right tabular-nums text-zinc-400">{fmt ? fmt(value) : value}</span>
    </label>
  );
}

export function SheetControls() {
  const v = useViewStore();
  return (
    <div className="pointer-events-auto mt-3 flex flex-col gap-2 border-t border-white/10 pt-3">
      <label className="grid grid-cols-[88px_1fr] items-center gap-2 text-sm">
        <span>3D wave field</span>
        <select value={v.vol} aria-label="3D wave field" onChange={(e) => v.set({ vol: e.target.value as VolMode })}
          className="rounded-md bg-white/10 px-2 py-1 text-xs">
          <option value="off" className="bg-zinc-900">Off</option>
          <option value="shells" className="bg-zinc-900">Shells (volume)</option>
          <option value="lobes" className="bg-zinc-900">Lobes (radiation pattern)</option>
        </select>
      </label>
      {v.vol !== "off" && <Slider label="3D opacity" value={v.volOpacity} min={0.1} max={1.5} step={0.05} onChange={(volOpacity) => v.set({ volOpacity })} fmt={(x) => x.toFixed(2)} />}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={v.sheet} onChange={(e) => v.set({ sheet: e.target.checked })} className="accent-cyan-300" />
        Gravitational-wave sheet
      </label>
      {(v.sheet || v.vol !== "off") && (
        <>
          <Slider label="Wave amplitude" value={v.amp} min={10} max={600} step={5} onChange={(amp) => v.set({ amp })} fmt={(x) => `${x}×`} />
          <Slider label="Wave speed" value={v.speed} min={0.25} max={3} step={0.05} onChange={(speed) => v.set({ speed })} fmt={(x) => `${x.toFixed(2)}c`} />
          {v.sheet && <Slider label="Grid opacity" value={v.opacity} min={0.1} max={1.5} step={0.05} onChange={(opacity) => v.set({ opacity })} fmt={(x) => x.toFixed(2)} />}
          {v.sheet && <Slider label="Gravity wells" value={v.well} min={0} max={5} step={0.1} onChange={(well) => v.set({ well })} fmt={(x) => x.toFixed(1)} />}
          <label className="grid grid-cols-[88px_1fr] items-center gap-2 text-xs text-zinc-300">
            <span>Polarization</span>
            <select value={v.pol} aria-label="Polarization" onChange={(e) => v.set({ pol: parseInt(e.target.value) as Polarization })}
              className="rounded-md bg-white/10 px-2 py-1">
              <option value={0} className="bg-zinc-900">h₊ (plus)</option>
              <option value={1} className="bg-zinc-900">h× (cross)</option>
              <option value={2} className="bg-zinc-900">|h| (magnitude)</option>
            </select>
          </label>
        </>
      )}
    </div>
  );
}
