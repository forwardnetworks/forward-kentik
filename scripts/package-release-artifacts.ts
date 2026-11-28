#!/usr/bin/env node

import path from "node:path";
import { runReleasePackageCli } from "../src/adapters/primary/release-package-cli.ts";
import { childProcessRunner } from "../src/adapters/secondary/child-process.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { nodeRuntime } from "../src/adapters/secondary/node-runtime.ts";

const root = path.resolve(import.meta.dirname, "..");

await runReleasePackageCli({ store: fileStore(), processes: childProcessRunner(), runtime: nodeRuntime(), root });
