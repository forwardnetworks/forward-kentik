// Location map validation, resolution and statistics.
import type { ForwardLocation, ObservedFlow } from "./flow.ts";

type Endpoint = "from" | "to";
type LocationInput = Record<string, any>;

export interface LocationMap {
  from?: Record<string, LocationInput>;
  to?: Record<string, LocationInput>;
  src?: Record<string, LocationInput>;
  dst?: Record<string, LocationInput>;
  defaults?: Record<string, LocationInput | undefined>;
  rules?: LocationRule[];
  [key: string]: unknown;
}

interface LocationRule {
  match: Record<string, unknown>;
  from?: LocationInput;
  src?: LocationInput;
  to?: LocationInput;
  dst?: LocationInput;
}

interface ResolvedEndpoint {
  location: ForwardLocation;
  reason: string;
}

export interface LocationMappingStats {
  fromMapped: number;
  toMapped: number;
  bothMapped: number;
}

const ENDPOINT_ALIASES: Record<Endpoint, ["from", "src"] | ["to", "dst"]> = {
  from: ["from", "src"],
  to: ["to", "dst"],
};

const ENDPOINT_CANDIDATES: Record<Endpoint, [keyof ObservedFlow, string][]> = {
  from: [
    ["srcIp", "srcIp"],
    ["srcName", "srcName"],
    ["srcSite", "srcSite"],
    ["deviceName", "deviceName"],
  ],
  to: [
    ["dstIp", "dstIp"],
    ["dstName", "dstName"],
    ["dstSite", "dstSite"],
  ],
};

const ALLOWED_FORWARD_LOCATION_TYPES = new Set([
  "HostFilter",
  "DeviceFilter",
  "InterfaceFilter",
  "SubnetLocationFilter",
]);

export const applyLocationMap = (flows: ObservedFlow[], locationMap: LocationMap): ObservedFlow[] =>
  flows.map((flow) => resolveFlowLocations(flow, locationMap));

export const resolveFlowLocations = (flow: ObservedFlow, locationMap: LocationMap = {}): ObservedFlow => {
  validateLocationMap(locationMap);
  const from = resolveEndpointLocation("from", flow, locationMap);
  const to = resolveEndpointLocation("to", flow, locationMap);
  if (!from && !to) {
    return flow;
  }

  return {
    ...flow,
    forwardLocations: {
      ...(from ? { from: from.location } : {}),
      ...(to ? { to: to.location } : {}),
    },
    forwardLocationMapping: {
      ...(from ? { from: from.reason } : {}),
      ...(to ? { to: to.reason } : {}),
    },
  };
};

export const locationMappingStats = (flows: ObservedFlow[]): LocationMappingStats => {
  const stats = {
    fromMapped: 0,
    toMapped: 0,
    bothMapped: 0,
  };

  for (const flow of flows) {
    const fromMapped = Boolean(flow.forwardLocations?.from);
    const toMapped = Boolean(flow.forwardLocations?.to);
    if (fromMapped) stats.fromMapped += 1;
    if (toMapped) stats.toMapped += 1;
    if (fromMapped && toMapped) stats.bothMapped += 1;
  }

  return stats;
};

export const validateLocationMap = (locationMap: unknown): void => {
  if (!locationMap || typeof locationMap !== "object" || Array.isArray(locationMap)) {
    throw new Error("Location map must be a JSON object.");
  }
  const map = locationMap as LocationMap;

  for (const endpoint of ["from", "to"] as Endpoint[]) {
    for (const alias of ENDPOINT_ALIASES[endpoint]) {
      validateDirectMap(map[alias], alias);
    }
    const defaultLocation = map.defaults?.[endpoint] || map.defaults?.[ENDPOINT_ALIASES[endpoint][1]];
    if (defaultLocation) {
      normalizeLocation(defaultLocation, `defaults.${endpoint}`);
    }
  }

  if (map.rules !== undefined && !Array.isArray(map.rules)) {
    throw new Error("Location map rules must be an array.");
  }
  for (const [index, rule] of (map.rules || []).entries()) {
    if (!rule || typeof rule !== "object" || Array.isArray(rule)) {
      throw new Error(`Location map rule ${index} must be an object.`);
    }
    if (!rule.match || typeof rule.match !== "object" || Array.isArray(rule.match)) {
      throw new Error(`Location map rule ${index} must include a match object.`);
    }
    const fromLocation = rule.from || rule.src;
    const toLocation = rule.to || rule.dst;
    if (!fromLocation && !toLocation) {
      throw new Error(`Location map rule ${index} must include from/src or to/dst.`);
    }
    if (fromLocation) normalizeLocation(fromLocation, `rules[${index}].from`);
    if (toLocation) normalizeLocation(toLocation, `rules[${index}].to`);
  }
};

export const normalizeLocation = (location: unknown, label = "location"): ForwardLocation => {
  if (!location || typeof location !== "object" || Array.isArray(location)) {
    throw new Error(`${label} must be an object.`);
  }
  const input = location as LocationInput;
  if (!ALLOWED_FORWARD_LOCATION_TYPES.has(input.type)) {
    throw new Error(
      `${label}.type must be one of ${[...ALLOWED_FORWARD_LOCATION_TYPES].join(", ")}.`,
    );
  }

  const hasValue = typeof input.value === "string" && input.value.trim().length > 0;
  const hasValues = Array.isArray(input.values) && input.values.length > 0;
  if (hasValue === hasValues) {
    throw new Error(`${label} must include exactly one of value or values.`);
  }
  if (hasValues && !input.values.every((value: unknown) => typeof value === "string" && value.trim())) {
    throw new Error(`${label}.values must contain non-empty strings.`);
  }

  const optionalMetadata = Object.fromEntries(
    ["host", "device"]
      .filter((key) => typeof input[key] === "string" && input[key].trim())
      .map((key) => [key, input[key].trim()]),
  );
  return hasValue
    ? { type: input.type, value: input.value.trim(), ...optionalMetadata }
    : { type: input.type, values: [...new Set<string>(input.values.map((value: string) => value.trim()))], ...optionalMetadata };
};

const validateDirectMap = (map: unknown, label: string): void => {
  if (map === undefined) {
    return;
  }
  if (!map || typeof map !== "object" || Array.isArray(map)) {
    throw new Error(`Location map ${label} must be an object.`);
  }
  for (const [key, location] of Object.entries(map)) {
    if (!key.trim()) {
      throw new Error(`Location map ${label} contains an empty key.`);
    }
    normalizeLocation(location, `${label}.${key}`);
  }
};

const resolveEndpointLocation = (endpoint: Endpoint, flow: ObservedFlow, locationMap: LocationMap): ResolvedEndpoint | null => {
  const direct = resolveDirectEndpointLocation(endpoint, flow, locationMap);
  if (direct) {
    return direct;
  }

  const rule = resolveRuleEndpointLocation(endpoint, flow, locationMap);
  if (rule) {
    return rule;
  }

  const defaultLocation = locationMap.defaults?.[endpoint] || locationMap.defaults?.[ENDPOINT_ALIASES[endpoint][1]];
  if (defaultLocation) {
    return {
      location: normalizeLocation(defaultLocation, `defaults.${endpoint}`),
      reason: `default:${endpoint}`,
    };
  }

  return null;
};

const resolveDirectEndpointLocation = (endpoint: Endpoint, flow: ObservedFlow, locationMap: LocationMap): ResolvedEndpoint | null => {
  for (const alias of ENDPOINT_ALIASES[endpoint]) {
    const map = locationMap[alias];
    if (!map) {
      continue;
    }
    for (const [field, reasonField] of ENDPOINT_CANDIDATES[endpoint]) {
      const value = flow[field];
      if (value !== undefined && value !== null && map[String(value)]) {
        return {
          location: normalizeLocation(map[String(value)], `${alias}.${value}`),
          reason: `${alias}:${reasonField}=${value}`,
        };
      }
    }
  }
  return null;
};

const resolveRuleEndpointLocation = (endpoint: Endpoint, flow: ObservedFlow, locationMap: LocationMap): ResolvedEndpoint | null => {
  for (const [index, rule] of (locationMap.rules || []).entries()) {
    if (!matchesFlow(rule.match, flow)) {
      continue;
    }
    const location = endpoint === "from" ? rule.from || rule.src : rule.to || rule.dst;
    if (!location) {
      continue;
    }
    return {
      location: normalizeLocation(location, `rules[${index}].${endpoint}`),
      reason: `rule:${index}`,
    };
  }
  return null;
};

const matchesFlow = (match: Record<string, unknown>, flow: ObservedFlow): boolean =>
  Object.entries(match).every(([field, expected]) => {
    const actual = (flow as Record<string, unknown>)[field];
    if (Array.isArray(expected)) {
      return expected.map(String).includes(String(actual));
    }
    return String(actual) === String(expected);
  });
