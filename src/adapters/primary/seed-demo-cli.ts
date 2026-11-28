// The Kentik demo seed command: a sanitized portal catalog and a synthetic fixture.
import { seedDemoData, type KentikDependencies } from "../../usecases/kentik.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Kentik demo seed

Reads Kentik portal dashboard and saved-view metadata, sanitizes it, and emits a
topXdata-like synthetic fixture for offline Forward package generation.

Usage:
  node scripts/seed-kentik-demo-data.ts
  node scripts/seed-kentik-demo-data.ts --catalog-out dist/kentik-demo-catalog.json --flows-out dist/kentik-topxdata.seeded-demo.json

Options:
  --catalog-out path   Sanitized dashboard catalog output. Default: dist/kentik-demo-catalog.json
  --flows-out path     Synthetic topXdata fixture output. Default: dist/kentik-topxdata.seeded-demo.json
  --count number       Number of seeded flow rows. Default: 8
`;

const main = async (argv: string[], deps: KentikDependencies): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const result = await seedDemoData(
    {
      catalogOut: args["catalog-out"] || "dist/kentik-demo-catalog.json",
      flowsOut: args["flows-out"] || "dist/kentik-topxdata.seeded-demo.json",
      count: args.count,
    },
    deps,
  );

  process.stdout.write(JSON.stringify(result, null, 2));
  process.stdout.write("\n");
};

export const runSeedDemoCli = (deps: KentikDependencies, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });
