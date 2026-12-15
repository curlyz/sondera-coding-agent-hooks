import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join, normalize } from "node:path";
import { loadRules, summarize } from "./server/rules";
import { lineCount, listRuns, runDetail, trajectoryPath } from "./server/runs";

const HOME = process.env.SONDERA_HOME ?? join(homedir(), ".sondera");
const PORT = Number(process.env.PORT ?? 7878);
const DIST = join(import.meta.dir, "dist");
const TOKEN = process.env.SONDERA_WEB_TOKEN ?? crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
const COOKIE = "sondera_web";
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, "127.0.0.1:5173", "localhost:5173"]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

function cookieToken(req: Request): string | null {
  const m = /(?:^|;\s*)sondera_web=([^;]+)/.exec(req.headers.get("cookie") ?? "");
  return m ? decodeURIComponent(m[1]!) : null;
}

function authorized(req: Request): boolean {
  const bearer = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  return [bearer, cookieToken(req)].some((t) => t === TOKEN);
}

function api(req: Request, url: URL): Response | Promise<Response> {
  if (req.method !== "GET") return json({ error: "read-only" }, 405);
  const parts = url.pathname.split("/").slice(2);
  const [kind, id, sub] = parts;
  if (kind === "health" && !id) return json({ ok: true, home: HOME });
  if (kind === "runs" && !id) return json(listRuns(HOME));
  if (kind === "runs" && id) {
    const path = trajectoryPath(HOME, id);
    if (!path) return json({ error: "run not found" }, 404);
    if (!sub) return json(runDetail(path, id));
    if (sub === "stream") return stream(req, path);
  }
  if (kind === "rules" && !id) return json(loadRules(HOME).map(summarize));
  if (kind === "rules" && id) {
    const rule = loadRules(HOME).find((r) => r.id === decodeURIComponent(id));
    return rule ? json(rule) : json({ error: "rule not found" }, 404);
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
    headers: { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" },
  });
}

async function serveStatic(pathname: string): Promise<Response> {
  const safe = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");
  let file = join(DIST, safe);
  if (!file.startsWith(DIST) || !existsSync(file) || !extname(file)) file = join(DIST, "index.html");
  if (!existsSync(file)) return new Response("Build missing: run `bun run build` in apps/web.", { status: 503 });
  const immutable = file.includes(`${join(DIST, "assets")}`);
  return new Response(Bun.file(file), {
    headers: { "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache" },
  });
}

const server = Bun.serve({
  hostname: "127.0.0.1",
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
    if (url.pathname.startsWith("/api/")) {
      if (!authorized(req)) return json({ error: "unauthorized" }, 401);
      return api(req, url);
    }
    return serveStatic(url.pathname);
  },
});

console.log(`sondera web  data: ${HOME}`);
console.log(`open: http://127.0.0.1:${server.port}/?token=${TOKEN}`);
