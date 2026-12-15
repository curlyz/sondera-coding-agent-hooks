import { LitElement, css, html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { api } from "../api";
import { base } from "../styles";
import type { RuleSummary } from "../types";
import "./sx-badge";

@customElement("page-rules")
export class PageRules extends LitElement {
  @state() private rules: RuleSummary[] | null = null;
  @state() private error = "";
  @state() private query = "";
  @state() private effect: "all" | "forbid" | "permit" = "all";
  static styles = [
    base,
    css`
      .filters { display: flex; gap: 10px; padding-bottom: 14px; }
      input { flex: 1; max-width: 360px; }
      h2.group { padding: 22px 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); border-bottom: 1px solid var(--line); }
      .line { display: grid; grid-template-columns: 1fr auto auto; gap: 14px; padding: 9px 0; border-bottom: 1px solid var(--line); color: var(--ink); align-items: baseline; }
      .line:hover { background: rgba(47, 95, 208, 0.04); text-decoration: none; }
      .id { font: 13px var(--mono); }
      .desc { color: var(--muted); font-size: 13px; }
    `,
  ];
  async connectedCallback() {
    super.connectedCallback();
    try { this.rules = await api.rules(); } catch (e) { this.error = String(e); }
  }
  render() {
    if (this.error) return html`<p class="empty">Could not load rules: ${this.error}</p>`;
    if (!this.rules) return html`<p class="empty">Loading rules…</p>`;
    const q = this.query.toLowerCase();
    const shown = this.rules.filter(
      (r) => (this.effect === "all" || r.effect === this.effect) && (!q || `${r.id} ${r.description} ${r.actions.join(" ")}`.toLowerCase().includes(q)),
    );
    const groups = new Map<string, RuleSummary[]>();
    for (const r of shown) for (const a of r.actions) (groups.get(a) ?? groups.set(a, []).get(a)!).push(r);
    return html`
      <div class="page-head"><h1>Rules</h1><p>${this.rules.length} Cedar policies, grouped by the action they govern.</p></div>
      <div class="filters">
        <input type="search" placeholder="Search id, description or action" .value=${this.query} @input=${(e: Event) => (this.query = (e.target as HTMLInputElement).value)} />
        <select .value=${this.effect} @change=${(e: Event) => (this.effect = (e.target as HTMLSelectElement).value as typeof this.effect)}>
          <option value="all">All effects</option><option value="forbid">Forbid</option><option value="permit">Permit</option>
        </select>
      </div>
      ${[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([action, rules]) => html`
        <h2 class="group">${action === "*" ? "Any action" : action} <span style="font-weight:400">· ${rules.length}</span></h2>
        ${rules.map((r) => html`<a class="line" href="#/rules/${encodeURIComponent(r.id)}">
          <span><span class="id">${r.id}</span><div class="desc">${r.description}</div></span>
          <span class="row" style="gap:6px">
            ${r.realCount ? html`<sx-badge tone="allow">${r.realCount} real</sx-badge>` : nothing}
            ${r.draftCount ? html`<sx-badge tone="warn">${r.draftCount} draft</sx-badge>` : nothing}
            ${r.scenarioCount ? nothing : html`<sx-badge>no scenarios</sx-badge>`}
          </span>
          <sx-badge tone=${r.effect === "forbid" ? "deny" : "allow"}>${r.effect}</sx-badge>
        </a>`)}`)}
      ${shown.length ? "" : html`<p class="empty">No rules match.</p>`}
    `;
  }
}
