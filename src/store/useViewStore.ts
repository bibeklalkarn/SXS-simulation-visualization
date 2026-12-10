import { create } from "zustand";
import type { Polarization } from "@/lib/gwSheet";

interface ViewState {
  sheet: boolean;
  amp: number;      // visual amplitude gain
  speed: number;    // wave speed multiplier (1 = c)
  opacity: number;
  pol: Polarization;
  well: number;     // gravity-well depth
  set: (p: Partial<Omit<ViewState, "set">>) => void;
}

export const useViewStore = create<ViewState>((set) => ({
  sheet: true, amp: 90, speed: 1, opacity: 0.9, pol: 0, well: 1.6,
  set: (p) => set(p),
}));
