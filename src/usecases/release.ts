// Release tooling: checksums, signatures, key pairs, the release archive and the release ref check.
import path from "node:path";
import { packageSignatureMaterial } from "../domain/intent-package.ts";
import {
  checkReleaseRef,
  formatChecksumLines,
  isChecksumCandidate,
  releaseArchiveName,
  releaseManifest,
  RELEASE_PATHS,
  sha256Bytes,
  type ChecksumEntry,
} from "../domain/release.ts";
import type { ArtifactStore } from "../ports/artifact-store.ts";
import type { ProcessRunner } from "../ports/process-runner.ts";
import type { Runtime } from "../ports/runtime.ts";
import type { Signer } from "../ports/signature.ts";

export { releaseArchiveName };

export const sha256File = async (filePath: string, store: ArtifactStore): Promise<string> => sha256Bytes(await store.readBytes(filePath));

const discoverChecksumFiles = async (directory: string, store: ArtifactStore): Promise<string[]> => {
  const entries = await store.listDirectory(directory);
  const files: string[] = [];
  for (const entry of entries) {
    if (!isChecksumCandidate(entry.name)) {
      continue;
    }
    const filePath = path.join(directory, entry.name);
    if (await store.isFile(filePath)) {
      files.push(filePath);
    }
  }
  return files.sort();
};

export const writeChecksumManifest = async ({ files, outPath }: { files: string[]; outPath: string }, store: ArtifactStore) => {
  const outDir = path.dirname(outPath);
  const entries: ChecksumEntry[] = [];
  for (const filePath of files) {
    entries.push({
      name: path.relative(outDir, filePath),
      sha256: await sha256File(filePath, store),
    });
  }
  const text = formatChecksumLines(entries);
  await store.makeDirectory(outDir);
  await store.writeText(outPath, text);
  return { outPath, entries, text };
};

export const writeReleaseChecksums = async ({ files, dir, outPath }: { files: string[]; dir?: string; outPath: string }, store: ArtifactStore) => {
  const selected = files.length > 0 ? files : await discoverChecksumFiles(dir || path.dirname(outPath), store);
  if (selected.length === 0) {
    throw new Error("No release artifacts found for checksum generation.");
  }
  const result = await writeChecksumManifest({ files: selected, outPath }, store);
  return { out: result.outPath, files: result.entries.map((entry) => entry.name) };
};

export interface SigningRequest {
  privateKeyPath?: string;
  // The private key PEM from the environment, used when no key file is named.
  privateKeyFromEnvironment?: string;
  environmentVariable: string;
}

const readPrivateKey = async (request: SigningRequest, store: ArtifactStore): Promise<string> => {
  if (request.privateKeyPath) {
    return store.readText(request.privateKeyPath);
  }
  if (request.privateKeyFromEnvironment) {
    return request.privateKeyFromEnvironment;
  }
  throw new Error(`Missing --private-key or ${request.environmentVariable}.`);
};

export const signReleaseChecksums = async (
  request: SigningRequest & { verify: boolean; checksumsPath: string; signaturePath: string; publicKeyPath?: string; publicKeyOut?: string },
  { store, signer }: { store: ArtifactStore; signer: Signer },
) => {
  const { checksumsPath, signaturePath } = request;
  const checksumsText = await store.readText(checksumsPath);

  if (request.verify) {
    if (!request.publicKeyPath) {
      throw new Error("Missing --public-key for verification.");
    }
    const publicKeyPem = await store.readText(request.publicKeyPath);
    const signature = await store.readBytes(signaturePath);
    if (!signer.verify({ publicKeyPem, signature, text: checksumsText })) {
      throw new Error("Signature verification failed.");
    }
    return { status: "verified", checksums: checksumsPath, signature: signaturePath };
  }

  const privateKeyPem = await readPrivateKey(request, store);
  const signature = signer.sign({ privateKeyPem, text: checksumsText });
  await store.writeBytes(signaturePath, signature);
  if (request.publicKeyOut) {
    await store.writeText(request.publicKeyOut, signer.publicKeyFromPrivate(privateKeyPem));
  }
  return { status: "signed", checksums: checksumsPath, signature: signaturePath };
};

export const signForwardPackage = async (
  request: SigningRequest & { verify: boolean; checksPath: string; manifestPath: string; signaturePath: string; publicKeyPath?: string },
  { store, signer }: { store: ArtifactStore; signer: Signer },
) => {
  const { checksPath, manifestPath, signaturePath } = request;
  const checksText = await store.readText(checksPath);
  const manifestText = await store.readText(manifestPath);
  const text = packageSignatureMaterial({ checksText, manifestText });

  if (request.verify) {
    if (!request.publicKeyPath) {
      throw new Error("Missing --public-key for verification.");
    }
    const publicKeyPem = await store.readText(request.publicKeyPath);
    const signature = await store.readBytes(signaturePath);
    if (!signer.verify({ publicKeyPem, signature, text })) {
      throw new Error("Package signature verification failed.");
    }
    return { status: "verified", checks: checksPath, manifest: manifestPath, signature: signaturePath };
  }

  const privateKeyPem = await readPrivateKey(request, store);
  await store.writeBytes(signaturePath, signer.sign({ privateKeyPem, text }));
  return { status: "signed", checks: checksPath, manifest: manifestPath, signature: signaturePath };
};

export const writeReleaseSigningKeyPair = async (outputDir: string | undefined, { store, signer }: { store: ArtifactStore; signer: Signer }) => {
  if (!outputDir) {
    throw new Error("Missing --output-dir.");
  }
  const keys = signer.generateKeyPair();
  await store.makeDirectory(outputDir, { mode: 0o700 });
  const privateKeyPath = path.join(outputDir, "release-ed25519-private.pem");
  const publicKeyPath = path.join(outputDir, "release-ed25519-public.pem");
  await store.writeBytes(privateKeyPath, Buffer.from(keys.privateKeyPem, "utf8"), { mode: 0o600 });
  await store.writeBytes(publicKeyPath, Buffer.from(keys.publicKeyPem, "utf8"), { mode: 0o644 });
  return { privateKey: privateKeyPath, publicKey: publicKeyPath };
};

const runOrFail = async (processes: ProcessRunner, command: string, args: string[], cwd: string): Promise<{ stdout: string; stderr: string }> => {
  const result = await processes.run(command, args, { cwd });
  if (result.code !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed with ${result.code}:\n${result.stderr || result.stdout}`);
  }
  return { stdout: result.stdout, stderr: result.stderr };
};

export const packageReleaseArtifacts = async (
  { outDir = "dist/release", writeChecksums = true }: { outDir?: string; writeChecksums?: boolean },
  { store, processes, runtime, root }: { store: ArtifactStore; processes: ProcessRunner; runtime: Runtime; root: string },
) => {
  const metadata = await store.readJson(path.join(root, "package.json"));
  const resolvedOutDir = path.resolve(root, outDir);
  await store.makeDirectory(resolvedOutDir);

  const archivePath = path.join(resolvedOutDir, releaseArchiveName(metadata));
  await runOrFail(processes, "tar", ["-czf", archivePath, "--exclude", "docs/assets/screenshots/*.tmp", ...RELEASE_PATHS], root);

  const sbomPath = path.join(resolvedOutDir, "forward-kentik-sbom.cdx.json");
  const { stdout: sbomText } = await runOrFail(processes, "npm", ["sbom", "--sbom-format=cyclonedx"], root);
  const sbom = JSON.parse(sbomText);
  sbom.metadata.component.name = metadata.name;
  await store.writeText(sbomPath, `${JSON.stringify(sbom, null, 2)}\n`);

  const manifest = releaseManifest({
    metadata,
    archive: path.basename(archivePath),
    sbom: path.basename(sbomPath),
    generatedAt: runtime.now().toISOString(),
  });
  const releaseManifestPath = path.join(resolvedOutDir, "forward-kentik-release-manifest.json");
  await store.writeText(releaseManifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  let checksums: { outPath: string } | null = null;
  if (writeChecksums) {
    checksums = await writeChecksumManifest(
      {
        files: [archivePath, releaseManifestPath, sbomPath],
        outPath: path.join(resolvedOutDir, "SHA256SUMS"),
      },
      store,
    );
  }

  return {
    archive: archivePath,
    checksums: checksums?.outPath || null,
    manifest: releaseManifestPath,
    sbom: sbomPath,
  };
};

export const validateReleaseRef = async ({ releaseName, root }: { releaseName: string | undefined; root: string }, store: ArtifactStore): Promise<string> => {
  if (!releaseName) {
    throw new Error("Release name is required through --release-name or GITHUB_REF_NAME.");
  }
  const packageJson = await store.readJson(path.join(root, "package.json"));
  const packageLock = await store.readJson(path.join(root, "package-lock.json"));
  return checkReleaseRef({ releaseName, packageJson, packageLock });
};
