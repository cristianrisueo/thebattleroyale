// View-only UI state shared across the map, the Program Log and the dossier.
// Never touches the match; safe to read from anywhere.

import { create } from "zustand";

export interface UiStore {
  /** Student under the pointer anywhere (map dot, log name, dossier): highlighted everywhere. */
  hoverId: string | null;
  /** H: hide every panel and chrome, leave the chart. */
  photoMode: boolean;
  /** ?: keyboard overlay. */
  keysOpen: boolean;
  /** Mirrors the scene camera for the AUTO CAMERA chip. */
  camAuto: boolean;
  camTracking: boolean;
  camZoom: number;
  /** Hidden FPS meter (P). */
  fpsOpen: boolean;
  /** Adaptive render quality (0 full … 3); level ≥ 1 hides the film grain. */
  quality: number;
  /** The opening memo was skipped: the boot sequence is skipped too. */
  bootSkipped: boolean;
  setHover: (id: string | null) => void;
}

export const useUi = create<UiStore>((set) => ({
  hoverId: null,
  photoMode: false,
  keysOpen: false,
  camAuto: true,
  camTracking: false,
  camZoom: 1,
  fpsOpen: false,
  bootSkipped: false,
  quality: 0,
  setHover: (id) => set((s) => (s.hoverId === id ? s : { hoverId: id })),
}));
