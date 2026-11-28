// The workflow smoke run: the export through the real export process, and the package it writes.
import assert from "node:assert/strict";
import path from "node:path";
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { ProcessRunner } from "../../ports/process-runner.ts";

export interface WorkflowDependencies {
  store: ArtifactStore;
  processes: ProcessRunner;
  root: string;
}

const runExport = async (deps: WorkflowDependencies, outDir: string): Promise<any> => {
  const result = await deps.processes.run(
    process.execPath,
    ["scripts/kentik-export.ts", "--input", "fixtures/kentik-topxdata.demo.json", "--out", outDir],
    { cwd: deps.root },
  );
  if (result.code !== 0) {
    throw new Error(`export failed ${result.code}:\n${result.stderr || result.stdout}`);
  }
  return JSON.parse(result.stdout);
};

const main = async (deps: WorkflowDependencies) => {
  const outDir = await deps.store.makeTemporaryDirectory("forward-kentik-");
  const summary = await runExport(deps, outDir);
  assert.equal(summary.observedFlows, 4);
  assert.equal(summary.generatedChecks, 3);
  assert.equal(summary.skipped, 1);

  const checks: { tags: string[]; name: string }[] = await deps.store.readJson(path.join(outDir, "forward-intent-checks.json"));
  const manifest = await deps.store.readJson(path.join(outDir, "forward-kentik-manifest.json"));
  const report = await deps.store.readJson(path.join(outDir, "forward-kentik-report.json"));

  assert.equal(manifest.intentChecks.count, checks.length);
  assert.equal(report.skipped[0].reasons[0], "missing destination port");
  assert.ok(checks.every((check) => check.tags.some((tag) => tag.startsWith("kentik-key:"))));
  assert.ok(checks.some((check) => check.name.includes("checkout")));

  process.stdout.write(
    JSON.stringify(
      {
        outDir,
        observedFlows: summary.observedFlows,
        generatedChecks: checks.length,
        skipped: report.skipped.length,
      },
      null,
      2,
    ),
  );
  process.stdout.write("\n");
};


export const runWorkflowSmokeCli = (deps: WorkflowDependencies): Promise<void> =>
  main(deps).catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });
