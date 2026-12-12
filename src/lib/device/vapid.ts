import { b64uDecode, b64uEncode } from "@/lib/protocol";
import type { VapidKeyPair } from "./types";

/**
 * Generates the phone's VAPID key pair (ECDSA P-256, PROTOCOL.md "Pairing" step 3), encoded for the phone record:
 * the public key as the raw uncompressed point (65 bytes) and the private key as the 32-byte scalar d.
 */
export async function generateVapidKeyPair(): Promise<VapidKeyPair> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const { d } = await crypto.subtle.exportKey("jwk", pair.privateKey);
  // A JWK's d is already base64url without padding; decoding checks that and its length.
  const privateKey = b64uDecode(d ?? "");
  if (publicKey.length !== 65 || publicKey[0] !== 0x04 || privateKey.length !== 32) {
    throw new Error("unexpected VAPID key encoding");
  }
  return { publicKey: b64uEncode(publicKey), privateKey: b64uEncode(privateKey) };
}
