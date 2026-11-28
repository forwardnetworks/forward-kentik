#!/usr/bin/env node

import { runDataConnectorCli } from "../src/adapters/primary/data-connector-cli.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";

await runDataConnectorCli({ store: fileStore() });
