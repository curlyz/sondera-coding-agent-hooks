import { ArrowDown01Icon, FolderOpenIcon, PinIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { usePinProject, useProjects } from "@/queries";
import { useProjectStore } from "@/stores/project-store";
import { Icon } from "./Icon";

export function ProjectSwitcher() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const path = useProjectStore((s) => s.path);
  const setPath = useProjectStore((s) => s.setPath);
  const { data, error } = useProjects(search);
  const pin = usePinProject();
  const current = (useProjects("").data ?? []).find((p) => p.path === path);
  const rows = [...(data ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className="max-w-56 justify-start gap-2"
          aria-label="Switch project"
        >
          <Icon icon={FolderOpenIcon} size={15} />
          <span className="truncate">{path ? (current?.name ?? path) : "All projects"}</span>
          <Icon icon={ArrowDown01Icon} size={13} className="ml-auto" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <div className="border-b px-4 pt-4 pb-3">
          <DialogTitle className="font-semibold">Open project</DialogTitle>
          <DialogDescription className="mb-2 text-sm text-muted-foreground">
            Projects found on this computer. The choice scopes rule modes, activity and incidents.
          </DialogDescription>
          <div className="relative">
            <Icon
              icon={Search01Icon}
              size={14}
              className="absolute top-2.5 left-2.5 text-muted-foreground"
            />
            <Input
              className="pl-8"
              autoFocus
              placeholder="Search projects"
              aria-label="Search projects"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Button
            variant="ghost"
            className={cn(
              "h-9 w-full justify-start rounded-none border-b px-4",
              path === null && "bg-accent",
            )}
            onClick={() => {
              setPath(null);
              setOpen(false);
            }}
          >
            All projects
          </Button>
          {error && (
            <p className="p-4 text-sm text-deny">Could not load projects: {error.message}</p>
          )}
          {rows.map((p) => (
            <div
              key={p.path}
              className={cn(
                "flex items-center gap-2 border-b px-4 py-2",
                p.path === path && "bg-accent",
              )}
            >
              <Button
                variant="ghost"
                className="h-auto min-w-0 flex-1 justify-start px-0 py-0 text-left whitespace-normal hover:bg-transparent"
                onClick={() => {
                  setPath(p.path);
                  setOpen(false);
                }}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="block truncate font-mono text-xs text-muted-foreground">
                    {p.path}
                  </span>
                </span>
              </Button>
              <Badge>{p.kind}</Badge>
              {p.hasSondera && <Badge variant="allow">sondera</Badge>}
              {p.denies > 0 && <Badge variant="deny">{p.denies}</Badge>}
              <Button
                variant={p.pinned ? "default" : "ghost"}
                size="icon"
                aria-label={p.pinned ? "Unpin" : "Pin"}
                aria-pressed={p.pinned}
                onClick={() => pin.mutate({ path: p.path, pinned: !p.pinned })}
              >
                <Icon icon={PinIcon} size={14} />
              </Button>
            </div>
          ))}
          {data?.length === 0 && (
            <p className="p-4 text-sm text-muted-foreground">No project matches.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
