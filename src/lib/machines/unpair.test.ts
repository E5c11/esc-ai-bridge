import { describe, expect, it } from "vitest";
import { importPairingKey } from "@/lib/protocol";
import { memoryPhoneStore } from "@/lib/device/memory-store";
import { unpairMachine, UnpairError, type UnpairRelay } from "./unpair";

function fakeRelay(owner: string | null, failOn?: string) {
  const docs = new Set(["machines/m1", "machines/m1/requests/r1", "machines/m1/requests/r2", "machines/m1/phones/p1", "machines/m1/phones/p2"]);
  const log: string[] = [];
  const del = async (path: string) => {
    if (path === failOn) throw new Error("unavailable");
    // The rules check ownership against machines/{m}: it has to go last.
    if (path !== "machines/m1" && !docs.has("machines/m1")) throw new Error("permission-denied");
    log.push(path);
    docs.delete(path);
  };
  const list = (prefix: string) => [...docs].filter((d) => d.startsWith(prefix)).map((d) => d.slice(prefix.length));
  const relay: UnpairRelay = {
    machineOwner: async () => owner,
    listRequestIds: async (m) => list(`machines/${m}/requests/`),
    deleteRequest: (m, r) => del(`machines/${m}/requests/${r}`),
    listPhoneIds: async (m) => list(`machines/${m}/phones/`),
    deletePhone: (m, p) => del(`machines/${m}/phones/${p}`),
    deleteMachine: (m) => del(`machines/${m}`),
  };
  return { relay, docs, log };
}

async function storeWithMachine() {
  const store = memoryPhoneStore();
  await store.putMachine({ machineUid: "m1", name: "laptop", key: await importPairingKey(new Uint8Array(32)), pairedAt: "x" });
  return store;
}

describe("unpairMachine", () => {
  it("deletes the requests, the phone records, the machine document and then the local key", async () => {
    const { relay, docs, log } = fakeRelay("op");
    const store = await storeWithMachine();
    await unpairMachine({ relay, store }, "m1", "op");
    expect(docs.size).toBe(0);
    expect(log.at(-1)).toBe("machines/m1");
    expect(log.slice(0, 2).every((p) => p.includes("/requests/"))).toBe(true);
    expect(store.machines.has("m1")).toBe(false);
  });

  it("keeps the local key when a relay delete fails, so it can be retried", async () => {
    const { relay, docs } = fakeRelay("op", "machines/m1/phones/p1");
    const store = await storeWithMachine();
    await expect(unpairMachine({ relay, store }, "m1", "op")).rejects.toBeInstanceOf(UnpairError);
    expect(docs.has("machines/m1")).toBe(true);
    expect(store.machines.has("m1")).toBe(true);
  });

  it("only deletes the local key when the machine document is already gone", async () => {
    const { relay, log } = fakeRelay(null);
    const store = await storeWithMachine();
    await unpairMachine({ relay, store }, "m1", "op");
    expect(log).toEqual([]);
    expect(store.machines.has("m1")).toBe(false);
  });

  it("refuses a machine owned by another account", async () => {
    const { relay, log } = fakeRelay("someone-else");
    const store = await storeWithMachine();
    await expect(unpairMachine({ relay, store }, "m1", "op")).rejects.toBeInstanceOf(UnpairError);
    expect(log).toEqual([]);
    expect(store.machines.has("m1")).toBe(true);
  });
});
