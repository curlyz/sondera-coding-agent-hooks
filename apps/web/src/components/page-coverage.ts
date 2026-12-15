import { LitElement, css, html } from "lit";
import { customElement, state } from "lit/decorators.js";
import { api } from "../api";
import { base } from "../styles";
import type { RuleSummary } from "../types";

type Col = "id" | "realCount" | "draftCount" | "todoCount" | "hasDoc" | "needs";
const COLS: { key: Col; label: string }[] = [
  { key: "id", label: "Rule" },
  { key: "realCount", label: "Real scenarios" },
  { key: "draftCount", label: "Draft scenarios" },
  { key: "todoCount", label: "To-do stubs" },
  { key: "hasDoc", label: "Has mdx" },
  { key: "needs", label: "Depends on" },
];

@customElement("page-coverage")
export class PageCoverage extends LitElement {
  @state() private rules: RuleSummary[] | null = null;
  @state() private error = "";
  @state() private sort: Col = "realCount";
  @state() private sortDir = 1;
  @state() private onlyNone = false;
  static styles = [
    base,
    css`
      table { width: 100%; border-collapse: collapse; font-size: 13px; }
      th, td { text-align: left; padding: 7px 10px 7px 0; border-bottom: 1px solid var(--line); vertical-align: baseline; }
      th { font-size: 12px; color: var(--muted); font-weight: 600; cursor: pointer; user-select: none; white-space: nowrap; }
      th[aria-sort] { color: var(--ink); }
      td.num { font-variant-numeric: tabular-nums; }
      .zero { color: var(--deny); font-weight: 600; }
      .filters { padding-bottom: 12px; display: flex; gap: 16px; align-items: center; }
    `,
  ];
  async connectedCallback() {
    super.connectedCallback();
    try { this.rules = await api.rules(); } catch (e) { this.error = e instanceof Error ? e.message : String(e); }
  }
  private value(r: RuleSummary, k: Col): string | number {
    if (k === "needs") return r.needs.length;
    if (k === "hasDoc") return r.hasDoc ? 1 : 0;
    return r[k] as string | number;
  }
  private toggle(k: Col) {
    if (this.sort === k) this.sortDir = -this.sortDir;
    else { this.sort = k; this.sortDir = 1; }
  }
  render() {
    if (this.error) return html`<p class="empty">Could not load rules: ${this.error}</p>`;
    if (!this.rules) return html`<p class="empty">Loading…</p>`;
    const rows = this.rules
      .filter((r) => !this.onlyNone || r.realCount === 0)
      .sort((a, b) => {
        const x = this.value(a, this.sort);
        const y = this.value(b, this.sort);
        const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
        return c * this.sortDir || a.id.localeCompare(b.id);
      });
    const none = this.rules.filter((r) => r.realCount === 0).length;
    return html`
      <div class="page-head"><h1>Coverage</h1><p>${this.rules.length} rules; ${none} have no real (non-draft) scenario.</p></div>
      <div class="filters">
        <label><input type="checkbox" .checked=${this.onlyNone} @change=${(e: Event) => (this.onlyNone = (e.target as HTMLInputElement).checked)} /> Only rules with no real scenarios</label>
        <span class="muted">${rows.length} shown</span>
      </div>
      <table>
        <thead><tr>${COLS.map((c) => html`<th tabindex="0" aria-sort=${this.sort === c.key ? (this.sortDir > 0 ? "ascending" : "descending") : "none"}
          @click=${() => this.toggle(c.key)} @keydown=${(e: KeyboardEvent) => e.key === "Enter" && this.toggle(c.key)}>${c.label}${this.sort === c.key ? (this.sortDir > 0 ? " ▲" : " ▼") : ""}</th>`)}</tr></thead>
        <tbody>${rows.map((r) => html`<tr>
          <td><a class="mono" href="#/rules/${encodeURIComponent(r.id)}">${r.id}</a></td>
          <td class="num ${r.realCount ? "" : "zero"}">${r.realCount}</td>
          <td class="num">${r.draftCount}</td>
          <td class="num">${r.todoCount}</td>
          <td>${r.hasDoc ? "yes" : "no"}</td>
          <td class="mono">${r.needs.join(", ") || "—"}</td>
        </tr>`)}</tbody>
      </table>`;
  }
}
