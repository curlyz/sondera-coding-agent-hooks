import { useCallback, useEffect, useRef, useState } from "react";
import { Badge, decisionTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ruleHref } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useExplain } from "@/queries";
import type { ScenarioStep, Stage, Trace } from "@/types";

const STAGE_MS = 1100;
const SPEEDS = [0.5, 1, 2, 4];

type Obj = Record<string, unknown>;
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function summary(s: Stage): string {
  const o = s.output as Obj;
  switch (s.id) {
    case "normalize":
      return String(o.action ?? o.tool ?? "event");
    case "signature":
      return `${arr(o.matches).length} match${arr(o.matches).length === 1 ? "" : "es"}`;
    case "matchers":
      return `${strs(o.matched).length} matched`;
    case "label":
      return String(o.label ?? "none");
    case "context":
      return `${Object.keys(o).length} fields`;
    case "cedar":
      return String(o.decision ?? "");
  }
}

function StageDetail({ s, trace }: { s: Stage; trace: Trace }) {
  const o = s.output as Obj;
  let body: React.ReactNode = null;
  if (s.id === "signature")
    body = arr(o.matches).length ? (
      arr(o.matches).map((m, i) => (
        <div key={i}>
          <code>{String(m.rule)}</code>{" "}
          <span className="text-muted-foreground">
            {String(m.category)}, severity {String(m.severity)}
          </span>
        </div>
      ))
    ) : (
      <span className="text-muted-foreground">No signature matched.</span>
    );
  if (s.id === "matchers")
    body = (
      <>
        {strs(o.matched).length ? (
          strs(o.matched).map((m) => (
            <div key={m}>
              <code>{m}</code> matched
            </div>
          ))
        ) : (
          <span className="text-muted-foreground">No matcher fired.</span>
        )}
        {arr(o.models).map((m, i) => (
          <div key={i} className="text-muted-foreground">
            <code>{String(m.id)}</code> {String(m.verdict)}{" "}
            {m.reason ? `- ${String(m.reason)}` : ""}
          </div>
        ))}
      </>
    );
  if (s.id === "label")
    body = (
      <>
        Information label <b>{String(o.label)}</b>
      </>
    );
  if (s.id === "cedar") {
    const det = new Set(strs(o.determining));
    body = arr(o.policies).map((p) => (
      <div
        key={String(p.id)}
        className={cn(
          "grid grid-cols-[auto_1fr] gap-x-2.5 py-1 transition-opacity",
          p.matched ? "bg-accent/60 pl-1.5" : "opacity-40",
          det.has(String(p.id)) && "font-semibold",
        )}
      >
        <Badge variant={p.effect === "forbid" ? "deny" : "allow"}>{String(p.effect)}</Badge>
        <span>
          <a href={ruleHref(String(p.id))}>{String(p.id)}</a>{" "}
          {p.matched ? <span className="text-muted-foreground">matched</span> : null}
          <br />
          <span className="font-normal text-muted-foreground">{String(p.description ?? "")}</span>
        </span>
      </div>
    ));
  }
  return (
    <div>
      <h3 className="mb-1.5 font-semibold">{s.label}</h3>
      {body}
      <Collapsible defaultOpen={s.id === "context"} className="mt-2.5">
        <CollapsibleTrigger asChild>
          <Button variant="link" size="sm" className="h-auto px-0">
            {s.id === "context" ? "Context JSON" : "Stage output JSON"}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <pre className="max-h-64 overflow-auto rounded-md bg-code p-3 font-mono text-xs">
            {JSON.stringify(o, null, 2)}
          </pre>
        </CollapsibleContent>
      </Collapsible>
      {trace.configs?.length ? (
        <div className="mt-2 text-xs text-muted-foreground">
          configs {trace.configs.map((c) => `${c.dir}@${c.hash}`).join(", ")}
        </div>
      ) : null}
    </div>
  );
}

