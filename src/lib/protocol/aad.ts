import { ProtocolError } from "./errors";

// PROTOCOL.md "Pairing" step 4 and "Requests": the additional data that binds a sealed record to its document.

const PREFIX = "esc-ai-bridge/v1";

export function checkedId(name: string, value: string): string {
  // A newline inside an id would let two different (machine, document) pairs produce the same string.
  if (value.length === 0 || value.includes("\n")) throw new ProtocolError(`invalid ${name}`);
  return value;
}

/** `esc-ai-bridge/v1\nphone\n{machineUid}\n{phoneId}` */
export function phoneAad(machineUid: string, phoneId: string): string {
  return `${PREFIX}\nphone\n${checkedId("machineUid", machineUid)}\n${checkedId("phoneId", phoneId)}`;
}

/** `esc-ai-bridge/v1\nrequest\n{machineUid}\n{requestId}` */
export function requestAad(machineUid: string, requestId: string): string {
  return `${PREFIX}\nrequest\n${checkedId("machineUid", machineUid)}\n${checkedId("requestId", requestId)}`;
}
