import { describe, expect, it } from "vitest";
import { b64uDecode, b64uEncode } from "@/lib/protocol";
import { createPasskey, ES256, passkeyCreationOptions } from "./passkey";
import { generateVapidKeyPair } from "./vapid";

describe("passkey creation options", () => {
  it("allow only ES256, require user verification and ask for no attestation", () => {
    const options = passkeyCreationOptions("bridge.example", { id: new Uint8Array(16), name: "op" }, new Uint8Array(32));
    expect(options.rp.id).toBe("bridge.example");
    expect(options.pubKeyCredParams).toEqual([{ type: "public-key", alg: -7 }]);
    expect(options.authenticatorSelection).toEqual({ residentKey: "preferred", userVerification: "required" });
    expect(options.attestation).toBe("none");
  });
});

async function fakeCredentials(opts: { alg?: number; spki?: ArrayBuffer | null; flags?: number } = {}) {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const spki = opts.spki === undefined ? await crypto.subtle.exportKey("spki", pair.publicKey) : opts.spki;
  const authenticatorData = new Uint8Array(37);
  authenticatorData[32] = opts.flags ?? 0x05;
  const rawId = new Uint8Array([1, 2, 3, 250]).buffer;
  const calls: CredentialCreationOptions[] = [];
  return {
    calls,
    spki,
    create: async (options: CredentialCreationOptions) => {
      calls.push(options);
      return {
        type: "public-key",
        rawId,
        response: {
          getPublicKeyAlgorithm: () => opts.alg ?? ES256,
          getPublicKey: () => spki,
          getAuthenticatorData: () => authenticatorData.buffer,
        },
      } as unknown as Credential;
    },
  };
}

describe("createPasskey", () => {
  const options = passkeyCreationOptions("bridge.example", { id: new Uint8Array(16), name: "op" }, new Uint8Array(32));

  it("returns the b64u credential id and SPKI public key with alg -7", async () => {
    const credentials = await fakeCredentials();
    const passkey = await createPasskey(credentials, options);
    expect(credentials.calls[0].publicKey).toBe(options);
    expect(passkey).toEqual({ credentialId: "AQID-g", publicKey: b64uEncode(new Uint8Array(credentials.spki!)), alg: -7 });
  });

  it.each([
    ["a non-ES256 algorithm", { alg: -257 }],
    ["a missing public key", { spki: null }],
    ["a key that is not P-256", { spki: new Uint8Array([1, 2, 3]).buffer }],
    ["no user verification", { flags: 0x01 }],
  ])("rejects %s", async (_name, opts) => {
    await expect(createPasskey(await fakeCredentials(opts), options)).rejects.toThrow();
  });
});

describe("VAPID key pair", () => {
  it("is a raw uncompressed P-256 point and a 32-byte d that sign together", async () => {
    const vapid = await generateVapidKeyPair();
    const pub = b64uDecode(vapid.publicKey);
    const d = b64uDecode(vapid.privateKey);
    expect(pub.length).toBe(65);
    expect(pub[0]).toBe(4);
    expect(d.length).toBe(32);
    const jwk = { kty: "EC", crv: "P-256", x: b64uEncode(pub.slice(1, 33)), y: b64uEncode(pub.slice(33)), d: vapid.privateKey };
    const priv = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const pubKey = await crypto.subtle.importKey("raw", pub, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const data = new TextEncoder().encode("vapid");
    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, data);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pubKey, sig, data)).toBe(true);
  });
});
