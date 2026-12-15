import { LitElement, css, html } from "lit";
import { customElement, property } from "lit/decorators.js";
import { parseScenario, scenarioSteps } from "../api";
import { base } from "../styles";
import { decisionTone } from "./sx-badge";
import "./sx-badge";

@customElement("sx-scenarios")
export class SxScenarios extends LitElement {
  @property() ruleId = "";
  @property({ attribute: false }) items: { file: string; text: string }[] = [];
  static styles = [
    base,
    css`
      .item { display: grid; grid-template-columns: 1fr auto auto; gap: 14px; align-items: center; padding: 10px 0; border-top: 1px solid var(--line); }
      .item:last-child { border-bottom: 1px solid var(--line); }
      .cmd { font: 12.5px var(--mono); color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .name { font-weight: 500; }
    `,
  ];

  private summary(text: string) {
    try {
      const s = parseScenario(text);
      const step = scenarioSteps(s)[0];
      const input = step?.event.input ?? {};
      const detail = String(input.command ?? input.file_path ?? input.path ?? input.url ?? input.prompt ?? "");
      const steps = s.steps?.length ? ` · ${s.steps.length} steps` : "";
      return { name: s.name, tool: step?.event.tool ?? "?", detail: detail + steps, decision: s.expect?.decision ?? step?.expect?.decision };
    } catch {
      return { name: undefined, tool: "?", detail: "unparseable scenario", decision: undefined };
    }
  }

  render() {
    if (!this.items.length) return html`<p class="muted">No scenarios for this rule yet.</p>`;
    return html`${this.items.map((it, i) => {
      const s = this.summary(it.text);
      return html`<div class="item">
        <div>
          <div class="name">${s.name ?? it.file}</div>
          <div class="cmd"><b>${s.tool}</b> ${s.detail}</div>
        </div>
        ${s.decision ? html`<sx-badge tone=${decisionTone(s.decision)}>expect ${s.decision}</sx-badge>` : html`<span></span>`}
        <a href="#/play/${encodeURIComponent(this.ruleId)}/${i}"><button class="primary">Play</button></a>
      </div>`;
    })}`;
  }
}
