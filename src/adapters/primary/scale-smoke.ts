// The scale smoke run: a 1,001-check package through validate-only, dry run, apply in batches, and a rerun.
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { ProcessRunner } from "../../ports/process-runner.ts";
import type { Runtime } from "../../ports/runtime.ts";
import { packageFromFlows } from "../../usecases/export-package.ts";

export interface ScaleDependencies {
  store: ArtifactStore;
  processes: ProcessRunner;
  runtime: Runtime;
  env: { get(name: string): string | undefined };
  root: string;
}

interface FakeState {
  existingChecks: Record<string, unknown>[];
  batchSizes: number[];
}

const DEFAULT_FLOW_COUNT = 1001;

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
  id: `scale-check-${index + 1}`,
  createdAt: "2026-07-04T00:00:00Z",
  executedAt: "2026-07-04T00:01:00Z",
  status: "PASS",
});

const startFakeForward = async (state: FakeState): Promise<{ server: Server; port: number }> =>
  new Promise((resolve) => {
    const server = createServer(async (request, response) => {
      const url = new URL(request.url || "/", "http://127.0.0.1");

      if (request.method === "GET" && url.pathname === "/api/networks/scale-network/snapshots/latestProcessed") {
        jsonResponse(response, 200, { id: "snapshot-scale" });
        return;
      }

      if (request.method === "GET" && url.pathname.startsWith("/api/networks/scale-network/hosts/")) {
        const specifier = decodeURIComponent(url.pathname.split("/").at(-1) as string);
        jsonResponse(response, 200, { hosts: [{ id: `host-${specifier}`, specifier }] });
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/networks/scale-network/devices") {
        jsonResponse(response, 200, []);
        return;
      }

      if (
        request.method === "GET" &&
        url.pathname === "/api/snapshots/snapshot-scale/checks" &&
        url.searchParams.get("type") === "Existential"
      ) {
        jsonResponse(response, 200, state.existingChecks);
        return;
      }

      if (
        request.method === "POST" &&
        url.pathname === "/api/snapshots/snapshot-scale/checks" &&
        url.searchParams.has("bulk")
      ) {
        const checks: Record<string, unknown>[] = JSON.parse(await readRequestBody(request));
        state.batchSizes.push(checks.length);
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

const runImporter = async (deps: ScaleDependencies, args: string[], env: Record<string, string> = {}): Promise<any> => {
  const result = await deps.processes.run(process.execPath, [path.join(deps.root, "scripts/forward-import-package.ts"), ...args], {
    cwd: deps.root,
    env,
  });
  if (result.code !== 0) {
    throw new Error(`importer failed ${result.code}:\n${result.stderr || result.stdout}`);
  }
  return JSON.parse(result.stdout);
};

const syntheticFlows = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    sourceSystem: "kentik",
    sourceEvidenceId: `scale-${index}`,
    srcIp: `10.64.${Math.floor(index / 250)}.${(index % 250) + 1}`,
    srcSite: `branch-${index % 17}`,
    dstIp: `172.20.${Math.floor(index / 250)}.${(index % 250) + 1}`,
    dstSite: `dc-${index % 5}`,
    protocol: index % 3 === 0 ? "udp" : "tcp",
    dstPort: 1024 + (index % 4000),
    application: `scale-app-${index % 29}`,
    bytes: 10_000_000 + index,
    flowCount: 10 + (index % 100),
    confidence: "high",
  }));

const main = async (deps: ScaleDependencies) => {
  const flowCount = Number.parseInt(deps.env.get("FORWARD_KENTIK_SCALE_COUNT") || `${DEFAULT_FLOW_COUNT}`, 10);
  const outDir = await deps.store.makeTemporaryDirectory("forward-kentik-scale-");
  const { forwardPackage, failures } = packageFromFlows(syntheticFlows(flowCount), deps.runtime);
  assert.deepEqual(failures, []);

  const checksPath = path.join(outDir, "forward-intent-checks.json");
  const manifestPath = path.join(outDir, "forward-kentik-manifest.json");
  await deps.store.writeJson(checksPath, forwardPackage.checks);
  await deps.store.writeJson(manifestPath, forwardPackage.manifest);

  const validateOnly = await runImporter(deps, ["--checks", checksPath, "--manifest", manifestPath, "--validate-only"]);
  assert.equal(validateOnly.status, "valid");
  assert.equal(validateOnly.plannedChecks, flowCount);

  const state: FakeState = { existingChecks: [], batchSizes: [] };
  const { server, port } = await startFakeForward(state);
  const env = {
    FORWARD_BASE_URL: `http://127.0.0.1:${port}`,
    FORWARD_USER: "user",
    FORWARD_PASSWORD: "password",
    FORWARD_NETWORK_ID: "scale-network",
  };

  try {
    const dryRun = await runImporter(deps, ["--checks", checksPath, "--manifest", manifestPath, "--batch-size", "400"], env);
    assert.equal(dryRun.mode, "dry-run");
    assert.equal(dryRun.counts.create, flowCount);
    assert.equal(dryRun.locationPreflight.missing.HostFilter.length, 0);

    const applied = await runImporter(
      deps,
      ["--checks", checksPath, "--manifest", manifestPath, "--batch-size", "400", "--apply"],
      env,
    );
    assert.equal(applied.mode, "apply");
    assert.equal(state.existingChecks.length, flowCount);
    assert.deepEqual(state.batchSizes, [400, 400, 201]);

    const rerun = await runImporter(deps, ["--checks", checksPath, "--manifest", manifestPath, "--batch-size", "400"], env);
    assert.equal(rerun.counts.create, 0);
    assert.equal(rerun.counts.unchanged, flowCount);

    process.stdout.write(
      `${JSON.stringify(
        {
          status: "passed",
          flows: flowCount,
          checks: forwardPackage.checks.length,
          batches: state.batchSizes,
          outDir,
        },
        null,
        2,
      )}\n`,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
};


export const runScaleSmokeCli = (deps: ScaleDependencies): Promise<void> =>
  main(deps).catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });
