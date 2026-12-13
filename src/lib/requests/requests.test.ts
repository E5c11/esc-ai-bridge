import { describe, expect, it, vi } from "vitest";
import { serverTimestamp } from "firebase/firestore";
import { answerChallenge, b64uDecode, b64uEncode, importPairingKey, requestAad, seal } from "@/lib/protocol";
import { memoryPhoneStore } from "@/lib/device/memory-store";
import { answerUpdate } from "@/lib/firebase/relay";
import { AnswerError, answerFailureMessage, answerRequest, passkeyAssertionOptions } from "./answer";
import { visibleText } from "./display";
import { listOpenRequests, parseRequestLink, requestHref } from "./list";
import { openRequest, type OpenedRequest, type RequestMachine } from "./open";
import type { AnswerFields, RequestDoc, RequestRelay } from "./relay";

const NOW = new Date("2026-12-12T10:00:00Z");
const LATER = new Date("2026-12-12T12:00:00Z");
const identity = {
  phoneId: "cGhvbmUtaWQtMTZieXRlcw",
  rpId: "bridge.example",
  passkey: { credentialId: "AQID-g", publicKey: "c3BraQ", alg: -7 as const },
};

function payload(overrides: Record<string, unknown> = {}) {
  return {
    v: 1,
    request: "r1",
    machine: "m1",
    kind: "repository-trust",
    title: "ampm-backend: commands changed since approval",
    repository: "ampm-backend",
    state: "changed",
    lines: ["~ gate unit: ./gradlew test -> ./gradlew test --offline", "<b>not html</b>"],
    created: "2026-12-12T09:59:00Z",
    expires: "2026-12-12T11:00:00Z",
    ...overrides,
  };
}

// Odd spacing and key order on purpose: the challenge must hash these exact bytes, not a re-serialisation.
function plaintextOf(p: object): string {
  return JSON.stringify(p, null, 1);
}

async function machine(): Promise<RequestMachine> {
  const key = await importPairingKey(new Uint8Array(32).fill(7));
  return { machineUid: "m1", name: "laptop", key };
}

async function requestDoc(m: RequestMachine, text: string, overrides: Partial<RequestDoc> = {}): Promise<RequestDoc> {
  return {
    requestId: "r1",
    sealed: await seal(m.key, requestAad("m1", "r1"), text),
    createdAt: new Date("2026-12-12T09:59:00Z"),
    expiresAt: new Date("2026-12-12T11:00:00Z"),
    answered: false,
    ...overrides,
  };
}

async function opened(text = plaintextOf(payload())): Promise<OpenedRequest> {
  const m = await machine();
  const view = await openRequest(m, await requestDoc(m, text), NOW);
  if (!view.ok) throw new Error(view.message);
  return view;
}

/** A fake `navigator.credentials` that returns an assertion over whatever challenge it is given. */
function fakeCredential(opts: { flags?: number; rawId?: Uint8Array; challenge?: (c: Uint8Array) => string } = {}) {
  const calls: CredentialRequestOptions[] = [];
  const get = vi.fn(async (options: CredentialRequestOptions) => {
    calls.push(options);
    const challenge = new Uint8Array(options.publicKey!.challenge as ArrayBuffer);
    const clientDataJSON = new TextEncoder().encode(
      JSON.stringify({
        type: "webauthn.get",
        challenge: opts.challenge ? opts.challenge(challenge) : b64uEncode(challenge),
        origin: "https://bridge.example",
      }),
    );
    const authenticatorData = new Uint8Array(37);
    authenticatorData[32] = opts.flags ?? 0x05;
    return {
      type: "public-key",
      rawId: (opts.rawId ?? b64uDecode(identity.passkey.credentialId)).buffer,
      response: { authenticatorData: authenticatorData.buffer, clientDataJSON: clientDataJSON.buffer, signature: new Uint8Array([48, 1, 2]).buffer },
    } as unknown as Credential;
  });
  return { calls, get };
}

function fakeRelay() {
  const written: { machineUid: string; requestId: string; answer: AnswerFields }[] = [];
  const relay: Pick<RequestRelay, "writeAnswer"> = {
    writeAnswer: async (machineUid, requestId, answer) => {
      written.push({ machineUid, requestId, answer });
    },
  };
  return { relay, written };
}

