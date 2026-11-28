#!/usr/bin/env node

import { runBuildDashboardCli } from "../src/adapters/primary/dashboard-cli.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { nodeRuntime } from "../src/adapters/secondary/node-runtime.ts";

await runBuildDashboardCli({ store: fileStore(), runtime: nodeRuntime() });
