// Planned-check, manifest, approval and package-URL rules, the importer's settings,
// and the selection of approved mutations.
import { sha256Hex, type IntentCheck } from "./intent-package.ts";
import { kentikKeys, REQUIRED_KEY_PREFIX, type ChangedItem, type CheckSummary, type Reconciliation } from "./reconciliation.ts";

type Json = Record<string, any>;

const DEFAULT_CHECKS_PATH = "forward-intent-checks.json";
const DEFAULT_MANIFEST_FILE_NAME = "forward-kentik-manifest.json";
const DEFAULT_BATCH_SIZE = 500;
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_MAX_PACKAGE_AGE_MINUTES = 24 * 60;
const DEFAULT_TIMEOUT_MS = 30_000;
const PACKAGE_SCHEMA_VERSION = "forward-kentik/v0.1";
const PACKAGE_TYPE = "forward-intent-import";
const ALLOWED_CHECK_TYPES = new Set(["Existential"]);
const LOCAL_HTTP_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);

// The importer's options as the operator gave them: flags are booleans, values are text.
export interface ImportOptions {
  apply?: boolean;
  applyUpdates?: boolean;
  deactivateStale?: boolean;
  requireSignature?: boolean;
  failOnDrift?: boolean;
  validateOnly?: boolean;
  skipLocationPreflight?: boolean;
  skipHostPreflight?: boolean;
  batchSize?: string;
  maxDeactivations?: string;
  maxRetries?: string;
  maxUpdates?: string;
  maxPackageAgeMinutes?: string;
  timeoutMs?: string;
  packageUrl?: string;
  checks?: string;
  checksUrl?: string;
  manifest?: string;
  manifestUrl?: string;
  signature?: string;
  publicKey?: string;
  requireApprovalFile?: string;
  changeWindowId?: string;
  report?: string;
  metrics?: string;
  statusArtifact?: string;
}

export interface ImportSettings {
  batchSize: number;
  maxDeactivations: number;
  maxRetries: number;
  maxUpdates: number;
  maxPackageAgeMinutes: number;
  timeoutMs: number;
}

export interface PackageLocators {
  checks: string;
  manifest?: string;
}

export interface ApprovedMutations {
  deactivations: CheckSummary[];
  updates: ChangedItem[];
}

const requireString = (value: unknown): boolean => typeof value === "string" && value.trim().length > 0;

const toPositiveInteger = (value: string, label: string): number => {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${label} must be a positive integer.`);
  }
  return parsed;
};

const toNonNegativeInteger = (value: string, label: string): number => {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${label} must be a non-negative integer.`);
  }
  return parsed;
};

export const validatePolicyOptions = (options: ImportOptions): void => {
  const hasMutationFlag = Boolean(options.applyUpdates || options.deactivateStale);
  if (hasMutationFlag && !options.apply) {
    throw new Error("--apply-updates and --deactivate-stale require --apply.");
  }
  if (hasMutationFlag && !options.requireSignature) {
    throw new Error("--apply-updates and --deactivate-stale require --require-signature.");
  }
  if (hasMutationFlag && !options.requireApprovalFile) {
    throw new Error("--apply-updates and --deactivate-stale require --require-approval-file.");
  }
  if (options.requireSignature && (!options.signature || !options.publicKey)) {
    throw new Error("--require-signature requires --signature and --public-key.");
  }
};

export const importSettings = (options: ImportOptions): ImportSettings => {
  const batchSize = options.batchSize ? toPositiveInteger(options.batchSize, "--batch-size") : DEFAULT_BATCH_SIZE;
  const maxDeactivations = options.maxDeactivations
    ? toNonNegativeInteger(options.maxDeactivations, "--max-deactivations")
    : 0;
  const maxRetries = options.maxRetries
    ? toNonNegativeInteger(options.maxRetries, "--max-retries")
    : DEFAULT_MAX_RETRIES;
  const maxUpdates = options.maxUpdates ? toNonNegativeInteger(options.maxUpdates, "--max-updates") : 0;
  const maxPackageAgeMinutes = options.maxPackageAgeMinutes
    ? toPositiveInteger(options.maxPackageAgeMinutes, "--max-package-age-minutes")
    : DEFAULT_MAX_PACKAGE_AGE_MINUTES;
  const timeoutMs = options.timeoutMs ? toPositiveInteger(options.timeoutMs, "--timeout-ms") : DEFAULT_TIMEOUT_MS;
  return { batchSize, maxDeactivations, maxRetries, maxUpdates, maxPackageAgeMinutes, timeoutMs };
};

export const isUrlLocator = (locator: string): boolean => /^https?:\/\//i.test(locator);

const joinUrl = (baseUrl: string, fileName: string): string => `${baseUrl.replace(/\/+$/, "")}/${fileName}`;

export const validatePackageUrl = (locator: string): void => {
  const url = new URL(locator);
  if (url.protocol === "https:") {
    return;
  }
  if (url.protocol === "http:" && LOCAL_HTTP_HOSTS.has(url.hostname)) {
    return;
  }
  throw new Error(`Package URL must use HTTPS unless it is localhost: ${locator}`);
};

export const resolvePackageLocators = (options: ImportOptions): PackageLocators => {
  if (options.packageUrl) {
    return {
      checks: options.checksUrl || joinUrl(options.packageUrl, DEFAULT_CHECKS_PATH),
      manifest: options.manifestUrl || joinUrl(options.packageUrl, DEFAULT_MANIFEST_FILE_NAME),
    };
  }

  return {
    checks: options.checksUrl || options.checks || DEFAULT_CHECKS_PATH,
    manifest: options.manifestUrl || options.manifest,
  };
};

const requireObject = (value: unknown, label: string, errors: string[]): boolean => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    errors.push(`${label} must be an object.`);
    return false;
  }
  return true;
};

export const validatePlannedChecks: (checks: unknown) => asserts checks is IntentCheck[] = (checks) => {
  if (!Array.isArray(checks)) {
    throw new Error("forward-intent-checks.json must contain a NewNetworkCheck[] JSON array.");
  }

  const errors: string[] = [];
  const keys = new Map<string, number>();
  const names = new Map<unknown, number>();

  checks.forEach((check: Json, index: number) => {
    const prefix = `check[${index}]`;
    if (!check || typeof check !== "object" || Array.isArray(check)) {
      errors.push(`${prefix} must be an object.`);
      return;
    }

    if (!requireString(check.name)) {
      errors.push(`${prefix}.name is required.`);
    } else if (names.has(check.name)) {
      errors.push(`${prefix}.name duplicates check[${names.get(check.name)}].name.`);
    } else {
      names.set(check.name, index);
    }

    if (!check.definition || typeof check.definition !== "object") {
      errors.push(`${prefix}.definition is required.`);
    } else if (!ALLOWED_CHECK_TYPES.has(check.definition.checkType)) {
      errors.push(`${prefix}.definition.checkType must be one of ${[...ALLOWED_CHECK_TYPES].join(", ")}.`);
    }

    const keyTags = kentikKeys(check);
    if (keyTags.length !== 1) {
      errors.push(`${prefix}.tags must contain exactly one ${REQUIRED_KEY_PREFIX}* tag.`);
    } else if (keys.has(keyTags[0])) {
      errors.push(`${prefix} ${REQUIRED_KEY_PREFIX} tag duplicates check[${keys.get(keyTags[0])}].`);
    } else {
      keys.set(keyTags[0], index);
    }
  });

  if (errors.length > 0) {
    throw new Error(`Invalid Forward intent package:\n${errors.map((error) => `- ${error}`).join("\n")}`);
  }
};

const invalidManifestError = (errors: string[]): Error =>
  new Error(`Invalid Forward intent manifest:\n${errors.map((error) => `- ${error}`).join("\n")}`);

export interface ManifestRules {
  checksText?: string;
  maxPackageAgeMinutes?: number;
  // The time the package age is measured at. Required: the domain never reads the clock.
  now: Date;
}

export const validateManifest = (manifest: unknown, plannedChecks: IntentCheck[], { checksText, maxPackageAgeMinutes = DEFAULT_MAX_PACKAGE_AGE_MINUTES, now }: ManifestRules): void => {
  const errors: string[] = [];
  if (!requireObject(manifest, "manifest", errors)) {
    throw invalidManifestError(errors);
  }
  const value = manifest as Json;

  if (value.schemaVersion !== PACKAGE_SCHEMA_VERSION) {
    errors.push(`manifest.schemaVersion must be ${PACKAGE_SCHEMA_VERSION}.`);
  }
  if (value.packageType !== PACKAGE_TYPE) {
    errors.push(`manifest.packageType must be ${PACKAGE_TYPE}.`);
  }
  if (!requireString(value.packageId)) {
    errors.push("manifest.packageId is required.");
  }
  if (!requireString(value.generatedAt)) {
    errors.push("manifest.generatedAt is required.");
  } else {
    const generatedAtMs = Date.parse(value.generatedAt);
    if (!Number.isFinite(generatedAtMs)) {
      errors.push("manifest.generatedAt must be an ISO timestamp.");
    } else {
      const maxAgeMs = maxPackageAgeMinutes * 60 * 1000;
      if (now.getTime() - generatedAtMs > maxAgeMs) {
        errors.push(`manifest.generatedAt is older than ${maxPackageAgeMinutes} minutes.`);
      }
    }
  }

  if (requireObject(value.source, "manifest.source", errors)) {
    if (value.source.platform !== "kentik") {
      errors.push("manifest.source.platform must be kentik.");
    }
    if (value.source.writePolicy !== "kentik-never-writes-forward") {
      errors.push("manifest.source.writePolicy must be kentik-never-writes-forward.");
    }
  }

  if (requireObject(value.artifacts, "manifest.artifacts", errors)) {
    if (value.artifacts.intentChecks !== DEFAULT_CHECKS_PATH) {
      errors.push(`manifest.artifacts.intentChecks must be ${DEFAULT_CHECKS_PATH}.`);
    }
    if (value.artifacts.manifest !== DEFAULT_MANIFEST_FILE_NAME) {
      errors.push(`manifest.artifacts.manifest must be ${DEFAULT_MANIFEST_FILE_NAME}.`);
    }
  }

  if (requireObject(value.integrity, "manifest.integrity", errors)) {
    if (value.integrity.algorithm !== "sha256") {
      errors.push("manifest.integrity.algorithm must be sha256.");
    }
    if (!/^[a-f0-9]{64}$/.test(value.integrity.intentChecksSha256 || "")) {
      errors.push("manifest.integrity.intentChecksSha256 must be a SHA-256 hex digest.");
    } else if (checksText && value.integrity.intentChecksSha256 !== sha256Hex(checksText)) {
      errors.push("manifest.integrity.intentChecksSha256 does not match the checks artifact.");
    }
  }

  if (requireObject(value.intentChecks, "manifest.intentChecks", errors)) {
    if (value.intentChecks.count !== plannedChecks.length) {
      errors.push(
        `manifest.intentChecks.count ${value.intentChecks.count} does not match package count ${plannedChecks.length}.`,
      );
    }
    if (value.intentChecks.payloadShape !== "NewNetworkCheck[]") {
      errors.push("manifest.intentChecks.payloadShape must be NewNetworkCheck[].");
    }
    if (value.intentChecks.checkType !== "Existential") {
      errors.push("manifest.intentChecks.checkType must be Existential.");
    }
    if (value.intentChecks.bulkEndpoint !== "/api/snapshots/{snapshotId}/checks?bulk") {
      errors.push("manifest.intentChecks.bulkEndpoint must target /checks?bulk.");
    }
    if (value.intentChecks.dedupeRequiredBeforePost !== true) {
      errors.push("manifest.intentChecks.dedupeRequiredBeforePost must be true.");
    }
  }

  if (requireObject(value.reconciliation, "manifest.reconciliation", errors)) {
    if (value.reconciliation.requiredTagPrefix !== REQUIRED_KEY_PREFIX) {
      errors.push(`manifest.reconciliation.requiredTagPrefix must be ${REQUIRED_KEY_PREFIX}.`);
    }
    if (value.reconciliation.defaultApplyPolicy !== "create-missing-only") {
      errors.push("manifest.reconciliation.defaultApplyPolicy must be create-missing-only.");
    }
    if (value.reconciliation.changedChecks !== "report-only") {
      errors.push("manifest.reconciliation.changedChecks must be report-only.");
    }
    if (value.reconciliation.staleChecks !== "report-only") {
      errors.push("manifest.reconciliation.staleChecks must be report-only.");
    }
  }

  if (errors.length > 0) {
    throw invalidManifestError(errors);
  }
};

export interface ApprovalRules {
  changeWindowId?: string;
  packageId?: string;
  // The time the approval must not have expired at. Required: the domain never reads the clock.
  now: Date;
}

