// Ed25519 detached signatures with node:crypto.
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign as cryptoSign, verify as cryptoVerify } from "node:crypto";
import type { Signer } from "../../ports/signature.ts";

export const cryptoSigner = (): Signer => ({
  sign: ({ privateKeyPem, text }) => cryptoSign(null, Buffer.from(text, "utf8"), privateKeyPem),
  verify: ({ publicKeyPem, signature, text }) => cryptoVerify(null, Buffer.from(text, "utf8"), publicKeyPem, signature),
  generateKeyPair: () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    return {
      privateKeyPem: privateKey.export({ format: "pem", type: "pkcs8" }) as string,
      publicKeyPem: publicKey.export({ format: "pem", type: "spki" }) as string,
    };
  },
  publicKeyFromPrivate: (privateKeyPem) =>
    createPublicKey(createPrivateKey(privateKeyPem)).export({ format: "pem", type: "spki" }) as string,
});
