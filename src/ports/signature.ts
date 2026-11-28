// Detached Ed25519 signatures and key pairs.
export interface KeyPair {
  privateKeyPem: string;
  publicKeyPem: string;
}

export interface Signer {
  sign(input: { privateKeyPem: string; text: string }): Buffer;
  verify(input: { publicKeyPem: string; signature: Uint8Array; text: string }): boolean;
  generateKeyPair(): KeyPair;
  publicKeyFromPrivate(privateKeyPem: string): string;
}
