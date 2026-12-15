import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeChoice = "system" | "light" | "dark";

type ThemeState = { choice: ThemeChoice; setChoice: (c: ThemeChoice) => void };

export const useThemeStore = create<ThemeState>()(
  persist((set) => ({ choice: "system", setChoice: (choice) => set({ choice }) }), {
    name: "sondera.theme",
  }),
);

/** Light by default; follows prefers-color-scheme until the user chooses. */
export function applyTheme(choice: ThemeChoice) {
  const dark =
    choice === "dark" ||
    (choice === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}
