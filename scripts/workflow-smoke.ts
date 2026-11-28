#!/usr/bin/env node

import path from "node:path";
import { runWorkflowSmokeCli } from "../src/adapters/primary/workflow-smoke.ts";
import { childProcessRunner } from "../src/adapters/secondary/child-process.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";

const root = path.resolve(import.meta.dirname, "..");

await runWorkflowSmokeCli({ store: fileStore(), processes: childProcessRunner(), root });
