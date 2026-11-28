// Child processes, with their output collected.
import { spawn } from "node:child_process";
import type { ProcessResult, ProcessRunner } from "../../ports/process-runner.ts";

export const childProcessRunner = (): ProcessRunner => ({
  run: (command, args, { cwd, env }) =>
    new Promise<ProcessResult>((resolve, reject) => {
      const child = spawn(command, args, {
        cwd,
        ...(env ? { env: { ...process.env, ...env } } : {}),
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk) => {
        stdout += chunk;
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk;
      });
      child.on("error", reject);
      child.on("close", (code) => {
        resolve({ code, stdout, stderr });
      });
    }),
});
