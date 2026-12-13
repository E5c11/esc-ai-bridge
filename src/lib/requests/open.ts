import { open, ProtocolError, requestAad, validateRequestPayload, type RequestPayload } from "@/lib/protocol";
import type { RequestDoc } from "./relay";

/** The machine a request belongs to, as this phone knows it. */
export interface RequestMachine {
  machineUid: string;
  name: string;
  key: CryptoKey;
}

interface RequestRef {
  machineUid: string;
  machineName: string;
  requestId: string;
  createdAt: Date | null;
}

/** A request that opened and validated: it may be shown and, unless answered, answered. */
export interface OpenedRequest extends RequestRef {
  ok: true;
  payload: RequestPayload;
  /** The exact decrypted bytes; the answer challenge hashes these, never a re-serialisation. */
  plaintext: Uint8Array<ArrayBuffer>;
  answered: boolean;
}

/** A request that can't be shown or answered, with the reason. */
export interface FailedRequest extends RequestRef {
  ok: false;
  message: string;
}

export type RequestView = OpenedRequest | FailedRequest;

/**
 * PROTOCOL.md "Requests": a request is shown only after it opened with `K` and its document's aad, its `request` and
 * `machine` equal the document's ids, and it has not expired (neither the document's `expiresAt` nor the payload's
 * `expires` has passed).
 */
export async function openRequest(machine: RequestMachine, doc: RequestDoc, now: Date): Promise<RequestView> {
  const ref: RequestRef = {
    machineUid: machine.machineUid,
    machineName: machine.name,
    requestId: doc.requestId,
    createdAt: doc.createdAt,
  };
  const fail = (message: string): FailedRequest => ({ ...ref, ok: false, message });
  if (doc.expiresAt !== null && now.getTime() >= doc.expiresAt.getTime()) return fail("This request has expired.");
  if (doc.sealed === null) return fail("This request is malformed.");
  try {
    const plaintext = await open(machine.key, requestAad(machine.machineUid, doc.requestId), doc.sealed);
    const payload = validateRequestPayload(plaintext, { machineUid: machine.machineUid, requestId: doc.requestId }, now);
    return { ...ref, ok: true, payload, plaintext, answered: doc.answered };
  } catch (error) {
    if (error instanceof ProtocolError) {
      return fail(
        error.message === "request has expired"
          ? "This request has expired."
          : `This request failed its checks and can't be answered (${error.message}).`,
      );
    }
    throw error;
  }
}
