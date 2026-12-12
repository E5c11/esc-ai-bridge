import { b64uDecode } from "./b64u";
import { ProtocolError } from "./errors";
import { KEY_BYTES } from "./seal";

export interface PairingFragment {
  machineUid: string;
  /** The raw 32-byte pairing key `K`. */
  key: Uint8Array<ArrayBuffer>;
  machineName: string;
}

/** Firestore rules cap `machines/{m}.name` at 80 characters. */
export const MACHINE_NAME_MAX = 80;

/**
 * Parses the pairing-URL fragment `#m=<machineUid>&k=<b64u K>&n=<url-encoded machine name>` (with or without the
 * leading `#`). Each of `m`, `k`, `n` must appear exactly once; `k` must decode to 32 bytes.
 */
export function parsePairingFragment(fragment: string): PairingFragment {
  const params = new URLSearchParams(fragment.startsWith("#") ? fragment.slice(1) : fragment);
  const one = (name: string): string => {
    const values = params.getAll(name);
    if (values.length !== 1) throw new ProtocolError(`pairing link needs exactly one "${name}"`);
    return values[0];
  };
  const machineUid = one("m");
  const encodedKey = one("k");
  const machineName = one("n");
  if (machineUid.length === 0 || machineUid.includes("\n") || machineUid.includes("/")) {
    throw new ProtocolError("pairing link has an invalid machine id");
  }
  const key = b64uDecode(encodedKey);
  if (key.length !== KEY_BYTES) throw new ProtocolError("pairing key must be 32 bytes");
  if (machineName.trim().length === 0 || machineName.length > MACHINE_NAME_MAX) {
    throw new ProtocolError("pairing link has an invalid machine name");
  }
  return { machineUid, key, machineName };
}
