import { phoneAad, seal } from "@/lib/protocol";
import type { PhoneIdentity } from "@/lib/device/types";

/** Firestore rules cap `phones/{p}.sealed` at 8000 characters. */
export const SEALED_PHONE_MAX = 8000;

/** The phone record plaintext of PROTOCOL.md "Pairing" step 4, with its fields in the documented order. */
export function buildPhoneRecord(identity: PhoneIdentity): string {
  return JSON.stringify({
    v: 1,
    phone: identity.phoneId,
    label: identity.label,
    rpId: identity.rpId,
    origin: identity.origin,
    credentialId: identity.passkey.credentialId,
    publicKey: identity.passkey.publicKey,
    alg: identity.passkey.alg,
    vapid: { publicKey: identity.vapid.publicKey, privateKey: identity.vapid.privateKey },
    subscription: identity.subscription
      ? {
          endpoint: identity.subscription.endpoint,
          keys: { p256dh: identity.subscription.keys.p256dh, auth: identity.subscription.keys.auth },
        }
      : null,
  });
}

/** Seals the phone record with `K` and `aad = esc-ai-bridge/v1\nphone\n{machineUid}\n{phoneId}`. */
export async function sealPhoneRecord(key: CryptoKey, machineUid: string, identity: PhoneIdentity): Promise<string> {
  const sealed = await seal(key, phoneAad(machineUid, identity.phoneId), buildPhoneRecord(identity));
  if (sealed.length > SEALED_PHONE_MAX) throw new Error("the phone record is too large");
  return sealed;
}
