// The signature, public key and approval. These come from local files only, never from a URL,
// so a package host cannot supply what verifies its own package.
export interface TrustMaterial {
  readPublicKey(filePath: string): Promise<string>;
  readSignature(filePath: string): Promise<Uint8Array>;
  readApproval(filePath: string): Promise<unknown>;
}
