import { ComputerIcon, Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { applyTheme, useThemeStore, type ThemeChoice } from "@/stores/theme-store";
import { Icon } from "./Icon";

const NEXT: Record<ThemeChoice, ThemeChoice> = { system: "light", light: "dark", dark: "system" };
const ICON = { system: ComputerIcon, light: Sun03Icon, dark: Moon02Icon };

export function ThemeToggle() {
  const choice = useThemeStore((s) => s.choice);
  const setChoice = useThemeStore((s) => s.setChoice);
  useEffect(() => {
    applyTheme(choice);
    if (choice !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [choice]);
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Theme: ${choice}. Switch to ${NEXT[choice]}`}
      title={`Theme: ${choice}`}
      onClick={() => setChoice(NEXT[choice])}
    >
      <Icon icon={ICON[choice]} />
    </Button>
  );
}
