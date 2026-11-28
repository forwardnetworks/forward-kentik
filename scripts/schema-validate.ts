#!/usr/bin/env node

import { runSchemaValidateCli } from "../src/adapters/primary/schema-cli.ts";
import { ajvSchemaChecker } from "../src/adapters/secondary/ajv-schema.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";

await runSchemaValidateCli({ store: fileStore(), schemas: ajvSchemaChecker() });
