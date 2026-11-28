// The release packaging command: the source archive, the SBOM, the release manifest and checksums.
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { ProcessRunner } from "../../ports/process-runner.ts";
import type { Runtime } from "../../ports/runtime.ts";
import { packageReleaseArtifacts } from "../../usecases/release.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Package Forward Integration for Kentik release artifacts

Usage:
  node scripts/package-release-artifacts.ts --out-dir dist/release

Options:
  --out-dir path          Output directory. Default: dist/release
  --skip-checksums        Do not write SHA256SUMS.
`;

const main = async (argv: string[], deps: { store: ArtifactStore; processes: ProcessRunner; runtime: Runtime; root: string }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const result = await packageReleaseArtifacts(
    {
      outDir: args["out-dir"] || "dist/release",
      writeChecksums: !args["skip-checksums"],
    },
    deps,
  );
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};

export const runReleasePackageCli = (deps: { store: ArtifactStore; processes: ProcessRunner; runtime: Runtime; root: string }, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
