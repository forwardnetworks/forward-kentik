// The packaging and package manager commands release tooling runs, and the smoke runs' child processes.
export interface ProcessResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export interface ProcessRunner {
  run(command: string, args: string[], options: { cwd: string; env?: Record<string, string | undefined> }): Promise<ProcessResult>;
}
