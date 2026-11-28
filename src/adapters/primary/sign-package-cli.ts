// The package signing and verification command.
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { Environment } from "../../ports/environment.ts";
import type { Signer } from "../../ports/signature.ts";
import { signForwardPackage } from "../../usecases/release.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Sign or verify a Forward Integration for Kentik intent package

Usage:
  node scripts/sign-forward-package.ts --checks dist/forward-intent-checks.json --manifest dist/forward-kentik-manifest.json --private-key package-private.pem
  node scripts/sign-forward-package.ts --verify --checks dist/forward-intent-checks.json --manifest dist/forward-kentik-manifest.json --public-key package-public.pem --signature dist/forward-kentik-package.sig

Options:
  --checks path       Checks JSON. Default: dist/forward-intent-checks.json
  --manifest path     Manifest JSON. Default: dist/forward-kentik-manifest.json
  --private-key path  PEM private key for signing. Defaults to PACKAGE_SIGNING_PRIVATE_KEY_PEM env content.
  --public-key path   PEM public key for verification.
  --signature path    Signature path. Default: dist/forward-kentik-package.sig
  --verify            Verify instead of signing.
`;

const main = async (argv: string[], deps: { store: ArtifactStore; signer: Signer; env: Environment }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const result = await signForwardPackage(
    {
      verify: Boolean(args.verify),
      checksPath: args.checks || "dist/forward-intent-checks.json",
      manifestPath: args.manifest || "dist/forward-kentik-manifest.json",
      signaturePath: args.signature || "dist/forward-kentik-package.sig",
      publicKeyPath: args["public-key"],
      privateKeyPath: args["private-key"],
      privateKeyFromEnvironment: deps.env.get("PACKAGE_SIGNING_PRIVATE_KEY_PEM"),
      environmentVariable: "PACKAGE_SIGNING_PRIVATE_KEY_PEM",
    },
    deps,
  );
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};

export const runSignPackageCli = (deps: { store: ArtifactStore; signer: Signer; env: Environment }, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
