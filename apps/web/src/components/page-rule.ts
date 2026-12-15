import { LitElement, css, html } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { api } from "../api";
import { base } from "../styles";
import type { RuleDetail } from "../types";
import "./sx-badge";
import "./sx-cedar";
import "./sx-mdx";
import "./sx-scenarios";

@customElement("page-rule")
export class PageRule extends LitElement {
  @property() ruleId = "";
  @state() private rule: RuleDetail | null = null;
  @state() private error = "";
  static styles = [base, css`section { padding-top: 22px; } section > h2 { padding-bottom: 8px; } .meta { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; align-items: center; }`];

  async connectedCallback() {
    super.connectedCallback();
    try { this.rule = await api.rule(this.ruleId); } catch (e) { this.error = String(e); }
  }

  render() {
    if (this.error) return html`<p class="empty">Could not load rule: ${this.error}</p>`;
    const r = this.rule;
    if (!r) return html`<p class="empty">Loading…</p>`;
    return html`
      <div class="page-head">
        <a href="#/rules" style="font-size:13px">← Rules</a>
        <h1 class="mono" style="margin-top:8px">${r.id}</h1>
        <div class="meta">
          <sx-badge tone=${r.effect === "forbid" ? "deny" : "allow"}>${r.effect}</sx-badge>
          ${r.actions.map((a) => html`<sx-badge>${a === "*" ? "any action" : a}</sx-badge>`)}
          <span class="muted mono" style="font-size:12px">${r.file}</span>
        </div>
      </div>
      <hr class="hair" />
      ${r.mdx
        ? html`<sx-mdx .rule=${r}></sx-mdx>`
        : html`
          <section><p>${r.description || "This rule has no description."}</p></section>
          <section><h2>Policy</h2><sx-cedar .source=${r.source}></sx-cedar></section>
          <section><h2>Scenarios</h2><sx-scenarios .ruleId=${r.id} .items=${r.scenarios}></sx-scenarios></section>`}
    `;
  }
}
