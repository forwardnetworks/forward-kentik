// The Kentik Query API smoke command.
import { runLiveSmoke, type KentikDependencies } from "../../usecases/kentik.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Kentik live smoke

Required auth:
  KENTIK_TOKEN_FILE, KENTIK_TOKEN, and optionally KENTIK_EMAIL.
  The token file may contain token, email, and password lines. Password is ignored.

Usage:
  node scripts/kentik-live-smoke.ts --query docs/examples/top-flows-query.json --out fixtures/live-topxdata.json

Options:
  --query path     Kentik Query Data request JSON.
  --out path       Optional output path for raw Kentik response.
`;

const main = async (argv: string[], deps: KentikDependencies): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const summary = await runLiveSmoke({ queryPath: args.query || "docs/examples/top-flows-query.json", out: args.out }, deps);
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
};

export const runKentikLiveSmokeCli = (deps: KentikDependencies, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });
