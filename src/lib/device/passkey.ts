import { b64uEncode } from "@/lib/protocol";
import type { PhonePasskey } from "./types";

/** COSE algorithm ES256: ECDSA P-256 with SHA-256, the only algorithm PROTOCOL.md allows. */
export const ES256 = -7;

const FLAG_UP = 0x01;
const FLAG_UV = 0x04;

export interface PasskeyUser {
  /** Random bytes that identify this phone's passkey to the authenticator (not the Firebase uid). */
  id: Uint8Array<ArrayBuffer>;
  /** Shown by the passkey manager. */
  name: string;
}

/** PROTOCOL.md "Passkeys", creation: ES256 only, user verification required, no attestation. */
export function passkeyCreationOptions(
  rpId: string,
  user: PasskeyUser,
  challenge: Uint8Array<ArrayBuffer>,
): PublicKeyCredentialCreationOptions {
  return {
    rp: { id: rpId, name: "esc-ai-bridge" },
    user: { id: user.id, name: user.name, displayName: user.name },
    challenge,
    pubKeyCredParams: [{ type: "public-key", alg: ES256 }],
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
    attestation: "none",
    timeout: 120_000,
  };
}

export class PasskeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PasskeyError";
  }
}

/**
 * Creates the passkey and returns what the phone record needs. The public key is `response.getPublicKey()` (SPKI
 * DER) and `getPublicKeyAlgorithm()` must be -7; the key must import as ECDSA P-256, and the authenticator must
 * report user presence and user verification.
 */
export async function createPasskey(
  credentials: Pick<CredentialsContainer, "create">,
  options: PublicKeyCredentialCreationOptions,
): Promise<PhonePasskey> {
  const credential = (await credentials.create({ publicKey: options })) as PublicKeyCredential | null;
  if (!credential || credential.type !== "public-key") throw new PasskeyError("no passkey was created");
  const response = credential.response as AuthenticatorAttestationResponse;
  if (response.getPublicKeyAlgorithm() !== ES256) throw new PasskeyError("the passkey does not use ES256");
  const spki = response.getPublicKey();
  if (!spki) throw new PasskeyError("this browser does not expose the passkey's public key");
  try {
    await crypto.subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
  } catch {
    throw new PasskeyError("the passkey's public key is not a P-256 key");
  }
  const authenticatorData = new Uint8Array(response.getAuthenticatorData());
  // rpIdHash (32) then flags (1).
  if (authenticatorData.length < 33 || (authenticatorData[32] & (FLAG_UP | FLAG_UV)) !== (FLAG_UP | FLAG_UV)) {
    throw new PasskeyError("the authenticator did not verify the user");
  }
  return { credentialId: b64uEncode(new Uint8Array(credential.rawId)), publicKey: b64uEncode(new Uint8Array(spki)), alg: ES256 };
}
