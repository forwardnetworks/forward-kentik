#!/usr/bin/env node

import { runKentikExportCli } from "../src/adapters/primary/kentik-export-cli.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { nodeRuntime } from "../src/adapters/secondary/node-runtime.ts";

await runKentikExportCli({ store: fileStore(), runtime: nodeRuntime() });
