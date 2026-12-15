import { describe, expect, it } from "vite-plus/test";
import { highlightCedar } from "./cedar";
import { parseMdx } from "./mdx";
import { parseRoute } from "./router";
import { buildTree, filterRules, flatten } from "./tree";
import type { RuleSummary } from "../types";

const rule = (id: string, category: string[], description = ""): RuleSummary => ({
  id,
  description,
  effect: "forbid",
  actions: ["ShellCommand"],
  file: "",
  layout: "folder",
  category,
  title: id,
  severity: null,
  scenarioCount: 0,
  realCount: 0,
  draftCount: 0,
  todoCount: 0,
  hasDoc: true,
  needs: [],
});

describe("highlightCedar", () => {
  it("marks keywords, annotations, entities and like patterns", () => {
    const [a, b] = highlightCedar(
      '@id("x")\nforbid (principal, action == Sondera::Action::"ShellCommand", resource) when { context.command like "*rm -rf*" };',
    );
    expect(a).toContain('class="t-annot"');
    expect(b).toContain('<span class="t-kw">forbid</span>');
    expect(b).toContain('class="t-entity">&quot;ShellCommand&quot;'.replace(/&quot;/g, '"'));
    expect(b).toContain('<span class="t-wild">*</span>');
    expect(b).toContain('<span class="t-op">==</span>');
  });
  it("escapes HTML in strings", () => {
    expect(highlightCedar('"<b>"')[0]).toContain("&lt;b&gt;");
  });
});

describe("parseMdx", () => {
  it("reads frontmatter and the four tags", () => {
    const { meta, blocks } = parseMdx(
      '---\ntitle: "T"\n---\n\n# H\n\n<Cedar/>\n<Scenario name="a b"/>\n<Trace scenario="c"/>\n<Scenarios/>\n',
    );
    expect(meta.title).toBe("T");
    expect(blocks.map((b) => b.kind)).toEqual([
      "heading",
      "cedar",
      "scenario",
      "trace",
      "scenarios",
    ]);
    expect(blocks[2]).toEqual({ kind: "scenario", name: "a b" });
  });
  it("parses lists and paragraphs", () => {
    const { blocks } = parseMdx("one\ntwo\n\n- a\n- b\n");
    expect(blocks).toEqual([
      { kind: "para", text: "one two" },
      { kind: "list", ordered: false, items: ["a", "b"] },
    ]);
  });
});

describe("rule tree", () => {
  const rules = [
    rule("a", ["shell", "git"]),
    rule("b", ["shell", "git"]),
    rule("c", ["file", "write", "secrets"], "keys"),
    rule("d", []),
  ];
  it("nests at any depth with counts", () => {
    const t = buildTree(rules);
    expect(t.count).toBe(4);
    expect(t.rules.map((r) => r.id)).toEqual(["d"]);
    const file = t.children.find((c) => c.name === "file")!;
    expect(file.children[0]!.children[0]!.path).toBe("file/write/secrets");
    expect(t.children.find((c) => c.name === "shell")!.count).toBe(2);
  });
  it("filters over id, description and category", () => {
    expect(filterRules(rules, "keys").map((r) => r.id)).toEqual(["c"]);
    expect(filterRules(rules, "shell git").length).toBe(2);
  });
  it("hides children of collapsed categories", () => {
    const rows = flatten(buildTree(rules), new Set(["shell"]), false);
    expect(rows.some((r) => r.kind === "rule" && r.rule.id === "a")).toBe(false);
    expect(
      flatten(buildTree(rules), new Set(["shell"]), true).some(
        (r) => r.kind === "rule" && r.rule.id === "a",
      ),
    ).toBe(true);
  });
});

describe("parseRoute", () => {
  it("routes", () => {
    expect(parseRoute("#/rules/x")).toEqual({ page: "rule", id: "x" });
    expect(parseRoute("#/play/x/2")).toEqual({ page: "play", ruleId: "x", index: 2 });
    expect(parseRoute("")).toEqual({ page: "rules" });
  });
});
