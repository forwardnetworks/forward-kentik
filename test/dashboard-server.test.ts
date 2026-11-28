import assert from "node:assert/strict";
import { readFile, mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createDashboardServer, resolveStaticPath } from "../src/adapters/primary/dashboard-server.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { importerProcess } from "../src/adapters/secondary/importer-process.ts";
import { nodeRuntime } from "../src/adapters/secondary/node-runtime.ts";
import { normalizeKentikPayload } from "../src/domain/flow.ts";
import { buildForwardPackage } from "../src/domain/intent-package.ts";
import { buildDashboardFile } from "../src/usecases/dashboard.ts";

const store = fileStore();
const writeJsonFile = store.writeJson;
const importer = importerProcess({ root: path.resolve(import.meta.dirname, "..") });

const makeDist = async () => {
  const dist = await mkdtemp(path.join(os.tmpdir(), "forward-kentik-dashboard-"));
  const payload = JSON.parse(await readFile("fixtures/kentik-topxdata.demo.json", "utf8"));
  const flows = normalizeKentikPayload(payload);
  const forwardPackage = buildForwardPackage(flows, { generatedAt: new Date().toISOString() });
  await writeJsonFile(path.join(dist, "observed-flows.json"), flows);
  await writeJsonFile(path.join(dist, "forward-intent-checks.json"), forwardPackage.checks);
  await writeJsonFile(path.join(dist, "forward-kentik-manifest.json"), forwardPackage.manifest);
  await writeJsonFile(path.join(dist, "forward-kentik-report.json"), forwardPackage.report);
  await buildDashboardFile({ dist }, { store, runtime: nodeRuntime() });
  return dist;
};

const listen = (server: Server): Promise<number> =>
  new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve((server.address() as AddressInfo).port);
    });
  });

const close = (server: Server): Promise<void> => new Promise((resolve) => server.close(() => resolve()));

test("serves dashboard static assets", async () => {
  const dist = await makeDist();
  const server = createDashboardServer({ dist, importer, store });
  const port = await listen(server);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/dashboard/`);
    const text = await response.text();
    assert.equal(response.status, 200);
    assert.match(text, /Kentik Intent Candidate Correlation/);
    assert.match(text, /kentik-logo/);
  } finally {
    await close(server);
  }
});

test("serves dashboard HEAD requests", async () => {
  const dist = await makeDist();
  const server = createDashboardServer({ dist, importer, store });
  const port = await listen(server);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/dashboard/`, { method: "HEAD" });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") || "", /text\/html/);
  } finally {
    await close(server);
  }
});

test("serves forward import action endpoint", async () => {
  const dist = await makeDist();
  const server = createDashboardServer({
    dist,
    importer: { run: async ({ apply }) => ({ mode: apply ? "apply" : "dry-run", counts: { create: 0 } }) },
    store,
  });
  const port = await listen(server);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/forward-import`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: `http://127.0.0.1:${port}` },
      body: JSON.stringify({ apply: true }),
    });
    const payload: any = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.mode, "apply");
  } finally {
    await close(server);
  }
});

test("guards dashboard static path traversal", () => {
  assert.throws(() => resolveStaticPath("dist", "/../package.json"));
});
