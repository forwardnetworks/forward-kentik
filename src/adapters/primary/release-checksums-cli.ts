// The release checksum command.
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import { writeReleaseChecksums } from "../../usecases/release.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Write SHA256SUMS for release artifacts

Usage:
  node scripts/release-checksums.ts --out dist/release/SHA256SUMS dist/release/forward-kentik-0.1.0.tgz

Options:
  --dir path     Directory to scan when no positional files are supplied.
  --out path     Output checksum file. Default: dist/release/SHA256SUMS
`;

const main = async (argv: string[], deps: { store: ArtifactStore }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const result = await writeReleaseChecksums({ files: args._, dir: args.dir, outPath: args.out || "dist/release/SHA256SUMS" }, deps.store);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};

export const runReleaseChecksumsCli = (deps: { store: ArtifactStore }, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
