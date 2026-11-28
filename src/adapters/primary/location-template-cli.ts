// The location map template command: a reviewed starting map from Forward devices.
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { Environment } from "../../ports/environment.ts";
import type { ForwardInventory } from "../../ports/forward-api.ts";
import { writeLocationMapTemplate } from "../../usecases/location-template.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Build Forward location map template

Required environment:
  FORWARD_BASE_URL
  FORWARD_USER
  FORWARD_PASSWORD
  FORWARD_NETWORK_ID

Usage:
  node scripts/forward-location-map-template.ts --flows dist/observed-flows.json --out dist/forward-location-map.template.json

Options:
  --flows path     Observed flows JSON. Default: dist/observed-flows.json
  --out path       Location map output. Default: dist/forward-location-map.template.json
`;

const main = async (argv: string[], deps: { store: ArtifactStore; env: Environment; openInventory: (connection: { baseUrl: string; user: string; password: string }) => ForwardInventory }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const result = await writeLocationMapTemplate(
    {
      flowsPath: args.flows || "dist/observed-flows.json",
      out: args.out || "dist/forward-location-map.template.json",
    },
    deps,
  );
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};

export const runLocationTemplateCli = (deps: { store: ArtifactStore; env: Environment; openInventory: (connection: { baseUrl: string; user: string; password: string }) => ForwardInventory }, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });
