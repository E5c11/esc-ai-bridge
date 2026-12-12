/** The relay writes pairing needs (PROTOCOL.md "Pairing" step 4), so pairing logic is testable without Firebase. */
export interface PairingRelay {
  /** `machines/{m}.owner`, or null when that document doesn't exist or this operator can't read it. */
  machineOwner(machineUid: string): Promise<string | null>;
  /** Creates `machines/{m}` `{owner, name, pairedAt: serverTime}`. */
  createMachine(machineUid: string, owner: string, name: string): Promise<void>;
  /** Creates or replaces `machines/{m}/phones/{p}` `{sealed, updatedAt: serverTime}`. */
  putPhoneRecord(machineUid: string, phoneId: string, sealed: string): Promise<void>;
}
