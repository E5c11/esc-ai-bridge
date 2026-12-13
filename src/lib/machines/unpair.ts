import type { PhoneStore } from "@/lib/device/types";

/** The relay operations unpairing needs (PROTOCOL.md "Firestore access rules": the owner may delete all three). */
export interface UnpairRelay {
  /** `machines/{m}.owner`, or null when that document doesn't exist or this operator can't read it. */
  machineOwner(machineUid: string): Promise<string | null>;
  listRequestIds(machineUid: string): Promise<string[]>;
  deleteRequest(machineUid: string, requestId: string): Promise<void>;
  listPhoneIds(machineUid: string): Promise<string[]>;
  deletePhone(machineUid: string, phoneId: string): Promise<void>;
  deleteMachine(machineUid: string): Promise<void>;
}

export interface UnpairDeps {
  relay: UnpairRelay;
  store: Pick<PhoneStore, "deleteMachine">;
}

export class UnpairError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnpairError";
  }
}

/**
 * Unpairs a machine: deletes its requests, then its phone records, then `machines/{m}` (last, because the rules
 * check ownership against that document), then this phone's pairing key `K`. If the machine document is already
 * gone, only the local key remains to delete. Deleting the machine document stops the machine creating new requests.
 */
export async function unpairMachine(deps: UnpairDeps, machineUid: string, operatorUid: string): Promise<void> {
  const owner = await deps.relay.machineOwner(machineUid);
  if (owner !== null && owner !== operatorUid) throw new UnpairError("This machine belongs to another account.");
  if (owner !== null) {
    try {
      for (const requestId of await deps.relay.listRequestIds(machineUid)) {
        await deps.relay.deleteRequest(machineUid, requestId);
      }
      for (const phoneId of await deps.relay.listPhoneIds(machineUid)) {
        await deps.relay.deletePhone(machineUid, phoneId);
      }
      await deps.relay.deleteMachine(machineUid);
    } catch {
      throw new UnpairError("Unpairing did not finish. Check your connection and try again.");
    }
  }
  await deps.store.deleteMachine(machineUid);
}
