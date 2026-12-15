import { useMemo } from "react";
import { inline } from "@/lib/inline";
import { parseMdx, type Block } from "@/lib/mdx";
import type { RuleDetail } from "@/types";
import { Cedar } from "./Cedar";
import { Scenarios } from "./Scenarios";

const html = (s: string) => ({ __html: inline(s) });

export function BlockView({ b, rule }: { b: Block; rule: RuleDetail }) {
  switch (b.kind) {
    case "heading":
      return b.level <= 2 ? (
        <h2
          className="mt-6 text-lg font-semibold tracking-tight"
          dangerouslySetInnerHTML={html(b.text)}
        />
      ) : (
        <h3 className="mt-4 font-semibold" dangerouslySetInnerHTML={html(b.text)} />
      );
    case "para":
      return <p className="mb-3" dangerouslySetInnerHTML={html(b.text)} />;
    case "quote":
      return (
        <blockquote
          className="mb-3 border-l-2 pl-3 text-muted-foreground"
          dangerouslySetInnerHTML={html(b.text)}
        />
      );
    case "rule":
      return <hr className="my-5 border-border" />;
    case "code":
      return b.lang === "cedar" ? (
        <div className="my-3">
          <Cedar source={b.text} />
        </div>
      ) : (
        <pre className="mb-3 overflow-x-auto rounded-md bg-code p-3 font-mono text-[13px]">
          {b.text}
        </pre>
      );
    case "list": {
      const Tag = b.ordered ? "ol" : "ul";
      return (
        <Tag className={`mb-3 pl-5 ${b.ordered ? "list-decimal" : "list-disc"}`}>
          {b.items.map((it, i) => (
            <li key={i} className="mb-1" dangerouslySetInnerHTML={html(it)} />
          ))}
        </Tag>
      );
    }
    case "cedar":
      return (
        <div className="my-3">
          <Cedar source={rule.cedar} />
        </div>
      );
    case "scenarios":
      return <Scenarios rule={rule} />;
    case "scenario":
      return <Scenarios rule={rule} only={b.name} />;
    case "trace":
      return <Scenarios rule={rule} only={b.scenario} player />;
  }
}

export function useBlocks(rule: RuleDetail): Block[] {
  return useMemo(() => {
    const all = parseMdx(rule.mdx ?? "").blocks;
    return all[0]?.kind === "heading" && all[0].level === 1 ? all.slice(1) : all;
  }, [rule.mdx]);
}
