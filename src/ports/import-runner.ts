// The dry run or apply that the dashboard server starts.
export interface ImportRunner {
  run(request: { dist: string; apply: boolean }): Promise<unknown>;
}
