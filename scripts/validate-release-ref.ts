#!/usr/bin/env node

import path from "node:path";
import { runReleaseRefCli } from "../src/adapters/primary/release-ref-cli.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { processEnvironment } from "../src/adapters/secondary/process-environment.ts";

const root = path.resolve(import.meta.dirname, "..");

await runReleaseRefCli({ store: fileStore(), env: processEnvironment(), root });
