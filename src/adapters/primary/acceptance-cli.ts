// The acceptance bundle command: read-only evidence for customer review.
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { Runtime } from "../../ports/runtime.ts";
import { artifactJsonText, buildAcceptanceBundle } from "../../usecases/export-package.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Build a read-only acceptance evidence bundle

Usage:
  node scripts/acceptance-bundle.ts --input fixtures/kentik-topxdata.demo.json --output-dir out/acceptance

Options:
  --input path           Kentik Query API response JSON. Default: fixtures/kentik-topxdata.demo.json
  --location-map path    Optional reviewed location map.
  --output-dir path      Output directory. Default: dist/acceptance
`;

const main = async (argv: string[], deps: { store: ArtifactStore; runtime: Runtime }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const result = await buildAcceptanceBundle(
    {
      input: args.input || "fixtures/kentik-topxdata.demo.json",
      locationMapPath: args["location-map"],
      outputDir: args["output-dir"] || "dist/acceptance",
    },
    deps,
  );
  process.stdout.write(`${artifactJsonText(result)}`);
};

export const runAcceptanceBundleCli = (deps: { store: ArtifactStore; runtime: Runtime }, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });
