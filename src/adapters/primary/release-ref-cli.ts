// The release ref check: the tag must name the repository version exactly.
import path from "node:path";
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { Environment } from "../../ports/environment.ts";
import { validateReleaseRef } from "../../usecases/release.ts";

const usage = `
Release ref validator

Usage:
  node scripts/validate-release-ref.ts --release-name v1.2.3 [--root path]

Requires an exact match between the release ref, package.json, and both
package-lock.json version fields. GITHUB_REF_NAME is used when --release-name
is omitted.
`;

interface ReleaseRefArgs {
  help?: boolean;
  releaseName?: string;
  root?: string;
}

const parseArgs = (argv: string[]): ReleaseRefArgs => {
  const args: ReleaseRefArgs = {};
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--help" || value === "-h") {
      args.help = true;
      continue;
    }
    if (value === "--release-name") {
      if (!argv[index + 1]) throw new Error("--release-name requires a value.");
      args.releaseName = argv[index + 1];
      index += 1;
      continue;
    }
    if (value === "--root") {
      if (!argv[index + 1]) throw new Error("--root requires a value.");
      args.root = argv[index + 1];
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${value}`);
  }
  return args;
};

const main = async (argv: string[], deps: { store: ArtifactStore; env: Environment; root: string }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const message = await validateReleaseRef(
    {
      releaseName: args.releaseName || deps.env.get("GITHUB_REF_NAME"),
      root: args.root ? path.resolve(args.root) : deps.root,
    },
    deps.store,
  );
  process.stdout.write(message);
};

export const runReleaseRefCli = (
  deps: { store: ArtifactStore; env: Environment; root: string },
  argv: string[] = process.argv.slice(2),
): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.message}\n${usage}`);
    process.exitCode = 1;
  });
