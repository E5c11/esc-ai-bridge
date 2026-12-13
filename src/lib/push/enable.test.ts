import { describe, expect, it } from "vitest";
import { b64uDecode, b64uEncode, importPairingKey, open, phoneAad } from "@/lib/protocol";
import { memoryPhoneStore } from "@/lib/device/memory-store";
import type { PhoneIdentity, PushSubscriptionRecord } from "@/lib/device/types";
import { generateVapidKeyPair } from "@/lib/device/vapid";
import { enableNotifications, notificationStatus, PushError, toSubscriptionRecord, type PushGateway } from "./enable";

const subscription: PushSubscriptionRecord = {
  endpoint: "https://push.example/send/abc",
  keys: { p256dh: "BPk-key", auth: "YXV0aA" },
};

async function identity(): Promise<PhoneIdentity> {
  return {
    phoneId: b64uEncode(new Uint8Array(16).fill(7)),
    label: "pixel",
    rpId: "bridge.example",
    origin: "https://bridge.example",
    passkey: { credentialId: "Y3JlZA", publicKey: "c3BraQ", alg: -7 },
    vapid: await generateVapidKeyPair(),
    subscription: null,
  };
}

function fakePush(result: PushSubscriptionRecord | Error = subscription) {
  const keys: Uint8Array[] = [];
  const push: PushGateway = {
    async subscribe(key) {
      keys.push(key);
      if (result instanceof Error) throw result;
      return result;
    },
    current: async () => (result instanceof Error ? null : result),
  };
  return { push, keys };
}

async function storeWith(machines: string[]) {
  const store = memoryPhoneStore();
  const keys = new Map<string, Uint8Array>();
  for (const m of machines) {
    const raw = crypto.getRandomValues(new Uint8Array(32));
    keys.set(m, raw);
    await store.putMachine({ machineUid: m, name: `name-${m}`, key: await importPairingKey(raw), pairedAt: "x" });
  }
  return { store, keys };
}

describe("enableNotifications", () => {
  it("subscribes with this phone's VAPID public key", async () => {
    const id = await identity();
    const { store } = await storeWith([]);
    const { push, keys } = fakePush();
    await enableNotifications({ store, relay: { putPhoneRecord: async () => {} }, push }, id);
    expect(keys).toHaveLength(1);
    expect(keys[0]).toEqual(b64uDecode(id.vapid.publicKey));
    expect(keys[0]).toHaveLength(65);
  });

  it("rewrites every paired machine's sealed phone record with the subscription, and stores the identity", async () => {
    const id = await identity();
    const { store, keys } = await storeWith(["m1", "m2"]);
    const writes = new Map<string, { phoneId: string; sealed: string }>();
    const { push } = fakePush();
    const { result, identity: updated } = await enableNotifications(
      { store, relay: { putPhoneRecord: async (m, phoneId, sealed) => void writes.set(m, { phoneId, sealed }) }, push },
      id,
    );

    expect(result).toEqual({ updated: ["name-m1", "name-m2"], failed: [] });
    expect(updated.subscription).toEqual(subscription);
    expect(store.identity).toEqual(updated);
    for (const m of ["m1", "m2"]) {
      const write = writes.get(m)!;
      expect(write.phoneId).toBe(id.phoneId);
      // Each record is sealed with that machine's own K and AAD.
      const key = await importPairingKey(keys.get(m)!);
      const plain = JSON.parse(new TextDecoder().decode(await open(key, phoneAad(m, id.phoneId), write.sealed)));
      expect(plain.subscription).toEqual(subscription);
      expect(plain.vapid).toEqual(id.vapid);
      expect(plain.phone).toBe(id.phoneId);
    }
  });

  it("reports the machines it could not rewrite, and still updates the others", async () => {
    const id = await identity();
    const { store } = await storeWith(["m1", "m2"]);
    const { push } = fakePush();
    const relay = {
      putPhoneRecord: async (m: string) => {
        if (m === "m1") throw new Error("permission-denied");
      },
    };
    const { result } = await enableNotifications({ store, relay, push }, id);
    expect(result).toEqual({ updated: ["name-m2"], failed: [{ machineUid: "m1", name: "name-m1" }] });
  });

  it("changes nothing when subscribing fails", async () => {
    const id = await identity();
    const { store } = await storeWith(["m1"]);
    await store.putIdentity(id);
    const writes: string[] = [];
    const { push } = fakePush(new PushError("blocked"));
    await expect(
      enableNotifications({ store, relay: { putPhoneRecord: async (m) => void writes.push(m) }, push }, id),
    ).rejects.toThrow("blocked");
    expect(writes).toEqual([]);
    expect(store.identity?.subscription).toBeNull();
  });
});

describe("notificationStatus", () => {
  it("is on only when the machines hold this browser's current subscription and permission is granted", async () => {
    const id = { ...(await identity()), subscription };
    const base = { supported: true, permission: "granted" as const, identity: id, current: subscription };
    expect(notificationStatus(base)).toBe("on");
    expect(notificationStatus({ ...base, current: { ...subscription, endpoint: "https://push.example/new" } })).toBe("off");
    expect(notificationStatus({ ...base, current: null })).toBe("off");
    expect(notificationStatus({ ...base, permission: "default" })).toBe("off");
    expect(notificationStatus({ ...base, permission: "denied" })).toBe("blocked");
    expect(notificationStatus({ ...base, identity: null })).toBe("not-paired");
    expect(notificationStatus({ ...base, supported: false })).toBe("unsupported");
  });
});

describe("toSubscriptionRecord", () => {
  it("keeps endpoint and keys, as unpadded base64url", () => {
    expect(toSubscriptionRecord({ endpoint: "https://push.example/x", keys: { p256dh: "a+b/c==", auth: "d_e-" } })).toEqual({
      endpoint: "https://push.example/x",
      keys: { p256dh: "a-b_c", auth: "d_e-" },
    });
  });

  it("rejects a subscription without keys or with a non-https endpoint", () => {
    expect(() => toSubscriptionRecord({ endpoint: "https://push.example/x" })).toThrow(PushError);
    expect(() => toSubscriptionRecord({ endpoint: "http://push.example/x", keys: { p256dh: "a", auth: "b" } })).toThrow(
      PushError,
    );
  });
});
