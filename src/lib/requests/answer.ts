import {
  answerChallenge,
  b64uDecode,
  b64uEncode,
  ProtocolError,
  validateRequestPayload,
  type Decision,
} from "@/lib/protocol";
import type { PhoneIdentity } from "@/lib/device/types";
import type { OpenedRequest } from "./open";
import type { AnswerFields, RequestRelay } from "./relay";

const FLAG_UP = 0x01;
const FLAG_UV = 0x04;

export class AnswerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnswerError";
  }
}

/** PROTOCOL.md "Passkeys", assertion: this phone's credential only, user verification required, rpId the site host. */
export function passkeyAssertionOptions(
  identity: Pick<PhoneIdentity, "rpId" | "passkey">,
  challenge: Uint8Array<ArrayBuffer>,
): PublicKeyCredentialRequestOptions {
  return {
    challenge,
    rpId: identity.rpId,
    allowCredentials: [{ type: "public-key", id: b64uDecode(identity.passkey.credentialId) }],
    userVerification: "required",
    timeout: 120_000,
  };
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/**
 * Asks the authenticator for an assertion over `challenge` and checks what the machine will check that the phone
 * can: this phone's credential, user presence and verification, and a `webauthn.get` client data carrying exactly
 * this challenge. The machine still verifies everything itself.
 */
async function assert(
  credentials: Pick<CredentialsContainer, "get">,
  identity: Pick<PhoneIdentity, "rpId" | "passkey">,
  challenge: Uint8Array<ArrayBuffer>,
): Promise<Omit<AnswerFields, "decision" | "phone">> {
  const credential = (await credentials.get({ publicKey: passkeyAssertionOptions(identity, challenge) })) as
    | PublicKeyCredential
    | null;
  if (!credential || credential.type !== "public-key") throw new AnswerError("No passkey signature was made.");
  if (!sameBytes(new Uint8Array(credential.rawId), b64uDecode(identity.passkey.credentialId))) {
    throw new AnswerError("A different passkey answered. Use this phone's esc-ai-bridge passkey.");
  }
  const response = credential.response as AuthenticatorAssertionResponse;
  const authenticatorData = new Uint8Array(response.authenticatorData);
  const clientDataJSON = new Uint8Array(response.clientDataJSON);
  const signature = new Uint8Array(response.signature);
  if (authenticatorData.length < 37 || (authenticatorData[32] & (FLAG_UP | FLAG_UV)) !== (FLAG_UP | FLAG_UV)) {
    throw new AnswerError("The authenticator did not verify you. Try again.");
  }
  let clientData: { type?: unknown; challenge?: unknown };
  try {
    clientData = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(clientDataJSON));
  } catch {
    throw new AnswerError("The passkey returned unreadable client data.");
  }
  if (clientData.type !== "webauthn.get" || clientData.challenge !== b64uEncode(challenge)) {
    throw new AnswerError("The passkey signed something other than this answer.");
  }
  if (signature.length === 0) throw new AnswerError("The passkey returned no signature.");
  return {
    authenticatorData: b64uEncode(authenticatorData),
    clientDataJSON: b64uEncode(clientDataJSON),
    signature: b64uEncode(signature),
  };
}

export interface AnswerDeps {
  credentials: Pick<CredentialsContainer, "get">;
  relay: Pick<RequestRelay, "writeAnswer">;
  now(): Date;
}

/**
 * PROTOCOL.md "Answers": signs `answerChallenge(machineUid, requestId, decision, plaintext)` over the exact decrypted
 * bytes with this phone's passkey and writes the `answer` field. Refuses a request that has expired or is answered.
 */
export async function answerRequest(
  deps: AnswerDeps,
  identity: Pick<PhoneIdentity, "phoneId" | "rpId" | "passkey">,
  request: OpenedRequest,
  decision: Decision,
): Promise<AnswerFields> {
  if (request.answered) throw new AnswerError("This request has already been answered.");
  const ids = { machineUid: request.machineUid, requestId: request.requestId };
  try {
    // Re-check against the bytes that will be signed, and against the clock now rather than when it was opened.
    validateRequestPayload(request.plaintext, ids, deps.now());
  } catch (error) {
    if (error instanceof ProtocolError && error.message === "request has expired") {
      throw new AnswerError("This request has expired.");
    }
    throw new AnswerError("This request failed its checks and can't be answered.");
  }
  const challenge = await answerChallenge(ids.machineUid, ids.requestId, decision, request.plaintext);
  const signed = await assert(deps.credentials, identity, challenge);
  const answer: AnswerFields = { decision, phone: identity.phoneId, ...signed };
  await deps.relay.writeAnswer(ids.machineUid, ids.requestId, answer);
  return answer;
}

/** A message for the operator from anything answering throws. */
export function answerFailureMessage(error: unknown): string {
  if (error instanceof AnswerError) return error.message;
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "The passkey was cancelled or timed out. Nothing was sent.";
  }
  const code = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;
  if (code === "permission-denied" || code === "not-found") {
    return "The relay refused the answer: the request was already answered or no longer exists.";
  }
  return "The answer could not be sent. Check your connection and try again.";
}
