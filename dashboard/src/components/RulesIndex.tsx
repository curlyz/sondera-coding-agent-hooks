import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { ruleHref } from "@/lib/router";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useMemo } from "react";
import { useResetProject, useRuleStates, useRules } from "@/queries";
import { useRuleIncidentCounts } from "@/queries/incidents";
import { Sparkline } from "./Sparkline";
import { useProjectStore } from "@/stores/project-store";
import { RuleModeCell } from "./RuleModeCell";
import type { RuleSummary } from "@/types";
import { DataTable } from "./DataTable";

type Row = RuleSummary;
const baseColumns: ColumnDef<Row, unknown>[] = [
  {
    accessorKey: "id",
    header: "Rule",
    cell: ({ row }) => (
      <a className="font-mono text-[12.5px]" href={ruleHref(row.original.id)}>
        {row.original.id}
      </a>
    ),
  },
  {
    id: "category",
    header: "Category",
    accessorFn: (r) => r.category.join("/"),
    cell: ({ getValue }) => <span className="text-muted-foreground">{String(getValue())}</span>,
  },
  {
    accessorKey: "effect",
    header: "Effect",
    cell: ({ getValue }) => (
      <Badge variant={getValue() === "forbid" ? "deny" : "allow"}>{String(getValue())}</Badge>
    ),
  },
  {
    accessorKey: "severity",
    header: "Severity",
    cell: ({ getValue }) => (
      <span className="text-muted-foreground">{String(getValue() ?? "")}</span>
    ),
  },
  {
    accessorKey: "realCount",
    header: "Real",
    cell: ({ getValue }) => <span className="tabular-nums">{String(getValue())}</span>,
  },
  {
    accessorKey: "draftCount",
    header: "Draft",
    cell: ({ getValue }) => (
      <span className="text-muted-foreground tabular-nums">{String(getValue())}</span>
    ),
  },
];

export function RulesIndex() {
  const { data, error } = useRules();
  const project = useProjectStore((s) => s.path);
  const states = useRuleStates(project).data;
  const reset = useResetProject(project);
  const counts = useRuleIncidentCounts(project).data;
  const columns = useMemo<ColumnDef<Row, unknown>[]>(() => {
    const incidents: ColumnDef<Row, unknown> = {
      id: "incidents",
      header: "Incidents",
      accessorFn: (r) => counts?.get(r.id)?.total ?? 0,
      cell: ({ row }) => {
        const c = counts?.get(row.original.id);
        return (
          <span className="flex items-center gap-2 tabular-nums">
            {c?.total ?? 0}
            {c && c.total > 0 && <Sparkline values={c.series} />}
          </span>
        );
      },
    };
    if (!project) return [...baseColumns, incidents];
    return [
      ...baseColumns,
      incidents,
      {
        id: "mode",
        header: "Mode here",
        enableSorting: false,
        cell: ({ row }) => {
          const st = states?.find((x) => x.ruleId === row.original.id);
          return st ? (
            <RuleModeCell project={project} state={st} />
          ) : (
            <span className="text-muted-foreground">...</span>
          );
        },
      },
    ];
  }, [project, states, counts]);
  return (
    <div>
      <div className="border-b bg-band px-6 py-5">
        <h1 className="text-2xl font-semibold tracking-tight">Rules</h1>
        <p className="mt-1 max-w-2xl text-muted-foreground">
          Every rule is a Cedar policy with a plain-words explanation and examples. Pick one in the
          tree, or scan the table.
        </p>
      </div>
      <div className="px-6 py-4">
        {error && <p className="text-deny">Could not load rules: {error.message}</p>}
        {project && (
          <Button
            variant="outline"
            size="sm"
            className="mb-2"
            onClick={() =>
              reset.mutate(undefined, {
                onSuccess: () =>
                  toast("Project reset to defaults", {
                    description: "Saved in ~/.sondera/projects.toml",
                  }),
              })
            }
          >
            Reset project to defaults
          </Button>
        )}
        <DataTable
          columns={columns}
          data={data ?? []}
          filterPlaceholder="Filter rules"
          selectable
          initialSort={[{ id: "id", desc: false }]}
        />
      </div>
    </div>
  );
}
