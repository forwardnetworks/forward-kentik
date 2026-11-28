#!/usr/bin/env node

import path from "node:path";
import { runValidateRepoCli } from "../src/adapters/primary/repository-cli.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { processEnvironment } from "../src/adapters/secondary/process-environment.ts";

const root = path.resolve(import.meta.dirname, "..");

await runValidateRepoCli({ store: fileStore(root), env: processEnvironment() });
