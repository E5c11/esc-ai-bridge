import { describe, expect, it } from "vitest";
import vectors from "../../../protocol/vectors.json";
import { b64uDecode, importPairingKey, open, phoneAad } from "@/lib/protocol";
import type { PhoneIdentity } from "@/lib/device/types";
import { buildPhoneRecord, sealPhoneRecord } from "./phone-record";

const vector = vectors.seal.find((v) => v.record === "phone")!;
const expected = new TextDecoder().decode(b64uDecode(vector.plaintext));
const parsed = JSON.parse(expected);

const identity: PhoneIdentity = {
  phoneId: parsed.phone,
  label: parsed.label,
  rpId: parsed.rpId,
  origin: parsed.origin,
  passkey: { credentialId: parsed.credentialId, publicKey: parsed.publicKey, alg: -7 },
  vapid: { publicKey: parsed.vapid.publicKey, privateKey: parsed.vapid.privateKey },
  subscription: null,
};

describe("phone record", () => {
  it("is the PROTOCOL.md plaintext of the shared vector, field for field and in order", () => {
    const built = buildPhoneRecord(identity);
    expect(JSON.parse(built)).toStrictEqual(parsed);
    expect(Object.keys(JSON.parse(built))).toEqual([
      "v", "phone", "label", "rpId", "origin", "credentialId", "publicKey", "alg", "vapid", "subscription",
    ]);
    expect(JSON.parse(built).subscription).toBeNull();
    expect(JSON.parse(built).alg).toBe(-7);
  });

  it("carries a subscription when the phone has one", () => {
    const subscription = { endpoint: "https://push.example/x", keys: { p256dh: "BPk", auth: "YXV0aA" } };
    expect(JSON.parse(buildPhoneRecord({ ...identity, subscription })).subscription).toStrictEqual(subscription);
  });

  it("is sealed with K and the phone AAD and opens only there", async () => {
    const key = await importPairingKey(b64uDecode(vector.key));
    const sealed = await sealPhoneRecord(key, vector.machineUid, identity);
    const plain = await open(key, phoneAad(vector.machineUid, identity.phoneId), sealed);
    expect(JSON.parse(new TextDecoder().decode(plain))).toStrictEqual(parsed);
    await expect(open(key, phoneAad("other-machine", identity.phoneId), sealed)).rejects.toThrow();
    await expect(open(key, phoneAad(vector.machineUid, "other-phone"), sealed)).rejects.toThrow();
  });
});
