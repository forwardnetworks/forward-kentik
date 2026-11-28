// The Kentik live-or-seed smoke command: the Query API, or the portal-seeded fallback.
import { runLiveOrSeedSmoke, type KentikDependencies } from "../../usecases/kentik.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Kentik live-or-seed smoke

Tries Kentik Query API first. If the account has no queryable devices, falls
back to a sanitized portal-dashboard seed fixture.

Required auth:
  KENTIK_EMAIL and KENTIK_TOKEN for live Query API.
  KENTIK_PORTAL_PASSWORD when portal-seed fallback is needed.

Usage:
  node scripts/kentik-live-or-seed-smoke.ts --query docs/examples/top-flows-query.json --out dist/live-topxdata.json

Options:
  --query path        Kentik Query Data request JSON.
  --out path          Output path for Query API or seeded topXdata JSON. Default: dist/live-topxdata.json
  --catalog-out path  Sanitized portal catalog output. Default: dist/live-kentik-demo-catalog.json
  --count number      Number of portal-seeded rows. Default: 8
`;

const main = async (argv: string[], deps: KentikDependencies): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const summary = await runLiveOrSeedSmoke(
    {
      queryPath: args.query || "docs/examples/top-flows-query.json",
      out: args.out || "dist/live-topxdata.json",
      catalogOut: args["catalog-out"] || "dist/live-kentik-demo-catalog.json",
      count: args.count,
    },
    deps,
  );

  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
};

export const runKentikLiveOrSeedCli = (deps: KentikDependencies, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });
