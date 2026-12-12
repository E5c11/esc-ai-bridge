import { b64uDecode, b64uEncode } from "./b64u";
import { ProtocolError } from "./errors";

// PROTOCOL.md "Encoding": seal(K, aad, plaintext) = b64u(iv || ciphertext || tag), AES-256-GCM, random 12-byte IV,
// 128-bit tag, aad the UTF-8 string given per record.

export const KEY_BYTES = 32;
export const IV_BYTES = 12;
export const TAG_BYTES = 16;

const encoder = new TextEncoder();

function toBytes(plaintext: Uint8Array | string): Uint8Array<ArrayBuffer> {
  return typeof plaintext === "string" ? encoder.encode(plaintext) : new Uint8Array(plaintext);
}

/** Imports the 32-byte pairing key `K` as an AES-GCM key, non-extractable unless asked otherwise. */
export async function importPairingKey(raw: Uint8Array, extractable = false): Promise<CryptoKey> {
  if (raw.length !== KEY_BYTES) throw new ProtocolError("pairing key must be 32 bytes");
  return crypto.subtle.importKey("raw", new Uint8Array(raw), { name: "AES-GCM" }, extractable, ["encrypt", "decrypt"]);
}

/**
 * Seals with a caller-chosen IV. Only for reproducing fixed test vectors: production code must use {@link seal},
 * because reusing an IV with the same key breaks AES-GCM.
 */
export async function sealWithIv(
  key: CryptoKey,
  aad: string,
  plaintext: Uint8Array | string,
  iv: Uint8Array,
): Promise<string> {
  if (iv.length !== IV_BYTES) throw new ProtocolError("IV must be 12 bytes");
  const ivCopy = new Uint8Array(iv);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: ivCopy, additionalData: encoder.encode(aad), tagLength: TAG_BYTES * 8 },
    key,
    toBytes(plaintext),
  );
  const out = new Uint8Array(IV_BYTES + encrypted.byteLength);
  out.set(ivCopy, 0);
  out.set(new Uint8Array(encrypted), IV_BYTES);
  return b64uEncode(out);
}

/** `seal(K, aad, plaintext)`: AES-256-GCM with a fresh random 12-byte IV, returned as `b64u(iv || ciphertext || tag)`. */
export async function seal(key: CryptoKey, aad: string, plaintext: Uint8Array | string): Promise<string> {
  return sealWithIv(key, aad, plaintext, crypto.getRandomValues(new Uint8Array(IV_BYTES)));
}

/**
 * Opens a sealed value and returns the exact plaintext bytes (the answer challenge hashes these, never a
 * re-serialisation). Throws {@link ProtocolError} on malformed input, a wrong key, a wrong aad or any tampering.
 */
export async function open(key: CryptoKey, aad: string, sealed: string): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = b64uDecode(sealed);
  if (bytes.length < IV_BYTES + TAG_BYTES) throw new ProtocolError("sealed value too short");
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.slice(0, IV_BYTES), additionalData: encoder.encode(aad), tagLength: TAG_BYTES * 8 },
      key,
      bytes.slice(IV_BYTES),
    );
    return new Uint8Array(plain);
  } catch {
    throw new ProtocolError("sealed value does not open with this key and additional data");
  }
}
