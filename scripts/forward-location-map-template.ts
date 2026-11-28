#!/usr/bin/env node

import { runLocationTemplateCli } from "../src/adapters/primary/location-template-cli.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { forwardInventory } from "../src/adapters/secondary/forward-http.ts";
import { processEnvironment } from "../src/adapters/secondary/process-environment.ts";

await runLocationTemplateCli({ store: fileStore(), env: processEnvironment(), openInventory: forwardInventory });
