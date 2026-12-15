import { LitElement, css, html } from "lit";
import { customElement, state } from "lit/decorators.js";
import { api } from "../api";
import { fmtTime } from "../format";
import { base } from "../styles";
import type { RunSummary } from "../types";
import "./sx-badge";

@customElement("page-runs")
export class PageRuns extends LitElement {
  @state() private runs: RunSummary[] | null = null;
  @state() private error = "";
  static styles = [
    base,
    css`
      .head, .line { display: grid; grid-template-columns: 1.6fr 1.2fr 80px 80px 1fr; gap: 16px; padding: 11px 0; align-items: center; }
      .head { color: var(--muted); font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; border-bottom: 1px solid var(--line); }
      .line { border-bottom: 1px solid var(--line); color: var(--ink); }
      .line:hover { background: rgba(47, 95, 208, 0.04); text-decoration: none; }
      .num { text-align: right; font-variant-numeric: tabular-nums; }
    `,
  ];
  async connectedCallback() {
    super.connectedCallback();
    try { this.runs = await api.runs(); } catch (e) { this.error = String(e); }
  }
  render() {
    if (this.error) return html`<p class="empty">Could not load runs: ${this.error}</p>`;
    if (!this.runs) return html`<p class="empty">Loading runs…</p>`;
    return html`
      <div class="page-head"><h1>Runs</h1><p>${this.runs.length} recorded agent sessions, newest first.</p></div>
      <div class="head"><span>Run</span><span>Agent</span><span class="num">Events</span><span class="num">Denies</span><span>Started</span></div>
      ${this.runs.map((r) => html`
        <a class="line" href="#/runs/${r.id}">
          <span class="mono">${r.id.slice(0, 8)}</span>
          <span>${r.agent?.platform ?? "?"} <span class="muted">${r.agent?.id ?? ""}</span></span>
          <span class="num">${r.eventCount}</span>
          <span class="num">${r.denyCount ? html`<sx-badge tone="deny">${r.denyCount}</sx-badge>` : html`<span class="muted">0</span>`}</span>
          <span class="muted">${fmtTime(r.startedAt)}</span>
        </a>`)}
      ${this.runs.length ? "" : html`<p class="empty">No runs yet.</p>`}
    `;
  }
}
