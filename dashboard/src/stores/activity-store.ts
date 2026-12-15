import { create } from "zustand";
import { persist } from "zustand/middleware";

type ActivityState = {
  open: boolean;
  deniedOnly: boolean;
  paused: boolean;
  setOpen: (v: boolean) => void;
  setDeniedOnly: (v: boolean) => void;
  setPaused: (v: boolean) => void;
};

export const useActivityStore = create<ActivityState>()(
  persist(
    (set) => ({
      open: true,
      deniedOnly: false,
      paused: false,
      setOpen: (open) => set({ open }),
      setDeniedOnly: (deniedOnly) => set({ deniedOnly }),
      setPaused: (paused) => set({ paused }),
    }),
    { name: "sondera.activity" },
  ),
);