export function Player({
  step,
  trace,
  autoplay = false,
}: {
  step?: ScenarioStep;
  trace?: Trace;
  autoplay?: boolean;
}) {
  const explained = useExplain(trace ? null : (step ?? null));
  const result = trace ? { trace, source: "engine" as const } : explained.data;
  const stages = result?.trace.stages ?? [];
  const n = stages.length;
  const [pos, setPos] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const posRef = useRef(pos);
  posRef.current = pos;

  useEffect(() => {
    setPos(-1);
    setPlaying(autoplay && !reduced() && n > 0);
  }, [n, autoplay, result?.trace]);

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(
      () => {
        if (posRef.current >= n) return setPlaying(false);
        const next = posRef.current + 1;
        setPos(next);
        if (next >= n) setPlaying(false);
      },
      pos === -1 ? 350 : STAGE_MS / speed,
    );
    return () => clearTimeout(t);
  }, [playing, pos, speed, n]);

  const go = useCallback(
    (to: number) => {
      setPlaying(false);
      setPos(Math.max(-1, Math.min(n, to)));
    },
    [n],
  );
  const toggle = () => {
    if (playing) return setPlaying(false);
    if (reduced()) return go(pos + 1 > n ? -1 : pos + 1);
    if (pos >= n) setPos(-1);
    setPlaying(true);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "SELECT" || tag === "INPUT") return;
    if (e.key === " " && tag !== "BUTTON") {
      e.preventDefault();
      toggle();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      go(pos + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(pos - 1);
    } else if (e.key === "Home") go(-1);
    else if (e.key === "End") go(n);
  };

  if (explained.error && !trace)
    return (
      <p className="rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">
        Could not explain: {explained.error.message}
      </p>
    );
  if (!result) return <p className="text-muted-foreground">Loading trace...</p>;
  const t = result.trace;
  const done = pos >= n;
  const pct = pos < 0 || n < 2 ? 0 : Math.min(pos, n - 1) / (n - 1);
  const cedar = stages.find((s) => s.id === "cedar");
  const determining = strs((cedar?.output as Obj | undefined)?.determining);
  const ms = `${0.5 / speed}s`;

  return (
    <div
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-label="Engine player"
      className="border-y py-3.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {result.source === "sample" && (
        <div className="mb-2.5 rounded-md bg-warn-soft px-3 py-1.5 text-sm text-warn">
          Showing the sample trace <b>{"sampleName" in result ? result.sampleName : ""}</b>: the
          engine could not be reached ({"reason" in result ? result.reason : ""}).
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={toggle}>{playing ? "Pause" : done ? "Replay" : "Play"}</Button>
        <Button variant="outline" disabled={pos < 0} onClick={() => go(pos - 1)}>
          Back
        </Button>
        <Button variant="outline" disabled={done} onClick={() => go(pos + 1)}>
          Step
        </Button>
        <span className="flex-1" />
        <label className="text-sm text-muted-foreground">
          Speed{" "}
          <select
            className="rounded-md border border-input bg-background px-1 py-0.5"
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}x
              </option>
            ))}
          </select>
        </label>
        <span className="text-xs text-muted-foreground">space plays, arrows step</span>
      </div>
      <div className="py-2.5 font-mono text-[13px] break-all">{JSON.stringify(t.event)}</div>
      <div className="relative mt-5 mb-2 grid grid-cols-6">
        <div className="absolute top-[11px] right-[calc(100%/12)] left-[calc(100%/12)] h-0.5 bg-border">
          <div
            className="h-full bg-primary transition-[width] ease-out"
            style={{ width: `${pct * 100}%`, transitionDuration: ms }}
          />
        </div>
        <div
          className={cn(
            "absolute top-1 size-4 -ml-2 rounded-full bg-primary ring-4 ring-primary/20 transition-[left] ease-out",
            done && (t.decision === "Allow" ? "bg-allow ring-allow/20" : "bg-deny ring-deny/20"),
          )}
          style={{ left: `calc(100% / 12 + (100% - 100% / 6) * ${pct})`, transitionDuration: ms }}
        />
        {stages.map((s, i) => (
          <button
            key={s.id}
            onClick={() => go(i)}
            aria-current={i === pos ? "step" : undefined}
            className={cn(
              "pt-8 text-center text-[13px] opacity-50 transition-opacity outline-none focus-visible:ring-2 focus-visible:ring-ring",
              i <= pos && "opacity-100",
            )}
          >
            <b className="block font-semibold">{s.label}</b>
            <span className="text-xs text-muted-foreground">{pos >= i ? summary(s) : "..."}</span>
          </button>
        ))}
      </div>
      <div className="mt-2 min-h-24 border-t pt-3" aria-live="polite">
        {done ? (
          <>
            <div className="mb-2 flex flex-wrap items-center gap-2.5">
              <Badge variant={decisionTone(t.decision)}>{t.decision}</Badge>
              <span className="text-muted-foreground">{t.mode} mode</span>
              {determining.length ? (
                <span>
                  decided by{" "}
                  {determining.map((d, i) => (
                    <span key={d}>
                      {i ? ", " : ""}
                      <a href={ruleHref(d)}>{d}</a>
                    </span>
                  ))}
                </span>
              ) : (
                <span className="text-muted-foreground">
                  no forbid fired: the default permit applies
                </span>
              )}
            </div>
            {cedar && <StageDetail s={cedar} trace={t} />}
          </>
        ) : stages[pos] ? (
          <StageDetail s={stages[pos]} trace={t} />
        ) : (
          <p className="text-muted-foreground">
            Press Play or the right arrow: the event enters the pipeline.
          </p>
        )}
      </div>
    </div>
  );
}
