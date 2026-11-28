// Integration keys, intent checks, the manifest, package validation and digests.
import { createHash, verify as cryptoVerify } from "node:crypto";
import { flowEligibility, type ForwardLocation, type ObservedFlow } from "./flow.ts";

export interface PacketFilter {
  type: string;
  values: Record<string, string[]>;
}

export interface IntentCheck {
  id?: string;
  definition?: {
    checkType?: string;
    filters?: {
      from?: { location?: ForwardLocation; headers?: PacketFilter[] };
      to?: { location?: ForwardLocation };
      flowTypes?: string[];
    };
    headerFieldsWithDefaults?: string[];
    noiseTypes?: string[];
    returnPath?: string;
  };
  enabled?: boolean;
  name?: string;
  note?: string;
  priority?: string;
  tags?: string[];
  [key: string]: unknown;
}

export interface PackageManifest {
  schemaVersion: string;
  packageType: string;
  packageId: string;
  generatedAt: string;
  source: Record<string, string>;
  artifacts: Record<string, string>;
  integrity: { algorithm: string; intentChecksSha256: string; observedFlowsSha256: string };
  observedFlows: { count: number; eligible: number; skipped: number };
  intentChecks: { count: number; checkType: string; payloadShape: string; bulkEndpoint: string; dedupeRequiredBeforePost: boolean };
  reconciliation: Record<string, string>;
}

export interface SkippedFlow {
  sourceEvidenceId?: string;
  srcIp?: string;
  dstIp?: string;
  reasons: string[];
}

export interface ExportReport {
  generatedAt: string;
  observedFlows: number;
  generatedChecks: number;
  locationMapping: { fromMapped: number; toMapped: number; bothMapped: number };
  skipped: SkippedFlow[];
  checkNames: (string | undefined)[];
}

export interface ForwardPackage {
  manifest: PackageManifest;
  checks: IntentCheck[];
  report: ExportReport;
}

export interface PackageOptions {
  includeLowConfidence?: boolean;
  // The package time. Required: the domain never reads the clock.
  generatedAt: string;
}

const PROTOCOL_NUMBER: Record<string, string> = {
  icmp: "1",
  tcp: "6",
  udp: "17",
};

export const toIntegrationKey = (flow: ObservedFlow): string =>
  [
    "kentik",
    slug(flow.application || "unknown-app"),
    slug(flow.srcSite || "unknown-src-site"),
    slug(flow.dstSite || "unknown-dst-site"),
    slug(flow.srcIp),
    slug(flow.dstIp),
    flow.protocol,
    flow.dstPort || "none",
  ]
    .filter(Boolean)
    .join(":");

