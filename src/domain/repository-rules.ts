// Repository validation and GitHub Action pin rules.
// This file holds the validator's secret patterns, so the secret scan skips it and only it.
export const PATTERN_FILE = "src/domain/repository-rules.ts";

export const REQUIRED_FILES = [
  ".node-version",
  ".nvmrc",
  "AGENTS.md",
  "ARCHITECTURE.md",
  "README.md",
  "SUPPORT.md",
  "CONTRIBUTING.md",
  "LICENSE",
  "SECURITY.md",
  "eslint.config.mjs",
  "tsconfig.json",
  "docs/harness-engineering.md",
  "docs/index.md",
  "docs/workflow.md",
  "docs/field-integration-guidelines.md",
  "docs/operator-runbook.md",
  "docs/incident-response.md",
  "docs/rbac.md",
  "docs/customer-acceptance-checklist.md",
  "docs/approval-workflow.md",
  "docs/kentik-api.md",
  "docs/forward-ingest-contract.md",
  "docs/demo-data.md",
  "docs/validation-matrix.md",
  "docs/release-notes.md",
  "docs/release-provenance.md",
  "docs/runtime-templates.md",
  "docs/production-hardening.md",
  "docs/examples/top-flows-query.json",
  "docs/examples/location-map.demo.json",
  "fixtures/kentik-topxdata.demo.json",
  "src/domain/flow.ts",
  "src/domain/location-map.ts",
  "src/domain/location-template.ts",
  "src/domain/intent-package.ts",
  "src/domain/package-policy.ts",
  "src/domain/reconciliation.ts",
  "src/domain/import-report.ts",
  "src/domain/demo-seed.ts",
  "src/domain/data-connector.ts",
  "src/domain/kentik-auth.ts",
  "src/domain/dashboard-view.ts",
  "src/domain/screenshot-view.ts",
  "src/domain/release.ts",
  "src/domain/repository-rules.ts",
  "src/ports/forward-api.ts",
  "src/ports/kentik-query.ts",
  "src/ports/kentik-portal.ts",
  "src/ports/package-source.ts",
  "src/ports/trust-material.ts",
  "src/ports/artifact-store.ts",
  "src/ports/signature.ts",
  "src/ports/process-runner.ts",
  "src/ports/schema-checker.ts",
  "src/ports/runtime.ts",
  "src/ports/import-runner.ts",
  "src/ports/environment.ts",
  "schemas/forward-package-manifest.schema.json",
  "schemas/forward-intent-checks.schema.json",
  "deploy/systemd/forward-kentik-importer.service",
  "deploy/systemd/forward-kentik-importer.timer",
  "deploy/systemd/forward-kentik.env.example",
  "deploy/kubernetes/forward-kentik-importer-cronjob.yaml",
  "deploy/kubernetes/forward-kentik-configmap.example.yaml",
  "deploy/kubernetes/forward-kentik-secret.example.yaml",
  "scripts/kentik-export.ts",
  "scripts/kentik-live-smoke.ts",
  "scripts/kentik-live-or-seed-smoke.ts",
  "scripts/seed-kentik-demo-data.ts",
  "scripts/acceptance-bundle.ts",
  "scripts/forward-import-package.ts",
  "scripts/forward-import-smoke.ts",
  "scripts/sign-forward-package.ts",
  "scripts/forward-location-map-template.ts",
  "scripts/forward-data-connector-config.ts",
  "scripts/build-dashboard.ts",
  "scripts/serve-dashboard.ts",
  "scripts/render-demo-screenshots.ts",
  "scripts/package-release-artifacts.ts",
  "scripts/release-checksums.ts",
  "scripts/sign-release-checksums.ts",
  "scripts/generate-release-signing-keypair.ts",
  "scripts/validate-github-action-pins.ts",
  "scripts/validate-release-ref.ts",
  "scripts/schema-validate.ts",
  "scripts/serve-package.ts",
  "scripts/scale-smoke.ts",
  "scripts/workflow-smoke.ts",
  "test/normalize.test.ts",
  "test/approval-import-flow.test.ts",
  "test/forward-package.test.ts",
  "test/location-map.test.ts",
  "test/dashboard-server.test.ts",
  "test/config.test.ts",
  "test/kentik-smoke.test.ts",
  "test/demo-seed.test.ts",
  "test/data-connector.test.ts",
  "test/forward-import.test.ts",
  "test/acceptance-bundle.test.ts",
  "test/forward-location-template.test.ts",
  "test/release-artifacts.test.ts",
  "test/github-action-pins.test.ts",
  "test/release-ref.test.ts",
  ".github/workflows/ci.yml",
  ".github/workflows/release.yml",
  ".github/workflows/live-compatibility.yml",
  ".github/workflows/verify-release.yml",
  ".github/CODEOWNERS",
  ".github/dependabot.yml",
  ".github/pull_request_template.md",
  ".github/ISSUE_TEMPLATE/config.yml",
  ".github/ISSUE_TEMPLATE/bug_report.yml",
  ".github/ISSUE_TEMPLATE/feature_request.yml",
];

