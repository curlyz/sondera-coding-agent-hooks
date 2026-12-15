import { useMemo } from "react";
import { highlightCedar } from "@/lib/cedar";

export function Cedar({ source }: { source: string }) {
  const lines = useMemo(() => highlightCedar(source), [source]);
  return (
    <div
      role="region"
      aria-label="Cedar policy source"
      className="grid grid-cols-[auto_1fr] overflow-x-auto rounded-md bg-code py-2.5 font-mono text-[13px] leading-[1.65]"
    >
      <div aria-hidden className="border-r px-3 text-right text-muted-foreground/60 select-none">
        {lines.map((_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <div className="px-4 whitespace-pre">
        {lines.map((l, i) => (
          <div key={i} className="min-h-[1.65em]" dangerouslySetInnerHTML={{ __html: l }} />
        ))}
      </div>
    </div>
  );
}
