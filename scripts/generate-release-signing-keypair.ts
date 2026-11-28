#!/usr/bin/env node

import { runKeyPairCli } from "../src/adapters/primary/keypair-cli.ts";
import { cryptoSigner } from "../src/adapters/secondary/crypto-signature.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";

await runKeyPairCli({ store: fileStore(), signer: cryptoSigner() });
