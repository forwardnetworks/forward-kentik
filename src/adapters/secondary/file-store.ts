// Local files as the artifact store.
import { mkdir, mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ArtifactStore, DirectoryEntry } from "../../ports/artifact-store.ts";

// Paths are used as given, or joined to base when one is set.
export const fileStore = (base?: string): ArtifactStore => {
  const at = (filePath: string): string => (base ? path.join(base, filePath) : filePath);

  const listTree = async (directory: string, skipDirectories: Set<string>, prefix = ""): Promise<string[]> => {
    const entries = await readdir(at(path.join(directory, prefix)), { withFileTypes: true });
    const files: string[] = [];
    for (const entry of entries) {
      const relativePath = prefix ? path.join(prefix, entry.name) : entry.name;
      if (entry.isDirectory()) {
        if (!skipDirectories.has(entry.name)) {
          files.push(...(await listTree(directory, skipDirectories, relativePath)));
        }
        continue;
      }
      if (entry.isFile()) {
        files.push(relativePath);
      }
    }
    return files;
  };

  return {
    readJson: async (filePath) => JSON.parse(await readFile(at(filePath), "utf8")),
    readText: (filePath) => readFile(at(filePath), "utf8"),
    readBytes: (filePath) => readFile(at(filePath)),
    writeJson: async (filePath, value) => {
      await mkdir(path.dirname(at(filePath)), { recursive: true });
      await writeFile(at(filePath), `${JSON.stringify(value, null, 2)}\n`, "utf8");
    },
    writeText: (filePath, text) => writeFile(at(filePath), text, "utf8"),
    writeBytes: (filePath, bytes, options) =>
      options?.mode === undefined ? writeFile(at(filePath), bytes) : writeFile(at(filePath), bytes, { mode: options.mode }),
    makeDirectory: async (directory, options) => {
      await mkdir(at(directory), { recursive: true, ...(options?.mode === undefined ? {} : { mode: options.mode }) });
    },
    makeTemporaryDirectory: (prefix) => mkdtemp(path.join(os.tmpdir(), prefix)),
    exists: async (filePath) => {
      try {
        await stat(at(filePath));
        return true;
      } catch {
        return false;
      }
    },
    size: async (filePath) => (await stat(at(filePath))).size,
    isFile: async (filePath) => (await stat(at(filePath))).isFile(),
    listDirectory: async (directory) =>
      (await readdir(at(directory), { withFileTypes: true })).map(
        (entry): DirectoryEntry => ({ name: entry.name, kind: entry.isFile() ? "file" : entry.isDirectory() ? "directory" : "other" }),
      ),
    listTree: (directory, skipDirectories) => listTree(directory, skipDirectories),
  };
};
