#!/usr/bin/env node

import { runAcceptanceBundleCli } from "../src/adapters/primary/acceptance-cli.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { nodeRuntime } from "../src/adapters/secondary/node-runtime.ts";

await runAcceptanceBundleCli({ store: fileStore(), runtime: nodeRuntime() });
