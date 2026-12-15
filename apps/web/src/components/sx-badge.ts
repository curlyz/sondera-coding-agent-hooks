import { LitElement, css, html } from "lit";
import { customElement, property } from "lit/decorators.js";
import { base } from "../styles";

@customElement("sx-badge")
export class SxBadge extends LitElement {
  @property() tone: "allow" | "deny" | "warn" | "neutral" = "neutral";
  static styles = [
    base,
    css`
      :host { display: inline-block; }
      span {
        display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 12px; font-weight: 600;
        line-height: 1.6; background: var(--code-bg); color: var(--muted); white-space: nowrap;
      }
      :host([tone="allow"]) span { background: var(--allow-bg); color: var(--allow); }
      :host([tone="deny"]) span { background: var(--deny-bg); color: var(--deny); }
      :host([tone="warn"]) span { background: var(--warn-bg); color: var(--warn); }
    `,
  ];
  render() {
    return html`<span><slot></slot></span>`;
  }
}

export const decisionTone = (d: string) => (d === "Allow" ? "allow" : d === "Deny" ? "deny" : "warn");
