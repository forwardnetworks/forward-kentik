// The Kentik Query API.
export interface KentikQuery {
  readonly apiUrl?: string;
  listDevices(): Promise<Record<string, any>[]>;
  queryTopXData(query: unknown): Promise<unknown>;
}

export interface KentikQueryConnection {
  apiUrl: string;
  email: string;
  token: string | undefined;
}
