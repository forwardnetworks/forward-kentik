// The release signing key pair command.
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { Signer } from "../../ports/signature.ts";
import { writeReleaseSigningKeyPair } from "../../usecases/release.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Generate an Ed25519 keypair for release checksum signing

Usage:
  node scripts/generate-release-signing-keypair.ts --output-dir /secure/path/forward-kentik-release-signing
`;

const main = async (argv: string[], deps: { store: ArtifactStore; signer: Signer }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const result = await writeReleaseSigningKeyPair(args["output-dir"], deps);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};

export const runKeyPairCli = (deps: { store: ArtifactStore; signer: Signer }, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
