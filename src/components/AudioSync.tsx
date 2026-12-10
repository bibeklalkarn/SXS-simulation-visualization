"use client";
import { useEffect } from "react";
import { useSimStore } from "@/store/useSimStore";
import { useViewStore } from "@/store/useViewStore";
import { chirp, renderChirp } from "@/lib/audioChirp";
import { modeChoices, strainSeries } from "@/lib/plotData";
import { T_SUN } from "@/lib/physicsUnits";

/** Keeps the chirp audio locked to the simulation clock (start offset, playback rate, scrubbing). */
export function AudioSync() {
  const sim = useSimStore((s) => s.sim);
  const sound = useViewStore((s) => s.sound);
  const mass = useViewStore((s) => s.mass);

  // re-render the buffer when the simulation or total mass changes
  useEffect(() => {
    if (!sim || !sound) return;
    const { hp } = strainSeries(sim, modeChoices(sim)[0]);
    chirp.setSamples(renderChirp(hp, sim.dt, mass));
  }, [sim, sound, mass]);

  useEffect(() => {
    if (!sim || !sound) { chirp.stop(); return; }
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const st = useSimStore.getState();
      if (!st.playing) { if (chirp.playing) chirp.stop(); return; }
      const m = useViewStore.getState().mass;
      const rate = st.speed * T_SUN * m; // audio seconds per wall-clock second
      const expected = (st.time - sim.t0) * T_SUN * m;
      const off = !chirp.playing
        || Math.abs(chirp.position() - expected) > 0.03 * Math.max(1, rate)
        || Math.abs(chirp.currentRate() / rate - 1) > 0.01;
      if (off) chirp.start(expected, rate);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); chirp.stop(); };
  }, [sim, sound]);

  return null;
}