describe("openRequest", () => {
  it("opens and validates a request, keeping the exact decrypted bytes", async () => {
    const text = plaintextOf(payload());
    const view = await opened(text);
    expect(view.payload.title).toBe("ampm-backend: commands changed since approval");
    expect(new TextDecoder().decode(view.plaintext)).toBe(text);
  });

  it.each([
    ["the wrong request id", payload({ request: "r2" }), /failed its checks/],
    ["the wrong machine id", payload({ machine: "m2" }), /failed its checks/],
    ["an expired payload", payload({ expires: "2026-12-12T09:59:30Z" }), /expired/],
    ["a non-string line", payload({ lines: [1] }), /failed its checks/],
  ])("shows a request with %s as an error", async (_name, p, message) => {
    const m = await machine();
    const view = await openRequest(m, await requestDoc(m, plaintextOf(p)), NOW);
    expect(view.ok).toBe(false);
    if (!view.ok) expect(view.message).toMatch(message);
  });

  it("fails a request sealed for another document", async () => {
    const m = await machine();
    const doc = { ...(await requestDoc(m, plaintextOf(payload()))), requestId: "r2" };
    const view = await openRequest(m, doc, NOW);
    expect(view.ok).toBe(false);
  });

  it("fails a request whose document has expired", async () => {
    const m = await machine();
    const doc = await requestDoc(m, plaintextOf(payload()), { expiresAt: new Date("2026-12-12T09:00:00Z") });
    expect((await openRequest(m, doc, NOW)).ok).toBe(false);
  });

  it("fails a request with a missing sealed field", async () => {
    const m = await machine();
    const doc = await requestDoc(m, plaintextOf(payload()), { sealed: null });
    expect((await openRequest(m, doc, NOW)).ok).toBe(false);
  });
});

describe("answerRequest", () => {
  it.each(["approve", "deny"] as const)(
    "%s: passes answerChallenge over the exact bytes, decision and ids to navigator.credentials.get",
    async (decision) => {
      const text = plaintextOf(payload());
      const request = await opened(text);
      const credentials = fakeCredential();
      const { relay, written } = fakeRelay();
      await answerRequest({ credentials, relay, now: () => NOW }, identity, request, decision);

      const expected = await answerChallenge("m1", "r1", decision, new TextEncoder().encode(text));
      const options = credentials.calls[0].publicKey!;
      expect(new Uint8Array(options.challenge as ArrayBuffer)).toEqual(expected);
      expect(options.rpId).toBe("bridge.example");
      expect(options.userVerification).toBe("required");
      expect(options.allowCredentials).toEqual([{ type: "public-key", id: b64uDecode("AQID-g") }]);

      expect(written).toHaveLength(1);
      expect(written[0].machineUid).toBe("m1");
      expect(written[0].requestId).toBe("r1");
      expect(Object.keys(written[0].answer).sort()).toEqual(
        ["authenticatorData", "clientDataJSON", "decision", "phone", "signature"].sort(),
      );
      expect(written[0].answer.decision).toBe(decision);
      expect(written[0].answer.phone).toBe(identity.phoneId);
      expect(written[0].answer.signature).toBe(b64uEncode(new Uint8Array([48, 1, 2])));
      const clientData = JSON.parse(new TextDecoder().decode(b64uDecode(written[0].answer.clientDataJSON)));
      expect(clientData.challenge).toBe(b64uEncode(expected));
    },
  );

  it("signs the decrypted bytes, not a re-serialisation", async () => {
    const compact = await opened(JSON.stringify(payload()));
    const spaced = await opened(plaintextOf(payload()));
    const a = fakeCredential();
    const b = fakeCredential();
    const { relay } = fakeRelay();
    await answerRequest({ credentials: a, relay, now: () => NOW }, identity, compact, "approve");
    await answerRequest({ credentials: b, relay, now: () => NOW }, identity, spaced, "approve");
    expect(a.calls[0].publicKey!.challenge).not.toEqual(b.calls[0].publicKey!.challenge);
  });

  it("refuses an expired request without asking for the passkey", async () => {
    const request = await opened();
    const credentials = fakeCredential();
    const { relay, written } = fakeRelay();
    await expect(answerRequest({ credentials, relay, now: () => LATER }, identity, request, "approve")).rejects.toThrow(
      /expired/,
    );
    expect(credentials.get).not.toHaveBeenCalled();
    expect(written).toHaveLength(0);
  });

  it("refuses an answered request", async () => {
    const request = { ...(await opened()), answered: true };
    const credentials = fakeCredential();
    await expect(
      answerRequest({ credentials, relay: fakeRelay().relay, now: () => NOW }, identity, request, "deny"),
    ).rejects.toBeInstanceOf(AnswerError);
    expect(credentials.get).not.toHaveBeenCalled();
  });

  it.each([
    ["no user verification", { flags: 0x01 }],
    ["another credential", { rawId: new Uint8Array([9, 9]) }],
    ["another challenge", { challenge: () => "AAAA" }],
  ])("writes nothing when the assertion has %s", async (_name, opts) => {
    const { relay, written } = fakeRelay();
    await expect(
      answerRequest({ credentials: fakeCredential(opts), relay, now: () => NOW }, identity, await opened(), "approve"),
    ).rejects.toBeInstanceOf(AnswerError);
    expect(written).toHaveLength(0);
  });

  it("explains a cancelled passkey and a refused write", () => {
    expect(answerFailureMessage(new DOMException("x", "NotAllowedError"))).toMatch(/cancelled/);
    expect(answerFailureMessage({ code: "permission-denied" })).toMatch(/already answered/);
  });

  it("builds assertion options for this phone's credential only", () => {
    const options = passkeyAssertionOptions(identity, new Uint8Array(32));
    expect(options.allowCredentials).toHaveLength(1);
  });
});

