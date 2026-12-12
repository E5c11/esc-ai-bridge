import { ProtocolError } from "./errors";

/** PROTOCOL.md "Requests": the decrypted request plaintext. */
export interface RequestPayload {
  v: 1;
  request: string;
  machine: string;
  kind: "repository-trust";
  title: string;
  repository: string;
  state: string;
  lines: string[];
  created: string;
  expires: string;
}

// ISO 8601 date-time with an explicit offset, as both JavaScript's toISOString() and Python's isoformat() write it.
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

function isoTime(value: unknown, name: string): number {
  if (typeof value !== "string" || !ISO_8601.test(value)) throw new ProtocolError(`request ${name} is not ISO 8601`);
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) throw new ProtocolError(`request ${name} is not a valid time`);
  return ms;
}

function text(value: unknown, name: string): string {
  if (typeof value !== "string") throw new ProtocolError(`request ${name} must be a string`);
  return value;
}

/**
 * Validates opened request bytes against the document they came from: shown only if they parse, `v` is 1, `request`
 * and `machine` equal the document's ids, and it has not expired at `now`. Throws {@link ProtocolError} otherwise.
 */
export function validateRequestPayload(
  plaintext: Uint8Array,
  ids: { machineUid: string; requestId: string },
  now: Date,
): RequestPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plaintext));
  } catch {
    throw new ProtocolError("request is not UTF-8 JSON");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new ProtocolError("request is not a JSON object");
  }
  const p = parsed as Record<string, unknown>;
  if (p.v !== 1) throw new ProtocolError("unknown request version");
  if (p.request !== ids.requestId) throw new ProtocolError("request id does not match its document");
  if (p.machine !== ids.machineUid) throw new ProtocolError("machine id does not match its document");
  if (p.kind !== "repository-trust") throw new ProtocolError("unknown request kind");
  if (!Array.isArray(p.lines) || !p.lines.every((l) => typeof l === "string")) {
    throw new ProtocolError("request lines must be strings");
  }
  isoTime(p.created, "created");
  const expires = isoTime(p.expires, "expires");
  if (now.getTime() >= expires) throw new ProtocolError("request has expired");
  return {
    v: 1,
    request: ids.requestId,
    machine: ids.machineUid,
    kind: "repository-trust",
    title: text(p.title, "title"),
    repository: text(p.repository, "repository"),
    state: text(p.state, "state"),
    lines: [...(p.lines as string[])],
    created: p.created as string,
    expires: p.expires as string,
  };
}
