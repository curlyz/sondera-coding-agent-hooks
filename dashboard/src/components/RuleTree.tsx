import { ArrowDown01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { Icon } from "./Icon";
import { useEffect, useMemo, useRef } from "react";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { buildTree, filterRules, flatten, type FlatRow } from "@/lib/tree";
import { cn } from "@/lib/utils";
import { ruleHref } from "@/lib/router";
import { useRules } from "@/queries";
import { useSearchStore } from "@/stores/search-store";
import { useTreeStore } from "@/stores/tree-store";

export function RuleTree({ activeId }: { activeId: string | null }) {
  const { data, isLoading, error } = useRules();
  const query = useSearchStore((s) => s.query);
  const setQuery = useSearchStore((s) => s.setQuery);
  const collapsed = useTreeStore((s) => s.collapsed);
  const toggle = useTreeStore((s) => s.toggle);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const rows = useMemo(() => {
    const matches = filterRules(data ?? [], query);
    return flatten(buildTree(matches), collapsed, query.trim() !== "");
  }, [data, query, collapsed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const items = () => [...(listRef.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];

  const onKeyDown = (e: React.KeyboardEvent) => {
    const els = items();
    const i = els.indexOf(document.activeElement as HTMLElement);
    const row = i >= 0 ? rows[i] : undefined;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      els[Math.min(els.length - 1, i + 1)]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (i <= 0) searchRef.current?.focus();
      else els[i - 1]?.focus();
    } else if (e.key === "ArrowRight" && row?.kind === "category") {
      e.preventDefault();
      toggle(row.node.path, true);
    } else if (e.key === "ArrowLeft" && row?.kind === "category") {
      e.preventDefault();
      toggle(row.node.path, false);
    }
  };

  const renderRow = (row: FlatRow) => {
    const pad = { paddingLeft: 8 + row.depth * 14 };
    if (row.kind === "category") {
      const open = query.trim() !== "" || !collapsed.has(row.node.path);
      return (
        <button
          key={`c:${row.node.path}`}
          data-row
          role="treeitem"
          aria-expanded={open}
          style={pad}
          onClick={() => toggle(row.node.path)}
          className="flex w-full items-center gap-1 rounded-sm py-1 pr-2 text-left text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Icon icon={open ? ArrowDown01Icon : ArrowRight01Icon} size={14} />
          <span className="truncate">{row.node.name}</span>
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
            {row.node.count}
          </span>
        </button>
      );
    }
    const active = row.rule.id === activeId;
    return (
      <a
        key={`r:${row.rule.id}`}
        data-row
        role="treeitem"
        aria-selected={active}
        href={ruleHref(row.rule.id)}
        style={{ paddingLeft: 8 + row.depth * 14 + 18 }}
        title={row.rule.description}
        className={cn(
          "block truncate rounded-sm py-1 pr-2 font-mono text-[12.5px] text-foreground outline-none hover:bg-accent hover:no-underline focus-visible:ring-2 focus-visible:ring-ring",
          active && "bg-accent text-accent-foreground",
        )}
      >
        {row.rule.id}
      </a>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <div className="border-b p-2">
        <Input
          ref={searchRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              items()[0]?.focus();
            } else if (e.key === "Escape") setQuery("");
          }}
          placeholder="Search rules  ( / )"
          aria-label="Search rules"
        />
        <div className="mt-1 text-xs text-muted-foreground tabular-nums">
          {data ? `${rows.filter((r) => r.kind === "rule").length} of ${data.length} rules` : ""}
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div ref={listRef} role="tree" aria-label="Rules" onKeyDown={onKeyDown} className="p-1">
          {isLoading && <p className="p-3 text-sm text-muted-foreground">Loading rules...</p>}
          {error && (
            <p className="p-3 text-sm text-deny">Could not load rules: {String(error.message)}</p>
          )}
          {rows.map(renderRow)}
        </div>
      </ScrollArea>
    </div>
  );
}
