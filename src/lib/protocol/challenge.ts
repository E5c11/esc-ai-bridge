import { checkedId } from "./aad";
import { ProtocolError } from "./errors";
import { sha256, sha256hex } from "./hash";

export type Decision = "approve" | "deny";

const encoder = new TextEncoder();

/**
 * PROTOCOL.md "Answers": the 32-byte WebAuthn challenge
 * `SHA-256(UTF-8("esc-ai-bridge/v1\nanswer\n{machineUid}\n{requestId}\n{decision}\n" + sha256hex(plaintext)))`,
 * where `plaintext` is the exact decrypted request bytes.
 */
export async function answerChallenge(
  machineUid: string,
  requestId: string,
  decision: Decision,
  plaintext: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  if (decision !== "approve" && decision !== "deny") throw new ProtocolError("invalid decision");
  const text =
    `esc-ai-bridge/v1\nanswer\n${checkedId("machineUid", machineUid)}\n` +
    `${checkedId("requestId", requestId)}\n${decision}\n${await sha256hex(plaintext)}`;
  return sha256(encoder.encode(text));
}
