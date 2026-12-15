import { Alert02Icon } from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { eventDetail } from "@/lib/describe";
import { useIncidents, useMarkFalsePositive, type Incident } from "@/queries/incidents";
import { useProjectStore } from "@/stores/project-store";
import { Icon } from "./Icon";
import { Player } from "./Player";

const OUTCOME: Record<string, string> = {
  RETRIED_DIFFERENTLY: "The agent tried a different way.",
  ASKED_USER: "The agent asked you what to do.",
  STOPPED: "The agent stopped.",
  CONTINUED: "The agent carried on.",
  UNKNOWN: "We could not tell what happened next.",
};

type Action = { tool?: string; input?: Record<string, unknown> } & Record<string, unknown>;
const actionOf = (i: Incident): { tool: string; input: Record<string, unknown> } => {
  const a = (i.action ?? {}) as Action;
  return { tool: String(a.tool ?? "Bash"), input: a.input ?? a };
};

function chip(i: Incident) {
  if (!i.enforced) return <Badge variant="warn">WOULD HAVE BLOCKED</Badge>;
  return i.decision.decision === "Escalate" ? (
    <Badge variant="warn">ESCALATED</Badge>
  ) : (
    <Badge variant="deny">BLOCKED</Badge>
  );
}

/** The attempted action, cut to a few lines with a Show all toggle. */
function ActionText({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  const long = text.length > 320 || text.split("\n").length > 4;
  return (
    <div className="mt-1">
      <pre
        className={`overflow-x-auto rounded-md bg-code px-3 py-2 font-mono text-[13px] break-all whitespace-pre-wrap ${all ? "" : "line-clamp-4"}`}
      >
        {text}
      </pre>
      {long && (
        <Button
          variant="link"
          size="sm"
          className="h-auto px-0 text-xs"
          onClick={() => setAll(!all)}
        >
          {all ? "Show less" : "Show all"}
        </Button>
      )}
    </div>
  );
}

/** Opens its children and scrolls them into view, so a replay is never left off screen. */
function InView({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);
  return (
    <div ref={ref} className="mt-2 scroll-mb-4">
      {children}
    </div>
  );
}

export function IncidentCard({
  i,
  ruleId,
  project,
}: {
  i: Incident;
  ruleId: string;
  project: string | null;
}) {
  const mark = useMarkFalsePositive(ruleId, project);
  const [replay, setReplay] = useState(false);
  const fp = i.falsePositive;
  const act = actionOf(i);
  return (
    <article className="border-t py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {chip(i)}
        <span className="font-medium">{new Date(i.at).toLocaleString()}</span>
        <span className="text-muted-foreground">{i.project?.name ?? ""}</span>
        <span className="font-mono text-xs text-muted-foreground">{i.cwd}</span>
        {fp && <Badge variant="outline">false positive</Badge>}
      </div>
      <div className="mt-2 text-sm text-muted-foreground">The agent tried:</div>
      <ActionText text={eventDetail({ tool: act.tool, input: act.input })} />
      <p className="mt-2 text-sm">
        <span className="text-muted-foreground">How it was prevented: </span>
        {i.reason}
      </p>
      <p className="mt-1 text-sm">
        <span className="text-muted-foreground">What happened next: </span>
        {OUTCOME[i.outcome] ?? OUTCOME.UNKNOWN}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <Button size="sm" variant="outline" onClick={() => setReplay(!replay)}>
          {replay ? "Close replay" : "Replay in engine"}
        </Button>
        <Button
          size="sm"
          variant={fp ? "default" : "ghost"}
          aria-pressed={fp}
          onClick={() => mark.mutate({ id: i.id, value: !fp })}
        >
          Mark as false positive
        </Button>
        <a className="px-2 text-sm" href={`#/runs/${i.sessionId}`}>
          Open session
        </a>
        <Collapsible>
          <CollapsibleTrigger asChild>
            <Button size="sm" variant="ghost">
              What the user had asked
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="mt-2 border-l-2 pl-3 text-sm">
              {i.conversation.map((c, n) => (
                <p key={n}>
                  <b className="text-muted-foreground">{c.role}</b> {c.text}
                </p>
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
      {replay && (
        <InView>
          <Player
            step={{
              event: { tool: act.tool, input: act.input, cwd: i.cwd ?? undefined },
              expect: { decision: i.decision.decision },
            }}
            autoplay
          />
        </InView>
      )}
    </article>
  );
}

export function Incidents({ ruleId }: { ruleId: string }) {
  const project = useProjectStore((s) => s.path);
  const { data, error } = useIncidents(ruleId, project);
  const [since, setSince] = useState("");
  const rows = (data ?? [])
    .filter((i) => !since || i.at >= since)
    .sort((a, b) => b.at.localeCompare(a.at));
  return (
    <div className="max-w-3xl">
      {error && <p className="mb-3 text-sm text-deny">Could not load incidents: {error.message}</p>}
      <div className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
        {project ? `Project: ${project}` : "All projects"}
        <Input
          className="ml-auto max-w-44"
          type="date"
          aria-label="Since date"
          value={since}
          onChange={(e) => setSince(e.target.value)}
        />
      </div>
      {rows.length === 0 ? (
        <div className="flex items-center gap-2 py-6 text-muted-foreground">
          <Icon icon={Alert02Icon} size={18} />
          This rule has not fired yet. When an agent trips it, the attempt and how it was stopped
          will appear here.
        </div>
      ) : (
        rows.map((i) => <IncidentCard key={i.id} i={i} ruleId={ruleId} project={project} />)
      )}
    </div>
  );
}
