// The dashboard page and its summary, built from the generated artifacts.
import path from "node:path";
import { buildDashboardHtml } from "../domain/dashboard-view.ts";
import type { ArtifactStore } from "../ports/artifact-store.ts";
import type { Runtime } from "../ports/runtime.ts";

export const buildDashboardFile = async (
  options: { dist?: string; out?: string; importReport?: string },
  { store, runtime }: { store: ArtifactStore; runtime: Runtime },
) => {
  const dist = options.dist || "dist";
  const out = options.out || path.join(dist, "dashboard", "index.html");
  const importReportPath = options.importReport;
  const flows = await store.readJson(path.join(dist, "observed-flows.json"));
  const checks = await store.readJson(path.join(dist, "forward-intent-checks.json"));
  const manifest = await store.readJson(path.join(dist, "forward-kentik-manifest.json"));
  const report = await store.readJson(path.join(dist, "forward-kentik-report.json"));
  const importReport = importReportPath ? await store.readJson(importReportPath) : null;
  const html = buildDashboardHtml({ flows, checks, manifest, report, importReport });
  await store.makeDirectory(path.dirname(out));
  await store.writeText(out, html);
  await store.writeJson(path.join(path.dirname(out), "dashboard-summary.json"), {
    generatedAt: runtime.now().toISOString(),
    dist,
    out,
    flows: flows.length,
    checks: checks.length,
    mappedChecks: report.locationMapping?.bothMapped || 0,
    importReport: importReportPath || null,
  });
  return { out, summary: path.join(path.dirname(out), "dashboard-summary.json") };
};
