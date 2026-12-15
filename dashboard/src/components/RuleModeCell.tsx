import { LockIcon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { RuleMode } from "@/gql/graphql";
import { cn } from "@/lib/utils";
import { useSetRuleMode } from "@/queries";
import { Icon } from "./Icon";

const MODES: { mode: RuleMode; label: string; hint: string }[] = [
  { mode: "ACTIVE", label: "Active", hint: "Blocks" },
  { mode: "MONITOR", label: "Monitor", hint: "Logs only" },
  { mode: "OFF", label: "Off", hint: "Does nothing" },
];
const SOURCE = { DEFAULT: "default", USER: "user-wide", PROJECT: "project override" } as const;

type State = {
  ruleId: string;
  mode: RuleMode;
  source: keyof typeof SOURCE;
  locked: boolean;
  savedIn?: string | null;
};

export function RuleModeCell({ project, state }: { project: string; state: State }) {
  const set = useSetRuleMode(project);
  const change = (mode: RuleMode | null) => {
    const before = state;
    set.mutate(
      { ruleId: state.ruleId, mode },
      {
        onSuccess: (r) => {
          const saved = r.setProjectRuleMode.savedIn ?? "~/.sondera/projects.toml";
          toast(
            mode ? `${state.ruleId}: ${mode.toLowerCase()}` : `${state.ruleId}: back to default`,
            {
              description: `Saved in ${saved}`,
              action: {
                label: "Undo",
                onClick: () =>
                  set.mutate({
                    ruleId: state.ruleId,
                    mode: before.source === "PROJECT" ? before.mode : null,
                  }),
              },
            },
          );
        },
        onError: (e) => toast.error(e.message),
      },
    );
  };
  return (
    <div className="flex items-center gap-2">
      <div
        role="group"
        aria-label={`Mode of ${state.ruleId}`}
        className="inline-flex overflow-hidden rounded-md border"
      >
        {MODES.map((m) => (
          <Tooltip key={m.mode}>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                disabled={state.locked && m.mode !== "ACTIVE"}
                aria-pressed={state.mode === m.mode}
                className={cn(
                  "h-6 rounded-none px-2 text-xs",
                  state.mode === m.mode &&
                    (m.mode === "ACTIVE"
                      ? "bg-allow-soft text-allow"
                      : m.mode === "MONITOR"
                        ? "bg-warn-soft text-warn"
                        : "bg-secondary text-muted-foreground"),
                )}
                onClick={() => change(m.mode)}
              >
                {m.label}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{m.hint}</TooltipContent>
          </Tooltip>
        ))}
      </div>
      {state.locked && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span aria-label="Locked: cannot be loosened">
              <Icon icon={LockIcon} size={14} className="text-muted-foreground" />
            </span>
          </TooltipTrigger>
          <TooltipContent>Locked rule: it cannot be loosened</TooltipContent>
        </Tooltip>
      )}
      <span className="text-xs text-muted-foreground">{SOURCE[state.source]}</span>
      {state.source === "PROJECT" && (
        <Button
          variant="link"
          size="sm"
          className="h-auto px-0 text-xs"
          onClick={() => change(null)}
        >
          Reset to default
        </Button>
      )}
    </div>
  );
}
