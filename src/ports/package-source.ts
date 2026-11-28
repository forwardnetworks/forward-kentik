// Where the importer reads the checks and the manifest: a local file or a package URL.
export interface PackageArtifact {
  value: unknown;
  text: string;
}

export interface PackageSource {
  // Read and parse a local JSON file.
  readLocal(filePath: string): Promise<PackageArtifact>;
  // Fetch and parse JSON from a package URL. The label names the artifact in errors.
  fetchUrl(url: string, label: string): Promise<PackageArtifact>;
}
