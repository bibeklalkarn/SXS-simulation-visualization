import { create } from "zustand";
import { loadSim, type Sim } from "@/lib/sxsLoader";

interface SimState {
  sim: Sim | null;
  loading: boolean;
  error: string | null;
  time: number; // simulation time in M
  playing: boolean;
  speed: number; // M per wall-clock second
  /** If set, playback runs at this multiple of real (SI) time for the current total mass. */
  rt: number | null;
  load: (id: string, opts?: { tRel?: number; play?: boolean }) => Promise<void>;
  setRt: (rt: number | null) => void;
  setTime: (t: number) => void;
  setPlaying: (p: boolean) => void;
  setSpeed: (s: number) => void;
  tick: (dtWall: number) => void;
}

let controller: AbortController | null = null;

export const useSimStore = create<SimState>((set, get) => ({
  sim: null, loading: false, error: null, time: 0, playing: true, speed: 80, rt: null,
  load: async (id, opts) => {
    controller?.abort();
    const c = (controller = new AbortController());
    set({ loading: true, error: null });
    try {
      const sim = await loadSim(id, c.signal);
      if (c.signal.aborted) return;
      const time = opts?.tRel !== undefined ? Math.min(Math.max(sim.meta.tPeak + opts.tRel, sim.t0), sim.tEnd) : sim.t0;
      set({ sim, loading: false, time, playing: opts?.play ?? opts?.tRel === undefined });
    } catch (e) {
      if (c.signal.aborted) return;
      set({ loading: false, error: e instanceof Error ? e.message : String(e) });
    }
  },
  setTime: (t) => {
    const s = get().sim;
    if (s) set({ time: Math.min(Math.max(t, s.t0), s.tEnd) });
  },
  setPlaying: (playing) => {
    const { sim, time } = get();
    if (playing && sim && time >= sim.tEnd) set({ time: sim.t0 });
    set({ playing });
  },
  setSpeed: (speed) => set({ speed, rt: null }),
  setRt: (rt) => set({ rt }),
  tick: (dtWall) => {
    const { sim, playing, time, speed } = get();
    if (!sim || !playing) return;
    const t = time + dtWall * speed;
    if (t >= sim.tEnd) set({ time: sim.tEnd, playing: false });
    else set({ time: t });
  },
}));
