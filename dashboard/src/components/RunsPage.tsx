import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { fmtTime } from "@/format";
import { useRuns } from "@/queries";
import { DataTable } from "./DataTable";

type Row = NonNullable<ReturnType<typeof useRuns>["data"]>[number];

const columns: ColumnDef<Row, unknown>[] = [
  {
    accessorKey: "id",
    header: "Run",
    cell: ({ row }) => (
      <a className="font-mono" href={`#/runs/${row.original.id}`}>
        {row.original.id.slice(0, 8)}
      </a>
    ),
  },
  {
    id: "agent",
    header: "Agent",
    accessorFn: (r) => `${r.agent?.platform ?? "?"} ${r.agent?.id ?? ""}`,
    cell: ({ getValue }) => <span>{String(getValue())}</span>,
  },
  {
    accessorKey: "eventCount",
    header: "Events",
    cell: ({ getValue }) => <span className="tabular-nums">{String(getValue())}</span>,
  },
  {
    accessorKey: "denyCount",
    header: "Denies",
    cell: ({ row }) =>
      row.original.denyCount ? (
        <Badge variant="deny">{row.original.denyCount}</Badge>
      ) : (
        <span className="text-muted-foreground">0</span>
      ),
  },
  {
    accessorKey: "startedAt",
    header: "Started",
    cell: ({ getValue }) => (
      <span className="text-muted-foreground">{fmtTime(String(getValue()))}</span>
    ),
  },
];

export function RunsPage() {
  const { data, error } = useRuns();
  return (
    <div>
      <div className="border-b bg-band px-6 py-5">
        <h1 className="text-2xl font-semibold tracking-tight">Runs</h1>
        <p className="mt-1 text-muted-foreground">
          {data ? `${data.length} recorded agent sessions.` : ""}
        </p>
      </div>
      <div className="px-6 py-4">
        {error && <p className="text-deny">Could not load runs: {error.message}</p>}
        <DataTable
          columns={columns}
          data={data ?? []}
          filterPlaceholder="Filter runs"
          initialSort={[{ id: "startedAt", desc: true }]}
          empty="No runs yet."
        />
      </div>
    </div>
  );
}
