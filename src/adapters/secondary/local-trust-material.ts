// Trust material read from local files only. A location that looks like a URL is still a file path.
import { readFile } from "node:fs/promises";
import type { TrustMaterial } from "../../ports/trust-material.ts";

export const localTrustMaterial = (): TrustMaterial => ({
  readPublicKey: (filePath) => readFile(filePath, "utf8"),
  readSignature: (filePath) => readFile(filePath),
  readApproval: async (filePath) => JSON.parse(await readFile(filePath, "utf8")),
});
