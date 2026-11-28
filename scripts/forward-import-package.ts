#!/usr/bin/env node

import { runImporterCli } from "../src/adapters/primary/import-cli.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { connectForward } from "../src/adapters/secondary/forward-http.ts";
import { httpPackageSource } from "../src/adapters/secondary/http-package-source.ts";
import { localTrustMaterial } from "../src/adapters/secondary/local-trust-material.ts";
import { nodeRuntime } from "../src/adapters/secondary/node-runtime.ts";
import { processEnvironment } from "../src/adapters/secondary/process-environment.ts";

await runImporterCli({
  packages: httpPackageSource(),
  trust: localTrustMaterial(),
  store: fileStore(),
  env: processEnvironment(),
  runtime: nodeRuntime(),
  connectForward,
});
