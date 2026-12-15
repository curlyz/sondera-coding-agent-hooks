import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full px-2 py-px text-xs font-semibold whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral: "bg-secondary text-muted-foreground",
        allow: "bg-allow-soft text-allow",
        deny: "bg-deny-soft text-deny",
        warn: "bg-warn-soft text-warn",
        outline: "border border-border text-muted-foreground",
      },
    },
    defaultVariants: { variant: "neutral" },
  },
);

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export const decisionTone = (d: string): BadgeTone =>
  d === "Allow" ? "allow" : d === "Deny" ? "deny" : "warn";

export { Badge, badgeVariants };
