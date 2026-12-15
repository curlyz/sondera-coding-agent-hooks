import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join, normalize } from "node:path";
import { EngineError, explain, resolveBin, runRule } from "./server/engine";
import { loadRegistry, loadRules, summarize } from "./server/rules";
import { lineCount, listRuns, runDetail, trajectoryPath } from "./server/runs";
import { createGraphQL } from "./server/graphql";

const HOME = process.env.SONDERA_HOME ?? join(homedir(), ".sondera");
const POLICIES = process.env.SONDERA_POLICIES_DIR ?? join(HOME, "policies");
const MAX_BODY = 256 * 1024;
const PORT = Number(process.env.PORT ?? 7878);
const DIST = join(import.meta.dir, "dist");
const TOKEN =
  process.env.SONDERA_WEB_TOKEN ??
  crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
const COOKIE = "sondera_web";
const HOSTS = new Set([
  `127.0.0.1:${PORT}`,
  `localhost:${PORT}`,
  "127.0.0.1:5181",
  "localhost:5181",
]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

function cookieToken(req: Request): string | null {
  const m = /(?:^|;\s*)sondera_web=([^;]+)/.exec(req.headers.get("cookie") ?? "");
  return m ? decodeURIComponent(m[1]!) : null;
}

function authorized(req: Request): boolean {
  const bearer = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  return [bearer, cookieToken(req)].some((t) => t === TOKEN);
}

async function readBody(req: Request): Promise<unknown> {
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json"))
    throw new EngineError(415, "bad-request", "send application/json");
  const text = await req.text();
  if (text.length > MAX_BODY) throw new EngineError(413, "bad-request", "body too large");
  try {
    return JSON.parse(text);
  } catch {
    throw new EngineError(400, "bad-request", "invalid JSON");
  }
}

async function post(
  req: Request,
  kind: string | undefined,
  id: string | undefined,
  sub: string | undefined,
): Promise<Response> {
  try {
    if (kind === "explain" && !id) return json(await explain(POLICIES, await readBody(req)));
    if (kind === "rules" && id && sub === "run") {
      const rule = loadRules(POLICIES).find((r) => r.id === decodeURIComponent(id));
      if (!rule) return json({ error: "rule not found" }, 404);
      if (!rule.dir) return json({ error: "rule has no scenario folder" }, 422);
      return json(await runRule(POLICIES, rule.dir, rule.id));
    }
    return json({ error: "not found" }, 404);
  } catch (e) {
    if (e instanceof EngineError) return json({ error: e.code, message: e.message }, e.status);
    return json({ error: "internal", message: (e as Error).message }, 500);
  }
}

function api(req: Request, url: URL): Response | Promise<Response> {
  const parts = url.pathname.split("/").slice(2);
  const [kind, id, sub] = parts;
  if (req.method === "POST") {
    const origin = req.headers.get("origin");
    if (origin && !HOSTS.has(origin.replace(/^https?:\/\//, "")))
      return json({ error: "bad origin" }, 403);
    return post(req, kind, id, sub);
  }
  if (req.method !== "GET") return json({ error: "method not allowed" }, 405);
  if (kind === "health" && !id) {
    const reg = loadRegistry(POLICIES);
    return json({
      ok: true,
      home: HOME,
      policies: POLICIES,
      engine: resolveBin() !== null,
      registry: {
        layout: reg.layout,
        metadataFiles: reg.metadataFiles,
        rules: reg.rules.length,
        warnings: reg.warnings,
      },
    });
  }
  if (kind === "runs" && !id) return json(listRuns(HOME));
  if (kind === "runs" && id) {
    const path = trajectoryPath(HOME, id);
    if (!path) return json({ error: "run not found" }, 404);
    if (!sub) return json(runDetail(path, id));
    if (sub === "stream") return stream(req, path);
  }
  if (kind === "rules" && !id) return json(loadRules(POLICIES).map(summarize));
  if (kind === "rules" && id) {
    const rule = loadRules(POLICIES).find((r) => r.id === decodeURIComponent(id));
    return rule ? json({ ...rule, dir: undefined }) : json({ error: "rule not found" }, 404);
  }
  return json({ error: "not found" }, 404);
}

function stream(req: Request, path: string): Response {
  let last = lineCount(path);
  const enc = new TextEncoder();
  let timer: ReturnType<typeof setInterval>;
  const body = new ReadableStream({
    start(c) {
      c.enqueue(enc.encode(`event: hello\ndata: ${JSON.stringify({ eventCount: last })}\n\n`));
      let beat = 0;
      timer = setInterval(() => {
        const now = lineCount(path);
        if (now !== last) {
          last = now;
          c.enqueue(enc.encode(`event: events\ndata: ${JSON.stringify({ eventCount: now })}\n\n`));
        } else if (++beat % 10 === 0) c.enqueue(enc.encode(": keepalive\n\n"));
      }, 700);
      req.signal.addEventListener("abort", () => clearInterval(timer));
    },
    cancel() {
      clearInterval(timer);
    },
  });
  return new Response(body, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      connection: "keep-alive",
    },
  });
}

async function serveStatic(pathname: string): Promise<Response> {
  const safe = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");
  let file = join(DIST, safe);
  if (!file.startsWith(DIST) || !existsSync(file) || !extname(file))
    file = join(DIST, "index.html");
  if (!existsSync(file))
    return new Response("Build missing: run `bun run build` in apps/web.", { status: 503 });
  const immutable = file.includes(`${join(DIST, "assets")}`);
  return new Response(Bun.file(file), {
    headers: { "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache" },
  });
}

const graphql = createGraphQL({ home: HOME, policies: POLICIES, engine: resolveBin() !== null });

const server = Bun.serve({
  hostname: "127.0.0.1",
  idleTimeout: 0,
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    if (!HOSTS.has(req.headers.get("host") ?? "")) return json({ error: "bad host" }, 403);
    if (url.searchParams.get("token") === TOKEN) {
      url.searchParams.delete("token");
      return new Response(null, {
        status: 302,
        headers: {
          location: `${url.pathname}${url.search}${url.hash}` || "/",
          "set-cookie": `${COOKIE}=${TOKEN}; Path=/; HttpOnly; SameSite=Strict`,
        },
      });
    }
    if (url.pathname === "/graphql") {
      if (!authorized(req)) return json({ errors: [{ message: "unauthorized" }] }, 401);
      const origin = req.headers.get("origin");
      if (req.method !== "GET" && origin && !HOSTS.has(origin.replace(/^https?:\/\//, "")))
        return json({ errors: [{ message: "bad origin" }] }, 403);
      return graphql.fetch(req);
    }
    if (url.pathname.startsWith("/api/")) {
      if (!authorized(req)) return json({ error: "unauthorized" }, 401);
      return api(req, url);
    }
    return serveStatic(url.pathname);
  },
});

console.log(
  `sondera web  data: ${HOME}  policies: ${POLICIES}  engine: ${resolveBin() ?? "none (explain falls back to samples)"}`,
);
console.log(`open: http://127.0.0.1:${server.port}/?token=${TOKEN}`);
