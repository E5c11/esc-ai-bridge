import { describe, expect, it, vi } from "vitest";
import { b64uDecode, open, phoneAad } from "@/lib/protocol";
import { memoryPhoneStore } from "@/lib/device/memory-store";
import type { PhonePasskey } from "@/lib/device/types";
import type { Operator } from "@/lib/firebase/auth";
import {
  pairingFailureMessage,
  pairMachine,
  pairScreen,
  PairingError,
  readPairingLink,
  type PairingDeps,
  type PairingLink,
  type PairView,
} from "./pair";
import type { PairingRelay } from "./relay";

const operator: Operator = { uid: "google-uid", email: "op@example.com", displayName: "Op" };
const site = { rpId: "bridge.example", origin: "https://bridge.example" };
const keyA = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"; // check code 848873 (protocol/vectors.json)
const keyB = "ekA4mhhE11FNexfTM_BCNAbmxafu5p-0zcO_1XpN5pM"; // check code 002005

async function link(machineUid: string, key: string, name: string): Promise<PairingLink> {
  const state = await readPairingLink(`#m=${machineUid}&k=${key}&n=${encodeURIComponent(name)}`);
  if (!state.ok) throw new Error(state.message);
  return state.link;
}

function fakeRelay(owners: Record<string, string> = {}) {
  const phones = new Map<string, string>();
  const created: { machineUid: string; owner: string; name: string }[] = [];
  const relay: PairingRelay = {
    machineOwner: async (m) => owners[m] ?? null,
    createMachine: async (machineUid, owner, name) => {
      created.push({ machineUid, owner, name });
      owners[machineUid] = owner;
    },
    putPhoneRecord: async (m, p, sealed) => {
      if (owners[m] !== operator.uid) throw new Error("permission-denied");
      phones.set(`${m}/${p}`, sealed);
    },
  };
  return { relay, phones, created, owners };
}

function fakeDeps(relay: PairingRelay) {
  let counter = 0;
  const passkey: PhonePasskey = { credentialId: "Y3JlZA", publicKey: "c3BraQ", alg: -7 };
  const deps: PairingDeps = {
    store: memoryPhoneStore(),
    relay,
    createPasskey: vi.fn(async () => passkey),
    generateVapid: vi.fn(async () => ({ publicKey: "BHB1Yg", privateKey: "ZA" })),
    random: (n) => new Uint8Array(n).fill(++counter),
    now: () => new Date("2026-12-12T10:00:00Z"),
  };
  return deps as PairingDeps & { store: ReturnType<typeof memoryPhoneStore> };
}

describe("readPairingLink", () => {
  it("parses the fragment and computes the check code", async () => {
    const l = await link("m1", keyB, "Dev's laptop");
    expect(l.fragment.machineName).toBe("Dev's laptop");
    expect(l.checkCode).toBe("002005");
  });

  it.each(["", "#", "#m=m1&k=short&n=x", "#m=m1&n=x"])("rejects %j", async (hash) => {
    expect((await readPairingLink(hash)).ok).toBe(false);
  });
});