describe("answerUpdate", () => {
  it("writes only `answer`, with exactly the PROTOCOL.md fields and answeredAt the server time", () => {
    const answer: AnswerFields = {
      decision: "approve",
      phone: "p",
      authenticatorData: "a",
      clientDataJSON: "c",
      signature: "s",
    };
    const sentinel = serverTimestamp();
    const update = answerUpdate({ ...answer, extra: "dropped" } as AnswerFields, sentinel);
    expect(Object.keys(update)).toEqual(["answer"]);
    expect(Object.keys(update.answer)).toEqual([
      "decision",
      "phone",
      "authenticatorData",
      "clientDataJSON",
      "signature",
      "answeredAt",
    ]);
    expect(update.answer.answeredAt).toBe(sentinel);
    expect(update.answer.answeredAt.isEqual(serverTimestamp())).toBe(true);
  });
});

describe("listOpenRequests", () => {
  it("lists unanswered requests across machines, including failures, and reports unreadable machines", async () => {
    const m1 = await machine();
    const m2 = { ...(await machine()), machineUid: "m2", name: "desktop" };
    const store = memoryPhoneStore();
    await store.putMachine({ ...m1, pairedAt: NOW.toISOString() });
    await store.putMachine({ ...m2, pairedAt: NOW.toISOString() });
    const good = await requestDoc(m1, plaintextOf(payload()));
    const answered = { ...good, requestId: "r3", answered: true };
    const bad = { ...good, requestId: "r4" }; // sealed for r1: fails to open
    const relay = {
      listRequests: async (m: string) => {
        if (m === "m2") throw new Error("permission-denied");
        return [good, answered, bad];
      },
    };
    const list = await listOpenRequests({ store, relay, now: () => NOW });
    expect(list.requests.map((r) => [r.requestId, r.ok])).toEqual(
      expect.arrayContaining([
        ["r1", true],
        ["r4", false],
      ]),
    );
    expect(list.requests).toHaveLength(2);
    expect(list.failures.map((f) => f.machineUid)).toEqual(["m2"]);
  });
});

describe("request links", () => {
  it("round-trips and rejects hand-edited ids", () => {
    const href = requestHref({ machineUid: "m1", requestId: "AbC-_9" });
    expect(parseRequestLink(new URL(href, "https://x").searchParams)).toEqual({ machineUid: "m1", requestId: "AbC-_9" });
    for (const q of ["", "m=m1", "m=m1&r=a/b", "m=m1&r=r1&r=r2", "m=&r=r1", "m=a%0Ab&r=r1"]) {
      expect(parseRequestLink(new URLSearchParams(q))).toBeNull();
    }
  });
});

describe("visibleText", () => {
  it("shows control and bidirectional characters as escapes and leaves other text alone", () => {
    expect(visibleText("rm ‮fr- x")).toBe("rm \\u{202E}fr- x");
    expect(visibleText("a\u0000b\u001bc")).toBe("a\\u{0000}b\\u{001B}c");
    expect(visibleText("<b>ü</b>")).toBe("<b>ü</b>");
  });
});
