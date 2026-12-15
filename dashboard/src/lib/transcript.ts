const str = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

type Item = { type: string; category: string; data: unknown };

/** One readable line for a transcript item, and whether it is secondary (dimmed). */
export function describeItem(it: Item): { text: string; dim: boolean } {
  const d = (it.data ?? {}) as Record<string, unknown>;
  switch (it.type) {
    case "ShellCommand":
      return { text: `$ ${str(d.command)}`, dim: false };
    case "FileOperation":
      return { text: `${str(d.operation)} ${str(d.path)}`, dim: false };
    case "Prompt":
      return { text: str(d.content ?? ""), dim: false };
    case "Thought":
      return { text: str(d.thought ?? ""), dim: true };
    case "ShellCommandOutput":
      return {
        text: `exit ${str(d.exit_code)}\n${str(d.stdout ?? "")}${str(d.stderr ?? "")}`.trim(),
        dim: true,
      };
    case "FileOperationResult":
      return {
        text: `${d.success ? "ok" : "failed"} ${str(d.path ?? "")} ${d.error ? str(d.error) : ""}`,
        dim: true,
      };
    case "ToolCall":
      return { text: `${str(d.tool)} ${str(d.arguments)}`.slice(0, 600), dim: false };
    case "ToolOutput":
      return { text: str(d.output).slice(0, 600), dim: true };
    default:
      return { text: it.category === "Control" ? it.type : JSON.stringify(d), dim: true };
  }
}
