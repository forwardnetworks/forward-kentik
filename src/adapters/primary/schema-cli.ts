// The schema validation command.
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { SchemaChecker } from "../../ports/schema-checker.ts";
import { validateArtifactSchemas } from "../../usecases/schema-validation.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Validate Forward Integration for Kentik JSON artifacts against committed schemas

Usage:
  node scripts/schema-validate.ts --checks dist/forward-intent-checks.json --manifest dist/forward-kentik-manifest.json

Options:
  --checks path      Forward NewNetworkCheck[] JSON. Default: dist/forward-intent-checks.json
  --manifest path    Forward Integration for Kentik manifest JSON. Default: dist/forward-kentik-manifest.json
`;

const main = async (argv: string[], deps: { store: ArtifactStore; schemas: SchemaChecker }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const result = await validateArtifactSchemas(
    {
      checksPath: args.checks || "dist/forward-intent-checks.json",
      manifestPath: args.manifest || "dist/forward-kentik-manifest.json",
    },
    deps,
  );
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};

export const runSchemaValidateCli = (deps: { store: ArtifactStore; schemas: SchemaChecker }, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
