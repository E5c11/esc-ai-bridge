import { KEY_BYTES } from "./seal";
import { ProtocolError } from "./errors";
import { sha256hex } from "./hash";

/**
 * PROTOCOL.md "Pairing" step 1: `int(sha256hex(K)[0:8], 16) mod 1_000_000`, zero-padded to 6 digits, where `K` is
 * the raw 32-byte pairing key.
 */
export async function checkCode(key: Uint8Array): Promise<string> {
  if (key.length !== KEY_BYTES) throw new ProtocolError("pairing key must be 32 bytes");
  const prefix = parseInt((await sha256hex(key)).slice(0, 8), 16);
  return String(prefix % 1_000_000).padStart(6, "0");
}