describe("pairMachine", () => {
  it("creates the passkey and VAPID pair, the machine document and the sealed phone record", async () => {
    const { relay, phones, created } = fakeRelay();
    const deps = fakeDeps(relay);
    const l = await link("m1", keyA, "laptop");
    const machine = await pairMachine(deps, { operator, link: l, site, identity: null, label: " Pixel " });

    expect(created).toEqual([{ machineUid: "m1", owner: "google-uid", name: "laptop" }]);
    const identity = deps.store.identity!;
    expect(identity.label).toBe("Pixel");
    expect(b64uDecode(identity.phoneId)).toHaveLength(16);
    expect(deps.createPasskey).toHaveBeenCalledWith({ id: expect.any(Uint8Array), name: "op@example.com" });

    const sealed = phones.get(`m1/${identity.phoneId}`)!;
    const plain = await open(machine.key, phoneAad("m1", identity.phoneId), sealed);
    expect(JSON.parse(new TextDecoder().decode(plain))).toStrictEqual({
      v: 1, phone: identity.phoneId, label: "Pixel", rpId: "bridge.example", origin: "https://bridge.example",
      credentialId: "Y3JlZA", publicKey: "c3BraQ", alg: -7,
      vapid: { publicKey: "BHB1Yg", privateKey: "ZA" }, subscription: null,
    });

    expect(machine.key.extractable).toBe(false);
    expect(deps.store.machines.get("m1")).toMatchObject({ machineUid: "m1", name: "laptop", pairedAt: "2026-12-12T10:00:00.000Z" });
  });

  it("reuses the phone's passkey and VAPID key pair for a second machine", async () => {
    const { relay, phones } = fakeRelay();
    const deps = fakeDeps(relay);
    await pairMachine(deps, { operator, link: await link("m1", keyA, "one"), site, identity: null, label: "Pixel" });
    const identity = deps.store.identity!;
    await pairMachine(deps, { operator, link: await link("m2", keyB, "two"), site, identity, label: "ignored" });

    expect(deps.createPasskey).toHaveBeenCalledTimes(1);
    expect(deps.generateVapid).toHaveBeenCalledTimes(1);
    expect(deps.store.identity).toBe(identity);
    expect([...phones.keys()]).toEqual([`m1/${identity.phoneId}`, `m2/${identity.phoneId}`]);
    expect(deps.store.machines.size).toBe(2);
  });

  it("does not recreate a machine document this operator already owns", async () => {
    const { relay, created, phones } = fakeRelay({ m1: operator.uid });
    const deps = fakeDeps(relay);
    await pairMachine(deps, { operator, link: await link("m1", keyA, "one"), site, identity: null, label: "Pixel" });
    expect(created).toEqual([]);
    expect(phones.size).toBe(1);
  });

  it("refuses a machine owned by another account and keeps no pairing key", async () => {
    const { relay, phones } = fakeRelay({ m1: "someone-else" });
    const deps = fakeDeps(relay);
    await expect(
      pairMachine(deps, { operator, link: await link("m1", keyA, "one"), site, identity: null, label: "Pixel" }),
    ).rejects.toThrow(PairingError);
    expect(phones.size).toBe(0);
    expect(deps.store.machines.size).toBe(0);
  });

  it("keeps a created passkey when the relay fails, so a retry does not create another", async () => {
    const { relay } = fakeRelay();
    relay.createMachine = async () => {
      throw new Error("permission-denied");
    };
    const deps = fakeDeps(relay);
    await expect(
      pairMachine(deps, { operator, link: await link("m1", keyA, "one"), site, identity: null, label: "Pixel" }),
    ).rejects.toThrow(PairingError);
    expect(deps.store.identity).not.toBeNull();
    expect(deps.store.machines.size).toBe(0);
  });

  it("asks for a phone name before creating a passkey", async () => {
    const deps = fakeDeps(fakeRelay().relay);
    await expect(
      pairMachine(deps, { operator, link: await link("m1", keyA, "one"), site, identity: null, label: "  " }),
    ).rejects.toThrow(PairingError);
    expect(deps.createPasskey).not.toHaveBeenCalled();
  });
});

describe("pairScreen", () => {
  const base = async (): Promise<PairView> => ({
    link: { ok: true, link: await link("m1", keyA, "laptop") },
    operator,
    identity: null,
    progress: { kind: "idle" },
  });

  it("checks the link before anything else", async () => {
    expect(pairScreen({ ...(await base()), link: undefined })).toEqual({ kind: "loading" });
    expect(pairScreen({ ...(await base()), link: { ok: false, message: "bad" } })).toEqual({
      kind: "invalid-link",
      message: "bad",
    });
  });

  it("asks a signed-out operator to sign in first, naming the machine", async () => {
    expect(pairScreen({ ...(await base()), operator: undefined })).toEqual({ kind: "loading" });
    expect(pairScreen({ ...(await base()), operator: null })).toEqual({ kind: "sign-in", machineName: "laptop" });
  });

  it("shows machine name and check code for confirmation, asking for a label only on a new phone", async () => {
    expect(pairScreen(await base())).toEqual({
      kind: "confirm",
      machineName: "laptop",
      checkCode: "848873",
      operator,
      needsLabel: true,
    });
    const identity = { phoneId: "p" } as never;
    expect(pairScreen({ ...(await base()), identity })).toMatchObject({ kind: "confirm", needsLabel: false });
  });

  it("follows pairing progress", async () => {
    const b = await base();
    expect(pairScreen({ ...b, progress: { kind: "pairing" } })).toEqual({ kind: "pairing", machineName: "laptop" });
    expect(pairScreen({ ...b, progress: { kind: "paired", machineName: "laptop" } })).toEqual({
      kind: "paired",
      machineName: "laptop",
    });
    expect(pairScreen({ ...b, progress: { kind: "failed", message: "x" } })).toEqual({
      kind: "error",
      message: "x",
      canRetry: true,
    });
    expect(pairScreen({ ...b, progress: { kind: "cancelled" } })).toEqual({ kind: "cancelled" });
    expect(pairScreen({ ...b, setupError: "no config" })).toEqual({ kind: "error", message: "no config", canRetry: false });
  });
});

describe("pairingFailureMessage", () => {
  it("explains a cancelled passkey prompt and hides internal errors", () => {
    expect(pairingFailureMessage(new DOMException("x", "NotAllowedError"))).toMatch(/cancelled/);
    expect(pairingFailureMessage(new PairingError("mine"))).toBe("mine");
    expect(pairingFailureMessage(new Error("internal detail"))).not.toMatch(/internal/);
  });
});
