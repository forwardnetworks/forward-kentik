// The starting location map built from Forward devices.
import type { ObservedFlow } from "./flow.ts";

export interface ForwardDevice {
  name?: string;
  displayName?: string;
  deviceName?: string;
  [key: string]: unknown;
}

export interface LocationMapTemplate {
  version: string;
  reviewRequired: boolean;
  note: string;
  src: Record<string, { type: string; value: string }>;
  dst: Record<string, { type: string; value: string }>;
}

export const buildLocationMapTemplate = ({ flows, devices }: { flows: ObservedFlow[]; devices: ForwardDevice[] }): LocationMapTemplate => {
  const siteKeys = uniqueSites(flows);
  const deviceNames = devices.map(deviceName).filter((name): name is string => Boolean(name));
  if (deviceNames.length === 0) {
    throw new Error("No Forward devices were returned for the target network.");
  }

  const assignments = new Map<string, string>();
  siteKeys.forEach((site, index) => {
    assignments.set(site, chooseDeviceForSite(site, deviceNames, index));
  });

  return {
    version: "forward-kentik-location-map/v0.1",
    reviewRequired: true,
    note: "Generated from Forward device inventory. Review before import or apply.",
    src: Object.fromEntries(siteKeys.map((site) => [site, deviceFilter(assignments.get(site) as string)])),
    dst: Object.fromEntries(siteKeys.map((site) => [site, deviceFilter(assignments.get(site) as string)])),
  };
};

export const uniqueSites = (flows: ObservedFlow[]): string[] =>
  [
    ...new Set(
      flows
        .flatMap((flow) => [flow.srcSite, flow.dstSite])
        .filter((site): site is string => typeof site === "string" && Boolean(site.trim())),
    ),
  ].sort();

const chooseDeviceForSite = (site: string, deviceNames: string[], index: number): string => {
  const siteTokens = String(site)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2);
  const match = deviceNames.find((name) => {
    const lower = name.toLowerCase();
    return siteTokens.some((token) => lower.includes(token));
  });
  return match || deviceNames[index % deviceNames.length];
};

const deviceFilter = (value: string) => ({ type: "DeviceFilter", value });

const deviceName = (device: ForwardDevice | null | undefined): string | undefined => device?.name || device?.displayName || device?.deviceName;
