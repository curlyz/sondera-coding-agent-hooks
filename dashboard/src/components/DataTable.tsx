import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  Search01Icon,
  UnfoldMoreIcon,
} from "@hugeicons/core-free-icons";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Icon } from "./Icon";

type Props<T> = {
  columns: ColumnDef<T, unknown>[];
  data: T[];
  initialSort?: SortingState;
  filterPlaceholder?: string;
  selectable?: boolean;
  toolbar?: React.ReactNode;
  empty?: string;
  rowClass?: (row: T) => string | undefined;
};

/** One table for rules, coverage, projects and runs: sorting, text filter, column visibility, row selection. */
export function DataTable<T>({
  columns,
  data,
  initialSort = [],
  filterPlaceholder = "Filter",
  selectable = false,
  toolbar,
  empty = "Nothing to show.",
  rowClass,
}: Props<T>) {
  const [sorting, setSorting] = useState<SortingState>(initialSort);
  const [filter, setFilter] = useState("");
  const [visibility, setVisibility] = useState<VisibilityState>({});
  const [selection, setSelection] = useState<RowSelectionState>({});

  const cols: ColumnDef<T, unknown>[] = selectable
    ? [
        {
          id: "select",
          enableSorting: false,
          enableHiding: false,
          header: ({ table }) => (
            <Checkbox
              aria-label="Select all rows"
              checked={
                table.getIsAllRowsSelected()
                  ? true
                  : table.getIsSomeRowsSelected()
                    ? "indeterminate"
                    : false
              }
              onCheckedChange={(v) => table.toggleAllRowsSelected(v === true)}
            />
          ),
          cell: ({ row }) => (
            <Checkbox
              aria-label="Select row"
              checked={row.getIsSelected()}
              onCheckedChange={(v) => row.toggleSelected(v === true)}
            />
          ),
        },
        ...columns,
      ]
    : columns;

  const table = useReactTable({
    data,
    columns: cols,
    state: { sorting, globalFilter: filter, columnVisibility: visibility, rowSelection: selection },
    onSortingChange: setSorting,
    onGlobalFilterChange: setFilter,
    onColumnVisibilityChange: setVisibility,
    onRowSelectionChange: setSelection,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });
  const rows = table.getRowModel().rows;
  const selected = table.getSelectedRowModel().rows.length;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="relative w-64">
          <Icon
            icon={Search01Icon}
            size={14}
            className="absolute top-2.5 left-2.5 text-muted-foreground"
          />
          <Input
            className="pl-8"
            placeholder={filterPlaceholder}
            aria-label={filterPlaceholder}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
        {toolbar}
        <span className="flex-1" />
        {selectable && selected > 0 && (
          <span className="text-sm text-muted-foreground tabular-nums">{selected} selected</span>
        )}
        <span className="text-sm text-muted-foreground tabular-nums">{rows.length} rows</span>
        <Collapsible>
          <CollapsibleTrigger asChild>
            <Button variant="outline" size="sm">
              Columns
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="absolute z-20 mt-1 rounded-md border bg-popover p-2 shadow-sm">
            {table
              .getAllLeafColumns()
              .filter((c) => c.getCanHide())
              .map((c) => (
                <label key={c.id} className="flex items-center gap-2 py-0.5 text-sm">
                  <Checkbox
                    checked={c.getIsVisible()}
                    onCheckedChange={(v) => c.toggleVisibility(v === true)}
                  />
                  {typeof c.columnDef.header === "string" ? c.columnDef.header : c.id}
                </label>
              ))}
          </CollapsibleContent>
        </Collapsible>
      </div>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((g) => (
            <TableRow key={g.id} className="hover:bg-transparent">
              {g.headers.map((h) => {
                const dir = h.column.getIsSorted();
                return (
                  <TableHead
                    key={h.id}
                    aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none"}
                  >
                    {h.isPlaceholder ? null : h.column.getCanSort() ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 gap-1 px-1 text-xs tracking-wide uppercase"
                        onClick={h.column.getToggleSortingHandler()}
                      >
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        <Icon
                          icon={
                            dir === "asc"
                              ? ArrowUp01Icon
                              : dir === "desc"
                                ? ArrowDown01Icon
                                : UnfoldMoreIcon
                          }
                          size={12}
                        />
                      </Button>
                    ) : (
                      flexRender(h.column.columnDef.header, h.getContext())
                    )}
                  </TableHead>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow
              key={r.id}
              data-state={r.getIsSelected() ? "selected" : undefined}
              className={rowClass?.(r.original)}
            >
              {r.getVisibleCells().map((c) => (
                <TableCell key={c.id}>
                  {flexRender(c.column.columnDef.cell, c.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {rows.length === 0 && <p className="py-6 text-muted-foreground">{empty}</p>}
    </div>
  );
}
