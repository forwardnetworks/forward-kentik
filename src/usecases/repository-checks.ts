// Repository validation (required files, screenshots, the agent map, secrets) and GitHub Action pins.
import path from "node:path";
import {
  AGENT_MAP_MAX_LINES,
  AGENT_MAP_TARGETS,
  isScannedTextFile,
  isWorkflowFile,
  localImageTarget,
  markdownImageTargets,
  MIN_SCREENSHOT_BYTES,
  PATTERN_FILE,
  REQUIRED_FILES,
  REQUIRED_SCREENSHOTS,
  secretPatterns,
  SKIPPED_DIRECTORIES,
  validateWorkflowActionPins,
} from "../domain/repository-rules.ts";
import type { ArtifactStore } from "../ports/artifact-store.ts";

// Every failure, in the order the checks find them. The store reads paths relative to the repository root.
export const validateRepository = async ({ configuredPatterns }: { configuredPatterns: string }, store: ArtifactStore): Promise<string[]> => {
  const failures: string[] = [];
  const fail = (message: string): void => {
    failures.push(message);
  };

  for (const file of REQUIRED_FILES) {
    if (!(await store.exists(file))) {
      fail(`Missing required file: ${file}`);
    }
  }

  for (const screenshot of REQUIRED_SCREENSHOTS) {
    try {
      if ((await store.size(screenshot)) < MIN_SCREENSHOT_BYTES) {
        fail(`Screenshot is unexpectedly small: ${screenshot}`);
      }
    } catch {
      fail(`Missing required screenshot: ${screenshot}`);
    }
  }

  if (await store.exists("README.md")) {
    const readme = await store.readText("README.md");
    for (const screenshot of REQUIRED_SCREENSHOTS) {
      if (!readme.includes(`(${screenshot})`)) {
        fail(`README.md does not reference required screenshot: ${screenshot}`);
      }
    }

    for (const target of markdownImageTargets(readme)) {
      const localTarget = localImageTarget(target);
      if (localTarget !== null && !(await store.exists(localTarget))) {
        fail(`README.md image target does not exist: ${target}`);
      }
    }
  }

  if (await store.exists("AGENTS.md")) {
    const agentMap = await store.readText("AGENTS.md");
    const lineCount = agentMap.trimEnd().split("\n").length;
    if (lineCount > AGENT_MAP_MAX_LINES) {
      fail(`AGENTS.md should stay compact; found ${lineCount} lines`);
    }
    for (const target of AGENT_MAP_TARGETS) {
      if (!agentMap.includes(target)) {
        fail(`AGENTS.md does not point to ${target}`);
      }
    }
  }

  const patterns = secretPatterns(configuredPatterns);
  for (const file of await store.listTree("", SKIPPED_DIRECTORIES)) {
    if (!isScannedTextFile(path.basename(file)) || file === PATTERN_FILE) {
      continue;
    }
    const text = await store.readText(file);
    for (const pattern of patterns) {
      if (pattern.regex.test(text)) {
        fail(`${pattern.name} found in ${file}`);
      }
    }
  }

  return failures;
};

export const validateWorkflowDirectory = async (workflowDirectory: string, { store, root }: { store: ArtifactStore; root: string }): Promise<string[]> => {
  const failures: string[] = [];
  const entries = await store.listDirectory(workflowDirectory);

  for (const entry of entries) {
    if (entry.kind !== "file" || !isWorkflowFile(entry.name)) continue;
    const workflowPath = path.join(workflowDirectory, entry.name);
    const source = await store.readText(workflowPath);
    failures.push(
      ...validateWorkflowActionPins({
        workflowPath: path.relative(root, workflowPath),
        source,
      }),
    );
  }

  return failures;
};
