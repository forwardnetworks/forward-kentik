// The dashboard build command.
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { Runtime } from "../../ports/runtime.ts";
import { buildDashboardFile } from "../../usecases/dashboard.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Build Forward Integration for Kentik dashboard

Usage:
  node scripts/build-dashboard.ts --dist dist --out dist/dashboard/index.html

Options:
  --dist path         Artifact directory. Default: dist
  --out path          Dashboard HTML output. Default: dist/dashboard/index.html
  --import-report path
                      Optional Forward import dry-run/apply report JSON.
`;

const main = async (argv: string[], deps: { store: ArtifactStore; runtime: Runtime }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const result = await buildDashboardFile(
    {
      dist: args.dist || "dist",
      out: args.out,
      importReport: args["import-report"],
    },
    deps,
  );
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};

export const runBuildDashboardCli = (deps: { store: ArtifactStore; runtime: Runtime }, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });
