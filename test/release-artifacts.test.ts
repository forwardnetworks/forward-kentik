import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { childProcessRunner } from "../src/adapters/secondary/child-process.ts";
import { cryptoSigner } from "../src/adapters/secondary/crypto-signature.ts";
import { fileStore } from "../src/adapters/secondary/file-store.ts";
import { nodeRuntime } from "../src/adapters/secondary/node-runtime.ts";
import { packageSignatureMaterial } from "../src/domain/intent-package.ts";
import { formatChecksumLines } from "../src/domain/release.ts";
import { packageReleaseArtifacts, releaseArchiveName, sha256File, writeChecksumManifest } from "../src/usecases/release.ts";

const store = fileStore();
const root = path.resolve(import.meta.dirname, "..");
const signer = cryptoSigner();
const generateReleaseSigningKeyPair = signer.generateKeyPair;
const signText = signer.sign;
const verifyTextSignature = signer.verify;

test("formats checksum manifests deterministically", () => {
  assert.equal(
    formatChecksumLines([
      { name: "b.tgz", sha256: "b".repeat(64) },
      { name: "a.json", sha256: "a".repeat(64) },
    ]),
    `${"a".repeat(64)}  a.json\n${"b".repeat(64)}  b.tgz\n`,
  );
});

test("writes release checksums for artifact files", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "forward-kentik-release-test-"));
  const artifact = path.join(directory, "artifact.txt");
  const outPath = path.join(directory, "SHA256SUMS");
  await writeFile(artifact, "release artifact\n", "utf8");

  const result = await writeChecksumManifest({ files: [artifact], outPath }, store);
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].sha256, await sha256File(artifact, store));
  assert.match(await readFile(outPath, "utf8"), /artifact\.txt/);
});

test("builds release archive names from package metadata", () => {
  assert.equal(releaseArchiveName({ name: "forward-kentik", version: "0.1.0" }), "forward-kentik-0.1.0.tgz");
});

test("packages a checksummed CycloneDX SBOM with the source archive", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "forward-kentik-package-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const result = await packageReleaseArtifacts({ outDir: directory }, { store, processes: childProcessRunner(), runtime: nodeRuntime(), root });
  const sbom = JSON.parse(await readFile(result.sbom, "utf8"));
  const checksums = await readFile(result.checksums as string, "utf8");
  const manifest = JSON.parse(await readFile(result.manifest, "utf8"));

  assert.equal(sbom.bomFormat, "CycloneDX");
  assert.equal(sbom.metadata.component.name, "forward-kentik");
  assert.match(checksums, /forward-kentik-sbom\.cdx\.json/u);
  assert.equal(manifest.artifacts.sbom, "forward-kentik-sbom.cdx.json");
});

test("signs and verifies release checksum text", () => {
  const keys = generateReleaseSigningKeyPair();
  const text = `${"a".repeat(64)}  artifact.tgz\n`;
  const signature = signText({ privateKeyPem: keys.privateKeyPem, text });
  assert.equal(verifyTextSignature({ publicKeyPem: keys.publicKeyPem, signature, text }), true);
  assert.equal(verifyTextSignature({ publicKeyPem: keys.publicKeyPem, signature, text: `${text}changed` }), false);
});

test("builds exact package signature material", () => {
  assert.equal(packageSignatureMaterial({ manifestText: "manifest\n", checksText: "checks\n" }), "manifest\n\nchecks\n");
});
