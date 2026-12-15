import { HugeiconsIcon } from "@hugeicons/react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

type IconData = ComponentProps<typeof HugeiconsIcon>["icon"];

/** The one icon wrapper: a HugeIcons glyph at a consistent size and stroke. */
export function Icon({
  icon,
  size = 16,
  className,
}: {
  icon: IconData;
  size?: number;
  className?: string;
}) {
  return (
    <HugeiconsIcon
      icon={icon}
      size={size}
      strokeWidth={1.75}
      className={cn("shrink-0", className)}
      aria-hidden
    />
  );
}
