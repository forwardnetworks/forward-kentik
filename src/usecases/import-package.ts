// The importer: validate the package, reconcile it with Forward, and apply what policy allows.
// Every refusal (options, package, signature, approval, preflight) happens before the first write.
import { sha256Hex, verifyPackageSignature, type IntentCheck } from "../domain/intent-package.ts";
import {
  chunk,
  importSettings,
  isUrlLocator,
  missingLocationLabels,
  resolvePackageLocators,
  selectApprovedMutations,
  validateApproval,
  validateManifest,
  validatePackageUrl,
  validatePlannedChecks,
  validatePolicyOptions,
  type ApprovedMutations,
  type ImportOptions,
} from "../domain/package-policy.ts";
import { collectLocationSpecifiers, reconcileChecks } from "../domain/reconciliation.ts";
import {
  buildStatusArtifact,
  formatPrometheusMetrics,
  packageSummary,
  runReport,
  validateOnlyReport,
  type ImportReport,
  type LocationPreflight,
  type RunTiming,
} from "../domain/import-report.ts";
import type { ArtifactStore } from "../ports/artifact-store.ts";
import type { Environment } from "../ports/environment.ts";
import type { ConnectForward, ForwardApi } from "../ports/forward-api.ts";
import type { PackageArtifact, PackageSource } from "../ports/package-source.ts";
import type { Runtime } from "../ports/runtime.ts";
import type { TrustMaterial } from "../ports/trust-material.ts";

export type { ImportOptions };

export interface ImportDependencies {
  packages: PackageSource;
  trust: TrustMaterial;
  store: ArtifactStore;
  env: Environment;
  runtime: Runtime;
  connectForward: ConnectForward;
}

export interface ImportOutcome {
  report: Record<string, unknown>;
  exitCode: number;
}

const requiredVariable = (env: Environment, name: string): string => {
  const value = env.get(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const readPackageArtifact = (packages: PackageSource, locator: string, label: string): Promise<PackageArtifact> => {
  if (!isUrlLocator(locator)) {
    return packages.readLocal(locator);
  }
  validatePackageUrl(locator);
  return packages.fetchUrl(locator, label);
};

const writeRunArtifacts = async (
  store: ArtifactStore,
  { metricsPath, report, reportPath, statusArtifactPath }: { metricsPath?: string; report: ImportReport; reportPath?: string; statusArtifactPath?: string },
): Promise<void> => {
  if (reportPath) {
    await store.writeText(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }
  if (metricsPath) {
    await store.writeText(metricsPath, formatPrometheusMetrics(report));
  }
  if (statusArtifactPath) {
    await store.writeText(statusArtifactPath, `${JSON.stringify(buildStatusArtifact(report), null, 2)}\n`);
  }
};

// Look up every host and device the checks name. Interface locations are counted, not checked;
// subnet locations need no lookup.
export const preflightLocations = async ({ forward, networkId, checks }: { forward: Pick<ForwardApi, "lookupHost" | "listDevices">; networkId: string; checks: IntentCheck[] }): Promise<LocationPreflight> => {
  const specifiers = collectLocationSpecifiers(checks);
  const missing: LocationPreflight["missing"] = {
    HostFilter: [],
    DeviceFilter: [],
    SubnetLocationFilter: [],
  };

  for (const specifier of specifiers.HostFilter) {
    const result = await forward.lookupHost(networkId, specifier);
    const hosts = Array.isArray(result?.hosts) ? result.hosts : [];
    if (hosts.length === 0) {
      missing.HostFilter.push(specifier);
    }
  }

  if (specifiers.DeviceFilter.length > 0) {
    const deviceResult = (await forward.listDevices(networkId)) as any;
    const devices: any[] = Array.isArray(deviceResult) ? deviceResult : deviceResult?.devices || [];
    const deviceNames = new Set(
      devices.flatMap((device) => [device?.name, device?.displayName, device?.deviceName]).filter(Boolean),
    );
    missing.DeviceFilter.push(...specifiers.DeviceFilter.filter((specifier) => !deviceNames.has(specifier)));
  }

  return {
    checked: {
      HostFilter: specifiers.HostFilter.length,
      DeviceFilter: specifiers.DeviceFilter.length,
      SubnetLocationFilter: specifiers.SubnetLocationFilter.length,
    },
    unchecked: {
      InterfaceFilter: specifiers.InterfaceFilter,
    },
    missing,
  };
};

export const runImport = async (options: ImportOptions, deps: ImportDependencies, startedAt: Date, runId: string): Promise<ImportOutcome> => {
  const { packages, trust, store, env, runtime } = deps;
  validatePolicyOptions(options);

  const apply = Boolean(options.apply);
  const applyUpdates = Boolean(options.applyUpdates);
  const deactivateStale = Boolean(options.deactivateStale);
  const settings = importSettings(options);
  const { batchSize, maxDeactivations, maxRetries, maxUpdates, maxPackageAgeMinutes, timeoutMs } = settings;

  const locators = resolvePackageLocators(options);
  const checksArtifact = await readPackageArtifact(packages, locators.checks, "Forward checks package");
  const plannedChecks = checksArtifact.value;
  validatePlannedChecks(plannedChecks);
  let manifest: Record<string, any> | null = null;
  let manifestText: string | null = null;
  if (locators.manifest) {
    const manifestArtifact = await readPackageArtifact(packages, locators.manifest, "Forward package manifest");
    manifest = manifestArtifact.value as Record<string, any>;
    manifestText = manifestArtifact.text;
    validateManifest(manifest, plannedChecks, { checksText: checksArtifact.text, maxPackageAgeMinutes, now: runtime.now() });
  }

  if (options.requireSignature) {
    if (!manifestText) {
      throw new Error("--require-signature requires a manifest.");
    }
    const publicKeyPem = await trust.readPublicKey(options.publicKey as string);
    const signature = await trust.readSignature(options.signature as string);
    if (!verifyPackageSignature({ checksText: checksArtifact.text, manifestText, publicKeyPem, signature })) {
      throw new Error("Package signature verification failed.");
    }
  }

  const timing = (): RunTiming => {
    const finishedAt = runtime.now();
    return { runId, startedAt, finishedAt, durationMs: runtime.now().getTime() - startedAt.getTime() };
  };
  const pkg = packageSummary(locators, manifest, sha256Hex(checksArtifact.text));

  if (options.validateOnly) {
    const report = validateOnlyReport({ timing: timing(), pkg, plannedChecks: plannedChecks.length });
    await writeRunArtifacts(store, {
      metricsPath: options.metrics,
      report,
      reportPath: options.report,
      statusArtifactPath: options.statusArtifact,
    });
    return { report, exitCode: 0 };
  }

  const networkId = requiredVariable(env, "FORWARD_NETWORK_ID");
  const forward = deps.connectForward({
    baseUrl: requiredVariable(env, "FORWARD_BASE_URL"),
    user: requiredVariable(env, "FORWARD_USER"),
    password: requiredVariable(env, "FORWARD_PASSWORD"),
    maxRetries,
    timeoutMs,
  });

  const latestSnapshot = await forward.latestProcessedSnapshot(networkId);
  const snapshotId = latestSnapshot.id;
  const existingChecks = await forward.listChecks(snapshotId);
  const reconciliation = reconcileChecks(plannedChecks, existingChecks);
  const createChecks = reconciliation.create.map((item) => item.check);
  let locationPreflight: LocationPreflight | null = null;
  let approval: Record<string, any> | null = null;
  let approvedMutations: ApprovedMutations = { deactivations: [], updates: [] };

  if (options.requireApprovalFile) {
    approval = (await trust.readApproval(options.requireApprovalFile)) as Record<string, any>;
    validateApproval(approval, { changeWindowId: options.changeWindowId, packageId: manifest?.packageId, now: runtime.now() });
    approvedMutations = selectApprovedMutations({
      approval,
      applyUpdates,
      deactivateStale,
      maxDeactivations,
      maxUpdates,
      reconciliation,
    });
  }

  if (createChecks.length > 0 && !options.skipHostPreflight && !options.skipLocationPreflight) {
    locationPreflight = await preflightLocations({ forward, networkId, checks: createChecks });
    const missing = missingLocationLabels(locationPreflight.missing);
    if (apply && missing.length > 0) {
      const preview = missing.slice(0, 20).join(", ");
      throw new Error(
        `Forward location preflight failed: ${missing.length} location value(s) do not resolve in network ${networkId}: ${preview}`,
      );
    }
  }

  if (apply) {
    for (const batch of chunk(createChecks, batchSize)) {
      await forward.createChecks(snapshotId, batch);
    }
    if (approvedMutations.updates.length > 0) {
      for (const item of approvedMutations.updates) {
        await forward.deleteCheck(snapshotId, item.existingId as string);
      }
      for (const batch of chunk(approvedMutations.updates.map((item) => item.planned.check), batchSize)) {
        await forward.createChecks(snapshotId, batch);
      }
    }
    for (const item of approvedMutations.deactivations) {
      await forward.deleteCheck(snapshotId, item.id as string);
    }
  }

  const report = runReport({
    timing: timing(),
    apply,
    applyUpdates,
    deactivateStale,
    settings,
    pkg,
    approvalFile: options.requireApprovalFile,
    changeWindowId: options.changeWindowId,
    requireSignature: Boolean(options.requireSignature),
    approval,
    approvedMutations,
    networkId,
    snapshotId,
    plannedChecks: plannedChecks.length,
    existingChecks,
    reconciliation,
    locationPreflight,
  });

  await writeRunArtifacts(store, {
    metricsPath: options.metrics,
    report,
    reportPath: options.report,
    statusArtifactPath: options.statusArtifact,
  });

  const drift = reconciliation.changed.length > 0 || reconciliation.stale.length > 0;
  return { report, exitCode: options.failOnDrift && drift ? 2 : 0 };
};
