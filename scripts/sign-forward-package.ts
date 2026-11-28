#!/usr/bin/env node

import { runSignPackageCli } from "../src/adapters/primary/sign-package-cli.ts";
import { cryptoSigner } from "../src/adapters/secondary/crypto-signature.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { processEnvironment } from "../src/adapters/secondary/process-environment.ts";

await runSignPackageCli({ store: fileStore(), signer: cryptoSigner(), env: processEnvironment() });
