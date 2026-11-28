// The Kentik portal: sign-in and catalog reads.
import type { RawDemoCatalog } from "../domain/demo-seed.ts";

export type { RawDemoCatalog };

export interface KentikPortal {
  login(): Promise<unknown>;
  fetchDemoCatalog(): Promise<RawDemoCatalog>;
}

export interface KentikPortalConnection {
  portalUrl: string;
  email: string;
  password: string;
}
