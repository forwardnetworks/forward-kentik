// The generated checks and manifest against the committed JSON schemas.
import { sha256Hex } from "../domain/intent-package.ts";
import type { ArtifactStore } from "../ports/artifact-store.ts";
import type { SchemaChecker, SchemaError } from "../ports/schema-checker.ts";

const formatErrors = (errors: SchemaError[] | null | undefined = []): string =>
  (errors || []).map((error) => `${error.instancePath || "/"} ${error.message}`).join("\n");

const readJsonWithText = async (store: ArtifactStore, filePath: string): Promise<{ value: any; text: string }> => {
  const text = await store.readText(filePath);
  return { value: JSON.parse(text), text };
};

export const validateArtifactSchemas = async (
  { checksPath, manifestPath }: { checksPath: string; manifestPath: string },
  { store, schemas }: { store: ArtifactStore; schemas: SchemaChecker },
) => {
  const validateManifest = schemas.compile(await store.readJson("schemas/forward-package-manifest.schema.json"));
  const validateChecks = schemas.compile(await store.readJson("schemas/forward-intent-checks.schema.json"));

  const checks = await readJsonWithText(store, checksPath);
  const manifest = await readJsonWithText(store, manifestPath);

  const failures: string[] = [];
  if (!validateChecks(checks.value)) {
    failures.push(`Invalid ${checksPath}:\n${formatErrors(validateChecks.errors)}`);
  }
  if (!validateManifest(manifest.value)) {
    failures.push(`Invalid ${manifestPath}:\n${formatErrors(validateManifest.errors)}`);
  }
  if (manifest.value.intentChecks?.count !== checks.value.length) {
    failures.push("manifest intentChecks.count does not match checks length");
  }
  if (manifest.value.integrity?.intentChecksSha256 !== sha256Hex(checks.text)) {
    failures.push("manifest integrity.intentChecksSha256 does not match checks file bytes");
  }

  if (failures.length > 0) {
    throw new Error(failures.join("\n"));
  }

  return {
    status: "valid",
    checks: checksPath,
    manifest: manifestPath,
    count: checks.value.length,
    checksSha256: sha256Hex(checks.text),
  };
};
