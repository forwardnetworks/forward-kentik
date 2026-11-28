// Kentik live checks: a Query API smoke, the portal-seeded fallback, the demo seed,
// and the Kentik configuration from the environment and the token file.
import { buildSeededTopXData, sanitizeKentikDemoCatalog } from "../domain/demo-seed.ts";
import { extractKentikRows } from "../domain/flow.ts";
import {
  DEFAULT_TOKEN_FILE,
  kentikApiConfig,
  kentikApiNeedsTokenFile,
  kentikAuthFromFile,
  kentikPortalConfig,
  kentikPortalNeedsTokenFile,
  requireKentikAuth,
  requireKentikPortalAuth,
  type KentikApiConfig,
  type KentikFileAuth,
  type KentikPortalConfig,
  type KentikVariables,
} from "../domain/kentik-auth.ts";
import type { ArtifactStore } from "../ports/artifact-store.ts";
import type { Environment } from "../ports/environment.ts";
import type { KentikPortal } from "../ports/kentik-portal.ts";
import type { KentikQuery } from "../ports/kentik-query.ts";

type WriteJson = (filePath: string, value: unknown) => Promise<unknown>;

const NO_KENTIK_DEVICES_MESSAGE = "Kentik account returned no devices; cannot build a Query API request";

export class NoKentikDevicesError extends Error {
  code: string;

  constructor() {
    super(NO_KENTIK_DEVICES_MESSAGE);
    this.name = "NoKentikDevicesError";
    this.code = "KENTIK_NO_DEVICES";
  }
}

const isNoKentikDevicesError = (error: any): boolean =>
  error?.code === "KENTIK_NO_DEVICES" || error?.message === NO_KENTIK_DEVICES_MESSAGE;

const deviceNamesFromDevices = (devices: Record<string, any>[]): string[] =>
  [...new Set(devices.map((device) => device?.device_name || device?.name).filter(Boolean))].sort();

export const ensureDeviceNames = <T>(query: T, deviceNames: string[]): T => {
  const cloned: any = structuredClone(query);
  let changed = false;
  for (const item of cloned.queries || []) {
    if (!item.query) {
      continue;
    }
    if (!item.query.device_name || item.query.device_name.length === 0) {
      if (deviceNames.length === 0) {
        throw new NoKentikDevicesError();
      }
      item.query.device_name = deviceNames.join(",");
      item.query.num_selected = deviceNames.length;
      item.query.all_selected = false;
      changed = true;
    }
  }
  return changed ? cloned : query;
};

export const runKentikQuerySmoke = async ({
  client,
  query,
  queryPath,
  out,
  writeJson = async () => {},
}: {
  client: KentikQuery;
  query: unknown;
  queryPath: string;
  out?: string;
  writeJson?: WriteJson;
}) => {
  const devices = await client.listDevices();
  const deviceNames = deviceNamesFromDevices(devices);
  const queryWithDevices = ensureDeviceNames(query, deviceNames);
  const response = (await client.queryTopXData(queryWithDevices)) as any;
  if (out) {
    await writeJson(out, response);
  }

  const rows = extractKentikRows(response);
  return {
    source: "kentik-query-api",
    synthetic: false,
    apiUrl: client.apiUrl || null,
    query: queryPath,
    wrote: out || null,
    devices: deviceNames.length,
    injectedDeviceNames: queryWithDevices !== query,
    resultBuckets: Array.isArray(response?.results) ? response.results.length : 0,
    rows: rows.length,
    sampleKeys: rows[0] ? Object.keys(rows[0]).slice(0, 20) : [],
  };
};

const runKentikPortalSeedSmoke = async ({
  portalClient,
  count,
  catalogOut,
  flowsOut,
  writeJson = async () => {},
}: {
  portalClient: KentikPortal;
  count?: number;
  catalogOut: string;
  flowsOut: string;
  writeJson?: WriteJson;
}) => {
  await portalClient.login();
  const rawCatalog = await portalClient.fetchDemoCatalog();
  const catalog = sanitizeKentikDemoCatalog(rawCatalog);
  const topXData = buildSeededTopXData(catalog, { count });

  await writeJson(catalogOut, catalog);
  await writeJson(flowsOut, topXData);

  return {
    source: "kentik-portal-seeded-demo",
    synthetic: true,
    warning: "Kentik Query API returned no devices; generated synthetic fixture from sanitized portal catalog.",
    catalogOut,
    wrote: flowsOut,
    dashboards: catalog.dashboards.length,
    savedViews: catalog.savedViews.length,
    rows: topXData.results[0].data.length,
  };
};

