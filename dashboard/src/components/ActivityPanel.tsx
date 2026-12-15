import { Cancel01Icon, PauseIcon, PlayIcon, SidebarRightIcon } from "@hugeicons/core-free-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { gql, subscribe } from "@/api";
import { Badge, decisionTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { fmtClock } from "@/format";
import { describeItem } from "@/lib/transcript";
import { ruleHref } from "@/lib/router";
import { cn } from "@/lib/utils";
import { RunEventsSubscription, RunQuery, RunsQuery } from "@/queries/documents";
import { queryKeys } from "@/queries/keys";
import { useActivityStore } from "@/stores/activity-store";
import { Icon } from "./Icon";

/** The newest run, refreshed by the events subscription and, if that fails, by short polling. */
function useLiveRun(paused: boolean) {
  const client = useQueryClient();
  const [live, setLive] = useState(false);
  const runs = useQuery({
    queryKey: queryKeys.runs(),
    queryFn: async () => (await gql(RunsQuery)).runs.edges.map((e) => e.node),
    refetchInterval: paused ? false : 5000,
  });
  const id = runs.data?.[0]?.id;
  const run = useQuery({
    queryKey: queryKeys.run(id ?? ""),
    enabled: !!id,
    queryFn: async () => (await gql(RunQuery, { id: id! })).run,
    refetchInterval: paused || live ? false : 2000,
  });
  useEffect(() => {
    if (!id || paused) return;
    return subscribe(
      RunEventsSubscription,
      { runId: id },
      () => void client.invalidateQueries({ queryKey: queryKeys.run(id) }),
      setLive,
    );
  }, [id, paused, client]);
  return { run: run.data, live };
}

export function ActivityPanel() {
  const open = useActivityStore((s) => s.open);
  const setOpen = useActivityStore((s) => s.setOpen);
  const deniedOnly = useActivityStore((s) => s.deniedOnly);
  const setDeniedOnly = useActivityStore((s) => s.setDeniedOnly);
  const paused = useActivityStore((s) => s.paused);
  const setPaused = useActivityStore((s) => s.setPaused);
  const { run, live } = useLiveRun(paused);
  const [clearedAt, setClearedAt] = useState("");

  const rows = useMemo(
    () =>
      (run?.items ?? [])
        .filter((it) => it.decision && it.timestamp > clearedAt)
        .filter((it) => !deniedOnly || it.decision!.decision !== "Allow")
        .reverse(),
    [run, deniedOnly, clearedAt],
  );
  const all = (run?.items ?? []).filter((it) => it.decision && it.timestamp > clearedAt);
  const denied = all.filter((it) => it.decision!.decision === "Deny").length;
  const span =
    all.length > 1
      ? (Date.parse(all.at(-1)!.timestamp) - Date.parse(all[0]!.timestamp)) / 60000
      : 0;
  const perMinute = span > 0 ? (all.length / span).toFixed(1) : String(all.length);

  if (!open)
    return (
      <aside className="flex w-10 shrink-0 flex-col items-center border-l bg-card py-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Open activity panel"
          onClick={() => setOpen(true)}
        >
          <Icon icon={SidebarRightIcon} />
        </Button>
      </aside>
    );
  return (
    <aside className="flex w-80 shrink-0 flex-col border-l bg-card" aria-label="Activity">
      <div className="flex items-center gap-1 border-b bg-band px-3 py-2">
        <h2 className="text-sm font-semibold">Activity</h2>
        {live && <Badge variant="allow">live</Badge>}
        <span className="flex-1" />
        <Button
          variant="ghost"
          size="icon"
          aria-label={paused ? "Resume" : "Pause"}
          onClick={() => setPaused(!paused)}
        >
          <Icon icon={paused ? PlayIcon : PauseIcon} size={15} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Clear"
          onClick={() => setClearedAt(run?.items.at(-1)?.timestamp ?? "")}
        >
          <Icon icon={Cancel01Icon} size={15} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Collapse activity panel"
          onClick={() => setOpen(false)}
        >
          <Icon icon={SidebarRightIcon} size={15} />
        </Button>
      </div>
      <div className="flex items-center gap-3 border-b px-3 py-1.5 text-xs text-muted-foreground tabular-nums">
        <span>{all.length - denied} allowed</span>
        <span className="text-deny">{denied} denied</span>
        <span>{perMinute}/min</span>
        <span className="flex-1" />
        <Button
          variant={deniedOnly ? "default" : "outline"}
          size="sm"
          aria-pressed={deniedOnly}
          onClick={() => setDeniedOnly(!deniedOnly)}
        >
          Denied only
        </Button>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        {rows.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">No decisions yet in the newest run.</p>
        )}
        {rows.map((it) => {
          const d = it.decision!;
          return (
            <div
              key={it.id}
              className={cn(
                "row-in border-b px-3 py-2 text-sm",
                d.decision === "Deny" && "bg-deny-soft/40",
              )}
            >
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">
                  {fmtClock(it.timestamp)}
                </span>
                <span className="text-xs text-muted-foreground">{run?.agent?.platform}</span>
                <span className="flex-1" />
                <Badge variant={decisionTone(d.decision)}>{d.decision}</Badge>
              </div>
              <div className="mt-1 truncate font-mono text-xs" title={describeItem(it).text}>
                {describeItem(it).text}
              </div>
              {d.policies.length > 0 && (
                <div className="mt-0.5 truncate text-xs">
                  {d.policies.map((p) => (
                    <a key={p.id} className="mr-2" href={ruleHref(p.id)}>
                      {p.id}
                    </a>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </ScrollArea>
    </aside>
  );
}
