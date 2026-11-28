#!/usr/bin/env node

import path from "node:path";
import { runServeDashboardCli } from "../src/adapters/primary/dashboard-server.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { importerProcess } from "../src/adapters/secondary/importer-process.ts";
import { nodeRuntime } from "../src/adapters/secondary/node-runtime.ts";

const root = path.resolve(import.meta.dirname, "..");

await runServeDashboardCli({ importer: importerProcess({ root }), store: fileStore(), runtime: nodeRuntime() });
