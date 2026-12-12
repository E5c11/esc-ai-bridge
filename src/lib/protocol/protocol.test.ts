import { describe, expect, it } from "vitest";
import {
  answerChallenge,
  b64uDecode,
  b64uEncode,
  checkCode,
  importPairingKey,
  open,
  parsePairingFragment,
  phoneAad,
  ProtocolError,
  requestAad,
  seal,
  validateRequestPayload,
} from ".";

const key32 = (fill: number) => new Uint8Array(32).fill(fill);
const encoder = new TextEncoder();

describe("b64u", () => {
  it("round-trips every length without padding", () => {
    for (let n = 0; n < 70; n++) {
      const bytes = crypto.getRandomValues(new Uint8Array(n));
      const text = b64uEncode(bytes);
      expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
      expect(b64uDecode(text)).toEqual(bytes);
    }
  });

  it.each(["AA==", "AA=", "A", "AAAAA", "AB+/", "AA AA", "AB", "AAF"])("rejects %j", (text) => {
    expect(() => b64uDecode(text)).toThrow(ProtocolError);
  });
});

describe("additional data", () => {
  it("is exactly the PROTOCOL.md strings", () => {
    expect(phoneAad("m1", "p1")).toBe("esc-ai-bridge/v1\nphone\nm1\np1");
    expect(requestAad("m1", "r1")).toBe("esc-ai-bridge/v1\nrequest\nm1\nr1");
  });

  it("rejects empty ids and ids containing a newline", () => {
    expect(() => phoneAad("", "p")).toThrow(ProtocolError);
    expect(() => requestAad("m\nrequest", "r")).toThrow(ProtocolError);
  });
});

describe("seal/open", async () => {
  const key = await importPairingKey(key32(7));
  const aad = requestAad("machine", "request");
  const plaintext = encoder.encode('{"v":1}');

  it("round-trips with a fresh IV each time", async () => {
    const a = await seal(key, aad, plaintext);
    const b = await seal(key, aad, plaintext);
    expect(a).not.toBe(b);
    expect(b64uDecode(a)).toHaveLength(12 + plaintext.length + 16);
    expect(await open(key, aad, a)).toEqual(plaintext);
    expect(await open(key, aad, await seal(key, aad, '{"v":1}'))).toEqual(plaintext);
  });

  it("keeps the pairing key non-extractable by default", () => {
    expect(key.extractable).toBe(false);
  });

  it("rejects tampered ciphertext, IV or tag", async () => {
    const sealed = b64uDecode(await seal(key, aad, plaintext));
    for (const index of [0, 12, sealed.length - 1]) {
      const tampered = sealed.slice();
      tampered[index] ^= 1;
      await expect(open(key, aad, b64uEncode(tampered))).rejects.toThrow(ProtocolError);
    }
    await expect(open(key, aad, b64uEncode(sealed.slice(0, -1)))).rejects.toThrow(ProtocolError);
  });

  it("rejects a wrong key", async () => {
    const sealed = await seal(key, aad, plaintext);
    await expect(open(await importPairingKey(key32(8)), aad, sealed)).rejects.toThrow(ProtocolError);
  });

  it("rejects a wrong additional-data string", async () => {
    const sealed = await seal(key, aad, plaintext);
    for (const wrong of [requestAad("machine", "other"), requestAad("other", "request"), phoneAad("machine", "request")]) {
      await expect(open(key, wrong, sealed)).rejects.toThrow(ProtocolError);
    }
  });

  it("rejects malformed input", async () => {
    await expect(open(key, aad, "not*base64")).rejects.toThrow(ProtocolError);
    await expect(open(key, aad, b64uEncode(new Uint8Array(27)))).rejects.toThrow(ProtocolError);
    await expect(importPairingKey(new Uint8Array(16))).rejects.toThrow(ProtocolError);
  });
});

describe("answerChallenge", () => {
  const plaintext = encoder.encode('{"v":1}');

  it("binds the decision, ids and exact plaintext bytes", async () => {
    const base = b64uEncode(await answerChallenge("m", "r", "approve", plaintext));
    expect(b64uEncode(await answerChallenge("m", "r", "deny", plaintext))).not.toBe(base);
    expect(b64uEncode(await answerChallenge("m", "r2", "approve", plaintext))).not.toBe(base);
    expect(b64uEncode(await answerChallenge("m2", "r", "approve", plaintext))).not.toBe(base);
    expect(b64uEncode(await answerChallenge("m", "r", "approve", encoder.encode('{"v": 1}')))).not.toBe(base);
  });

  it("rejects an unknown decision", async () => {
    await expect(answerChallenge("m", "r", "maybe" as "approve", plaintext)).rejects.toThrow(ProtocolError);
  });
});

describe("checkCode", () => {
  it("is six digits and needs the 32-byte key", async () => {
    expect(await checkCode(key32(1))).toMatch(/^\d{6}$/);
    await expect(checkCode(new Uint8Array(31))).rejects.toThrow(ProtocolError);
  });
});

describe("parsePairingFragment", () => {
  const k = b64uEncode(key32(3));

  it("reads m, k and a url-encoded n, with or without '#'", () => {
    const parsed = parsePairingFragment(`#m=abc&k=${k}&n=My%20box`);
    expect(parsed).toEqual({ machineUid: "abc", key: key32(3), machineName: "My box" });
    expect(parsePairingFragment(`n=My+box&m=abc&k=${k}`).machineName).toBe("My box");
  });

  it.each([
    ["missing m", `k=${k}&n=x`],
    ["missing k", "m=a&n=x"],
    ["missing n", `m=a&k=${k}`],
    ["duplicate m", `m=a&m=b&k=${k}&n=x`],
    ["empty m", `m=&k=${k}&n=x`],
    ["m with a slash", `m=a%2Fb&k=${k}&n=x`],
    ["short key", `m=a&k=${b64uEncode(new Uint8Array(16))}&n=x`],
    ["padded key", `m=a&k=${k}%3D&n=x`],
    ["blank name", `m=a&k=${k}&n=%20`],
    ["name over 80 characters", `m=a&k=${k}&n=${"x".repeat(81)}`],
  ])("rejects %s", (_, fragment) => {
    expect(() => parsePairingFragment(fragment)).toThrow(ProtocolError);
  });
});

describe("validateRequestPayload", () => {
  const ids = { machineUid: "machine", requestId: "request" };
  const now = new Date("2026-12-12T12:00:00Z");
  const payload = {
    v: 1,
    request: "request",
    machine: "machine",
    kind: "repository-trust",
    title: "ampm-backend: commands changed since approval",
    repository: "ampm-backend",
    state: "changed",
    lines: ["~ gate unit: ./gradlew test -> ./gradlew test --offline", "<b>not html</b>"],
    created: "2026-12-12T10:00:00+00:00",
    expires: "2026-12-13T10:00:00.000Z",
  };
  const bytes = (value: unknown) => encoder.encode(JSON.stringify(value));

  it("accepts a matching, unexpired v1 request", () => {
    expect(validateRequestPayload(bytes(payload), ids, now)).toEqual(payload);
  });

  it("rejects a request id that differs from the document", () => {
    expect(() => validateRequestPayload(bytes({ ...payload, request: "other" }), ids, now)).toThrow(/request id/);
  });

  it("rejects a machine id that differs from the document", () => {
    expect(() => validateRequestPayload(bytes({ ...payload, machine: "other" }), ids, now)).toThrow(/machine id/);
  });

  it.each([2, 0, "1", undefined])("rejects version %j", (v) => {
    expect(() => validateRequestPayload(bytes({ ...payload, v }), ids, now)).toThrow(/version/);
  });

  it("rejects an expired request, including at the exact expiry instant", () => {
    expect(() => validateRequestPayload(bytes(payload), ids, new Date("2026-12-13T10:00:01Z"))).toThrow(/expired/);
    expect(() => validateRequestPayload(bytes(payload), ids, new Date("2026-12-13T10:00:00Z"))).toThrow(/expired/);
  });

  it.each([
    ["non-JSON", encoder.encode("nope")],
    ["invalid UTF-8", new Uint8Array([0x7b, 0xff, 0x7d])],
    ["a JSON array", bytes([payload])],
    ["an unknown kind", bytes({ ...payload, kind: "other" })],
    ["non-string lines", bytes({ ...payload, lines: [1] })],
    ["missing lines", bytes({ ...payload, lines: undefined })],
    ["a non-string title", bytes({ ...payload, title: 3 })],
    ["a non-ISO expiry", bytes({ ...payload, expires: "tomorrow" })],
    ["an expiry without offset", bytes({ ...payload, expires: "2026-12-13T10:00:00" })],
  ])("rejects %s", (_, input) => {
    expect(() => validateRequestPayload(input, ids, now)).toThrow(ProtocolError);
  });
});
