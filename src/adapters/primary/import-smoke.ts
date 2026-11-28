// The importer smoke run: a fake Forward, a dry run, then an apply, through the real importer process.
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { ProcessRunner } from "../../ports/process-runner.ts";

export interface SmokeDependencies {
  store: ArtifactStore;
  processes: ProcessRunner;
  root: string;
}

interface FakeState {
  existingChecks: Record<string, unknown>[];
  devices?: unknown[];
}

const readRequestBody = async (request: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });

const jsonResponse = (response: ServerResponse, statusCode: number, payload: unknown): void => {
  response.writeHead(statusCode, { "Content-Type": "application/json" });
  response.end(JSON.stringify(payload));
};

const withResultFields = (check: Record<string, unknown>, index: number) => ({
  ...structuredClone(check),
  id: `demo-check-${index + 1}`,
  createdAt: "2026-06-26T00:00:00Z",
  definedAt: "2026-06-26T00:00:00Z",
  executedAt: "2026-06-26T00:01:00Z",
  status: "PASS",
});

const startFakeForward = async (state: FakeState): Promise<{ server: Server; port: number }> =>
  new Promise((resolve) => {
    const server = createServer(async (request, response) => {
      const url = new URL(request.url || "/", "http://127.0.0.1");

      if (request.method === "GET" && url.pathname === "/api/networks/demo-network/snapshots/latestProcessed") {
        jsonResponse(response, 200, { id: "snapshot-demo" });
        return;
      }

      if (request.method === "GET" && url.pathname.startsWith("/api/networks/demo-network/hosts/")) {
        const specifier = decodeURIComponent(url.pathname.split("/").at(-1) as string);
        jsonResponse(response, 200, { hosts: [{ id: `host-${specifier}`, specifier }] });
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/networks/demo-network/devices") {
        jsonResponse(response, 200, state.devices || []);
        return;
      }

      if (
        request.method === "GET" &&
        url.pathname === "/api/snapshots/snapshot-demo/checks" &&
        url.searchParams.get("type") === "Existential"
      ) {
        jsonResponse(response, 200, state.existingChecks);
        return;
      }

      if (
        request.method === "POST" &&
        url.pathname === "/api/snapshots/snapshot-demo/checks" &&
        url.searchParams.has("bulk")
      ) {
        const checks: Record<string, unknown>[] = JSON.parse(await readRequestBody(request));
        const offset = state.existingChecks.length;
        state.existingChecks.push(...checks.map((check, index) => withResultFields(check, offset + index)));
        jsonResponse(response, 200, { checks: checks.map((check, index) => withResultFields(check, offset + index)) });
        return;
      }

      jsonResponse(response, 404, { error: `${request.method} ${url.pathname}` });
    });

    server.listen(0, "127.0.0.1", () => {
      const address = server.address() as AddressInfo;
      resolve({ server, port: address.port });
    });
  });

const runImporter = async (deps: SmokeDependencies, args: string[], env: Record<string, string> = {}): Promise<any> => {
  const result = await deps.processes.run(process.execPath, [path.join(deps.root, "scripts/forward-import-package.ts"), ...args], {
    cwd: deps.root,
    env,
  });
  if (result.code !== 0) {
    throw new Error(`importer failed ${result.code}:\n${result.stderr || result.stdout}`);
  }
  return JSON.parse(result.stdout);
};

const main = async (deps: SmokeDependencies) => {
  const checks = await deps.store.readJson("dist/forward-intent-checks.json");
  const firstExisting = withResultFields(checks[0], 0);
  const state: FakeState = { existingChecks: [firstExisting], devices: [] };
  const { server, port } = await startFakeForward(state);
  const outputDir = await deps.store.makeTemporaryDirectory("forward-kentik-import-");
  const reportPath = path.join(outputDir, "report.json");
  const metricsPath = path.join(outputDir, "metrics.prom");
  const statusPath = path.join(outputDir, "status.json");

  try {
    const dryRun = await runImporter(
      deps,
      [
        "--checks",
        "dist/forward-intent-checks.json",
        "--manifest",
        "dist/forward-kentik-manifest.json",
        "--report",
        reportPath,
        "--metrics",
        metricsPath,
        "--status-artifact",
        statusPath,
      ],
      {
        FORWARD_BASE_URL: `http://127.0.0.1:${port}`,
        FORWARD_USER: "user",
        FORWARD_PASSWORD: "password",
        FORWARD_NETWORK_ID: "demo-network",
      },
    );
    assert.equal(dryRun.mode, "dry-run");
    assert.equal(dryRun.counts.unchanged, 1);
    assert.equal(dryRun.counts.create, checks.length - 1);
    assert.equal(state.existingChecks.length, 1);
    assert.match(await deps.store.readText(metricsPath), /forward_kentik_import_planned_checks/);
    const status = await deps.store.readJson(statusPath);
    assert.equal(status.schemaVersion, "forward-kentik-ingest-status/v0.1");
    assert.equal(status.runId, dryRun.runId);

    const applied = await runImporter(
      deps,
      [
        "--checks",
        "dist/forward-intent-checks.json",
        "--manifest",
        "dist/forward-kentik-manifest.json",
        "--apply",
      ],
      {
        FORWARD_BASE_URL: `http://127.0.0.1:${port}`,
        FORWARD_USER: "user",
        FORWARD_PASSWORD: "password",
        FORWARD_NETWORK_ID: "demo-network",
      },
    );
    assert.equal(applied.mode, "apply");
    assert.equal(state.existingChecks.length, checks.length);

    process.stdout.write(
      `${JSON.stringify(
        {
          dryRunCreate: dryRun.counts.create,
          dryRunUnchanged: dryRun.counts.unchanged,
          appliedChecks: state.existingChecks.length,
          reportPath,
          metricsPath,
          statusPath,
        },
        null,
        2,
      )}\n`,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
};


export const runImportSmokeCli = (deps: SmokeDependencies): Promise<void> =>
  main(deps).catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });
