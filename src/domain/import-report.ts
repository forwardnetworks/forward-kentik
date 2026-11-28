// The run report, the Prometheus metrics text and the sanitized status artifact.
import { kentikKeys, type CheckSummary, type Reconciliation, type UnchangedItem } from "./reconciliation.ts";
import type { IntentCheck } from "./intent-package.ts";
import type { ApprovedMutations, ImportSettings, PackageLocators } from "./package-policy.ts";

export interface LocationPreflight {
  checked: { HostFilter: number; DeviceFilter: number; SubnetLocationFilter?: number };
  unchecked: { InterfaceFilter: string[] };
  missing: { HostFilter: string[]; DeviceFilter: string[]; SubnetLocationFilter: string[] };
}

export interface PackageSummary {
  checksSource: string;
  manifestSource: string | null;
  packageId: string | null;
  checksSha256: string;
}

export interface ImportReport {
  runId?: string;
  mode?: string;
  status?: string;
  finishedAt?: string;
  durationMs?: number;
  package?: Partial<PackageSummary>;
  networkId?: string;
  snapshotId?: string;
  plannedChecks?: number;
  counts?: { create?: number; unchanged?: number; changed?: number; stale?: number };
  locationPreflight?: Partial<LocationPreflight> | null;
  [key: string]: unknown;
}

export interface RunTiming {
  runId: string;
  startedAt: Date;
  finishedAt: Date;
  durationMs: number;
}

export interface StatusArtifact {
  schemaVersion: string;
  runId: unknown;
  generatedAt: unknown;
  mode: unknown;
  status: string;
  packageId: string | null;
  checksSha256: string | null;
  networkId: string | null;
  snapshotId: string | null;
  plannedChecks: number;
  counts: ImportReport["counts"] | null;
  locationReadiness: Record<string, unknown> | null;
  warnings: string[];
}

const missingLocationCount = (locationPreflight: ImportReport["locationPreflight"]): number =>
  (locationPreflight?.missing?.HostFilter?.length || 0) +
  (locationPreflight?.missing?.DeviceFilter?.length || 0) +
  (locationPreflight?.missing?.SubnetLocationFilter?.length || 0);

const escapeMetricLabel = (value: unknown): string =>
  String(value ?? "")
    .replaceAll("\\", "\\\\")
    .replaceAll("\n", "\\n")
    .replaceAll('"', '\\"');

export const formatPrometheusMetrics = (report: ImportReport): string => {
  const counts = report.counts || {};
  const lines = [
    "# HELP forward_kentik_import_planned_checks Planned Kentik-managed checks.",
    "# TYPE forward_kentik_import_planned_checks gauge",
    `forward_kentik_import_planned_checks ${report.plannedChecks || 0}`,
    "# HELP forward_kentik_import_create_checks Checks planned for creation.",
    "# TYPE forward_kentik_import_create_checks gauge",
    `forward_kentik_import_create_checks ${counts.create || 0}`,
    "# HELP forward_kentik_import_unchanged_checks Checks already matching the package.",
    "# TYPE forward_kentik_import_unchanged_checks gauge",
    `forward_kentik_import_unchanged_checks ${counts.unchanged || 0}`,
    "# HELP forward_kentik_import_changed_checks Existing managed checks with generated-field drift.",
    "# TYPE forward_kentik_import_changed_checks gauge",
    `forward_kentik_import_changed_checks ${counts.changed || 0}`,
    "# HELP forward_kentik_import_stale_checks Existing managed checks not present in current package.",
    "# TYPE forward_kentik_import_stale_checks gauge",
    `forward_kentik_import_stale_checks ${counts.stale || 0}`,
    "# HELP forward_kentik_import_missing_locations Host/device locations missing from Forward readiness checks.",
    "# TYPE forward_kentik_import_missing_locations gauge",
    `forward_kentik_import_missing_locations ${missingLocationCount(report.locationPreflight)}`,
    "# HELP forward_kentik_import_duration_seconds Importer runtime duration.",
    "# TYPE forward_kentik_import_duration_seconds gauge",
    `forward_kentik_import_duration_seconds ${((report.durationMs || 0) / 1000).toFixed(3)}`,
    "# HELP forward_kentik_import_mode_info Importer mode metadata.",
    "# TYPE forward_kentik_import_mode_info gauge",
    `forward_kentik_import_mode_info{mode="${escapeMetricLabel(report.mode)}",status="${escapeMetricLabel(report.status || "completed")}"} 1`,
  ];
  return `${lines.join("\n")}\n`;
};

export const buildStatusArtifact = (report: ImportReport): StatusArtifact => {
  const missingLocations = missingLocationCount(report.locationPreflight);
  const warnings: string[] = [];
  if ((report.counts?.changed || 0) > 0) {
    warnings.push("changed-checks");
  }
  if ((report.counts?.stale || 0) > 0) {
    warnings.push("stale-checks");
  }
  if (missingLocations > 0) {
    warnings.push("missing-locations");
  }
  const preflight = report.locationPreflight as LocationPreflight | null | undefined;

  return {
    schemaVersion: "forward-kentik-ingest-status/v0.1",
    runId: report.runId,
    generatedAt: report.finishedAt,
    mode: report.mode,
    status: report.status || "completed",
    packageId: report.package?.packageId || null,
    checksSha256: report.package?.checksSha256 || null,
    networkId: report.networkId || null,
    snapshotId: report.snapshotId || null,
    plannedChecks: report.plannedChecks || 0,
    counts: report.counts || null,
    locationReadiness: preflight
      ? {
          checked: preflight.checked,
          missing: {
            HostFilter: preflight.missing.HostFilter?.length || 0,
            DeviceFilter: preflight.missing.DeviceFilter?.length || 0,
            SubnetLocationFilter: preflight.missing.SubnetLocationFilter?.length || 0,
          },
          unchecked: {
            InterfaceFilter: preflight.unchecked.InterfaceFilter.length,
          },
        }
      : null,
    warnings,
  };
};

export const packageSummary = (locators: PackageLocators, manifest: Record<string, any> | null, checksSha256: string): PackageSummary => ({
  checksSource: locators.checks,
  manifestSource: locators.manifest || null,
  packageId: manifest?.packageId || null,
  checksSha256,
});

export const validateOnlyReport = ({ timing, pkg, plannedChecks }: { timing: RunTiming; pkg: PackageSummary; plannedChecks: number }) => ({
  runId: timing.runId,
  mode: "validate-only",
  status: "valid",
  startedAt: timing.startedAt.toISOString(),
  finishedAt: timing.finishedAt.toISOString(),
  durationMs: timing.durationMs,
  package: pkg,
  plannedChecks,
});

export interface RunReportInput {
  timing: RunTiming;
  apply: boolean;
  applyUpdates: boolean;
  deactivateStale: boolean;
  settings: ImportSettings;
  pkg: PackageSummary;
  approvalFile?: string;
  changeWindowId?: string;
  requireSignature: boolean;
  approval: Record<string, any> | null;
  approvedMutations: ApprovedMutations;
  networkId: string;
  snapshotId: string;
  plannedChecks: number;
  existingChecks: IntentCheck[];
  reconciliation: Reconciliation;
  locationPreflight: LocationPreflight | null;
}

export const runReport = (input: RunReportInput) => {
  const { timing, apply, settings, approval, approvedMutations, reconciliation, locationPreflight } = input;
  return {
    runId: timing.runId,
    mode: apply ? "apply" : "dry-run",
    status: "completed",
    applyPolicy: "create-missing-only",
    startedAt: timing.startedAt.toISOString(),
    finishedAt: timing.finishedAt.toISOString(),
    durationMs: timing.durationMs,
    settings: {
      batchSize: settings.batchSize,
      maxDeactivations: settings.maxDeactivations,
      maxRetries: settings.maxRetries,
      maxUpdates: settings.maxUpdates,
      timeoutMs: settings.timeoutMs,
    },
    package: input.pkg,
    mutationPolicy: {
      applyUpdates: input.applyUpdates,
      deactivateStale: input.deactivateStale,
      approvalFile: input.approvalFile || null,
      changeWindowId: input.changeWindowId || null,
      requireSignature: input.requireSignature,
      approvedBy: approval?.approvedBy || null,
      approvedChangedKeys: approval?.approvedChangedKeys?.length || 0,
      approvedStaleKeys: approval?.approvedStaleKeys?.length || 0,
      appliedUpdates: apply ? approvedMutations.updates.length : 0,
      appliedDeactivations: apply ? approvedMutations.deactivations.length : 0,
    },
    networkId: input.networkId,
    snapshotId: input.snapshotId,
    plannedChecks: input.plannedChecks,
    existingKentikManagedChecks: input.existingChecks.filter((check) => kentikKeys(check).length > 0).length,
    counts: {
      create: reconciliation.create.length,
      unchanged: reconciliation.unchanged.length,
      changed: reconciliation.changed.length,
      stale: reconciliation.stale.length,
    },
    locationPreflight,
    hostPreflight: locationPreflight
      ? { checked: locationPreflight.checked.HostFilter, missing: locationPreflight.missing.HostFilter }
      : null,
    create: reconciliation.create.map((item) => {
      const summary: Partial<typeof item> = { ...item };
      delete summary.check;
      return summary;
    }),
    unchanged: reconciliation.unchanged as UnchangedItem[],
    changed: reconciliation.changed.map(({ planned, existing, ...item }) => ({
      ...item,
      plannedFingerprint: planned.fingerprint,
      existingFingerprint: existing.fingerprint,
    })),
    stale: reconciliation.stale as CheckSummary[],
  };
};
