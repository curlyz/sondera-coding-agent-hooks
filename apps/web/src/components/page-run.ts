import { LitElement, css, html } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { api } from "../api";
import { fmtClock } from "../format";
import { base } from "../styles";
import type { RunDetail, TranscriptItem } from "../types";
import { decisionTone } from "./sx-badge";
import "./sx-badge";

const str = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

@customElement("page-run")
export class PageRun extends LitElement {
  @property() runId = "";
  @state() private run: RunDetail | null = null;
  @state() private error = "";
  @state() private live = false;
  private source?: EventSource;

  static styles = [
    base,
    css`
      .item { display: grid; grid-template-columns: 70px 120px 1fr; gap: 14px; padding: 10px 0; border-bottom: 1px solid var(--line); }
      .time { color: var(--muted); font: 12px var(--mono); padding-top: 2px; }
      .kind { color: var(--muted); font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; padding-top: 2px; }
      .body pre { margin: 0; white-space: pre-wrap; word-break: break-word; font: 13px/1.5 var(--mono); }
      .body.dim pre { color: var(--muted); }
      .verdict { margin-top: 6px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; font-size: 13px; }
      .deny-row { background: linear-gradient(90deg, var(--deny-bg), transparent 40%); }
      .back { font-size: 13px; }
    `,
  ];

  connectedCallback() {
    super.connectedCallback();
    void this.load();
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.source?.close();
  }

  private async load() {
    try {
      this.run = await api.run(this.runId);
    } catch (e) { this.error = String(e); return; }
    if (this.source) return;
    this.source = new EventSource(api.streamUrl(this.runId));
    this.source.addEventListener("hello", () => (this.live = true));
    this.source.addEventListener("events", async () => (this.run = await api.run(this.runId)));
    this.source.onerror = () => (this.live = false);
  }

  private text(it: TranscriptItem): { text: string; dim: boolean } {
    const d = it.data;
    switch (it.type) {
      case "ShellCommand": return { text: `$ ${str(d.command)}`, dim: false };
      case "FileOperation": return { text: `${str(d.operation)} ${str(d.path)}`, dim: false };
      case "Prompt": return { text: str(d.content ?? ""), dim: false };
      case "Thought": return { text: str(d.thought ?? ""), dim: true };
      case "ShellCommandOutput": return { text: `exit ${str(d.exit_code)}\n${str(d.stdout ?? "")}${str(d.stderr ?? "")}`.trim(), dim: true };
      case "FileOperationResult": return { text: `${d.success ? "ok" : "failed"} ${str(d.path ?? "")} ${d.error ? str(d.error) : ""}`, dim: true };
      case "ToolCall": return { text: `${str(d.tool)} ${str(d.arguments)}`.slice(0, 600), dim: false };
      case "ToolOutput": return { text: str(d.output).slice(0, 600), dim: true };
      default: return { text: it.category === "Control" ? it.type : JSON.stringify(d), dim: true };
    }
  }

  render() {
    if (this.error) return html`<p class="empty">Could not load run: ${this.error}</p>`;
    const r = this.run;
    if (!r) return html`<p class="empty">Loading…</p>`;
    return html`
      <div class="page-head">
        <a class="back" href="#/runs">← Runs</a>
        <h1 class="mono" style="margin-top:8px">${r.id}</h1>
        <p>${r.agent?.platform} · ${r.agent?.id} · ${r.eventCount} events · ${r.denyCount} denies ${this.live ? html`· <sx-badge tone="allow">live</sx-badge>` : ""}</p>
      </div>
      <hr class="hair" />
      ${r.items.map((it) => {
        const { text, dim } = this.text(it);
        const denied = it.decision?.decision === "Deny";
        return html`<div class="item ${denied ? "deny-row" : ""}">
          <span class="time">${fmtClock(it.timestamp)}</span>
          <span class="kind">${it.type}</span>
          <div class="body ${dim ? "dim" : ""}">
            <pre>${text.length > 700 ? text.slice(0, 700) + "…" : text}</pre>
            ${it.decision ? html`<div class="verdict">
              <sx-badge tone=${decisionTone(it.decision.decision)}>${it.decision.decision}</sx-badge>
              ${it.decision.mode ? html`<span class="muted">${it.decision.mode}</span>` : ""}
              ${it.decision.policies.map((p) => html`<a href="#/rules/${encodeURIComponent(p.id)}" title=${p.description}>${p.id}</a>`)}
            </div>` : ""}
          </div>
        </div>`;
      })}
    `;
  }
}
