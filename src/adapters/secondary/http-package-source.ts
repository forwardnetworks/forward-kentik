// The importer's package: a local file, or JSON fetched from a package URL without credentials.
import { readFile } from "node:fs/promises";
import type { PackageArtifact, PackageSource } from "../../ports/package-source.ts";

// The package fetch keeps its own timeout; --timeout-ms applies to Forward requests only.
const PACKAGE_FETCH_TIMEOUT_MS = 30_000;

export const httpPackageSource = (): PackageSource => ({
  readLocal: async (filePath): Promise<PackageArtifact> => {
    const text = await readFile(filePath, "utf8");
    return { value: JSON.parse(text), text };
  },
  fetchUrl: async (url, label): Promise<PackageArtifact> => {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(PACKAGE_FETCH_TIMEOUT_MS),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`${label} fetch failed with ${response.status}: ${text.slice(0, 500)}`);
    }
    try {
      return { value: JSON.parse(text), text };
    } catch (error) {
      throw new Error(`${label} did not contain valid JSON: ${(error as Error).message}`, { cause: error });
    }
  },
});
