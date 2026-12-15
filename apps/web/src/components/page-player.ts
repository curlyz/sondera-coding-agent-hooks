import { LitElement, css, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { api, explain, parseScenario, sampleTraces, scenarioSteps, type Explained } from "../api";
import { reducedMotion } from "../format";
import { base } from "../styles";
import type { Scenario, ScenarioStep, Stage } from "../types";
import { decisionTone } from "./sx-badge";
import "./sx-badge";

const SPEEDS = [0.5, 1, 2, 4];
const STAGE_MS = 1100;

@customElement("page-player")
export class PagePlayer extends LitElement {
  @property() ruleId = "";
  @property({ type: Number }) index = -1;
  @state() private scenario: Scenario | null = null;
  @state() private stepIdx = 0;
  @state() private result: Explained | null = null;
  /** -1: event at the door; n: at stage n; stages.length: verdict shown */
  @state() private pos = -1;
  @state() private playing = false;
  @state() private speed = 1;
  @state() private error = "";
  @state() private picked = 0;
  private timer?: ReturnType<typeof globalThis.setTimeout>;

  static styles = [
    base,
    css`
      .bar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding: 14px 0; }
      .grow { flex: 1; }
      .note { padding: 8px 12px; border-radius: 6px; background: var(--warn-bg); color: var(--warn); font-size: 13px; margin-bottom: 12px; }
      .event { padding: 12px 0; font: 13px var(--mono); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); word-break: break-all; }
      .pipe { position: relative; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; margin: 28px 0 12px; }
      .rail { position: absolute; left: 0; right: 0; top: 17px; height: 2px; background: var(--line); }
      .rail > i { display: block; height: 100%; background: var(--accent); width: 0; transition: width calc(0.5s / var(--speed)) ease; }
      .packet {
        position: absolute; top: 8px; width: 18px; height: 18px; margin-left: -9px; border-radius: 50%; z-index: 2;
        background: var(--accent); box-shadow: 0 0 0 5px rgba(47, 95, 208, 0.18);
        transition: left calc(0.6s / var(--speed)) cubic-bezier(0.4, 0, 0.2, 1), background 0.3s;
      }
      .packet.deny { background: var(--deny); box-shadow: 0 0 0 5px rgba(179, 54, 43, 0.18); }
      .packet.allow { background: var(--allow); box-shadow: 0 0 0 5px rgba(31, 122, 77, 0.18); }
      .packet.warn { background: var(--warn); box-shadow: 0 0 0 5px rgba(154, 106, 0, 0.18); }
      .stage { position: relative; text-align: center; background: none; border: 0; padding: 0 4px; }
      .dot { display: block; width: 12px; height: 12px; border-radius: 50%; margin: 11px auto 10px; background: var(--surface); border: 2px solid var(--line); position: relative; z-index: 1; transition: border-color 0.3s, background 0.3s; }
      .stage.done .dot { border-color: var(--accent); background: var(--accent); }
      .stage.sel .name { color: var(--ink); font-weight: 600; }
      .name { font-size: 13px; color: var(--muted); display: block; }
      .sum { font-size: 12px; color: var(--muted); display: block; min-height: 18px; margin-top: 2px; opacity: 0; transition: opacity 0.4s; }
      .stage.done .sum { opacity: 1; }
      .detail { padding: 14px 0 6px; min-height: 120px; border-top: 1px solid var(--line); }
      .pols.settled .pol:not(.hit) { opacity: 0.28; }
      .pol { display: grid; grid-template-columns: 22px 1fr auto; gap: 8px; padding: 6px 0; align-items: baseline; border-bottom: 1px solid var(--line); opacity: 0.55; transition: opacity 0.4s, background 0.4s; }
      .pol.hit { opacity: 1; background: linear-gradient(90deg, var(--allow-bg), transparent 60%); }
      .pol.hit.forbid { background: linear-gradient(90deg, var(--deny-bg), transparent 60%); }
      .pol .id { font: 13px var(--mono); }
      .verdict { margin-top: 14px; padding: 14px 16px; border-radius: 8px; display: flex; align-items: center; gap: 12px; font-size: 17px; font-weight: 600; background: var(--code-bg); animation: pop 0.45s ease; }
      .verdict.allow { background: var(--allow-bg); color: var(--allow); }
      .verdict.deny { background: var(--deny-bg); color: var(--deny); }
      .verdict.warn { background: var(--warn-bg); color: var(--warn); }
      @keyframes pop { from { transform: scale(0.97); opacity: 0.2; } to { transform: none; opacity: 1; } }
      pre { margin: 0; font: 12.5px/1.55 var(--mono); white-space: pre-wrap; word-break: break-word; }
      .kv { display: grid; grid-template-columns: 130px 1fr; gap: 4px 12px; font-size: 13px; margin: 0; }
      .kv dt { color: var(--muted); }
      .kv dd { margin: 0; font-family: var(--mono); word-break: break-word; }
      details.ctx { margin-top: 12px; border-top: 1px solid var(--line); padding-top: 10px; }
      details.ctx summary { cursor: pointer; color: var(--muted); font-size: 13px; }
      details.ctx pre { margin-top: 8px; max-height: 360px; overflow: auto; background: var(--code-bg); padding: 10px 12px; border-radius: 6px; }
      .steps { display: flex; gap: 6px; margin-bottom: 10px; }
      .pick a { padding: 10px 0; border-bottom: 1px solid var(--line); color: var(--ink); display: flex; gap: 12px; align-items: center; }
      @media (prefers-reduced-motion: reduce) {
        .rail > i, .packet, .sum, .dot, .pol { transition: none; }
        .verdict { animation: none; }
      }
    `,
  ];

  async connectedCallback() {
    super.connectedCallback();
    addEventListener("keydown", this.onKey);
    if (!this.ruleId) return;
    try {
      const rule = await api.rule(this.ruleId);
      const sc = rule.scenarios[this.index];
      if (!sc) throw new Error("scenario not found");
      this.scenario = parseScenario(sc.text);
      await this.loadStep(0);
    } catch (e) {
      this.error = String(e);
    }
  }
  private onKey = (e: KeyboardEvent) => {
    const t = e.composedPath()[0] as HTMLElement | undefined;
    const tag = t?.tagName ?? "";
    if (["INPUT", "SELECT", "TEXTAREA"].includes(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!this.result) return;
    if (e.key === " " && tag !== "BUTTON") {
      e.preventDefault();
      if (this.playing) this.pause();
      else this.play();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      this.step();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      this.pause();
      this.pos = Math.max(this.pos - 1, -1);
    }
  };
  disconnectedCallback() {
    super.disconnectedCallback();
    removeEventListener("keydown", this.onKey);
    this.pause();
  }

  private get steps(): ScenarioStep[] {
    return this.scenario ? scenarioSteps(this.scenario) : [];
  }
  private get stages(): Stage[] {
    return this.result?.trace.stages ?? [];
  }

  private async loadStep(i: number) {
    this.pause();
    this.stepIdx = i;
    const step = this.steps[i];
    if (!step) return;
    this.result = await explain(step);
    this.pos = -1;
  }

  private showSample(i: number) {
    this.pause();
    this.picked = i;
    const s = sampleTraces[i]!;
    this.result = { trace: s.trace, source: "sample", sampleName: s.name };
    this.pos = -1;
  }

  private pause() {
    this.playing = false;
    globalThis.clearTimeout(this.timer);
  }

  private advance(): boolean {
    if (this.pos >= this.stages.length) return false;
    this.pos++;
    return this.pos < this.stages.length;
  }

  private play() {
    if (this.pos >= this.stages.length) this.pos = -1;
    if (reducedMotion()) {
      this.pos = this.stages.length;
      return;
    }
    this.playing = true;
    const tick = () => {
      if (!this.playing) return;
      if (this.advance()) this.timer = globalThis.setTimeout(tick, STAGE_MS / this.speed);
      else this.playing = false;
    };
    tick();
  }

  private step() {
    this.pause();
    if (reducedMotion()) this.pos = Math.min(this.pos + 1, this.stages.length);
    else this.advance();
  }

  private summary(s: Stage): string {
    const o = s.output;
    switch (s.id) {
      case "signature": return `${o.matches?.length ?? 0} matches`;
      case "matchers": return `${o.matched?.length ?? 0} matched`;
      case "label": return String(o.label ?? "");
      case "cedar": return `${(o.policies ?? []).filter((p: any) => p.matched).length} policies fired`;
      case "context": return `${Object.keys(o).length} fields`;
      default: return "done";
    }
  }

  private detail(s: Stage) {
    const o = s.output;
    if (s.id === "cedar") {
      const det = new Set<string>(o.determining ?? []);
      const any = (o.policies ?? []).some((p: any) => p.matched);
      return html`<div class="pols ${any ? "settled" : ""}">${(o.policies ?? []).map((p: any) => html`
        <div class="pol ${p.matched ? "hit" : ""} ${p.effect}">
          <span>${p.matched ? (det.has(p.id) ? "●" : "○") : ""}</span>
          <span><a class="id" href="#/rules/${encodeURIComponent(p.id)}">${p.id}</a><div class="muted" style="font-size:12px">${p.description ?? ""}</div></span>
          <sx-badge tone=${p.effect === "forbid" ? "deny" : "allow"}>${p.effect}${p.matched ? " · matched" : ""}</sx-badge>
        </div>`)}</div>`;
    }
    if (s.id === "signature") {
      const m: any[] = o.matches ?? [];
      return m.length
        ? html`<dl class="kv">${m.map((x) => html`<dt>${x.category}</dt><dd>${x.rule} · severity ${x.severity}</dd>`)}<dt>total severity</dt><dd>${o.severity}</dd></dl>`
        : html`<p class="muted">No signatures matched.</p>`;
    }
    if (s.id === "matchers") {
      const m: any[] = o.models ?? [];
      return html`<dl class="kv"><dt>matched</dt><dd>${(o.matched ?? []).join(", ") || "none"}</dd>
        ${m.map((x) => html`<dt>${x.id}</dt><dd>${x.verdict} · ${x.reason}</dd>`)}</dl>`;
    }
    return html`<pre>${JSON.stringify(o, null, 2)}</pre>`;
  }

  private chooser() {
    return html`
      <div class="page-head"><h1>Engine player</h1><p>Pick a sample trace, or press Play on a rule scenario.</p></div>
      <div class="pick">${sampleTraces.map((s, i) => html`<a href="#/play" @click=${(e: Event) => { e.preventDefault(); this.showSample(i); }}>
        <span class="mono">${s.name}</span><sx-badge tone=${decisionTone(s.trace.decision)}>${s.trace.decision}</sx-badge></a>`)}</div>`;
  }

  private expectNote() {
    const want = this.steps[this.stepIdx]?.expect?.decision;
    if (!want || !this.result) return "";
    return want === this.result.trace.decision ? " · matches scenario expectation" : ` · scenario expected ${want}`;
  }

  render() {
    if (this.error) return html`<p class="empty">Could not load scenario: ${this.error}</p>`;
    if (!this.result) return this.ruleId ? html`<p class="empty">Loading…</p>` : this.chooser();
    const { trace, source, sampleName } = this.result;
    const stages = this.stages;
    const n = stages.length;
    const done = this.pos >= n;
    const left = this.pos < 0 ? 0 : Math.min(((this.pos + 0.5) / n) * 100, 100);
    const tone = decisionTone(trace.decision);
    const ev = trace.event as Record<string, any>;
    const ctxIdx = stages.findIndex((x) => x.id === "context");
    const ctx = ctxIdx >= 0 ? (stages[ctxIdx]!.output as Record<string, unknown>) : null;
    const determining: string[] = stages.find((x) => x.id === "cedar")?.output.determining ?? [];
    const shown = this.pos >= 0 ? Math.min(this.pos, n - 1) : -1;
    return html`
      <div class="page-head">
        ${this.ruleId ? html`<a href="#/rules/${encodeURIComponent(this.ruleId)}" style="font-size:13px">← ${this.ruleId}</a>` : html`<a href="#/play" style="font-size:13px" @click=${() => { this.result = null; }}>← Samples</a>`}
        <h1 style="margin-top:8px">${this.scenario?.name ?? sampleName ?? "Engine player"}</h1>
        <p>Watch one event pass through the stages of the engine. Space plays or pauses; left and right arrows step.</p>
      </div>
      ${source === "sample" ? html`<div class="note">Showing a sample trace${sampleName ? ` (${sampleName})` : ""}, not the real engine${this.result.reason ? `: ${this.result.reason}` : ""}.</div>` : nothing}
      ${this.steps.length > 1 ? html`<div class="steps">${this.steps.map((_, i) => html`<button class=${i === this.stepIdx ? "primary" : ""} @click=${() => this.loadStep(i)}>Step ${i + 1}</button>`)}</div>` : nothing}
      <div class="event"><b>${String(ev.tool ?? "event")}</b> ${JSON.stringify(ev.input ?? ev)}</div>
      <div class="bar">
        <button class="primary" @click=${() => (this.playing ? this.pause() : this.play())}>${this.playing ? "Pause" : done ? "Replay" : "Play"}</button>
        <button ?disabled=${done} @click=${() => this.step()}>Step</button>
        <button @click=${() => { this.pause(); this.pos = -1; }}>Reset</button>
        <span class="grow"></span>
        <label class="muted">Speed
          <select @change=${(e: Event) => (this.speed = Number((e.target as HTMLSelectElement).value))}>
            ${SPEEDS.map((s) => html`<option value=${s} ?selected=${s === this.speed}>${s}x</option>`)}
          </select>
        </label>
        ${!this.scenario ? html`<select @change=${(e: Event) => this.showSample(Number((e.target as HTMLSelectElement).value))} aria-label="Sample trace">
          ${sampleTraces.map((s, i) => html`<option value=${i} ?selected=${i === this.picked}>${s.name}</option>`)}</select>` : nothing}
      </div>
      <div class="pipe" style="--speed:${this.speed}" role="list">
        <div class="rail"><i style="width:${left}%"></i></div>
        <div class="packet ${done ? tone : ""}" style="left:${left}%"></div>
        ${stages.map((s, i) => html`<button class="stage ${i <= this.pos ? "done" : ""} ${i === shown ? "sel" : ""}" role="listitem"
          @click=${() => { this.pause(); this.pos = i; }}>
          <span class="dot"></span><span class="name">${s.label}</span><span class="sum">${this.summary(s)}</span></button>`)}
      </div>
      <div class="detail">
        ${shown >= 0 ? this.detail(stages[shown]!) : html`<p class="muted">Press Play to send the event through the engine.</p>`}
      </div>
      ${ctx && this.pos >= ctxIdx ? html`<details class="ctx"><summary>Cedar context JSON (${Object.keys(ctx).length} fields)</summary><pre>${JSON.stringify(ctx, null, 2)}</pre></details>` : nothing}
      ${done ? html`<div class="verdict ${tone}" role="status">
        <sx-badge tone=${tone}>${trace.decision}</sx-badge>
        <span>${trace.decision === "Deny" ? "Blocked" : trace.decision === "Allow" ? "Allowed" : "Needs escalation"}</span>
        ${determining.length ? html`<span style="font-size:14px;font-weight:400">by ${determining.map((id, i) => html`${i ? ", " : ""}<a class="mono" href="#/rules/${encodeURIComponent(id)}">${id}</a>`)}</span>` : nothing}
        <span class="muted" style="font-size:13px;font-weight:400">mode ${trace.mode}${this.expectNote()}</span>
      </div>` : nothing}
    `;
  }
}
