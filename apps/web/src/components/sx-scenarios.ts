import { LitElement, css, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { api, parseScenario, scenarioSteps } from "../api";
import { base } from "../styles";
import type { RuleRun, RunScenario } from "../types";
import { decisionTone } from "./sx-badge";
import "./sx-badge";

@customElement("sx-scenarios")
export class SxScenarios extends LitElement {
  @property() ruleId = "";
  @property({ attribute: false }) items: { file: string; text: string }[] = [];
  @state() private report: RuleRun | null = null;
  @state() private running = false;
  @state() private error = "";
  static styles = [
    base,
    css`
      .bar { display: flex; gap: 12px; align-items: center; padding-bottom: 10px; }
      .item { padding: 10px 0; border-top: 1px solid var(--line); }
      .item:last-child { border-bottom: 1px solid var(--line); }
      .row1 { display: grid; grid-template-columns: 1fr auto auto auto auto; gap: 10px; align-items: center; }
      .cmd { font: 12.5px var(--mono); color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .name { font-weight: 500; }
      .diff { margin: 8px 0 0; padding: 8px 12px; background: var(--deny-bg); border-radius: 6px; font: 12.5px/1.6 var(--mono); }
      .diff .exp { color: var(--allow); }
      .diff .act { color: var(--deny); }
      .err { color: var(--deny); font-size: 13px; }
    `,
  ];

  private summary(text: string) {
    try {
      const s = parseScenario(text);
      const step = scenarioSteps(s)[0];
      const input = step?.event.input ?? {};
      const detail = String(input.command ?? input.file_path ?? input.path ?? input.url ?? input.prompt ?? "");
      const steps = s.steps?.length ? ` · ${s.steps.length} steps` : "";
      return { name: s.name, draft: s.draft === true, tool: step?.event.tool ?? "?", detail: detail + steps, decision: s.expect?.decision ?? step?.expect?.decision };
    } catch {
      return { name: undefined, draft: false, tool: "?", detail: "unparseable scenario", decision: undefined };
    }
  }

  private async runAll() {
    this.running = true;
    this.error = "";
    try {
      this.report = await api.runRule(this.ruleId);
    } catch (e) {
      this.report = null;
      this.error = e instanceof Error ? e.message : String(e);
    } finally {
      this.running = false;
    }
  }

  private result(file: string): RunScenario | undefined {
    return this.report?.scenarios.find((r) => r.file === file);
  }

  private verdict(r: RunScenario | undefined) {
    if (!r) return html`<span></span>`;
    return html`<sx-badge tone=${r.passed ? "allow" : "deny"}>${r.passed ? "pass" : "fail"}</sx-badge>`;
  }

  private diff(r: RunScenario | undefined) {
    if (!r || r.passed) return nothing;
    if (r.error) return html`<div class="diff"><span class="act">error</span> ${r.error}</div>`;
    return html`${r.steps.filter((s) => s.failures.length || s.decision !== s.expected).map(
      (s) => html`<div class="diff">
        <div>step ${s.index + 1}</div>
        <div class="exp">- expected ${s.expected ?? "(none)"}</div>
        <div class="act">+ actual ${s.decision}${s.determining.length ? ` via ${s.determining.join(", ")}` : ""}</div>
        ${s.failures.map((f) => html`<div>${f}</div>`)}
      </div>`,
    )}`;
  }

  render() {
    if (!this.items.length) return html`<p class="muted">No scenarios for this rule yet.</p>`;
    const sum = this.report?.summary;
    return html`
      <div class="bar">
        <button class="primary" ?disabled=${this.running} @click=${() => this.runAll()}>${this.running ? "Running…" : "Run all"}</button>
        ${sum ? html`<span class="muted">${this.report!.scenarios.filter((r) => r.passed).length} of ${this.report!.scenarios.length} pass</span>` : nothing}
        ${this.error ? html`<span class="err">Could not run: ${this.error}</span>` : nothing}
      </div>
      ${this.items.map((it, i) => {
        const s = this.summary(it.text);
        const r = this.result(it.file);
        return html`<div class="item">
          <div class="row1">
            <div>
              <div class="name">${s.name ?? it.file}</div>
              <div class="cmd"><b>${s.tool}</b> ${s.detail}</div>
            </div>
            ${s.draft ? html`<sx-badge tone="warn">DRAFT</sx-badge>` : html`<span></span>`}
            ${s.decision ? html`<sx-badge tone=${decisionTone(s.decision)}>expect ${s.decision}</sx-badge>` : html`<span></span>`}
            ${this.verdict(r)}
            <a href="#/play/${encodeURIComponent(this.ruleId)}/${i}"><button class="primary">Play</button></a>
          </div>
          ${this.diff(r)}
        </div>`;
      })}`;
  }
}
