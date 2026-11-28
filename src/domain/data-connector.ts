// The Forward Data Connector configuration.
export interface DataConnectorOptions {
  baseUrl?: string;
  name?: string;
  collect?: boolean;
}

export interface DataConnectorConfig {
  name: string;
  baseUrl: string;
  collect: boolean;
  extraHeaders: Record<string, string>;
  endpoints: { name: string; path: string }[];
}

export const buildForwardDataConnectorConfig = ({
  baseUrl,
  name = "forward-kentik-observed-flows",
  collect = false,
}: DataConnectorOptions = {}): DataConnectorConfig => {
  if (!baseUrl) {
    throw new Error("baseUrl is required");
  }
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");
  return {
    name,
    baseUrl: normalizedBaseUrl,
    collect,
    extraHeaders: {
      Accept: "application/json",
    },
    endpoints: [
      {
        name: "observed-flows",
        path: "/observed-flows.json",
      },
      {
        name: "forward-kentik-report",
        path: "/forward-kentik-report.json",
      },
      {
        name: "forward-kentik-manifest",
        path: "/forward-kentik-manifest.json",
      },
    ],
  };
};