export const REQUIRED_SCREENSHOTS = [
  "docs/assets/screenshots/01-workflow-overview.png",
  "docs/assets/screenshots/02-package-readiness.png",
  "docs/assets/screenshots/03-forward-import-dry-run.png",
  "docs/assets/screenshots/04-optional-nqe-visibility.png",
  "docs/assets/screenshots/05-dashboard-correlation.png",
  "docs/assets/screenshots/06-dashboard-reconciled.png",
];

export const MIN_SCREENSHOT_BYTES = 10_000;

export const AGENT_MAP_TARGETS = [
  "docs/workflow.md",
  "docs/index.md",
  "docs/kentik-api.md",
  "docs/forward-ingest-contract.md",
  "docs/field-integration-guidelines.md",
  "docs/validation-matrix.md",
  "docs/release-notes.md",
  "docs/release-provenance.md",
  "docs/production-hardening.md",
  "docs/harness-engineering.md",
];

export const AGENT_MAP_MAX_LINES = 120;

export const SKIPPED_DIRECTORIES = new Set([".git", "node_modules", "dist"]);

const TEXT_EXTENSIONS = new Set([".js", ".json", ".md", ".mjs", ".ts", ".txt", ".yml", ".yaml", ".example", ""]);

export interface SecretPattern {
  name: string;
  regex: RegExp;
}

const SECRET_PATTERNS: SecretPattern[] = [
  {
    name: "Kentik token-shaped assignment",
    regex: /KENTIK_(TOKEN|API_TOKEN)=([A-Za-z0-9_-]{12,})/,
  },
  {
    name: "Forward password assignment",
    regex: /FORWARD_PASSWORD=(?!<password-or-token>)[^\s]+/,
  },
  {
    name: "Local absolute user path",
    regex: /\/Users\/[A-Za-z0-9._-]+/,
  },
];

// The built-in secret patterns, then one per line of the configured sensitive patterns
// (a line starting with re: is a regular expression, any other line is literal text).
export const secretPatterns = (configured: string): SecretPattern[] => [
  ...SECRET_PATTERNS,
  ...configured
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((pattern, index) => ({
      name: `Configured sensitive pattern ${index + 1}`,
      regex: pattern.startsWith("re:")
        ? new RegExp(pattern.slice(3))
        : new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    })),
];

// Whether the secret scan reads a file, by its extension as path.extname gives it.
export const isScannedTextFile = (fileName: string): boolean => {
  const dot = fileName.lastIndexOf(".");
  return TEXT_EXTENSIONS.has(dot > 0 ? fileName.slice(dot) : "");
};

export const markdownImageTargets = (source: string): string[] => {
  const targets: string[] = [];
  let offset = 0;
  while (offset < source.length) {
    const imageStart = source.indexOf("![", offset);
    if (imageStart === -1) break;
    const targetStart = source.indexOf("](", imageStart + 2);
    if (targetStart === -1) break;
    const targetEnd = source.indexOf(")", targetStart + 2);
    if (targetEnd === -1) break;
    const value = source.slice(targetStart + 2, targetEnd).trim();
    const spaceIndex = value.indexOf(" ");
    targets.push(spaceIndex === -1 ? value : value.slice(0, spaceIndex));
    offset = targetEnd + 1;
  }
  return targets;
};

// The local file a README image names, or null for a remote, inline or anchor target.
export const localImageTarget = (target: string): string | null => {
  if (
    target.startsWith("http:") ||
    target.startsWith("https:") ||
    target.startsWith("data:") ||
    target.startsWith("#")
  ) {
    return null;
  }
  const queryIndex = target.indexOf("?");
  const fragmentIndex = target.indexOf("#");
  const suffixIndexes = [queryIndex, fragmentIndex].filter((index) => index >= 0);
  const suffixIndex = suffixIndexes.length > 0 ? Math.min(...suffixIndexes) : target.length;
  return decodeURIComponent(target.slice(0, suffixIndex));
};

const fullCommitSha = /^[0-9a-f]{40}$/u;
const releaseComment = /^v[0-9][0-9A-Za-z.+-]*$/u;

export const validateWorkflowActionPins = ({ workflowPath, source }: { workflowPath: string; source: string }): string[] => {
  const failures: string[] = [];
  const lines = source.split(/\r?\n/u);

  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    const usesLine = trimmed.startsWith("- uses:") ? trimmed.slice(2).trim() : trimmed;
    if (!usesLine.startsWith("uses:")) continue;

    const value = usesLine.slice("uses:".length).trim();
    const commentIndex = value.indexOf("#");
    const reference = (commentIndex === -1 ? value : value.slice(0, commentIndex)).trim();
    const displayVersion = commentIndex === -1 ? "" : value.slice(commentIndex + 1).trim();
    if (reference.startsWith("./")) continue;

    const separator = reference.lastIndexOf("@");
    const action = separator > 0 ? reference.slice(0, separator) : reference;
    const revision = separator > 0 ? reference.slice(separator + 1) : "";
    const location = `${workflowPath}:${index + 1}`;

    if (!fullCommitSha.test(revision)) {
      failures.push(`${location} must pin ${action} to a full 40-character commit SHA.`);
    }
    if (!releaseComment.test(displayVersion || "")) {
      failures.push(`${location} must retain a release comment such as # v4 for update review.`);
    }
  }

  return failures;
};

export const isWorkflowFile = (fileName: string): boolean => /\.ya?ml$/u.test(fileName);
