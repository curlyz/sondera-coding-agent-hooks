import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

const TIMEOUT_MS = 10_000;
const MAX_OUTPUT = 4 * 1024 * 1024;
const MAX_CONCURRENT = 2;

export class EngineError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

let running = 0;

export function resolveBin(): string | null {
  const candidates = [
    process.env.SONDERA_BIN,
    Bun.which("sdr"),
    join(homedir(), ".sondera", "bin", "sondera"),
  ];
  for (const c of candidates) {
    if (c && existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

/** `--config-dir` must be the `.sondera` folder that holds `policies/cedar`. */
export function configDirOf(policiesDir: string): string {
  return basename(policiesDir) === "policies" ? dirname(policiesDir) : policiesDir;
}

async function readCapped(
  stream: ReadableStream<Uint8Array>,
  cap: number,
  onOverflow: () => void,
): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > cap) {
      onOverflow();
      throw new EngineError(502, "output-too-large", `engine output exceeded ${cap} bytes`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Runs the binary with an argument array only (no shell), a hard timeout, an output cap and a concurrency cap. */
export async function runEngine(
  args: string[],
  stdin?: string,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const bin = resolveBin();
  if (!bin) {
    throw new EngineError(
      503,
      "engine-unavailable",
      "No sondera binary found. Set SONDERA_BIN to a sondera executable (or install one at ~/.sondera/bin/sondera).",
    );
  }
  if (running >= MAX_CONCURRENT)
    throw new EngineError(
      429,
      "engine-busy",
      "Two engine runs are already in flight; try again in a moment.",
    );
  running++;
  let timedOut = false;
  try {
    const proc = Bun.spawn([bin, ...args], {
      stdin: stdin === undefined ? "ignore" : new Blob([stdin]),
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });
    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill("SIGKILL");
    }, TIMEOUT_MS);
    try {
      const [stdout, stderr] = await Promise.all([
        readCapped(proc.stdout, MAX_OUTPUT, () => proc.kill("SIGKILL")),
        readCapped(proc.stderr, MAX_OUTPUT, () => proc.kill("SIGKILL")),
      ]);
      const code = await proc.exited;
      if (timedOut)
        throw new EngineError(
          504,
          "engine-timeout",
          `engine did not finish within ${TIMEOUT_MS / 1000}s`,
        );
      return { code, stdout, stderr };
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    if (e instanceof EngineError) throw e;
    if (timedOut)
      throw new EngineError(
        504,
        "engine-timeout",
        `engine did not finish within ${TIMEOUT_MS / 1000}s`,
      );
    throw new EngineError(
      502,
      "engine-failed",
      `could not run the engine: ${(e as Error).message}`,
    );
  } finally {
    running--;
  }
}

type ScenarioLike = { event?: unknown; steps?: { event?: unknown }[] };

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Accepts `{event}`, or `{scenario, step?}`; the event is a normalized event or `{tool, input, cwd?}`. */
export function pickEvent(body: unknown): Record<string, unknown> {
  if (!isObject(body)) throw new EngineError(400, "bad-request", "expected a JSON object");
  let event: unknown = body.event;
  if (event === undefined && isObject(body.scenario)) {
    const sc = body.scenario as ScenarioLike;
    const step = typeof body.step === "number" ? body.step : 0;
    event = sc.steps?.length ? sc.steps[step]?.event : sc.event;
  }
  if (!isObject(event))
    throw new EngineError(400, "bad-request", "no event: send {event} or {scenario}");
  return event;
}

export async function explain(policiesDir: string, body: unknown): Promise<unknown> {
  const event = pickEvent(body);
  const out = await runEngine(
    ["policy", "explain", "--event", "-", "--config-dir", configDirOf(policiesDir)],
    JSON.stringify(event),
  );
  if (out.code !== 0)
    throw new EngineError(
      422,
      "explain-failed",
      (out.stderr || out.stdout).trim().slice(0, 2000) || `exit ${out.code}`,
    );
  try {
    return JSON.parse(out.stdout);
  } catch {
    throw new EngineError(502, "bad-engine-output", "explain did not print JSON");
  }
}

type CheckResult = {
  file: string;
  name: string;
  draft: boolean;
  passed: boolean;
  status: string;
  error: string | null;
  steps: {
    index: number;
    decision: string;
    expected: string | null;
    determining: string[];
    failures: string[];
  }[];
};

/** Runs one rule folder's scenarios. `--dir` is bounded to that folder so other rules' scenarios never run. */
export async function runRule(policiesDir: string, ruleDir: string, ruleId: string) {
  const out = await runEngine([
    "policy",
    "check",
    "--config-dir",
    configDirOf(policiesDir),
    "--dir",
    ruleDir,
    "--json",
  ]);
  let report: {
    ok: boolean;
    warnings?: string[];
    summary?: Record<string, number>;
    results?: CheckResult[];
  };
  try {
    report = JSON.parse(out.stdout);
  } catch {
    throw new EngineError(
      422,
      "check-failed",
      (out.stderr || out.stdout).trim().slice(0, 2000) || `exit ${out.code}`,
    );
  }
  return {
    ruleId,
    ok: report.ok,
    warnings: report.warnings ?? [],
    summary: report.summary ?? {},
    scenarios: (report.results ?? []).map((r) => ({ ...r, file: basename(r.file) })),
  };
}
