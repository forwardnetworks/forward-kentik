// The Forward API the importer and the location map template use.
import type { IntentCheck } from "../domain/intent-package.ts";
import type { ForwardDevice } from "../domain/location-template.ts";

export type { ForwardDevice, IntentCheck };

export interface Snapshot {
  id: string;
  [key: string]: unknown;
}

export interface HostLookup {
  hosts?: unknown;
  [key: string]: unknown;
}

export interface ForwardApi {
  // The latest processed snapshot of a network.
  latestProcessedSnapshot(networkId: string): Promise<Snapshot>;
  // The Existential checks of a snapshot.
  listChecks(snapshotId: string): Promise<IntentCheck[]>;
  // Create checks in one bulk request.
  createChecks(snapshotId: string, checks: IntentCheck[]): Promise<unknown>;
  deleteCheck(snapshotId: string, checkId: string): Promise<unknown>;
  lookupHost(networkId: string, specifier: string): Promise<HostLookup | null>;
  // The devices of a network, as Forward returns them (a list, or an object holding one).
  listDevices(networkId: string): Promise<unknown>;
}

// The read-only part the location map template needs.
export type ForwardInventory = Pick<ForwardApi, "listDevices">;

export interface ForwardConnection {
  baseUrl: string;
  user: string;
  password: string;
  maxRetries: number;
  timeoutMs: number;
}

// Opens the Forward API with the given connection settings.
export type ConnectForward = (connection: ForwardConnection) => ForwardApi;
