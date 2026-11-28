#!/usr/bin/env node

import { runScreenshotsCli } from "../src/adapters/primary/screenshots-cli.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";

await runScreenshotsCli({ store: fileStore() });
