import { LitElement, css, html, nothing } from "lit";
import { customElement, property } from "lit/decorators.js";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { inline, parseMdx, type Block } from "../mdx";
import { base } from "../styles";
import type { RuleDetail } from "../types";
import "./sx-cedar";
import "./sx-scenarios";

@customElement("sx-mdx")
export class SxMdx extends LitElement {
  @property({ attribute: false }) rule!: RuleDetail;
  static styles = [
    base,
    css`
      .prose h1 { font-size: 22px; margin: 28px 0 10px; }
      .prose h2 { margin: 26px 0 8px; }
      .prose h3 { margin: 20px 0 6px; }
      ul, ol { margin: 0 0 12px; padding-left: 22px; }
      li { margin: 2px 0; }
      blockquote { margin: 0 0 12px; padding: 2px 14px; border-left: 3px solid var(--line); color: var(--muted); }
      pre { margin: 0 0 14px; padding: 12px 14px; background: var(--code-bg); border-radius: 8px; overflow-x: auto; font: 13px/1.6 var(--mono); }
      .tag { margin: 8px 0 18px; }
    `,
  ];

  private block(b: Block) {
    switch (b.kind) {
      case "heading": {
        const t = unsafeHTML(inline(b.text));
        return b.level === 1 ? html`<h1>${t}</h1>` : b.level === 2 ? html`<h2>${t}</h2>` : html`<h3>${t}</h3>`;
      }
      case "para": return html`<p>${unsafeHTML(inline(b.text))}</p>`;
      case "quote": return html`<blockquote>${unsafeHTML(inline(b.text))}</blockquote>`;
      case "code": return b.lang === "cedar" ? html`<div class="tag"><sx-cedar .source=${b.text}></sx-cedar></div>` : html`<pre>${b.text}</pre>`;
      case "list": {
        const items = b.items.map((i) => html`<li>${unsafeHTML(inline(i))}</li>`);
        return b.ordered ? html`<ol>${items}</ol>` : html`<ul>${items}</ul>`;
      }
      case "tag":
        return b.name === "Cedar"
          ? html`<div class="tag"><sx-cedar .source=${this.rule.source}></sx-cedar></div>`
          : html`<div class="tag"><sx-scenarios .ruleId=${this.rule.id} .items=${this.rule.scenarios}></sx-scenarios></div>`;
    }
  }

  render() {
    if (!this.rule.mdx) return nothing;
    const { blocks } = parseMdx(this.rule.mdx);
    return html`<div class="prose">${blocks.map((b) => this.block(b))}</div>`;
  }
}
