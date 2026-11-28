// The clock, delays and run IDs.
export interface Runtime {
  now(): Date;
  delay(ms: number): Promise<void>;
  runId(): string;
}
