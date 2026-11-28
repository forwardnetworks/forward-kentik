#!/usr/bin/env node

import { runSeedDemoCli } from "../src/adapters/primary/seed-demo-cli.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { kentikQueryClient } from "../src/adapters/secondary/kentik-http.ts";
import { kentikPortalClient } from "../src/adapters/secondary/kentik-portal-http.ts";
import { processEnvironment } from "../src/adapters/secondary/process-environment.ts";

await runSeedDemoCli({ env: processEnvironment(), store: fileStore(), openQuery: kentikQueryClient, openPortal: kentikPortalClient });
