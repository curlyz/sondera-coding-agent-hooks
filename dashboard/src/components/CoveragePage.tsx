import type { ColumnDef } from "@tanstack/react-table";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ruleHref } from "@/lib/router";
import { useCoverage } from "@/queries";
import type { ResultOf } from "@graphql-typed-document-node/core";
import type { CoverageQuery } from "@/queries/documents";
import { DataTable } from "./DataTable";

type Row = ResultOf<typeof CoverageQuery>["coverage"]["rows"][number];

const columns: ColumnDef<Row, unknown>[] = [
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
    accessorKey: "realCount",
    header: "Real",
    cell: ({ row }) =>
      row.original.realCount === 0 ? (
        <Badge variant="warn">0</Badge>
      ) : (
        <span className="tabular-nums">{row.original.realCount}</span>
      ),
  },
  {
    accessorKey: "draftCount",
    header: "Draft",
    cell: ({ getValue }) => (
      <span className="text-muted-foreground tabular-nums">{String(getValue())}</span>
    ),
  },
  {
    accessorKey: "todoCount",
    header: "To-do",
    cell: ({ getValue }) => (
      <span className="text-muted-foreground tabular-nums">{String(getValue())}</span>
    ),
  },
  {
    accessorKey: "hasDoc",
    header: "Doc",
    cell: ({ getValue }) =>
      getValue() ? <Badge variant="allow">mdx</Badge> : <Badge variant="warn">missing</Badge>,
  },
  {
    id: "needs",
    header: "Needs",
    accessorFn: (r) => r.needs.join(", "),
    cell: ({ getValue }) => (
      <span className="text-xs text-muted-foreground">{String(getValue()) || "none"}</span>
    ),
  },
];

export function CoveragePage() {
  const { data, error } = useCoverage();
  const [gaps, setGaps] = useState(false);
  const rows = (data?.rows ?? []).filter((r) => !gaps || r.realCount === 0);
  return (
    <div>
      <div className="border-b bg-band px-6 py-5">
        <h1 className="text-2xl font-semibold tracking-tight">Coverage</h1>
        {data && (
          <p className="mt-1 text-muted-foreground tabular-nums">
            {data.rules} rules, {data.real} real, {data.draft} draft and {data.todo} to-do
            scenarios, {data.withoutDoc} without a doc page.
          </p>
        )}
      </div>
      <div className="px-6 py-4">
        {error && <p className="text-deny">Could not load coverage: {error.message}</p>}
        <DataTable
          columns={columns}
          data={rows}
          filterPlaceholder="Filter rules"
          initialSort={[{ id: "category", desc: false }]}
          toolbar={
            <Button
              variant={gaps ? "default" : "outline"}
              size="sm"
              aria-pressed={gaps}
              onClick={() => setGaps(!gaps)}
            >
              No real scenarios
            </Button>
          }
        />
      </div>
    </div>
  );
}
