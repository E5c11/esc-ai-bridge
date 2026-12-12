import { describe, expect, it } from "vitest";
import vectors from "../../../protocol/vectors.json";
import {
  answerChallenge,
  b64uDecode,
  b64uEncode,
  checkCode,
  importPairingKey,
  open,
  parsePairingFragment,
  phoneAad,
  requestAad,
  sha256hex,
  type Decision,
} from ".";
import { sealWithIv } from "./seal";

// protocol/vectors.json was generated with an independent implementation (Python, pyca/cryptography); the machine
// side verifies against the same file.

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

describe("protocol/vectors.json", () => {
  it.each(vectors.b64u)("b64u $b64u", (v) => {
    const bytes = Uint8Array.from(v.bytes.match(/../g) ?? [], (x) => parseInt(x, 16));
    expect(b64uEncode(bytes)).toBe(v.b64u);
    expect(hex(b64uDecode(v.b64u))).toBe(v.bytes);
  });

  it.each(vectors.seal)("seal: $name", async (v) => {
    const aad = v.record === "phone" ? phoneAad(v.machineUid, v.documentId) : requestAad(v.machineUid, v.documentId);
    expect(aad).toBe(v.aad);
    const key = await importPairingKey(b64uDecode(v.key));
    expect(await sealWithIv(key, aad, b64uDecode(v.plaintext), b64uDecode(v.iv))).toBe(v.sealed);
    expect(b64uEncode(await open(key, aad, v.sealed))).toBe(v.plaintext);
  });

  it.each(vectors.answerChallenge)("answerChallenge: $decision $plaintextSha256hex", async (v) => {
    const plaintext = b64uDecode(v.plaintext);
    expect(await sha256hex(plaintext)).toBe(v.plaintextSha256hex);
    const challenge = await answerChallenge(v.machineUid, v.requestId, v.decision as Decision, plaintext);
    expect(challenge).toHaveLength(32);
    expect(b64uEncode(challenge)).toBe(v.challenge);
  });

  it.each(vectors.checkCode)("checkCode $code", async (v) => {
    const key = b64uDecode(v.key);
    expect(await sha256hex(key)).toBe(v.sha256hex);
    expect(await checkCode(key)).toBe(v.code);
  });

  it.each(vectors.pairingFragment)("parsePairingFragment $fragment", (v) => {
    const parsed = parsePairingFragment(v.fragment);
    expect(parsed.machineUid).toBe(v.machineUid);
    expect(b64uEncode(parsed.key)).toBe(v.key);
    expect(parsed.machineName).toBe(v.machineName);
  });

  it("covers a zero-padded check code", () => {
    expect(vectors.checkCode.some((v) => v.code.startsWith("0"))).toBe(true);
  });
});
