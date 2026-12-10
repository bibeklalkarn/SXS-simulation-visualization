"use client";
import { useFrame } from "@react-three/fiber";
import { useSimStore } from "@/store/useSimStore";
import { sampleAt } from "@/lib/sxsLoader";
import { liveSample } from "@/lib/liveSample";

/** Advances the clock and fills `liveSample` once per frame, before any other useFrame consumer. */
export function SimDriver() {
  useFrame((_, dt) => {
    const st = useSimStore.getState();
    st.tick(Math.min(dt, 0.1));
    const { sim, time } = useSimStore.getState();
    if (sim) sampleAt(sim, time, liveSample);
  }, -10);
  return null;
}
