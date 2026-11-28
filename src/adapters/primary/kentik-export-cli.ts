// The export command: Kentik flow evidence to a Forward intent package.
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { Runtime } from "../../ports/runtime.ts";
import { exportPackage } from "../../usecases/export-package.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Forward Integration for Kentik export

Usage:
  node scripts/kentik-export.ts
  node scripts/kentik-export.ts --input fixtures/kentik-topxdata.demo.json --out dist

Options:
  --input path                  Kentik Query API response JSON.
  --out path                    Output directory. Default: dist
  --include-low-confidence      Include low-confidence rows when structurally eligible.
  --location-map path           Optional Kentik-to-Forward location mapping JSON.
  --package-url url             Optional: generate NQE Data Connector config for artifact visibility.
`;

const main = async (argv: string[], deps: { store: ArtifactStore; runtime: Runtime }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const summary = await exportPackage(
    {
      input: args.input || "fixtures/kentik-topxdata.demo.json",
      out: args.out || "dist",
      locationMap: args["location-map"],
      includeLowConfidence: Boolean(args["include-low-confidence"]),
      packageUrl: args["package-url"],
    },
    deps,
  );
  process.stdout.write(JSON.stringify(summary, null, 2));
  process.stdout.write("\n");
};

export const runKentikExportCli = (deps: { store: ArtifactStore; runtime: Runtime }, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });
