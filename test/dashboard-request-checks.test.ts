// The dashboard server answers only on a loopback name and starts an import only for its own page.
import assert from "node:assert/strict";
import { request as httpRequest, type IncomingHttpHeaders, type OutgoingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { createDashboardServer } from "../src/adapters/primary/dashboard-server.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";

interface Reply {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

interface Request {
  method?: string;
  path?: string;
  headers?: (port: number) => OutgoingHttpHeaders;
  body?: string;
}

// The headers the dashboard page's own request carries.
const pageHeaders = (port: number): OutgoingHttpHeaders => ({
  Host: `127.0.0.1:${port}`,
  Origin: `http://127.0.0.1:${port}`,
  "Content-Type": "application/json",
});

// Sends one request to a fresh server and returns the reply and the imports it started.
const send = async ({ method = "POST", path = "/api/forward-import", headers = pageHeaders, body = '{"apply":true}' }: Request) => {
  const runs: boolean[] = [];
  const server = createDashboardServer({
    dist: "fixtures",
    importer: {
      run: async ({ apply }) => {
        runs.push(apply);
        return { mode: apply ? "apply" : "dry-run" };
      },
    },
    store: fileStore(),
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const { port } = server.address() as AddressInfo;
  try {
    const reply = await new Promise<Reply>((resolve, reject) => {
      const outgoing = httpRequest({ host: "127.0.0.1", port, method, path, headers: headers(port) }, (incoming) => {
        let text = "";
        incoming.setEncoding("utf8");
        incoming.on("data", (chunk) => {
          text += chunk;
        });
        incoming.on("end", () => resolve({ status: incoming.statusCode ?? 0, headers: incoming.headers, body: text }));
      });
      outgoing.on("error", reject);
      outgoing.end(method === "POST" ? body : undefined);
    });
    return { reply, runs };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
};

const assertRefused = async (request: Request, status: number, check: string) => {
  const { reply, runs } = await send(request);
  assert.equal(reply.status, status);
  assert.equal(JSON.parse(reply.body).check, check);
  assert.deepEqual(runs, []);
  assert.equal(reply.headers["content-security-policy"], "frame-ancestors 'none'");
  assert.equal(reply.headers["x-frame-options"], "DENY");
  assert.equal(reply.headers["referrer-policy"], "same-origin");
};

test("refusal: host", async () => {
  for (const host of ["attacker.example", "127.0.0.1.attacker.example", "localhost:65536", "["]) {
    await assertRefused({ headers: (port) => ({ ...pageHeaders(port), Host: host, Origin: `http://${host}` }) }, 403, "host");
  }
});

test("refusal: target", async () => {
  for (const path of ["//attacker.example/", "//[", "/\\attacker.example/"]) {
    await assertRefused({ method: "GET", path }, 400, "target");
  }
});

test("refusal: origin", async () => {
  for (const origin of ["http://attacker.example", "null", undefined]) {
    await assertRefused(
      {
        headers: (port) => {
          const headers = pageHeaders(port);
          if (origin === undefined) {
            delete headers.Origin;
            return headers;
          }
          return { ...headers, Origin: origin };
        },
      },
      403,
      "origin",
    );
  }
});

test("refusal: content-type", async () => {
  for (const type of ["text/plain", "application/x-www-form-urlencoded"]) {
    await assertRefused({ headers: (port) => ({ ...pageHeaders(port), "Content-Type": type }) }, 415, "content-type");
  }
});

test("refusal: body", async () => {
  for (const body of ['{"apply":"false"}', '{"apply":1}', "[]", "null", "{"]) {
    await assertRefused({ body }, 400, "body");
  }
});
