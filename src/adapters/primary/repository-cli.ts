// The repository checks: required files, screenshots, the agent map, secrets, and Action pins.
import path from "node:path";
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import type { Environment } from "../../ports/environment.ts";
import { validateRepository, validateWorkflowDirectory } from "../../usecases/repository-checks.ts";

// The store reads paths relative to the repository root.
export const runValidateRepoCli = async ({ store, env }: { store: ArtifactStore; env: Environment }): Promise<void> => {
  const failures = await validateRepository({ configuredPatterns: env.get("FORWARD_SENSITIVE_PATTERNS") || "" }, store);
  if (failures.length > 0) {
    for (const failure of failures) {
      process.stderr.write(`- ${failure}\n`);
    }
    process.exitCode = 1;
  } else {
    process.stdout.write("Repository validation passed.\n");
  }
};

export const runActionPinsCli = async ({ store, root }: { store: ArtifactStore; root: string }): Promise<void> => {
  const failures = await validateWorkflowDirectory(path.join(root, ".github", "workflows"), { store, root });
  if (failures.length > 0) {
    process.stderr.write("GitHub Action pin validation failed:\n");
    for (const failure of failures) process.stderr.write(`- ${failure}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write("GitHub Actions use immutable commit pins.\n");
};
