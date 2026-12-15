import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { subscribe } from "@/api";
import { Badge, decisionTone } from "@/components/ui/badge";
import { fmtClock } from "@/format";
import { describeItem } from "@/lib/transcript";
import { ruleHref } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useRunDetail } from "@/queries";
import { RunEventsSubscription } from "@/queries/documents";
import { queryKeys } from "@/queries/keys";

export function RunPage({ id }: { id: string }) {
  const { data: run, error } = useRunDetail(id);
  const client = useQueryClient();
  const [live, setLive] = useState(false);

  useEffect(
    () =>
      subscribe(
        RunEventsSubscription,
        { runId: id },
        () => void client.invalidateQueries({ queryKey: queryKeys.run(id) }),
        setLive,
      ),
    [id, client],
  );

  if (error)
    return <p className="p-6 text-muted-foreground">Could not load run: {error.message}</p>;
  if (!run) return <p className="p-6 text-muted-foreground">Loading...</p>;
  return (
    <div>
      <div className="border-b bg-band px-6 py-5">
        <a href="#/runs" className="text-sm">
          Runs
        </a>
        <h1 className="mt-1 font-mono text-xl font-semibold">{run.id}</h1>
        <p className="text-muted-foreground">
          {run.agent?.platform} / {run.agent?.id}, {run.eventCount} events, {run.denyCount} denies{" "}
          {live && <Badge variant="allow">live</Badge>}
        </p>
      </div>
      <div className="px-6 py-2">
        {run.items.map((it) => {
          const { text, dim } = describeItem(it);
          const denied = it.decision?.decision === "Deny";
          return (
            <div
              key={it.id}
              className={cn(
                "grid grid-cols-[70px_120px_1fr] gap-3.5 border-b py-2",
                denied && "bg-deny-soft/50",
              )}
            >
              <span className="pt-0.5 font-mono text-xs text-muted-foreground">
                {fmtClock(it.timestamp)}
              </span>
              <span className="pt-0.5 text-xs tracking-wide text-muted-foreground uppercase">
                {it.type}
              </span>
              <div>
                <pre
                  className={cn(
                    "m-0 font-mono text-[13px] break-words whitespace-pre-wrap",
                    dim && "text-muted-foreground",
                  )}
                >
                  {text.length > 700 ? `${text.slice(0, 700)}...` : text}
                </pre>
                {it.decision && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
                    <Badge variant={decisionTone(it.decision.decision)}>
                      {it.decision.decision}
                    </Badge>
                    {it.decision.mode && (
                      <span className="text-muted-foreground">{it.decision.mode}</span>
                    )}
                    {it.decision.policies.map((p) => (
                      <a key={p.id} href={ruleHref(p.id)} title={p.description}>
                        {p.id}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
