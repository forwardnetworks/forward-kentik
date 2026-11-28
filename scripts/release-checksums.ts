#!/usr/bin/env node

import { runReleaseChecksumsCli } from "../src/adapters/primary/release-checksums-cli.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";

await runReleaseChecksumsCli({ store: fileStore() });
