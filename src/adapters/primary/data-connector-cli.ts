// The Data Connector command: an optional NQE visibility configuration.
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import { writeDataConnectorConfig } from "../../usecases/data-connector.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Forward Data Connector config generator

Usage:
  node scripts/forward-data-connector-config.ts --package-url https://example.com/forward-kentik/latest --out dist/forward-data-connector.json

Options:
  --package-url url    Base URL that serves observed-flows.json and report artifacts.
  --name name          Data Connector name. Default: forward-kentik-observed-flows
  --collect            Enable collection in generated config. Default is false.
  --out path           Output path. Default: dist/forward-data-connector.json
`;

const main = async (argv: string[], deps: { store: ArtifactStore }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const result = await writeDataConnectorConfig(
    {
      packageUrl: args["package-url"],
      name: args.name,
      collect: Boolean(args.collect),
      out: args.out || "dist/forward-data-connector.json",
    },
    deps.store,
  );
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};

export const runDataConnectorCli = (deps: { store: ArtifactStore }, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
