import { create } from "zustand";
import { persist } from "zustand/middleware";

type ProjectState = { path: string | null; setPath: (p: string | null) => void };

export const useProjectStore = create<ProjectState>()(
  persist((set) => ({ path: null, setPath: (path) => set({ path }) }), { name: "sondera.project" }),
);
