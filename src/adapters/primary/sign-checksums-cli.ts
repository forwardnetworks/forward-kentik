// The release checksum signing and verification command.
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { Environment } from "../../ports/environment.ts";
import type { Signer } from "../../ports/signature.ts";
import { signReleaseChecksums } from "../../usecases/release.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Sign or verify release SHA256SUMS with Ed25519

Usage:
  node scripts/sign-release-checksums.ts --checksums dist/release/SHA256SUMS --private-key release-ed25519-private.pem
  node scripts/sign-release-checksums.ts --verify --checksums dist/release/SHA256SUMS --public-key release-ed25519-public.pem --signature dist/release/SHA256SUMS.sig

Options:
  --checksums path     SHA256SUMS path. Default: dist/release/SHA256SUMS
  --private-key path   PEM private key for signing. Defaults to RELEASE_SIGNING_PRIVATE_KEY_PEM env content.
  --public-key-out path
                       Optional path to write public key derived from the private key.
  --public-key path    PEM public key for verification.
  --signature path     Signature path. Default: <checksums>.sig
  --verify             Verify instead of signing.
`;

const main = async (argv: string[], deps: { store: ArtifactStore; signer: Signer; env: Environment }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const checksumsPath = args.checksums || "dist/release/SHA256SUMS";
  const result = await signReleaseChecksums(
    {
      verify: Boolean(args.verify),
      checksumsPath,
      signaturePath: args.signature || `${checksumsPath}.sig`,
      publicKeyPath: args["public-key"],
      publicKeyOut: args["public-key-out"],
      privateKeyPath: args["private-key"],
      privateKeyFromEnvironment: deps.env.get("RELEASE_SIGNING_PRIVATE_KEY_PEM"),
      environmentVariable: "RELEASE_SIGNING_PRIVATE_KEY_PEM",
    },
    deps,
  );
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};

export const runSignChecksumsCli = (deps: { store: ArtifactStore; signer: Signer; env: Environment }, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
