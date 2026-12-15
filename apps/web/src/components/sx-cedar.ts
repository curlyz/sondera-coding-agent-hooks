import { LitElement, css, html } from "lit";
import { customElement, property } from "lit/decorators.js";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { highlightCedar } from "../cedar";
import { base } from "../styles";

@customElement("sx-cedar")
export class SxCedar extends LitElement {
  @property() source = "";
  @property({ type: Array }) lit: string[] = [];
  static styles = [
    base,
    css`
      pre {
        margin: 0; padding: 14px 16px; overflow-x: auto; background: var(--code-bg);
        border-radius: 8px; font: 13px/1.6 var(--mono); tab-size: 4;
      }
    `,
  ];
  render() {
    return html`<pre>${unsafeHTML(highlightCedar(this.source))}</pre>`;
  }
}
