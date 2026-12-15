import { create } from "zustand";

type TreeState = { collapsed: ReadonlySet<string>; toggle: (path: string, open?: boolean) => void };

export const useTreeStore = create<TreeState>((set) => ({
  collapsed: new Set<string>(),
  toggle: (path, open) =>
    set((s) => {
      const next = new Set(s.collapsed);
      const shouldCollapse = open === undefined ? !next.has(path) : !open;
      if (shouldCollapse) next.add(path);
      else next.delete(path);
      return { collapsed: next };
    }),
}));
