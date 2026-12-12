import type { PairedMachine, PhoneIdentity, PhoneStore } from "./types";

// IndexedDB keeps CryptoKey objects by structured clone, so a non-extractable pairing key stays non-extractable:
// the raw bytes are never stored or readable by script.

const DB_NAME = "esc-ai-bridge";
const DB_VERSION = 1;
const PHONE = "phone";
const MACHINES = "machines";
const SELF = "self";

function promised<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function openDb(factory: IDBFactory): Promise<IDBDatabase> {
  const request = factory.open(DB_NAME, DB_VERSION);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(PHONE)) db.createObjectStore(PHONE);
    if (!db.objectStoreNames.contains(MACHINES)) db.createObjectStore(MACHINES, { keyPath: "machineUid" });
  };
  return promised(request);
}

export function indexedDbPhoneStore(factory: IDBFactory = indexedDB): PhoneStore {
  let db: Promise<IDBDatabase> | null = null;
  const run = async <T>(store: string, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>) => {
    db ??= openDb(factory);
    const tx = (await db).transaction(store, mode);
    const result = await promised(op(tx.objectStore(store)));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return result;
  };
  return {
    getIdentity: async () => ((await run(PHONE, "readonly", (s) => s.get(SELF))) as PhoneIdentity | undefined) ?? null,
    putIdentity: async (identity) => {
      await run(PHONE, "readwrite", (s) => s.put(identity, SELF));
    },
    getMachine: async (machineUid) =>
      ((await run(MACHINES, "readonly", (s) => s.get(machineUid))) as PairedMachine | undefined) ?? null,
    listMachines: async () => (await run(MACHINES, "readonly", (s) => s.getAll())) as PairedMachine[],
    putMachine: async (machine) => {
      if (machine.key.extractable) throw new Error("refusing to store an extractable pairing key");
      await run(MACHINES, "readwrite", (s) => s.put(machine));
    },
    deleteMachine: async (machineUid) => {
      await run(MACHINES, "readwrite", (s) => s.delete(machineUid));
    },
  };
}
