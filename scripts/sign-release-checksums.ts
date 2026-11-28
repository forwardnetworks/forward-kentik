#!/usr/bin/env node

import { runSignChecksumsCli } from "../src/adapters/primary/sign-checksums-cli.ts";
import { cryptoSigner } from "../src/adapters/secondary/crypto-signature.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { processEnvironment } from "../src/adapters/secondary/process-environment.ts";

await runSignChecksumsCli({ store: fileStore(), signer: cryptoSigner(), env: processEnvironment() });
