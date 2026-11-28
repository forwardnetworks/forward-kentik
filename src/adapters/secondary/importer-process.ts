// Runs the importer as a child process, the way the dashboard server starts a dry run or an apply.
import { spawn } from "node:child_process";
import path from "node:path";
import type { ImportRunner } from "../../ports/import-runner.ts";

export const importerProcess = ({ root, env = process.env }: { root: string; env?: NodeJS.ProcessEnv }): ImportRunner => ({
  run: ({ dist, apply }) =>
    new Promise((resolve, reject) => {
      const reportPath = path.join(dist, apply ? "forward-import-apply-report.json" : "forward-import-dry-run-report.json");
      const args = [
        "scripts/forward-import-package.ts",
        "--checks",
        path.join(dist, "forward-intent-checks.json"),
        "--manifest",
        path.join(dist, "forward-kentik-manifest.json"),
        "--report",
        reportPath,
      ];
      if (apply) {
        args.push("--apply");
      }
      const child = spawn(process.execPath, args, {
        cwd: root,
        env,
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
        if (code !== 0) {
          reject(new Error(stderr || stdout || `forward import failed with ${code}`));
          return;
        }
        try {
          resolve(JSON.parse(stdout));
        } catch (error) {
          reject(new Error(`forward import returned invalid JSON: ${(error as Error).message}`));
        }
      });
    }),
});