export const toForwardIntentCheck = (flow: ObservedFlow): IntentCheck => {
  const eligibility = flowEligibility(flow);
  if (!eligibility.eligible) {
    throw new Error(`Flow is not eligible: ${eligibility.reasons.join(", ")}`);
  }

  const headers: PacketFilter[] = [
    {
      type: "PacketFilter",
      values: {
        ip_proto: [PROTOCOL_NUMBER[flow.protocol as string]],
      },
    },
  ];

  if (flow.protocol === "tcp" || flow.protocol === "udp") {
    headers.push({
      type: "PacketFilter",
      values: {
        tp_dst: [String(flow.dstPort)],
      },
    });
  }

  const key = toIntegrationKey(flow);
  const label = flow.application || `${flow.protocol}/${flow.dstPort || "any"}`;
  const tags = [
    "kentik",
    "observed-flow",
    `kentik-key:${key}`,
    `protocol:${flow.protocol}`,
    hasMappedLocation(flow) ? "forward-location-mapped" : undefined,
    flow.dstPort ? `port:${flow.dstPort}` : undefined,
    flow.application ? `app:${slug(flow.application)}` : undefined,
    flow.srcSite ? `src-site:${slug(flow.srcSite)}` : undefined,
    flow.dstSite ? `dst-site:${slug(flow.dstSite)}` : undefined,
  ].filter((tag): tag is string => Boolean(tag));

  const fromLocation = flow.forwardLocations?.from || {
    type: "SubnetLocationFilter",
    value: flow.srcIp,
  };
  const toLocation = flow.forwardLocations?.to || {
    type: "SubnetLocationFilter",
    value: flow.dstIp,
  };

  return {
    definition: {
      checkType: "Existential",
      filters: {
        from: {
          location: fromLocation,
          headers,
        },
        to: {
          location: toLocation,
        },
        flowTypes: ["VALID"],
      },
      headerFieldsWithDefaults: ["url"],
      noiseTypes: [],
      returnPath: "ANY",
    },
    enabled: true,
    name: `[Kentik] ${label}: ${flow.srcIp} -> ${flow.dstIp} ${flow.protocol}/${flow.dstPort || "any"}`,
    note: [
      "Generated from Kentik flow evidence",
      `integrationKey=${key}`,
      `sourceEvidenceId=${flow.sourceEvidenceId}`,
      flow.deviceName ? `device=${flow.deviceName}` : undefined,
      flow.bytes ? `bytes=${flow.bytes}` : undefined,
      flow.flowCount ? `flows=${flow.flowCount}` : undefined,
      flow.forwardLocationMapping?.from ? `forwardFrom=${flow.forwardLocationMapping.from}` : undefined,
      flow.forwardLocationMapping?.to ? `forwardTo=${flow.forwardLocationMapping.to}` : undefined,
      `confidence=${flow.confidence}`,
    ]
      .filter(Boolean)
      .join("; "),
    priority: toPriority(flow),
    tags,
  };
};

export const buildForwardPackage = (flows: ObservedFlow[], options: PackageOptions): ForwardPackage => {
  const checks: IntentCheck[] = [];
  const skipped: SkippedFlow[] = [];

  for (const flow of flows) {
    const eligibility = flowEligibility(flow);
    if (!eligibility.eligible || (!options.includeLowConfidence && flow.confidence === "low")) {
      skipped.push({
        sourceEvidenceId: flow.sourceEvidenceId,
        srcIp: flow.srcIp,
        dstIp: flow.dstIp,
        reasons: eligibility.reasons.length > 0 ? eligibility.reasons : ["low confidence"],
      });
      continue;
    }
    checks.push(toForwardIntentCheck(flow));
  }

  const manifest: PackageManifest = {
    schemaVersion: "forward-kentik/v0.1",
    packageType: "forward-intent-import",
    packageId: packageId(checks),
    generatedAt: packageTime(options.generatedAt),
    source: {
      platform: "kentik",
      app: "forward-kentik",
      writePolicy: "kentik-never-writes-forward",
    },
    artifacts: {
      manifest: "forward-kentik-manifest.json",
      intentChecks: "forward-intent-checks.json",
      observedFlows: "observed-flows.json",
      report: "forward-kentik-report.json",
    },
    integrity: {
      algorithm: "sha256",
      intentChecksSha256: sha256Hex(artifactJsonText(checks)),
      observedFlowsSha256: sha256Hex(artifactJsonText(flows)),
    },
    observedFlows: {
      count: flows.length,
      eligible: checks.length,
      skipped: skipped.length,
    },
    intentChecks: {
      count: checks.length,
      checkType: "Existential",
      payloadShape: "NewNetworkCheck[]",
      bulkEndpoint: "/api/snapshots/{snapshotId}/checks?bulk",
      dedupeRequiredBeforePost: true,
    },
    reconciliation: {
      requiredTagPrefix: "kentik-key:",
      defaultApplyPolicy: "create-missing-only",
      changedChecks: "report-only",
      staleChecks: "report-only",
    },
  };

  return {
    manifest,
    checks,
    report: {
      generatedAt: manifest.generatedAt,
      observedFlows: flows.length,
      generatedChecks: checks.length,
      locationMapping: locationMappingReport(flows),
      skipped,
      checkNames: checks.map((check) => check.name),
    },
  };
};

