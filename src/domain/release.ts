// Release ref and version rules, the release file list, the release manifest and checksum lines.
import { createHash } from "node:crypto";

export interface PackageMetadata {
  name: string;
  version: string;
  [key: string]: unknown;
}

export interface ChecksumEntry {
  name: string;
  sha256: string;
}

// What the release archive carries, relative to the repository root.
export const RELEASE_PATHS = [
  ".node-version",
  ".nvmrc",
  ".github/CODEOWNERS",
  ".github/dependabot.yml",
  ".github/workflows/ci.yml",
  ".github/workflows/live-compatibility.yml",
  ".github/workflows/release.yml",
  ".github/workflows/verify-release.yml",
  "AGENTS.md",
  "ARCHITECTURE.md",
  "CONTRIBUTING.md",
  "LICENSE",
  "README.md",
  "SECURITY.md",
  "SUPPORT.md",
  "deploy",
  "docs",
  "eslint.config.mjs",
  "fixtures",
  "package-lock.json",
  "package.json",
  "schemas",
  "scripts",
  "src",
  "test",
  "tsconfig.json",
];

const CHECKSUM_EXCLUDED_NAMES = new Set(["SHA256SUMS", "SHA256SUMS.sig", "SHA256SUMS.pub"]);

export const releaseArchiveName = ({ name, version }: { name: string; version: string }): string => `${name}-${version}.tgz`;

export const isChecksumCandidate = (fileName: string): boolean => !CHECKSUM_EXCLUDED_NAMES.has(fileName);

export const sha256Bytes = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

export const formatChecksumLines = (entries: ChecksumEntry[]): string =>
  `${entries
    .map((entry) => ({ ...entry, name: entry.name.replaceAll("\\", "/") }))
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((entry) => `${entry.sha256}  ${entry.name}`)
    .join("\n")}\n`;

export const releaseManifest = ({
  metadata,
  archive,
  sbom,
  generatedAt,
}: {
  metadata: PackageMetadata;
  archive: string;
  sbom: string;
  // Required: the domain never reads the clock.
  generatedAt: string;
}) => ({
  schemaVersion: "forward-kentik-release/v0.1",
  generatedAt: requireTime(generatedAt),
  package: {
    name: metadata.name,
    version: metadata.version,
    archive,
  },
  artifacts: {
    sbom,
  },
  contents: RELEASE_PATHS,
});

// The release ref must name the repository version exactly, and package.json and both
// package-lock.json version fields must agree. Returns the confirmation line.
export const checkReleaseRef = ({
  releaseName,
  packageJson,
  packageLock,
}: {
  releaseName: string | undefined;
  packageJson: Record<string, any>;
  packageLock: Record<string, any>;
}): string => {
  const versions = new Map<string, unknown>([
    ["package.json", packageJson.version],
    ["package-lock.json", packageLock.version],
    ["package-lock root package", packageLock.packages?.[""]?.version],
  ]);
  const uniqueVersions = new Set(versions.values());
  if (uniqueVersions.size !== 1 || uniqueVersions.has(undefined)) {
    throw new Error(
      `Release version mismatch: ${[...versions.entries()]
        .map(([source, version]) => `${source}=${version ?? "missing"}`)
        .join(", ")}`,
    );
  }

  const version = packageJson.version;
  const expectedReleaseName = `v${version}`;
  if (releaseName !== expectedReleaseName) {
    throw new Error(
      `Release ref ${releaseName} does not match repository version ${version}; expected ${expectedReleaseName}. Update package.json and package-lock.json before tagging.`,
    );
  }

  return `Release ref ${releaseName} matches repository version ${version}.\n`;
};

const requireTime = (value: unknown): string => {
  if (typeof value !== "string" && !(value instanceof Date)) {
    throw new Error("generatedAt is required");
  }
  return new Date(value).toISOString();
};
