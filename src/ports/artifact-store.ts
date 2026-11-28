// Local artifacts: JSON, text and binary files, and directory listings.
export interface DirectoryEntry {
  name: string;
  kind: "file" | "directory" | "other";
}

export interface ArtifactStore {
  readJson(filePath: string): Promise<any>;
  readText(filePath: string): Promise<string>;
  readBytes(filePath: string): Promise<Buffer>;
  // Write pretty-printed JSON with a trailing newline, creating the directory first.
  writeJson(filePath: string, value: unknown): Promise<void>;
  writeText(filePath: string, text: string): Promise<void>;
  writeBytes(filePath: string, bytes: Uint8Array, options?: { mode?: number }): Promise<void>;
  makeDirectory(directory: string, options?: { mode?: number }): Promise<void>;
  makeTemporaryDirectory(prefix: string): Promise<string>;
  exists(filePath: string): Promise<boolean>;
  // The size in bytes; rejects when the file does not exist.
  size(filePath: string): Promise<number>;
  isFile(filePath: string): Promise<boolean>;
  listDirectory(directory: string): Promise<DirectoryEntry[]>;
  // Every file under a directory, depth first in directory order, skipping the named directories.
  listTree(directory: string, skipDirectories: Set<string>): Promise<string[]>;
}
