import { css } from "lit";

export const base = css`
  :host { display: block; }
  * { box-sizing: border-box; }
  h1, h2, h3, h4 { margin: 0; line-height: 1.25; font-weight: 600; letter-spacing: -0.01em; }
  h1 { font-size: 24px; }
  h2 { font-size: 17px; }
  h3 { font-size: 15px; }
  p { margin: 0 0 12px; }
  a { color: var(--accent); text-decoration: none; }
  a:hover { text-decoration: underline; }
  code, .mono { font-family: var(--mono); font-size: 0.88em; }
  code { background: var(--code-bg); padding: 1px 5px; border-radius: 4px; }
  .muted { color: var(--muted); }
  .row { display: flex; align-items: center; gap: 10px; }
  .hair { border: 0; border-top: 1px solid var(--line); margin: 0; }
  button, select, input {
    font: inherit; color: inherit; background: var(--surface);
    border: 1px solid var(--line); border-radius: 6px; padding: 5px 11px;
  }
  button { cursor: pointer; }
  button:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
  button:disabled { opacity: 0.45; cursor: default; }
  button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
  button.primary:hover:not(:disabled) { color: #fff; filter: brightness(1.08); }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .page-head { padding: 28px 0 16px; }
  .page-head p { color: var(--muted); margin: 4px 0 0; }
  .empty { padding: 40px 0; color: var(--muted); }
  .t-comment { color: #8a8f98; font-style: italic; }
  .t-kw { color: #8a3ffc; font-weight: 600; }
  .t-annot { color: #a1561c; }
  .t-string { color: #1f7a4d; }
  .t-number { color: #b45309; }
  .t-ns { color: #2f5fd0; }
  .t-builtin { color: #0e7490; }
  .t-prop { color: #9d174d; }
`;
