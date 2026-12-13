import { create } from "zustand";
import type { Polarization } from "@/lib/gwSheet";
import type { CamMode } from "@/lib/urlState";

export type VolMode = "off" | "shells" | "lobes";

interface ViewState {
  sheet: boolean;
  vol: VolMode;       // 3D wave field: concentric strain shells, or a single strain-deformed sphere
  volOpacity: number;
  amp: number;      // visual amplitude gain
  speed: number;    // wave speed multiplier (1 = c)
  opacity: number;
  pol: Polarization;
  well: number;     // gravity-well depth
  mass: number;     // total mass in solar masses (physical-unit scaler)
  plotSI: boolean;  // plots in physical units (ms, km, Hz, M☉) instead of geometric (M)
  cam: CamMode;
  lowPower: boolean;
  sound: boolean;
  simId: string;     // selected simulation
  ready: boolean;    // URL/device hints have been read on the client
  set: (p: Partial<Omit<ViewState, "set">>) => void;
}

export const useViewStore = create<ViewState>((set) => ({
  sheet: true, vol: "shells", volOpacity: 1, amp: 90, speed: 1, opacity: 0.9, pol: 0, well: 1.6,
  mass: 65, plotSI: false, cam: "free", lowPower: false, sound: false, simId: "SXS:BBH:0305", ready: false,
  set: (p) => set(p),
}));
