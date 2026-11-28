#!/usr/bin/env node

import path from "node:path";
import { runActionPinsCli } from "../src/adapters/primary/repository-cli.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";

const root = path.resolve(import.meta.dirname, "..");

await runActionPinsCli({ store: fileStore(), root });
