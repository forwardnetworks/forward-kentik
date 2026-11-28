#!/usr/bin/env node

import path from "node:path";
import { runScaleSmokeCli } from "../src/adapters/primary/scale-smoke.ts";
import { childProcessRunner } from "../src/adapters/secondary/child-process.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { nodeRuntime } from "../src/adapters/secondary/node-runtime.ts";
import { processEnvironment } from "../src/adapters/secondary/process-environment.ts";

const root = path.resolve(import.meta.dirname, "..");

await runScaleSmokeCli({ store: fileStore(), processes: childProcessRunner(), runtime: nodeRuntime(), env: processEnvironment(), root });
