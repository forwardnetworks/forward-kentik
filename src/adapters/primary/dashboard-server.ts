// The local dashboard server: static artifacts, and the dry run or apply the dashboard buttons start.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { ImportRunner } from "../../ports/import-runner.ts";
import type { Runtime } from "../../ports/runtime.ts";
import { parseArgs } from "../../usecases/command-line.ts";
import { buildDashboardFile } from "../../usecases/dashboard.ts";

const usage = `
Serve Forward Integration for Kentik dashboard

Usage:
  node scripts/serve-dashboard.ts --dist dist --port 4173

Required environment for dry-run/push buttons:
  FORWARD_BASE_URL
  FORWARD_USER
  FORWARD_PASSWORD
  FORWARD_NETWORK_ID
`;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

// Sent on every response. The dashboard must not be framed, and under a no-referrer policy a browser
// would send "Origin: null" from the dashboard's own page.
const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": "frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
};

// The server answers only as a loopback name, so a page on a domain re-pointed at 127.0.0.1 gets nothing.
const isLoopbackHost = (host: string): boolean => {
  const [name, port, ...rest] = host.split(":");
  if (rest.length > 0 || !["127.0.0.1", "localhost"].includes(name.toLowerCase())) {
    return false;
  }
  return port === undefined || (/^\d{1,5}$/.test(port) && Number(port) <= 65535);
};

// A path and optional query only. The URL parser reads "//name" and "/\\name" as another host.
const parseTarget = (target: string, host: string): URL | null => {
  if (!target.startsWith("/") || target.startsWith("//") || target.includes("\\")) {
    return null;
  }
  try {
    return new URL(target, `http://${host}`);
  } catch {
    return null;
  }
};

const isJsonMediaType = (contentType: string): boolean => contentType.split(";")[0].trim().toLowerCase() === "application/json";

// An empty body is a dry run. Returns null for anything but an object whose apply, if present, is a boolean.
const parseImportRequest = (body: string): { apply: boolean } | null => {
  if (body === "") {
    return { apply: false };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  if (!Object.hasOwn(parsed, "apply")) {
    return { apply: false };
  }
  const { apply } = parsed as { apply: unknown };
  return typeof apply === "boolean" ? { apply } : null;
};

// A refusal names the check and never repeats what the request sent.
type Check = "host" | "target" | "origin" | "content-type" | "body";

const REFUSALS: Record<Check, { status: number; error: string }> = {
  host: { status: 403, error: "the request must be addressed to 127.0.0.1 or localhost" },
  target: { status: 400, error: "the request target is not a valid path" },
  origin: { status: 403, error: "an import can only be started from this dashboard's own page" },
  "content-type": { status: 415, error: "an import request must be application/json" },
  body: { status: 400, error: "an import body must be empty or a JSON object whose apply is true or false" },
};

const refuse = (response: ServerResponse, check: Check): void => {
  json(response, REFUSALS[check].status, { check, error: REFUSALS[check].error });
};

export const createDashboardServer = ({ dist, importer, store }: { dist: string; importer: ImportRunner; store: ArtifactStore }): Server =>
  createServer(async (request, response) => {
    try {
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        response.setHeader(name, value);
      }

      const host = request.headers.host ?? "";
      if (!isLoopbackHost(host)) {
        refuse(response, "host");
        return;
      }
      const url = parseTarget(request.url ?? "", host);
      if (!url) {
        refuse(response, "target");
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/forward-import") {
        // A browser sets Origin itself, so another site's page cannot pass this.
        if ((request.headers.origin ?? "").toLowerCase() !== `http://${host}`.toLowerCase()) {
          refuse(response, "origin");
          return;
        }
        if (!isJsonMediaType(request.headers["content-type"] ?? "")) {
          refuse(response, "content-type");
          return;
        }
        const importRequest = parseImportRequest(await readBody(request));
        if (!importRequest) {
          refuse(response, "body");
          return;
        }
        const report = await importer.run({ dist, apply: importRequest.apply });
        json(response, 200, report);
        return;
      }

      if (request.method !== "GET" && request.method !== "HEAD") {
        json(response, 405, { error: "method not allowed" });
        return;
      }

      const filePath = resolveStaticPath(dist, url.pathname);
      const content = await store.readBytes(filePath);
      response.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
      response.end(request.method === "HEAD" ? undefined : content);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        json(response, 404, { error: "not found" });
        return;
      }
      json(response, 500, { error: (error as Error).message });
    }
  });

export const resolveStaticPath = (dist: string, urlPath: string): string => {
  const cleanPath = decodeURIComponent(urlPath.replace(/^\/+/, ""));
  const relativePath = cleanPath === "" ? "dashboard/index.html" : cleanPath.endsWith("/") ? `${cleanPath}index.html` : cleanPath;
  const resolved = path.resolve(dist, relativePath);
  const root = path.resolve(dist);
  if (!resolved.startsWith(`${root}${path.sep}`) && resolved !== root) {
    throw new Error("invalid path");
  }
  return resolved;
};

const readBody = (request: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });

const json = (response: ServerResponse, statusCode: number, payload: unknown): void => {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(`${JSON.stringify(payload, null, 2)}\n`);
};

const main = async (argv: string[], deps: { importer: ImportRunner; store: ArtifactStore; runtime: Runtime }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }

  const dist = args.dist || "dist";
  const port = Number.parseInt(args.port || "4173", 10);
  await buildDashboardFile({ dist }, deps);
  const server = createDashboardServer({ dist, importer: deps.importer, store: deps.store });

  server.listen(port, "127.0.0.1", () => {
    process.stdout.write(`Forward Integration for Kentik dashboard: http://127.0.0.1:${port}/dashboard/\n`);
  });
};

export const runServeDashboardCli = (deps: { importer: ImportRunner; store: ArtifactStore; runtime: Runtime }, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });
