import { Alert02Icon } from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { ruleHref } from "@/lib/router";
import { useProjectIncidents } from "@/queries/incidents";
import { Icon } from "./Icon";
import { IncidentCard } from "./Incidents";

export function ProjectPage({ path }: { path: string }) {
  const { data, error, isLoading } = useProjectIncidents(path);
  if (error)
    return <p className="p-6 text-muted-foreground">Could not load project: {error.message}</p>;
  if (isLoading || !data) return <p className="p-6 text-muted-foreground">Loading...</p>;
  const p = data.project;
  const rows = data.incidents.edges.map((e) => e.node);
  return (
    <div>
      <div className="border-b bg-band px-6 py-5">
        <a href="#/rules" className="text-sm">
          Rules
        </a>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{p?.name ?? path}</h1>
        <div className="font-mono text-xs text-muted-foreground">{path}</div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground tabular-nums">
          {p && <Badge>{p.kind}</Badge>}
          <span>{p?.runs ?? 0} runs</span>
          <span>{p?.denies ?? 0} denies</span>
          <span>{data.incidents.totalCount} incidents</span>
        </div>
      </div>
      <section className="px-6 py-5">
        <h2 className="mb-2 text-lg font-semibold tracking-tight">Incidents in this project</h2>
        <div className="max-w-3xl">
          {rows.length === 0 && (
            <div className="flex items-center gap-2 py-6 text-muted-foreground">
              <Icon icon={Alert02Icon} size={18} />
              No rule has fired in this project yet.
            </div>
          )}
          {rows.map((i) => (
            <div key={i.id}>
              <div className="pt-3 text-sm">
                Rule <a href={ruleHref(i.rule.id)}>{i.rule.title}</a>
              </div>
              <IncidentCard i={i} ruleId={i.rule.id} project={path} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
