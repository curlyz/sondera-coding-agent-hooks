import { PlayIcon, Refresh01Icon } from "@hugeicons/core-free-icons";
import { useMemo, useState } from "react";
import { readScenario } from "@/api";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { eventDetail, eventVerb, exampleKind, KIND_ORDER, type ExampleKind } from "@/lib/describe";
import { useRunScenarios } from "@/queries";
import type { RuleDetail, RunScenario } from "@/types";
import { Icon } from "./Icon";
import { Player } from "./Player";

type Item = RuleDetail["scenarios"][number];

const GROUPS: Record<ExampleKind, { title: string; note: string }> = {
  blocked: { title: "Blocked examples", note: "What the agent tries, and the engine says no." },
  allowed: { title: "Still allowed", note: "Near misses that look similar but are fine." },
  gap: { title: "Slips through", note: "Known limits: the rule does not catch these today." },
};

function chip(kind: ExampleKind, decision: string | undefined): { label: string; tone: BadgeTone } {
  if (kind === "gap") return { label: "SLIPS THROUGH", tone: "warn" };
  if (kind === "allowed") return { label: "STILL ALLOWED", tone: "allow" };
  return decision === "Escalate"
    ? { label: "ESCALATED", tone: "warn" }
    : { label: "BLOCKED", tone: "deny" };
}

function matches(it: Item, name: string) {
  return it.name === name || it.file === name || it.file.replace(/\.ya?ml$/, "") === name;
}

function Diff({ r }: { r: RunScenario }) {
  if (r.passed) return null;
  if (r.error)
    return (
      <div className="mt-2 rounded-md bg-deny-soft px-3 py-2 font-mono text-xs text-deny">
        error {r.error}
      </div>
    );
  return (
    <>
      {r.steps
        .filter((s) => s.failures.length || s.decision !== s.expected)
        .map((s) => (
          <div
            key={s.index}
            className="mt-2 rounded-md bg-deny-soft px-3 py-2 font-mono text-xs leading-6"
          >
            <div>step {s.index + 1}</div>
            <div className="text-allow">- expected {s.expected ?? "(none)"}</div>
            <div className="text-deny">
              + actual {s.decision}
              {s.determining.length ? ` via ${s.determining.join(", ")}` : ""}
            </div>
            {s.failures.map((f, i) => (
              <div key={i}>{f}</div>
            ))}
          </div>
        ))}
    </>
  );
}

export function ExampleCard({
  rule,
  it,
  result,
  forceOpen = false,
}: {
  rule: RuleDetail;
  it: Item;
  result?: RunScenario;
  forceOpen?: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const { scenario: s, error, steps } = useMemo(() => readScenario(it.text), [it.text]);
  const first = steps[0];
  const kind = exampleKind(it.file, s);
  const decision = s?.expect?.decision ?? first?.expect?.decision;
  const c = chip(kind, decision);
  const because = s?.why ?? `${it.name ?? it.file}. ${rule.description}`.trim();
  const showPlayer = playing || forceOpen;
  return (
    <div className="border-t py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={c.tone}>{c.label}</Badge>
        {s?.draft === true && <Badge variant="outline">DRAFT</Badge>}
        {s?.todo && <Badge variant="outline">TODO</Badge>}
        {result && (
          <Badge variant={result.passed ? "allow" : "deny"}>
            {result.passed ? "engine agrees" : "engine disagrees"}
          </Badge>
        )}
        <span className="ml-1 font-medium">{it.name ?? it.file}</span>
      </div>
      {first ? (
        <>
          <div className="mt-2 text-sm text-muted-foreground">
            The agent {eventVerb(first.event)}
            {steps.length > 1 ? ` (first of ${steps.length} steps)` : ""}:
          </div>
          <pre className="mt-1 overflow-x-auto rounded-md bg-code px-3 py-2 font-mono text-[13px] whitespace-pre-wrap break-all">
            {eventDetail(first.event)}
          </pre>
        </>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">This scenario has no event yet.</p>
      )}
      <p className="mt-2 text-sm">
        <span className="text-muted-foreground">Because </span>
        {because}
      </p>
      {s?.todo && <p className="mt-1 text-sm text-warn">{s.todo}</p>}
      {error && (
        <p className="mt-2 rounded-md bg-warn-soft px-3 py-1.5 text-sm text-warn">
          Invalid YAML in {it.file}: {error}
        </p>
      )}
      {result && <Diff r={result} />}
      <div className="mt-2 flex items-center gap-1">
        {first && (
          <Button size="sm" variant="outline" onClick={() => setPlaying(!playing)}>
            <Icon icon={PlayIcon} size={14} />
            {showPlayer ? "Close replay" : "Replay in engine"}
          </Button>
        )}
        <Collapsible defaultOpen={forceOpen}>
          <CollapsibleTrigger asChild>
            <Button size="sm" variant="ghost">
              Raw event
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-code p-3 font-mono text-xs">
              {it.text}
            </pre>
          </CollapsibleContent>
        </Collapsible>
      </div>
      {showPlayer && first && (
        <div className="mt-2">
          <Player step={first} autoplay={!forceOpen} />
        </div>
      )}
    </div>
  );
}

export function Scenarios({
  rule,
  only,
  player = false,
}: {
  rule: RuleDetail;
  only?: string;
  player?: boolean;
}) {
  const run = useRunScenarios(rule.id);
  const items = only ? rule.scenarios.filter((it) => matches(it, only)) : rule.scenarios;
  const groups = useMemo(
    () =>
      KIND_ORDER.map((k) => ({
        kind: k,
        items: items.filter((it) => exampleKind(it.file, readScenario(it.text).scenario) === k),
      })).filter((g) => g.items.length),
    [items],
  );
  if (!items.length)
    return (
      <p className="text-muted-foreground">
        {only ? `Scenario "${only}" was not found.` : "No scenarios for this rule yet."}
      </p>
    );
  const report = run.data;
  const card = (it: Item) => (
    <ExampleCard
      key={it.file}
      rule={rule}
      it={it}
      result={report?.find((r) => r.file === it.file)}
      forceOpen={player && !!only}
    />
  );
  if (only) return <div>{items.map(card)}</div>;
  return (
    <div>
      <div className="flex items-center gap-3 pb-3">
        <Button variant="outline" disabled={run.isPending} onClick={() => run.mutate()}>
          <Icon icon={Refresh01Icon} size={14} />
          {run.isPending ? "Running..." : "Check all against the engine"}
        </Button>
        {report && (
          <span className="text-sm text-muted-foreground">
            {report.filter((r) => r.passed).length} of {report.length} agree
          </span>
        )}
        {run.error && <span className="text-sm text-deny">Could not run: {run.error.message}</span>}
      </div>
      {groups.map((g) => (
        <section key={g.kind} className="mb-5">
          <h3 className="flex items-baseline gap-2 border-b pb-1.5 font-semibold">
            {GROUPS[g.kind].title}
            <span className="text-xs font-normal text-muted-foreground tabular-nums">
              {g.items.length}
            </span>
            <span className="text-xs font-normal text-muted-foreground">{GROUPS[g.kind].note}</span>
          </h3>
          {g.items.map(card)}
        </section>
      ))}
    </div>
  );
}
