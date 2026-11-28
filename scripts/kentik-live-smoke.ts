#!/usr/bin/env node

import { runKentikLiveSmokeCli } from "../src/adapters/primary/kentik-live-smoke-cli.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { kentikQueryClient } from "../src/adapters/secondary/kentik-http.ts";
import { kentikPortalClient } from "../src/adapters/secondary/kentik-portal-http.ts";
import { processEnvironment } from "../src/adapters/secondary/process-environment.ts";

await runKentikLiveSmokeCli({ env: processEnvironment(), store: fileStore(), openQuery: kentikQueryClient, openPortal: kentikPortalClient });
