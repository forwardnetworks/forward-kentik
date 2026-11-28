// The importer's command line. It keeps its own parser, which rejects unknown options.
import { runImport, type ImportDependencies, type ImportOptions } from "../../usecases/import-package.ts";

const usage = `
Forward Integration for Kentik package importer

Required environment when not using --validate-only:
  FORWARD_BASE_URL       Example: https://forward.example.com
  FORWARD_USER           Forward username
  FORWARD_PASSWORD       Forward password or token accepted by the tenant
  FORWARD_NETWORK_ID     Target Forward network ID

Usage:
  node scripts/forward-import-package.ts --checks dist/forward-intent-checks.json --manifest dist/forward-kentik-manifest.json
  node scripts/forward-import-package.ts --checks dist/forward-intent-checks.json --manifest dist/forward-kentik-manifest.json --apply
  node scripts/forward-import-package.ts --package-url https://package.example.com/forward-kentik/latest/ --report forward-import-report.json

Options:
  --apply              Create missing checks. Changed and stale checks are report-only by default.
  --apply-updates      Replace approved changed generated checks. Requires --apply,
                       --require-signature, and --require-approval-file.
  --batch-size 500     Batch size for /checks?bulk.
  --change-window-id id
                       Require approval file to match this change window ID.
  --checks path        Local Forward NewNetworkCheck[] JSON.
  --checks-url url     Pull checks from a read-only HTTPS URL.
  --deactivate-stale   Delete approved stale generated checks. Requires --apply,
                       --require-signature, and --require-approval-file.
  --fail-on-drift      Exit non-zero when changed or stale Kentik-managed checks are found.
  --manifest path      Validate the package manifest before importing.
  --manifest-url url   Pull manifest from a read-only HTTPS URL.
  --max-deactivations 0
                       Maximum approved stale checks to delete.
  --max-package-age-minutes 1440
                       Reject manifests older than this age.
  --max-retries 3      Retry count for transient Forward API responses.
  --max-updates 0      Maximum approved changed checks to replace.
  --metrics path       Write Prometheus-style import metrics to a text file.
  --package-url url    Pull manifest and checks from a base URL.
  --public-key path    Verify detached package signature with PEM public key.
  --require-approval-file path
                       Exact approval artifact for changed/stale kentik keys.
  --require-signature  Reject package unless signature and public key verify.
  --report path        Write the reconciliation report to a JSON file.
  --signature path     Detached package signature.
  --status-artifact path
                       Write sanitized read-only ingest status JSON.
  --skip-location-preflight
                       Advanced: skip Forward location lookup before --apply.
  --skip-host-preflight
                       Legacy alias for --skip-location-preflight.
  --timeout-ms 30000   Per Forward/package HTTP request timeout.
  --validate-only      Validate package shape without contacting Forward.

Default mode is dry-run. Apply policy is create-missing-only. Non-local package
URLs must use HTTPS.
`;

const SUPPORTED_ARGS = new Set([
  "_",
  "apply",
  "apply-updates",
  "batch-size",
  "change-window-id",
  "checks",
  "checks-url",
  "deactivate-stale",
  "fail-on-drift",
  "help",
  "manifest",
  "manifest-url",
  "max-deactivations",
  "max-package-age-minutes",
  "max-retries",
  "max-updates",
  "metrics",
  "package-url",
  "public-key",
  "require-approval-file",
  "require-signature",
  "report",
  "signature",
  "status-artifact",
  "skip-location-preflight",
  "skip-host-preflight",
  "timeout-ms",
  "validate-only",
]);

const BOOLEAN_ARGS = new Set([
  "apply",
  "apply-updates",
  "deactivate-stale",
  "fail-on-drift",
  "help",
  "require-signature",
  "skip-location-preflight",
  "skip-host-preflight",
  "validate-only",
]);

type ImporterArgs = { _: string[] } & Record<string, string | boolean | string[]>;

const parseArgs = (argv: string[]): ImporterArgs => {
  const args: ImporterArgs = { _: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value.startsWith("--")) {
      args._.push(value);
      continue;
    }
    const key = value.slice(2);
    if (BOOLEAN_ARGS.has(key)) {
      args[key] = true;
      continue;
    }
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      throw new Error(`Missing value for --${key}`);
    }
    args[key] = next;
    index += 1;
  }
  return args;
};

const validateArgs = (args: ImporterArgs): void => {
  const unsupportedArgs = Object.keys(args).filter((key) => !SUPPORTED_ARGS.has(key));
  if (unsupportedArgs.length > 0) {
    throw new Error(`Unsupported option(s): ${unsupportedArgs.map((key) => `--${key}`).join(", ")}`);
  }
  if (args.checks && args["checks-url"]) {
    throw new Error("Use either --checks or --checks-url, not both.");
  }
  if (args.manifest && args["manifest-url"]) {
    throw new Error("Use either --manifest or --manifest-url, not both.");
  }
  if (args["package-url"] && (args.checks || args.manifest)) {
    throw new Error("Use --checks-url or --manifest-url to override files when --package-url is set.");
  }
};

const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

const importOptions = (args: ImporterArgs): ImportOptions => ({
  apply: Boolean(args.apply),
  applyUpdates: Boolean(args["apply-updates"]),
  deactivateStale: Boolean(args["deactivate-stale"]),
  requireSignature: Boolean(args["require-signature"]),
  failOnDrift: Boolean(args["fail-on-drift"]),
  validateOnly: Boolean(args["validate-only"]),
  skipLocationPreflight: Boolean(args["skip-location-preflight"]),
  skipHostPreflight: Boolean(args["skip-host-preflight"]),
  batchSize: text(args["batch-size"]),
  maxDeactivations: text(args["max-deactivations"]),
  maxRetries: text(args["max-retries"]),
  maxUpdates: text(args["max-updates"]),
  maxPackageAgeMinutes: text(args["max-package-age-minutes"]),
  timeoutMs: text(args["timeout-ms"]),
  packageUrl: text(args["package-url"]),
  checks: text(args.checks),
  checksUrl: text(args["checks-url"]),
  manifest: text(args.manifest),
  manifestUrl: text(args["manifest-url"]),
  signature: text(args.signature),
  publicKey: text(args["public-key"]),
  requireApprovalFile: text(args["require-approval-file"]),
  changeWindowId: text(args["change-window-id"]),
  report: text(args.report),
  metrics: text(args.metrics),
  statusArtifact: text(args["status-artifact"]),
});

const main = async (argv: string[], deps: ImportDependencies): Promise<void> => {
  const startedAt = deps.runtime.now();
  const runId = deps.runtime.runId();
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  validateArgs(args);
  const { report, exitCode } = await runImport(importOptions(args), deps, startedAt, runId);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (exitCode !== 0) {
    process.exitCode = exitCode;
  }
};

export const runImporterCli = (deps: ImportDependencies, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.stderr.write(usage);
    process.exit(1);
  });
