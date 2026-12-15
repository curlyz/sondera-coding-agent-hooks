import {
  Activity01Icon,
  BookOpen01Icon,
  ChartLineData01Icon,
  PlayIcon,
  Shield01Icon,
} from "@hugeicons/core-free-icons";
import { useEffect } from "react";
import { Toaster } from "sonner";
import { ActivityPanel } from "@/components/ActivityPanel";
import { CoveragePage } from "@/components/CoveragePage";
import { Icon } from "@/components/Icon";
import { PlayPage } from "@/components/PlayPage";
import { ProjectPage } from "@/components/ProjectPage";
import { projectHref } from "@/lib/router";
import { useProjectStore } from "@/stores/project-store";
import { RulePage } from "@/components/RulePage";
import { RulesIndex } from "@/components/RulesIndex";
import { RuleTree } from "@/components/RuleTree";
import { RunPage } from "@/components/RunPage";
import { RunsPage } from "@/components/RunsPage";
import { ProjectSwitcher } from "@/components/ProjectSwitcher";
import { ThemeToggle } from "@/components/ThemeToggle";
import { TooltipProvider } from "@/components/ui/tooltip";
import { parseRoute, type Route } from "@/lib/router";
import { useHash } from "@/lib/use-route";
import { cn } from "@/lib/utils";

const NAV = [
  { page: "rules", href: "#/rules", label: "Rules", icon: BookOpen01Icon },
  { page: "coverage", href: "#/coverage", label: "Coverage", icon: ChartLineData01Icon },
  { page: "runs", href: "#/runs", label: "Runs", icon: Activity01Icon },
  { page: "play", href: "#/play", label: "Engine player", icon: PlayIcon },
] as const;

const section = (r: Route) =>
  r.page === "rule" || r.page === "project" ? "rules" : r.page === "run" ? "runs" : r.page;

function Page({ route }: { route: Route }) {
  switch (route.page) {
    case "rules":
      return <RulesIndex />;
    case "rule":
      return <RulePage key={route.id} id={route.id} />;
    case "coverage":
      return <CoveragePage />;
    case "runs":
      return <RunsPage />;
    case "run":
      return <RunPage id={route.id} />;
    case "project":
      return <ProjectPage key={route.path} path={route.path} />;
    case "play":
      return <PlayPage ruleId={route.ruleId} index={route.index} />;
  }
}

export function App() {
  const hash = useHash();
  const route = parseRoute(hash);
  const project = useProjectStore((s) => s.path);
  useEffect(() => {
    document.querySelector("main")?.scrollTo(0, 0);
  }, [hash]);
  const sidebar = route.page === "rules" || route.page === "rule" || route.page === "play";
  return (
    <TooltipProvider>
      <div className="flex h-full flex-col">
        <header className="z-10 flex h-12 shrink-0 items-center gap-6 border-b bg-band px-4">
          <ProjectSwitcher />
          {project && (
            <a href={projectHref(project)} className="text-sm">
              Project page
            </a>
          )}
          <a
            href="#/rules"
            className="flex items-center gap-2 font-semibold tracking-tight text-foreground hover:no-underline"
          >
            <Icon icon={Shield01Icon} size={18} className="text-primary" />
            Sondera
          </a>
          <nav className="flex gap-4">
            {NAV.map((n) => (
              <a
                key={n.page}
                href={n.href}
                aria-current={section(route) === n.page ? "page" : undefined}
                className={cn(
                  "flex items-center gap-1.5 border-b-2 border-transparent py-3 text-sm text-muted-foreground hover:text-foreground hover:no-underline",
                  section(route) === n.page && "border-primary text-foreground",
                )}
              >
                <Icon icon={n.icon} size={15} />
                {n.label}
              </a>
            ))}
          </nav>
          <span className="flex-1" />
          <ThemeToggle />
        </header>
        <div className="flex min-h-0 flex-1">
          {sidebar && (
            <aside className="w-72 shrink-0 border-r bg-card">
              <RuleTree activeId={route.page === "rule" ? route.id : null} />
            </aside>
          )}
          <main className="min-w-0 flex-1 overflow-y-auto">
            <Page route={route} />
          </main>
          <ActivityPanel />
        </div>
      </div>
      <Toaster position="bottom-right" />
    </TooltipProvider>
  );
}
