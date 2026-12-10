"use client";
import { useEffect, useRef } from "react";
import { useSimStore } from "@/store/useSimStore";
import { liveSample as s } from "@/lib/liveSample";
import { useViewStore } from "@/store/useViewStore";
import { formatKm, formatSeconds, hzFromOmega, kmFromM, secondsFromM } from "@/lib/physicsUnits";

const FIELDS = ["t", "tsi", "phase", "sep", "sepsi", "fgw", "fhz", "m1", "m2", "chi1", "chi2"] as const;
const LABELS: Record<(typeof FIELDS)[number], string> = {
  t: "t − t_peak", tsi: "  (SI)", sepsi: "  (SI)", fhz: "f_GW (SI)", phase: "Phase", sep: "Separation", fgw: "ω_GW (h₂₂)",
  m1: "M_A", m2: "M_B", chi1: "|χ_A|", chi2: "|χ_B|",
};

export function TelemetryHUD() {
  const sim = useSimStore((st) => st.sim);
  const refs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (!sim) return;
    let raf = 0, last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 50) return;
      last = now;
      const set = (k: string, v: string) => { const el = refs.current[k]; if (el) el.textContent = v; };
      set("t", `${(s.t - sim.meta.tPeak).toFixed(1)} M`);
      set("phase", s.merged ? "Merged / ringdown" : "Inspiral");
      set("sep", s.merged ? "—" : `${s.sep.toFixed(2)} M`);
      set("fgw", `${s.omegaGW.toFixed(3)} rad/M`);
      const mass = useViewStore.getState().mass;
      set("tsi", formatSeconds(secondsFromM(s.t - sim.meta.tPeak, mass)));
      set("sepsi", s.merged ? "—" : formatKm(kmFromM(s.sep, mass)));
      set("fhz", `${hzFromOmega(s.omegaGW, mass).toFixed(1)} Hz`);
      const ab = s.merged ? "—" : "";
      set("m1", ab || s.mass[0].toFixed(3));
      set("m2", ab || s.mass[1].toFixed(3));
      const mag = (k: number) => Math.hypot(s.chi[3 * k], s.chi[3 * k + 1], s.chi[3 * k + 2]);
      set("chi1", ab || mag(0).toFixed(3));
      set("chi2", ab || mag(1).toFixed(3));
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [sim]);

  if (!sim) return null;
  const { referenceMassRatio: q, referenceEccentricity: e } = sim.meta;
  return (
    <div className="pointer-events-none rounded-xl border border-white/10 bg-black/60 p-4 font-mono text-xs backdrop-blur">
      <div className="mb-2 text-sm font-semibold text-cyan-200">{sim.meta.id}</div>
      <div className="mb-2 text-zinc-400">
        q = {q?.toFixed(2)} · e = {e?.toFixed(4)}
        {sim.meta.truncatedStart ? " · early inspiral cropped" : ""}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {FIELDS.map((f) => (
          <div key={f} className="contents">
            <dt className="text-zinc-400">{LABELS[f]}</dt>
            <dd ref={(el) => { refs.current[f] = el; }} className="text-right tabular-nums">–</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
