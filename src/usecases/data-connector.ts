// The optional Forward Data Connector configuration file.
import { buildForwardDataConnectorConfig } from "../domain/data-connector.ts";
import type { ArtifactStore } from "../ports/artifact-store.ts";

export const writeDataConnectorConfig = async (
  { packageUrl, name, collect, out }: { packageUrl?: string; name?: string; collect: boolean; out: string },
  store: ArtifactStore,
) => {
  if (!packageUrl) {
    throw new Error("--package-url is required");
  }
  const config = buildForwardDataConnectorConfig({ baseUrl: packageUrl, name, collect });
  await store.writeJson(out, config);
  return { out, name: config.name, endpoints: config.endpoints.length };
};
