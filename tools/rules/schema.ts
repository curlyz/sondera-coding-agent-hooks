import { z } from "zod";

export const TOOLS = ["Bash", "Read", "Write", "Edit", "WebFetch", "Prompt"] as const;
export const DECISIONS = ["Allow", "Deny", "Escalate"] as const;

const event = z
  .object({
    tool: z.enum(TOOLS),
    input: z.record(z.string(), z.unknown()),
    cwd: z.string().optional(),
  })
  .strict();

const expect = z
  .object({
    decision: z.enum(DECISIONS),
    policies: z.array(z.string()).optional(),
    matched: z.array(z.string()).optional(),
  })
  .strict();

export const scenarioSchema = z
  .object({
    name: z.string().min(1),
    draft: z.boolean().optional(),
    todo: z.string().optional(),
    config: z.object({ settings: z.array(z.string().regex(/^[^=]+=.*$/, "expected key=value")) }).strict().optional(),
    state: z.object({ label: z.string() }).strict().optional(),
    models: z.record(z.string(), z.enum(["yes", "no", "unknown"])).optional(),
    event: event.optional(),
    expect: expect.optional(),
    steps: z.array(z.object({ event, expect }).strict()).min(1).optional(),
  })
  .strict()
  .superRefine((s, ctx) => {
    const single = s.event !== undefined || s.expect !== undefined;
    if (single && s.steps) ctx.addIssue({ code: "custom", message: "use either event/expect or steps, not both" });
    if (!single && !s.steps) ctx.addIssue({ code: "custom", message: "needs event + expect, or steps" });
    if (single && (!s.event || !s.expect)) ctx.addIssue({ code: "custom", message: "event and expect must both be present" });
  });

export type Scenario = z.infer<typeof scenarioSchema>;

export const ruleMetaSchema = z
  .object({
    severity: z.union([z.string(), z.number()]).optional(),
    source: z.union([z.string(), z.array(z.string())]).optional(),
    needs: z.array(z.string()).optional(),
    matchers: z.unknown().optional(),
    models: z.unknown().optional(),
  })
  .passthrough();

export function decisionsOf(s: Scenario): string[] {
  if (s.steps) return s.steps.map((x) => x.expect.decision);
  return s.expect ? [s.expect.decision] : [];
}
