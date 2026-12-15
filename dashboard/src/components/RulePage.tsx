import { LockIcon } from "@hugeicons/core-free-icons";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { readScenario } from "@/api";
import { exampleKind } from "@/lib/describe";
import { splitSections, isPlaceholder, type Section } from "@/lib/sections";
import { useRule } from "@/queries";
import { useIncidentStats } from "@/queries/incidents";
import { useProjectStore } from "@/stores/project-store";
import { Cedar } from "./Cedar";
import { Icon } from "./Icon";
import { BlockView, useBlocks } from "./Mdx";
import { ExampleCard, Scenarios } from "./Scenarios";
import { Sparkline } from "./Sparkline";
import { Incidents } from "./Incidents";
import type { RuleDetail } from "@/types";

const SEVERITY: Record<string, BadgeTone> = {
  critical: "deny",
  high: "deny",
  medium: "warn",
  low: "neutral",
};

function Band({
  n,
  title,
  hint,
  children,
}: {
  n: number;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-b px-6 py-5">
      <div className="max-w-3xl">
        <h2 className="text-lg font-semibold tracking-tight">
          <span className="mr-2 text-muted-foreground tabular-nums">{n}</span>
          {title}
        </h2>
        {hint && <p className="mb-3 text-sm text-muted-foreground">{hint}</p>}
        {children}
      </div>
    </section>
  );
}

function Prose({ section, rule, empty }: { section?: Section; rule: RuleDetail; empty: string }) {
  if (!section || section.blocks.length === 0 || isPlaceholder(section.blocks))
    return <p className="text-muted-foreground">{empty}</p>;
  return (
    <>
      {section.blocks.map((b, i) => (
        <BlockView key={i} b={b} rule={rule} />
      ))}
    </>
  );
}

function Overview({ rule }: { rule: RuleDetail }) {
  const blocks = useBlocks(rule);
  const sections = splitSections(blocks);
  const by = (k: string) => sections.find((s) => s.key === k);
  const known = new Set(["intro", "bans", "why", "how", "scenarios", "gaps"]);
  const firstBlocked = rule.scenarios.find(
    (it) => exampleKind(it.file, readScenario(it.text).scenario) === "blocked",
  );
  const how = by("how");
  const hasCedarTag = how?.blocks.some(
    (b) => b.kind === "cedar" || (b.kind === "code" && b.lang === "cedar"),
  );
  return (
    <div>
      <Band
        n={1}
        title="What it bans"
        hint="The rule in one sentence, then a real attempt it catches."
      >
        {rule.description && <p className="mb-3 text-base">{rule.description}</p>}
        <Prose section={by("bans")} rule={rule} empty="" />
        {firstBlocked && <ExampleCard rule={rule} it={firstBlocked} />}
      </Band>
      <Band n={2} title="Why it bans it" hint="The harm this prevents.">
        <Prose
          section={by("why")}
          rule={rule}
          empty="The harm story for this rule is not written yet."
        />
      </Band>
      <Band
        n={3}
        title="Why it is built this way"
        hint="How it decides, what it reads, and what it does not catch."
      >
        <Prose section={how} rule={rule} empty="How this rule decides is not written yet." />
        {!hasCedarTag && <Cedar source={rule.cedar} />}
        <p className="mt-3 text-sm text-muted-foreground">
          Facts it reads:{" "}
          {rule.needs.length
            ? rule.needs.map((n) => (
                <code key={n} className="mr-1">
                  {n}
                </code>
              ))
            : "none beyond the event itself"}
        </p>
        <h3 className="mt-5 font-semibold">What it does not catch</h3>
        <Prose section={by("gaps")} rule={rule} empty="No known gaps are recorded." />
      </Band>
      <Band
        n={4}
        title="Examples"
        hint="Blocked attempts, near misses that stay allowed, and known limits."
      >
        <Scenarios rule={rule} />
      </Band>
      {sections
        .filter((s) => !known.has(s.key))
        .map((s) => (
          <section key={s.title} className="border-b px-6 py-5">
            <div className="max-w-3xl">
              <h2 className="mb-2 text-lg font-semibold">{s.title}</h2>
              {s.blocks.map((b, i) => (
                <BlockView key={i} b={b} rule={rule} />
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}

export function RulePage({ id }: { id: string }) {
  const { data: r, error, isLoading } = useRule(id);
  const project = useProjectStore((s) => s.path);
  const stats = useIncidentStats(id, project).data;
  if (error)
    return (
      <p className="p-6 text-muted-foreground">
        Could not load rule <code>{id}</code>: {error.message}
      </p>
    );
  if (isLoading || !r) return <p className="p-6 text-muted-foreground">Loading...</p>;
  const perDay = (stats?.perDay ?? []).map((d) => d.count);
  return (
    <article>
      <header className="border-b bg-band px-6 py-5">
        <nav aria-label="Category" className="text-sm text-muted-foreground">
          <a href="#/rules" className="text-muted-foreground">
            Rules
          </a>
          {r.category.map((c) => (
            <span key={c}> / {c}</span>
          ))}
        </nav>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{r.title}</h1>
        <div className="font-mono text-xs text-muted-foreground">{r.id}</div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge variant={r.effect === "forbid" ? "deny" : "allow"}>{r.effect}</Badge>
          {r.severity && (
            <Badge variant={SEVERITY[r.severity] ?? "neutral"}>severity {r.severity}</Badge>
          )}
          {r.actions.map((a) => (
            <Badge key={a}>{a === "*" ? "any action" : a}</Badge>
          ))}
          <span className="text-sm text-muted-foreground tabular-nums">
            {r.realCount} real, {r.draftCount} draft, {r.todoCount} to-do scenarios
          </span>
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
            <Icon icon={LockIcon} size={13} className="hidden" />
            {stats?.total ?? 0} incidents <Sparkline values={perDay} />
          </span>
        </div>
      </header>
      <Tabs defaultValue="overview">
        <TabsList className="bg-band px-6">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="incidents">Incidents ({stats?.total ?? 0})</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">
          {r.mdx ? (
            <Overview rule={r} />
          ) : (
            <>
              <p className="m-6 mb-0 max-w-3xl rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">
                This rule has no documentation page. Showing the policy and examples only.
              </p>
              <Overview rule={r} />
            </>
          )}
        </TabsContent>
        <TabsContent value="incidents" className="px-6 py-5">
          <Incidents ruleId={r.id} />
        </TabsContent>
      </Tabs>
    </article>
  );
}
