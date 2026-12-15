import { Cancel01Icon, PauseIcon, PlayIcon, SidebarRightIcon } from "@hugeicons/core-free-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { gql, subscribe } from "@/api";
import { Badge, decisionTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { fmtClock } from "@/format";
import { describeItem } from "@/lib/transcript";
import { projectHref, ruleHref } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useProjects } from "@/queries";
import { ActivityQuery, ProjectEventsSubscription } from "@/queries/documents";
import { queryKeys } from "@/queries/keys";
import { useActivityStore } from "@/stores/activity-store";
import { useProjectStore } from "@/stores/project-store";
import { Icon } from "./Icon";

/** Decided events of the selected project (all projects when none): refreshed by the subscription, else by short polling. */
function useLiveEvents(project: string | null, paused: boolean) {
  const client = useQueryClient();
  const [live, setLive] = useState(false);
  const key = queryKeys.activity(project);
  const query = useQuery({
    queryKey: key,
    queryFn: async () =>
      (await gql(ActivityQuery, { projectPath: project })).events.edges.map((e) => e.node),
    refetchInterval: paused || live ? false : 2500,
  });
  useEffect(() => {
    if (paused) return;
    return subscribe(
      ProjectEventsSubscription,
      { projectPath: project },
      () => void client.invalidateQueries({ queryKey: key }),
      setLive,
    );
  }, [project, paused, client]);
  return { items: query.data ?? [], live, error: query.error };
}

export function ActivityPanel() {
  const open = useActivityStore((s) => s.open);
  const setOpen = useActivityStore((s) => s.setOpen);
  const deniedOnly = useActivityStore((s) => s.deniedOnly);
  const setDeniedOnly = useActivityStore((s) => s.setDeniedOnly);
  const paused = useActivityStore((s) => s.paused);
  const setPaused = useActivityStore((s) => s.setPaused);
  const project = useProjectStore((s) => s.path);
  const projects = useProjects("");
  const name = project
    ? (projects.data?.find((p) => p.path === project)?.name ?? project.split("/").pop() ?? project)
    : "All projects";
  const { items, live, error } = useLiveEvents(project, paused);
  const [clearedAt, setClearedAt] = useState("");

  const all = useMemo(
    () => items.filter((it) => it.decision && it.timestamp > clearedAt),
    [items, clearedAt],
  );
  const rows = useMemo(
    () => (deniedOnly ? all.filter((it) => it.decision!.decision !== "Allow") : all),
    [all, deniedOnly],
  );
  const denied = all.filter((it) => it.decision!.decision === "Deny").length;
  const span =
    all.length > 1
      ? (Date.parse(all[0]!.timestamp) - Date.parse(all.at(-1)!.timestamp)) / 60000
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
        <h2 className="min-w-0 truncate text-sm font-semibold">Activity</h2>
        {project ? (
          <a className="min-w-0 truncate text-xs" href={projectHref(project)} title={project}>
            {name}
          </a>
        ) : (
          <span className="min-w-0 truncate text-xs text-muted-foreground">{name}</span>
        )}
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
          onClick={() => setClearedAt(items[0]?.timestamp ?? "")}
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
        {error && <p className="p-4 text-sm text-deny">Could not load activity: {error.message}</p>}
        {rows.length === 0 && !error && (
          <p className="p-4 text-sm text-muted-foreground">No decisions yet for {name}.</p>
        )}
        {rows.map((it) => {
          const d = it.decision!;
          const line = describeItem(it).text;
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
                <span className="text-xs text-muted-foreground">{it.agent}</span>
                <span className="flex-1" />
                <Badge variant={decisionTone(d.decision)}>{d.decision}</Badge>
              </div>
              <div className="mt-1 truncate font-mono text-xs" title={line}>
                {line}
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
