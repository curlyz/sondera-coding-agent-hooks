import { LitElement, css, html } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../styles";
import "./page-runs";
import "./page-run";
import "./page-rules";
import "./page-rule";
import "./page-player";
import "./page-coverage";

@customElement("sx-app")
export class SxApp extends LitElement {
  @state() private route = location.hash.slice(1) || "/runs";
  static styles = [
    base,
    css`
      header { border-bottom: 1px solid var(--line); background: var(--surface); position: sticky; top: 0; z-index: 5; }
      .bar { max-width: 1080px; margin: 0 auto; padding: 0 24px; height: 52px; display: flex; align-items: center; gap: 28px; }
      .brand { font-weight: 700; letter-spacing: -0.02em; color: var(--ink); }
      nav { display: flex; gap: 20px; }
      nav a { color: var(--muted); padding: 15px 0; border-bottom: 2px solid transparent; }
      nav a:hover { color: var(--ink); text-decoration: none; }
      nav a[aria-current="page"] { color: var(--ink); border-bottom-color: var(--accent); }
      main { max-width: 1080px; margin: 0 auto; padding: 0 24px 80px; }
    `,
  ];

  connectedCallback() {
    super.connectedCallback();
    addEventListener("hashchange", () => {
      this.route = location.hash.slice(1) || "/runs";
      scrollTo(0, 0);
    });
  }

  private page() {
    const [, section, a, b] = this.route.split("?")[0]!.split("/").map(decodeURIComponent);
    switch (section) {
      case "rules": return a ? html`<page-rule .ruleId=${a}></page-rule>` : html`<page-rules></page-rules>`;
      case "play": return html`<page-player .ruleId=${a ?? ""} .index=${b === undefined ? -1 : Number(b)}></page-player>`;
      case "coverage": return html`<page-coverage></page-coverage>`;
      case "runs": return a ? html`<page-run .runId=${a}></page-run>` : html`<page-runs></page-runs>`;
      default: return html`<page-runs></page-runs>`;
    }
  }

  render() {
    const section = this.route.split("/")[1];
    const cur = (s: string) => (section === s ? "page" : "false");
    return html`
      <header>
        <div class="bar">
          <span class="brand">Sondera</span>
          <nav>
            <a href="#/runs" aria-current=${cur("runs")}>Runs</a>
            <a href="#/rules" aria-current=${cur("rules")}>Rules</a>
            <a href="#/coverage" aria-current=${cur("coverage")}>Coverage</a>
            <a href="#/play" aria-current=${cur("play")}>Engine player</a>
          </nav>
        </div>
      </header>
      <main>${this.page()}</main>
    `;
  }
}
