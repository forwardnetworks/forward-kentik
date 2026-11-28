// The reviewed starting location map, from observed flows and the Forward device inventory.
import { buildLocationMapTemplate } from "../domain/location-template.ts";
import type { ArtifactStore } from "../ports/artifact-store.ts";
import type { Environment } from "../ports/environment.ts";
import type { ForwardInventory } from "../ports/forward-api.ts";

const requiredVariable = (env: Environment, name: string): string => {
  const value = env.get(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

export const writeLocationMapTemplate = async (
  { flowsPath, out }: { flowsPath: string; out: string },
  { store, env, openInventory }: { store: ArtifactStore; env: Environment; openInventory: (connection: { baseUrl: string; user: string; password: string }) => ForwardInventory },
) => {
  const flows = await store.readJson(flowsPath);
  const networkId = requiredVariable(env, "FORWARD_NETWORK_ID");
  const inventory = openInventory({
    baseUrl: requiredVariable(env, "FORWARD_BASE_URL"),
    user: requiredVariable(env, "FORWARD_USER"),
    password: requiredVariable(env, "FORWARD_PASSWORD"),
  });
  const devices = (await inventory.listDevices(networkId)) as any;
  const deviceList = Array.isArray(devices) ? devices : devices.devices || [];
  const map = buildLocationMapTemplate({ flows, devices: deviceList });
  await store.writeJson(out, map);
  return {
    flows: flows.length,
    devices: deviceList.length,
    sites: Object.keys(map.src).length,
    out,
  };
};
