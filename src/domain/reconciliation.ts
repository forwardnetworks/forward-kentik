// Canonical checks, fingerprints, the create, unchanged, changed and stale classification,
// and the location specifiers a check names.
import { createHash } from "node:crypto";
import type { IntentCheck } from "./intent-package.ts";

export const REQUIRED_KEY_PREFIX = "kentik-key:";

export interface CheckSummary {
  fingerprint: string;
  id?: string;
  key: string;
  name: string;
}

export interface CreateItem extends CheckSummary {
  check: IntentCheck;
}

export interface UnchangedItem extends CheckSummary {
  existingId?: string;
}

export interface ChangedItem {
  existingId?: string;
  fields: string[];
  key: string;
  name: string;
  planned: { fingerprint: string; check: IntentCheck };
  existing: { fingerprint: string; check: IntentCheck };
}

export interface Reconciliation {
  create: CreateItem[];
  unchanged: UnchangedItem[];
  changed: ChangedItem[];
  stale: CheckSummary[];
}

export type LocationType = "HostFilter" | "DeviceFilter" | "InterfaceFilter" | "SubnetLocationFilter";
export type LocationSpecifiers = Record<LocationType, string[]>;

export const kentikKeys = (check: IntentCheck): string[] => (check.tags || []).filter((tag) => tag.startsWith(REQUIRED_KEY_PREFIX));
const reconciliationKey = (check: IntentCheck): string => kentikKeys(check)[0] || check.name || "";

const sortedTags = (check: IntentCheck): string[] => [...(check.tags || [])].sort();

const canonicalizeCheck = (check: IntentCheck) => ({
  definition: check.definition,
  enabled: check.enabled !== false,
  name: check.name || "",
  note: check.note || "",
  priority: check.priority || "NOT_SET",
  tags: sortedTags(check),
});

const sortObject = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(sortObject);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, sortObject(child)]),
    );
  }
  return value;
};

const stableJson = (value: unknown): string => JSON.stringify(sortObject(value));

export const fingerprintCheck = (check: IntentCheck): string =>
  createHash("sha256").update(stableJson(canonicalizeCheck(check))).digest("hex");

const changedFields = (planned: IntentCheck, existing: IntentCheck): string[] =>
  (Object.keys(canonicalizeCheck(planned)) as (keyof ReturnType<typeof canonicalizeCheck>)[]).filter((field) => {
    const plannedValue = canonicalizeCheck(planned)[field];
    const existingValue = canonicalizeCheck(existing)[field];
    return stableJson(plannedValue) !== stableJson(existingValue);
  });

const indexExistingChecks = (existingChecks: IntentCheck[]) => {
  const byKey = new Map<string, IntentCheck>();
  const byName = new Map<string, IntentCheck>();

  for (const check of existingChecks) {
    for (const key of kentikKeys(check)) {
      byKey.set(key, check);
    }
    if (check.name) {
      byName.set(check.name, check);
    }
  }

  return { byKey, byName };
};

const summarizeCheck = (check: IntentCheck): CheckSummary => ({
  fingerprint: fingerprintCheck(check),
  id: check.id,
  key: reconciliationKey(check),
  name: check.name || "",
});

export const reconcileChecks = (plannedChecks: IntentCheck[], existingChecks: IntentCheck[]): Reconciliation => {
  const { byKey, byName } = indexExistingChecks(existingChecks);
  const plannedKeys = new Set<string>();
  const plannedNames = new Set<string>();
  const create: CreateItem[] = [];
  const unchanged: UnchangedItem[] = [];
  const changed: ChangedItem[] = [];

  for (const planned of plannedChecks) {
    const key = reconciliationKey(planned);
    const existing = (key && byKey.get(key)) || (planned.name && byName.get(planned.name));

    if (key) {
      plannedKeys.add(key);
    }
    if (planned.name) {
      plannedNames.add(planned.name);
    }

    if (!existing) {
      create.push({ ...summarizeCheck(planned), check: planned });
      continue;
    }

    const plannedFingerprint = fingerprintCheck(planned);
    const existingFingerprint = fingerprintCheck(existing);
    if (plannedFingerprint === existingFingerprint) {
      unchanged.push({ existingId: existing.id, ...summarizeCheck(planned) });
      continue;
    }

    changed.push({
      existingId: existing.id,
      fields: changedFields(planned, existing),
      key,
      name: planned.name || existing.name || "",
      planned: { fingerprint: plannedFingerprint, check: planned },
      existing: { fingerprint: existingFingerprint, check: existing },
    });
  }

  const stale = existingChecks
    .filter((check) => kentikKeys(check).length > 0)
    .filter((check) => {
      const keys = kentikKeys(check);
      return keys.every((key) => !plannedKeys.has(key)) && (!check.name || !plannedNames.has(check.name));
    })
    .map(summarizeCheck);

  return { create, unchanged, changed, stale };
};

const emptySpecifiers = (): LocationSpecifiers => ({
  HostFilter: [],
  DeviceFilter: [],
  InterfaceFilter: [],
  SubnetLocationFilter: [],
});

export const locationSpecifiersForCheck = (check: IntentCheck): LocationSpecifiers => {
  const specifiers = emptySpecifiers();
  for (const endpoint of [check.definition?.filters?.from, check.definition?.filters?.to]) {
    const location = endpoint?.location;
    if (!Object.hasOwn(specifiers, location?.type as PropertyKey)) {
      continue;
    }
    const type = (location as { type: LocationType }).type;
    if (typeof location?.value === "string" && location.value.trim()) {
      specifiers[type].push(location.value.trim());
    }
    if (Array.isArray(location?.values)) {
      specifiers[type].push(...location.values.filter((value) => typeof value === "string" && value.trim()));
    }
  }
  return Object.fromEntries(
    Object.entries(specifiers).map(([type, values]) => [type, [...new Set(values)].sort()]),
  ) as LocationSpecifiers;
};

export const hostSpecifiersForCheck = (check: IntentCheck): string[] => locationSpecifiersForCheck(check).HostFilter;

// Every location value the checks name, by type, deduplicated and sorted.
export const collectLocationSpecifiers = (checks: IntentCheck[]): LocationSpecifiers => {
  const specifiers = emptySpecifiers();
  for (const check of checks) {
    const checkSpecifiers = locationSpecifiersForCheck(check);
    for (const type of Object.keys(specifiers) as LocationType[]) {
      specifiers[type].push(...checkSpecifiers[type]);
    }
  }
  for (const type of Object.keys(specifiers) as LocationType[]) {
    specifiers[type] = [...new Set(specifiers[type])].sort();
  }
  return specifiers;
};