export const runKentikLiveOrSeedSmoke = async ({
  client,
  portalClientFactory,
  query,
  queryPath,
  out,
  catalogOut,
  count,
  writeJson,
}: {
  client: KentikQuery;
  portalClientFactory?: () => Promise<KentikPortal>;
  query: unknown;
  queryPath: string;
  out: string;
  catalogOut: string;
  count?: number;
  writeJson?: WriteJson;
}) => {
  try {
    return await runKentikQuerySmoke({ client, query, queryPath, out, writeJson });
  } catch (error) {
    if (!isNoKentikDevicesError(error)) {
      throw error;
    }
    if (!portalClientFactory) {
      throw new Error(`${NO_KENTIK_DEVICES_MESSAGE}; portal seed fallback is not configured.`, { cause: error });
    }
    const portalClient = await portalClientFactory();
    const summary = await runKentikPortalSeedSmoke({
      portalClient,
      count,
      catalogOut,
      flowsOut: out,
      writeJson,
    });
    return {
      ...summary,
      liveError: (error as Error).message,
    };
  }
};

const variables = (env: Environment): KentikVariables => ({
  KENTIK_API_URL: env.get("KENTIK_API_URL"),
  KENTIK_PORTAL_URL: env.get("KENTIK_PORTAL_URL"),
  KENTIK_EMAIL: env.get("KENTIK_EMAIL"),
  KENTIK_TOKEN: env.get("KENTIK_TOKEN"),
  KENTIK_PORTAL_PASSWORD: env.get("KENTIK_PORTAL_PASSWORD"),
  KENTIK_PASSWORD: env.get("KENTIK_PASSWORD"),
});

const readKentikAuthFile = async (env: Environment, store: ArtifactStore): Promise<KentikFileAuth> => {
  const tokenFile = env.get("KENTIK_TOKEN_FILE") || DEFAULT_TOKEN_FILE;
  return kentikAuthFromFile(await store.readText(env.expandHome(tokenFile)), tokenFile);
};

const kentikConfigFromEnv = async (env: Environment, store: ArtifactStore): Promise<KentikApiConfig> => {
  const values = variables(env);
  const fileAuth = kentikApiNeedsTokenFile(values) ? await readKentikAuthFile(env, store) : {};
  return kentikApiConfig(values, fileAuth);
};

export const kentikPortalConfigFromEnv = async (env: Environment, store: ArtifactStore): Promise<KentikPortalConfig> => {
  const values = variables(env);
  const fileAuth = kentikPortalNeedsTokenFile(values) ? await readKentikAuthFile(env, store) : {};
  return kentikPortalConfig(values, fileAuth);
};

export interface KentikDependencies {
  env: Environment;
  store: ArtifactStore;
  openQuery: (config: KentikApiConfig) => KentikQuery;
  openPortal: (config: KentikPortalConfig) => KentikPortal;
}

export const runLiveSmoke = async ({ queryPath, out }: { queryPath: string; out?: string }, deps: KentikDependencies) => {
  const query = await deps.store.readJson(queryPath);
  const config = await kentikConfigFromEnv(deps.env, deps.store);
  requireKentikAuth(config);
  return runKentikQuerySmoke({
    client: deps.openQuery(config),
    query,
    queryPath,
    out,
    writeJson: deps.store.writeJson,
  });
};

export const runLiveOrSeedSmoke = async (
  { queryPath, out, catalogOut, count }: { queryPath: string; out: string; catalogOut: string; count?: string },
  deps: KentikDependencies,
) => {
  const query = await deps.store.readJson(queryPath);
  const rows = count === undefined ? 8 : positiveInteger(count, "--count");

  const config = await kentikConfigFromEnv(deps.env, deps.store);
  requireKentikAuth(config);

  return runKentikLiveOrSeedSmoke({
    client: deps.openQuery(config),
    query,
    queryPath,
    out,
    catalogOut,
    count: rows,
    writeJson: deps.store.writeJson,
    portalClientFactory: async () => {
      const portalConfig = await kentikPortalConfigFromEnv(deps.env, deps.store);
      requireKentikPortalAuth(portalConfig);
      return deps.openPortal(portalConfig);
    },
  });
};

export const seedDemoData = async ({ catalogOut, flowsOut, count }: { catalogOut: string; flowsOut: string; count?: string }, deps: KentikDependencies) => {
  const config = await kentikPortalConfigFromEnv(deps.env, deps.store);
  requireKentikPortalAuth(config);

  const client = deps.openPortal(config);
  await client.login();
  const rawCatalog = await client.fetchDemoCatalog();
  const catalog = sanitizeKentikDemoCatalog(rawCatalog);
  const topXData = buildSeededTopXData(catalog, { count });

  await deps.store.writeJson(catalogOut, catalog);
  await deps.store.writeJson(flowsOut, topXData);

  return {
    catalogOut,
    flowsOut,
    dashboards: catalog.dashboards.length,
    savedViews: catalog.savedViews.length,
    seededRows: topXData.results[0].data.length,
  };
};

const positiveInteger = (value: string, label: string): number => {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${label} must be a positive integer.`);
  }
  return parsed;
};