export const validateApproval = (approval: unknown, { changeWindowId, packageId, now }: ApprovalRules): void => {
  const errors: string[] = [];
  if (!approval || typeof approval !== "object" || Array.isArray(approval)) {
    throw new Error("Approval artifact must be an object.");
  }
  const value = approval as Json;
  if (value.schemaVersion !== "forward-kentik-approval/v0.1") {
    errors.push("approval.schemaVersion must be forward-kentik-approval/v0.1.");
  }
  if (!requireString(value.packageId)) {
    errors.push("approval.packageId is required.");
  } else if (packageId && value.packageId !== packageId) {
    errors.push("approval.packageId does not match package.");
  }
  if (changeWindowId && value.changeWindowId !== changeWindowId) {
    errors.push("approval.changeWindowId does not match --change-window-id.");
  }
  if (!requireString(value.approvedBy)) {
    errors.push("approval.approvedBy is required.");
  }
  if (!requireString(value.reason)) {
    errors.push("approval.reason is required.");
  }
  if (!requireString(value.expiresAt)) {
    errors.push("approval.expiresAt is required.");
  } else {
    const expiresAtMs = Date.parse(value.expiresAt);
    if (!Number.isFinite(expiresAtMs)) {
      errors.push("approval.expiresAt must be an ISO timestamp.");
    } else if (expiresAtMs <= now.getTime()) {
      errors.push("approval has expired.");
    }
  }

  for (const field of ["approvedChangedKeys", "approvedStaleKeys"]) {
    if (value[field] !== undefined && !Array.isArray(value[field])) {
      errors.push(`approval.${field} must be an array.`);
    }
    for (const key of value[field] || []) {
      if (!String(key).startsWith(REQUIRED_KEY_PREFIX)) {
        errors.push(`approval.${field} contains a key without ${REQUIRED_KEY_PREFIX} prefix.`);
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid approval artifact:\n${errors.map((error) => `- ${error}`).join("\n")}`);
  }
};

const assertApprovedKeysAreCurrent = ({ approvedKeys, currentKeys, label }: { approvedKeys: Set<string>; currentKeys: Set<string>; label: string }): void => {
  const unknown = [...approvedKeys].filter((key) => !currentKeys.has(key));
  if (unknown.length > 0) {
    throw new Error(`Approval includes ${unknown.length} ${label} key(s) not present in current dry-run: ${unknown.slice(0, 10).join(", ")}`);
  }
};

export const selectApprovedMutations = ({
  approval,
  applyUpdates,
  deactivateStale,
  maxDeactivations,
  maxUpdates,
  reconciliation,
}: {
  approval: Json | null | undefined;
  applyUpdates: boolean;
  deactivateStale: boolean;
  maxDeactivations: number;
  maxUpdates: number;
  reconciliation: Reconciliation;
}): ApprovedMutations => {
  const approvedChangedKeys = new Set<string>(approval?.approvedChangedKeys || []);
  const approvedStaleKeys = new Set<string>(approval?.approvedStaleKeys || []);
  const currentChangedKeys = new Set(reconciliation.changed.map((item) => item.key).filter(Boolean));
  const currentStaleKeys = new Set(reconciliation.stale.map((item) => item.key).filter(Boolean));
  assertApprovedKeysAreCurrent({ approvedKeys: approvedChangedKeys, currentKeys: currentChangedKeys, label: "changed" });
  assertApprovedKeysAreCurrent({ approvedKeys: approvedStaleKeys, currentKeys: currentStaleKeys, label: "stale" });

  const updates = applyUpdates ? reconciliation.changed.filter((item) => approvedChangedKeys.has(item.key)) : [];
  const deactivations = deactivateStale ? reconciliation.stale.filter((item) => approvedStaleKeys.has(item.key)) : [];
  if (updates.length > maxUpdates) {
    throw new Error(`Approved update count ${updates.length} exceeds --max-updates ${maxUpdates}.`);
  }
  if (deactivations.length > maxDeactivations) {
    throw new Error(`Approved stale deactivation count ${deactivations.length} exceeds --max-deactivations ${maxDeactivations}.`);
  }
  return { deactivations, updates };
};

// The location values that would not resolve, in the order the preflight error names them.
export const missingLocationLabels = (missing: { HostFilter: string[]; DeviceFilter: string[]; SubnetLocationFilter: string[] }): string[] => [
  ...missing.HostFilter.map((specifier) => `HostFilter:${specifier}`),
  ...missing.DeviceFilter.map((specifier) => `DeviceFilter:${specifier}`),
  ...missing.SubnetLocationFilter.map((specifier) => `SubnetLocationFilter:${specifier}`),
];

export const chunk = <T>(items: T[], size: number): T[][] => {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
};