export const validateForwardPackage = ({ manifest, checks }: { manifest?: Partial<PackageManifest> | null; checks: unknown }): string[] => {
  const failures: string[] = [];
  if (manifest?.schemaVersion !== "forward-kentik/v0.1") {
    failures.push("manifest schemaVersion must be forward-kentik/v0.1");
  }
  if (!Array.isArray(checks)) {
    failures.push("checks must be an array");
    return failures;
  }

  const names = new Set<unknown>();
  const keys = new Set<string>();
  for (const [index, check] of (checks as IntentCheck[]).entries()) {
    if (check.definition?.checkType !== "Existential") {
      failures.push(`check ${index} is not Existential`);
    }
    if (!check.name) {
      failures.push(`check ${index} is missing name`);
    }
    if (names.has(check.name)) {
      failures.push(`duplicate check name: ${check.name}`);
    }
    names.add(check.name);

    const keyTags = (check.tags || []).filter((tag) => tag.startsWith("kentik-key:"));
    if (keyTags.length !== 1) {
      failures.push(`check ${check.name || index} must have exactly one kentik-key tag`);
    } else if (keys.has(keyTags[0])) {
      failures.push(`duplicate kentik-key tag: ${keyTags[0]}`);
    }
    keys.add(keyTags[0]);
  }
  if (manifest?.intentChecks?.count !== checks.length) {
    failures.push("manifest intentChecks.count does not match checks length");
  }
  if (manifest?.integrity?.algorithm !== "sha256") {
    failures.push("manifest integrity.algorithm must be sha256");
  }
  if (manifest?.integrity?.intentChecksSha256 !== sha256Hex(artifactJsonText(checks))) {
    failures.push("manifest integrity.intentChecksSha256 does not match checks payload");
  }
  return failures;
};

export const artifactJsonText = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

export const sha256Hex = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

// The exact text a package signature covers: the manifest file, a newline, then the checks file.
export const packageSignatureMaterial = ({ checksText, manifestText }: { checksText: string; manifestText: string }): string =>
  `${manifestText}\n${checksText}`;

export const verifyPackageSignature = ({
  checksText,
  manifestText,
  publicKeyPem,
  signature,
}: {
  checksText: string;
  manifestText: string;
  publicKeyPem: string;
  signature: Uint8Array;
}): boolean =>
  cryptoVerify(
    null,
    Buffer.from(packageSignatureMaterial({ checksText, manifestText }), "utf8"),
    publicKeyPem,
    signature,
  );

// The supplied time as the manifest writes it. A value that is not a time is refused.
const packageTime = (value: unknown): string => {
  if (typeof value !== "string" && !(value instanceof Date)) {
    throw new Error("generatedAt is required");
  }
  return new Date(value).toISOString();
};

const packageId = (checks: IntentCheck[]): string => {
  const digest = createHash("sha256")
    .update(JSON.stringify(checks.map((check) => check.tags).sort()))
    .digest("hex")
    .slice(0, 12);
  return `kentik-forward-${digest}`;
};

const toPriority = (flow: ObservedFlow): string => {
  const bytes = flow.bytes || 0;
  if (bytes >= 1_000_000_000) {
    return "HIGH";
  }
  if (bytes >= 100_000_000) {
    return "MEDIUM";
  }
  return "LOW";
};

const hasMappedLocation = (flow: ObservedFlow): boolean => Boolean(flow.forwardLocations?.from || flow.forwardLocations?.to);

const locationMappingReport = (flows: ObservedFlow[]) => ({
  fromMapped: flows.filter((flow) => flow.forwardLocations?.from).length,
  toMapped: flows.filter((flow) => flow.forwardLocations?.to).length,
  bothMapped: flows.filter((flow) => flow.forwardLocations?.from && flow.forwardLocations?.to).length,
});

const slug = (value: unknown): string =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.:_-]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
