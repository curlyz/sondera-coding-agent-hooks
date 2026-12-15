import type { RuleSummary } from "../types";

export type TreeNode = {
  name: string;
  /** category path joined with "/" (empty for the root) */
  path: string;
  children: TreeNode[];
  rules: RuleSummary[];
  /** rules in this node and everything below it */
  count: number;
};

/** Builds a category tree at any depth from each rule's category segments. */
export function buildTree(rules: RuleSummary[]): TreeNode {
  const root: TreeNode = { name: "", path: "", children: [], rules: [], count: 0 };
  for (const rule of rules) {
    let node = root;
    node.count++;
    let path = "";
    for (const seg of rule.category ?? []) {
      path = path ? `${path}/${seg}` : seg;
      let next = node.children.find((c) => c.name === seg);
      if (!next) {
        next = { name: seg, path, children: [], rules: [], count: 0 };
        node.children.push(next);
      }
      next.count++;
      node = next;
    }
    node.rules.push(rule);
  }
  sortNode(root);
  return root;
}

function sortNode(n: TreeNode): void {
  n.children.sort((a, b) => a.name.localeCompare(b.name));
  n.rules.sort((a, b) => a.id.localeCompare(b.id));
  n.children.forEach(sortNode);
}

/** Case-insensitive match over id, description, title and category. */
export function filterRules(rules: RuleSummary[], query: string): RuleSummary[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return rules;
  return rules.filter((r) => {
    const hay =
      `${r.id} ${r.title ?? ""} ${r.description} ${(r.category ?? []).join("/")}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

export type FlatRow =
  | { kind: "category"; node: TreeNode; depth: number }
  | { kind: "rule"; rule: RuleSummary; depth: number };

/** Visible rows in display order, honoring collapsed categories (everything open while searching). */
export function flatten(
  root: TreeNode,
  collapsed: ReadonlySet<string>,
  forceOpen: boolean,
): FlatRow[] {
  const rows: FlatRow[] = [];
  const visit = (n: TreeNode, depth: number) => {
    for (const c of n.children) {
      rows.push({ kind: "category", node: c, depth });
      if (forceOpen || !collapsed.has(c.path)) visit(c, depth + 1);
    }
    for (const rule of n.rules) rows.push({ kind: "rule", rule, depth });
  };
  visit(root, 0);
  return rows;
}
